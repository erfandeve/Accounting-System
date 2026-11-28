// لایه‌ی API (فعلاً روی دیتابیس محلی). هنگام آماده‌شدن بک‌اند Laravel، فقط
// پیاده‌سازی این توابع با fetch به REST API جایگزین می‌شود؛ امضای توابع ثابت می‌ماند.

import { getDB, getCollection, mutate, subscribe, resetDB, wipeDB } from '../lib/db'
import { uid } from '../lib/format'
import { BASE_TYPES, computeTransaction } from '../domain/products'
import { computeInventory, depositsThisMonth, cashProductId } from '../domain/inventory'
import { accountBalance, goodsBalance, goodsBreakdown, outstanding, signedContribution } from '../domain/account'
import {
  settleDirect,
  settleOutgoingCurrent,
  settleSplit,
  reverseSettlement,
  reverseTransactionSettlement,
  settleIncomingCurrent,
  settleHawala,
  updateHawala,
  partnerPayment as partnerPaymentDomain,
} from '../domain/settlement'
import { accrue, monthlyIncome } from '../domain/investmentIncome'
import { jalaliToISO, toJalali } from '../lib/jalali'

export { subscribe, resetDB, wipeDB }

const nowISO = () => new Date().toISOString()

// نیمه‌شبِ پیشِ رو — پول پوز فقط بعد از آن روی موجودی می‌نشیند
function nextMidnightISO() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

// ابتدای ماه جاری شمسی به‌صورت ISO
export function jalaliMonthStartISO() {
  const { jy, jm } = toJalali(new Date())
  return jalaliToISO(jy, jm, 1)
}

// ────────────────────────── احراز هویت ──────────────────────────
export const auth = {
  login(username, password) {
    const u = getCollection('users').find(
      (x) => x.username === username && x.password === password
    )
    if (!u) return null
    mutate((db) => {
      db.session = { userId: u.id, at: nowISO() }
    })
    return sanitizeUser(u)
  },
  logout() {
    mutate((db) => {
      db.session = null
    })
  },
  current() {
    const db = getDB()
    if (!db.session) return null
    const u = getCollection('users').find((x) => x.id === db.session.userId)
    return u ? sanitizeUser(u) : null
  },
}

function sanitizeUser(u) {
  const { password, ...rest } = u
  return rest
}

// ────────────────────────── مخاطبین ──────────────────────────
export const contacts = {
  // مخاطبین داشبورد و بازار کاملاً از هم جدا هستند (scope)
  list(scope) {
    const all = getCollection('contacts')
    if (!scope) return all
    return all.filter((c) => (c.scope || 'dashboard') === scope)
  },
  add({ name, phone, nationalId, scope = 'dashboard' }) {
    const rec = { id: uid('c'), name, phone, nationalId, scope, createdAt: nowISO() }
    mutate((db) => db.contacts.push(rec))
    return rec
  },
  update(id, patch) {
    mutate((db) => {
      const c = db.contacts.find((x) => x.id === id)
      if (c) Object.assign(c, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      db.contacts = db.contacts.filter((x) => x.id !== id)
    })
  },
}

// ────────────────────────── محصولات ──────────────────────────
// سر‌دسته‌های محصول (حالت محلی — همان پیش‌فرض‌ها)
export const productCategories = {
  list: () => getCollection('productCategories'),
  add: (data) => { mutate((db) => { db.productCategories = db.productCategories || []; db.productCategories.push({ id: uid('pc'), key: `cat_${Date.now()}`, ...data }) }) },
  update: (id, patch) => { mutate((db) => { const c = (db.productCategories || []).find((x) => x.id === id); if (c) Object.assign(c, patch) }) },
  remove: (id) => { mutate((db) => { db.productCategories = (db.productCategories || []).filter((x) => x.id !== id) }) },
}

export const products = {
  list() {
    return getCollection('products')
  },
  add({ name, baseType, category }) {
    const rec = { id: uid('p'), name, baseType, category: category || 'other', createdAt: nowISO() }
    mutate((db) => db.products.push(rec))
    return rec
  },
  update(id, patch) {
    mutate((db) => {
      const p = db.products.find((x) => x.id === id)
      if (p) Object.assign(p, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      db.products = db.products.filter((x) => x.id !== id)
    })
  },
  get(id) {
    return getCollection('products').find((x) => x.id === id)
  },
}

// ────────────────────────── حساب‌های بانکی ──────────────────────────
export const bankAccounts = {
  // گردشِ خط‌به‌خط فقط در حالتِ سرور محاسبه می‌شود
  movements: async () => ({ balance: 0, count: 0, lines: [] }),
  cashMovements: async () => ({ balance: 0, count: 0, lines: [] }),
  list() {
    return getCollection('bankAccounts')
  },
  activeList() {
    return getCollection('bankAccounts').filter((a) => a.isActive !== false)
  },
  /*
   | حساب‌هایی که پولِ ما از آن‌ها رد می‌شود: حساب‌های خودِ مغازه و حساب‌های پرسنل.
   |
   | حسابِ همکار اینجا نمی‌آید؛ پولی که به حسابِ همکار می‌رود «مشتری به همکار» است
   | و راهِ خودش را دارد، وگرنه در فهرستِ «حساب به حساب» قاتیِ حساب‌های خودمان
   | می‌شد و موجودیِ ما را جابه‌جا نشان می‌داد.
   */
  payableList() {
    const staff = new Set(
      getCollection('contacts').filter((c) => c.isStaff).map((c) => String(c.id))
    )
    return this.activeList().filter((a) => !a.contactId || staff.has(String(a.contactId)))
  },
  get(id) {
    return getCollection('bankAccounts').find((a) => a.id === id)
  },
  add(data) {
    const rec = { id: uid('ba'), isActive: true, ...data, createdAt: nowISO() }
    mutate((db) => {
      db.bankAccounts = db.bankAccounts || []
      db.bankAccounts.push(rec)
    })
    return rec
  },
  update(id, patch) {
    mutate((db) => {
      const a = (db.bankAccounts || []).find((x) => x.id === id)
      if (a) Object.assign(a, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      db.bankAccounts = (db.bankAccounts || []).filter((x) => x.id !== id)
    })
  },
}

// ────────────────────────── دستگاه‌های پوز ──────────────────────────
export const posDevices = {
  // گردشِ خط‌به‌خط فقط در حالتِ سرور محاسبه می‌شود
  movements: async () => ({ balance: 0, count: 0, lines: [] }),
  list() {
    return getCollection('posDevices')
  },
  activeList() {
    return getCollection('posDevices').filter((d) => d.isActive !== false)
  },
  get(id) {
    return getCollection('posDevices').find((d) => d.id === id)
  },
  add(data) {
    const rec = { id: uid('pos'), isActive: true, ...data, createdAt: nowISO() }
    mutate((db) => {
      db.posDevices = db.posDevices || []
      db.posDevices.push(rec)
    })
    return rec
  },
  update(id, patch) {
    mutate((db) => {
      const d = (db.posDevices || []).find((x) => x.id === id)
      if (d) Object.assign(d, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      db.posDevices = (db.posDevices || []).filter((x) => x.id !== id)
    })
  },
}


// ────────────────────────── ریزمعاملات ──────────────────────────
export const transactions = {
  // در حالتِ آفلاین همان add است؛ رکوردِ ساخته‌شده را برمی‌گرداند
  addReturn(data) { return this.add(data) },
  list(scope) {
    const all = getCollection('transactions')
    return scope ? all.filter((t) => t.scope === scope) : all
  },
  add({ contactId, scope = 'dashboard', mode, productId, values, date, bankAccountId, posDeviceId, paymentKind, invoiceGroup = null, invoiceName = null }) {
    const product = products.get(productId)
    const baseType = product?.baseType
    const { amount, quantity } = computeTransaction(baseType, mode, values)
    const rec = {
      id: uid('t'),
      contactId,
      scope,
      invoiceGroup,
      invoiceName,
      mode,
      productId,
      baseType,
      productName: product?.name || '',
      bankAccountId: bankAccountId || null,
      posDeviceId: posDeviceId || null,
      posSettlesAt: posDeviceId ? nextMidnightISO() : null,
      paymentKind: paymentKind || null,
      values: values || {},
      amount,
      quantity,
      settledAmount: 0,
      date: date || nowISO(),
      status: scope === 'market' ? 'paid' : 'draft',
      paidAt: scope === 'market' ? nowISO() : null,
      createdAt: nowISO(),
    }
    // معامله‌ی بدونِ اثر روی حساب (مبلغِ صفر) چیزی برای پرداخت ندارد → مستقیم پرداخت‌شده
    if (scope !== 'market' && Math.abs(signedContribution(rec)) < 1e-6) {
      rec.status = 'paid'
      rec.paidAt = nowISO()
    }
    mutate((db) => db.transactions.push(rec))
    return rec
  },
  // انتقال به پیش‌نویس‌ها: معامله‌ی پرداخت‌شده به پیش‌نویس برمی‌گردد و اثراتِ پرداختش پاک می‌شود (بدون حذف).
  toDraft(id) {
    // فقط سهمِ همین ریزمعامله از تسویه/پرداختنیِ جاری برمی‌گردد؛ بقیه‌ی ریزمعاملاتِ
    // هم‌تسویه دست‌نخورده و پرداخت‌شده می‌مانند.
    mutate((db) => { reverseTransactionSettlement(db, id); syncInvOps(db) })
  },
  // اگر جمعِ اقلامِ یک فاکتور صفر باشد، همه مستقیم «پرداخت‌شده» می‌شوند
  settleZeroInvoice({ contactId, invoiceGroup }) {
    mutate((db) => {
      const ops = (db.investmentOps || []).filter((o) => o.invoiceGroup === invoiceGroup && o.accountTxId)
      const opTxIds = new Set(ops.map((o) => o.accountTxId))
      const rows = (db.transactions || []).filter(
        (t) => t.status === 'draft' && (t.invoiceGroup === invoiceGroup || opTxIds.has(t.id))
      )
      if (!rows.length) return
      const net = rows.reduce((s2, t) => s2 + outstanding(t), 0)
      if (Math.abs(net) >= 1) return
      for (const t of rows) {
        t.settledAmount = signedContribution(t)
        t.status = 'paid'
        t.paidAt = nowISO()
      }
      syncInvOps(db)
    })
  },
  // نهایی‌سازی حساب با تخفیف: ماندهٔ حساب دقیقاً برابرِ مبلغِ نهایی می‌شود
  finalize({ contactId, scope = 'dashboard', finalAmount }) {
    mutate((db) => {
      const balance = accountBalance(db.transactions, contactId, scope)
      const delta = (Number(finalAmount) || 0) - balance
      if (Math.abs(delta) < 1e-6) return
      db.transactions.push({
        id: uid('t'),
        contactId,
        scope,
        mode: delta > 0 ? 'دریافت' : 'پرداخت', // cash دریافت=+ ، پرداخت=−
        productId: null,
        baseType: 'cash',
        productName: 'تخفیف / نهایی‌سازی حساب',
        paymentKind: 'تخفیف',
        values: { finalAmount: Number(finalAmount) || 0 },
        amount: 0,
        quantity: Math.abs(delta),
        settledAmount: 0,
        status: 'draft',
        createdAt: nowISO(),
      })
    })
  },
  // برداشتنِ «قیمت نهایی» از یک فاکتور
  clearFinalPrice({ invoiceGroup }) {
    mutate((db) => {
      db.transactions = db.transactions.filter(
        (t) => !(t.invoiceGroup === invoiceGroup && t.paymentKind === 'تخفیف' && t.status === 'draft')
      )
    })
  },
  update(id, { mode, productId, values }) {
    mutate((db) => {
      const t = db.transactions.find((x) => x.id === id)
      if (!t) return
      const product = db.products.find((p) => p.id === (productId || t.productId))
      const baseType = product?.baseType
      const { amount, quantity } = computeTransaction(baseType, mode || t.mode, values || t.values)
      Object.assign(t, {
        mode: mode || t.mode,
        productId: productId || t.productId,
        baseType,
        productName: product?.name || t.productName,
        values: values || t.values,
        amount,
        quantity,
      })
    })
  },
  // حذف → انتقال به بایگانی، با برگشتِ کاملِ اثرات.
  //  • موجودی/حساب/گزارش‌ها مشتق‌شده‌اند و با حذفِ تراکنش خودبه‌خود برمی‌گردند.
  //  • اگر تراکنش از طریقِ «تسویه» پرداخت‌شده بود، آن تسویه(ها) برگردانده می‌شود تا
  //    اثرِ صندوق/گزارش‌ها و پرداختنی‌جاری‌های ساخته‌شده هم پاک شوند.
  //  • حواله دو طرف دارد و هر دو حذف می‌شوند.
  remove(id) {
    mutate((db) => {
      const t = db.transactions.find((x) => x.id === id)
      if (!t) return
      const legs = t.hawalaGroup
        ? db.transactions.filter((x) => x.hawalaGroup === t.hawalaGroup)
        : [t]

      // برگشت تسویه‌ها: فقط برای تراکنشی که واقعاً از طریق تسویه پرداخت شده (settledAmount ≠ 0)
      for (const leg of legs) {
        if ((Number(leg.settledAmount) || 0) === 0) continue
        const scope = leg.scope || 'dashboard'
        const stls = (db.settlements || [])
          .filter((s) => s.contactId === leg.contactId && (s.scope || 'dashboard') === scope)
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        for (const s of stls) {
          if ((Number(leg.settledAmount) || 0) === 0) break // این تراکنش برگشت خورد
          reverseSettlement(db, s.id)
        }
      }

      // برگشتِ اثرِ برداشتِ درآمدِ سرمایه‌گذاری: اگر این تراکنش برداشتِ درآمد بود،
      // درآمد به سرمایه‌گذاری برمی‌گردد (انگار چیزی برداشت نشده).
      for (const leg of legs) {
        if (!leg.investmentId) continue
        const inv = (db.investments || []).find((x) => x.id === leg.investmentId)
        if (!inv) continue
        const name = leg.productName || ''
        if (name.includes('درآمد')) {
          const withdrawn = Number(leg.values?.incomeWithdrawn ?? leg.amount) || 0
          inv.income = (Number(inv.income) || 0) + withdrawn
          logInvestment(db, inv.contactId, inv.id, 'income-restore',
            `برگشتِ برداشتِ درآمد: ${withdrawn} به درآمد بازگشت`)
        }
      }

      const legIds = new Set(legs.map((x) => x.id))
      db.transactions = db.transactions.filter((x) => !legIds.has(x.id))
      for (const l of legs) db.archive.push({ ...l, deletedAt: nowISO() })
    })
  },
}

export const archive = {
  list() {
    return getCollection('archive')
  },
  remove(id) {
    mutate((db) => {
      db.archive = db.archive.filter((x) => x.id !== id)
    })
  },
}

// ────────────────────────── حساب و تسویه ──────────────────────────
export function getAccountBalance(contactId, scope = 'dashboard') {
  return accountBalance(getCollection('transactions'), contactId, scope)
}

// حساب دریافت/پرداخت یک بازاری (جنسی) — اختیاری فقط یک محصول
export function getGoodsBalance(contactId, productId = null) {
  return goodsBalance(getCollection('transactions'), contactId, productId)
}

export function getGoodsBreakdown(contactId) {
  return goodsBreakdown(getCollection('transactions'), contactId)
}

export const settlement = {
  // method های ساده: cash/card/pos/transfer
  direct({ contactId, scope, method, posDeviceId }) {
    let res
    mutate((db) => {
      res = settleDirect(db, { contactId, scope, method, posDeviceId })
      syncInvOps(db)
    })
    return res
  },
  outgoingCurrent({ contactId, scope, bank }) {
    let res
    mutate((db) => {
      res = settleOutgoingCurrent(db, { contactId, scope, bank })
      syncInvOps(db)
    })
    return res
  },
  // ریز پرداخت: تقسیم مبلغ بین چند روش
  split({ contactId, scope, lines, date = null, targetTransactionId = null, note = null }) {
    let res
    mutate((db) => {
      res = settleSplit(db, { contactId, scope, lines, date, targetTransactionId, note })
      syncInvOps(db)
    })
    return res
  },
  // پرداختِ کلِ یک فاکتور: خالص با روش‌ها تسویه و بقیه‌ی اقلامِ همان فاکتور بسته می‌شوند
  invoice({ contactId, scope = 'dashboard', invoiceGroup, lines, date = null, note = null }) {
    let res
    mutate((db) => {
      res = settleSplit(db, { contactId, scope, lines, date, note, invoiceGroup })
      const ops = (db.investmentOps || []).filter((o) => o.invoiceGroup === invoiceGroup && o.accountTxId)
      const opTxIds = new Set(ops.map((o) => o.accountTxId))
      for (const t of db.transactions || []) {
        if (t.status !== 'draft') continue
        if (t.invoiceGroup !== invoiceGroup && !opTxIds.has(t.id)) continue
        t.settledAmount = signedContribution(t)
        t.status = 'paid'
        t.paidAt = nowISO()
      }
      syncInvOps(db)
    })
    return res
  },
  incomingCurrent({ contactId, scope, allocations }) {
    let res
    mutate((db) => {
      res = settleIncomingCurrent(db, { contactId, scope, allocations })
      syncInvOps(db)
    })
    return res
  },
  partnerPayment({ customerId, scope = 'dashboard', partnerId, account, amount, invoiceGroup = null }) {
    let res
    mutate((db) => {
      res = partnerPaymentDomain(db, { customerId, scope, partnerId, account, amount, invoiceGroup })
      syncInvOps(db)
    })
    return res
  },
  // حواله بین دو بازاری
  async hawala({ productId, quantity, payerContactId, receiverContactId }) {
    let err = null
    let res = null
    mutate((db) => {
      try {
        res = settleHawala(db, { productId, quantity: Number(quantity), payerContactId, receiverContactId })
      } catch (e) {
        err = e
      }
    })
    if (err) throw err
    return res
  },
  // ویرایش حواله — هر دو طرف با هم
  async hawalaUpdate(group, { productId, quantity, payerContactId, receiverContactId }) {
    let err = null
    let res = null
    mutate((db) => {
      try {
        res = updateHawala(db, { group, productId, quantity: Number(quantity), payerContactId, receiverContactId })
      } catch (e) {
        err = e
      }
    })
    if (err) throw err
    return res
  },
}

// ────────────────────────── پرداخت‌های جاری ──────────────────────────
export const currentPayments = {
  list() {
    return getCollection('currentPayments')
  },
  openList() {
    return getCollection('currentPayments').filter((p) => p.status === 'open')
  },
  // حذفِ یک بدهیِ جاری از لیست
  remove(id) {
    mutate((db) => {
      db.currentPayments = (db.currentPayments || []).filter((p) => p.id !== id)
    })
  },
  // افزودنِ عکس فیش (بعداً)
  addReceipt(id, receipt) {
    mutate((db) => {
      const p = db.currentPayments.find((x) => x.id === id)
      if (!p || !receipt) return
      p.payments = Array.isArray(p.payments) ? p.payments : []
      p.payments.push({ kind: 'فیش', amount: 0, receipt, date: nowISO() })
    })
  },
  // ست/حذفِ عکس فیشِ یک ردیفِ مشخص (index) — receipt=null یعنی حذف
  entryReceipt(id, index, receipt) {
    mutate((db) => {
      const p = db.currentPayments.find((x) => x.id === id)
      if (!p || !Array.isArray(p.payments) || !p.payments[index]) return
      p.payments[index].receipt = receipt || null
    })
  },
  // پرداخت از حساب: کم‌کردن مانده + ثبت رسید و حسابِ پرداخت
  pay(id, { accountId = null, amount, receipt = null } = {}) {
    mutate((db) => {
      const p = db.currentPayments.find((x) => x.id === id)
      if (!p) return
      const amt = Math.min(Number(amount) || 0, Number(p.remaining) || 0)
      if (amt <= 0) return
      p.payments = Array.isArray(p.payments) ? p.payments : []
      p.payments.push({ accountId: accountId || null, amount: amt, receipt: receipt || null, date: nowISO() })
      p.remaining = Math.max(0, (Number(p.remaining) || 0) - amt)
      if (p.remaining <= 1e-6) {
        p.status = 'settled'
        p.settledAt = nowISO()
      }
    })
  },
}

// ────────────────────────── تسویه‌ها (ریز پرداخت‌ها) ──────────────────────────
export const settlements = {
  list(scope) {
    const all = getCollection('settlements')
    return scope ? all.filter((s) => s.scope === scope) : all
  },
  forContact(contactId, scope) {
    return getCollection('settlements').filter(
      (s) => s.contactId === contactId && (!scope || s.scope === scope)
    )
  },
  remove(id) {
    mutate((db) => { reverseSettlement(db, id); syncInvOps(db) })
  },
}

// ────────────────────────── سرمایه‌گذاری ──────────────────────────
// اثرِ ریالیِ سرمایه‌گذاری روی حساب مشتری (پیش‌نویس، قابل تسویه)
function investmentAccountEffect(db, contactId, investmentId, mode, amount, label, values = {}) {
  if (!(amount > 0)) return
  db.transactions.push({
    id: uid('t'),
    contactId,
    scope: 'dashboard',
    mode, // فروش (+) یا خرید (−)
    productId: null,
    baseType: 'cash',
    productName: label,
    paymentKind: 'سرمایه‌گذاری',
    investmentId,
    values,
    amount,
    quantity: 0,
    settledAmount: 0,
    status: 'draft',
    createdAt: nowISO(),
  })
}

function logInvestment(db, contactId, investmentId, type, text, meta = null) {
  db.investmentLogs = db.investmentLogs || []
  db.investmentLogs.push({
    id: uid('ilog'),
    contactId,
    investmentId,
    type,
    text,
    meta,
    createdAt: nowISO(),
  })
}

export const investments = {
  // سرمایه‌گذاری‌های جاریِ یک مخاطب (فعال و غیرِقدیمی)
  list(contactId) {
    const all = getCollection('investments')
    return contactId
      ? all.filter((i) => i.contactId === contactId && i.status === 'active' && !i.isLegacy)
      : all
  },
  // فقط فعال و غیرقدیمی (مبنای «سرمایه‌گذارها» و گزارش‌ها)
  activeList() {
    return getCollection('investments').filter((i) => i.status === 'active' && !i.isLegacy)
  },
  // سرمایه‌گذاری‌های پیشین/قدیمی (صفحه‌ی جداگانه)
  legacyList() {
    return getCollection('investments').filter((i) => i.isLegacy)
  },
  // ثبت/اضافه کردن به سرمایه: دریافتی از مشتری (یا نقد) + سرمایه + سلف/درصد + تاریخ
  add({ contactId, productId, amount, receivedProductId = null, receivedQuantity, receivedRial = 0,
        monthlyRate, months, isLegacy = false, isForward = false, startDate = null, priorIncome = null }) {
    const product = products.get(productId)
    const received = receivedProductId ? products.get(receivedProductId) : null
    const isCash = !receivedProductId
    const contact = contacts.list().find((c) => c.id === contactId)
    const rec = {
      id: uid('inv'),
      contactId,
      productId,
      baseType: product?.baseType,
      productName: product?.name || '',
      amount: Number(amount) || 0,
      receivedProductId: receivedProductId || null,
      receivedProductName: isCash ? 'پول نقد' : received?.name || '',
      receivedQuantity: Number(receivedQuantity) || 0,
      receivedRial: isCash ? Number(receivedQuantity) || 0 : Number(receivedRial) || 0,
      monthlyRate: isForward ? 0 : Number(monthlyRate) || 0,
      months: isForward ? Number(months) || 0 : 12,
      isLegacy: !!isLegacy,
      isForward: !!isForward,
      finalPrice: null,
      income: 0,
      // «درآمد پیشین» فقط برای سرمایه‌ی قدیمی؛ گزارشی است و به income اضافه نمی‌شود
      priorIncome: isLegacy ? Number(priorIncome) || 0 : null,
      startDate: startDate || nowISO(),
      lastAccrual: startDate || nowISO(),
      status: 'active',
      createdAt: nowISO(),
    }
    mutate((db) => {
      db.investments.push(rec)
      logInvestment(db, contactId, rec.id, 'create',
        `ثبت سرمایه‌گذاری برای «${contact?.name || ''}»: ${rec.amount} ${rec.productName}`,
        { received: rec.receivedProductName, received_quantity: rec.receivedQuantity, received_rial: rec.receivedRial })
      if (isCash) investmentAccountEffect(db, contactId, rec.id, 'فروش', Number(receivedQuantity) || 0, 'سرمایه‌گذاری (ریالی)')
    })
    return rec
  },
  // افزودن به سرمایه‌ی موجود — هم مقداری هم ریالی
  addAmount(id, { deltaQuantity, deltaRial = 0, receivedCash = false }) {
    mutate((db) => {
      const inv = db.investments.find((x) => x.id === id)
      if (!inv) return
      const dq = Number(deltaQuantity) || 0
      const dr = Number(deltaRial) || 0
      inv.amount = (Number(inv.amount) || 0) + dq
      inv.receivedRial = (Number(inv.receivedRial) || 0) + dr
      const c = db.contacts.find((x) => x.id === inv.contactId)
      logInvestment(db, inv.contactId, id, 'add',
        `به سرمایه‌ی «${c?.name || ''}» ${dq} ${inv.productName} افزوده شد`, { deltaQuantity: dq, deltaRial: dr })
      if (receivedCash) investmentAccountEffect(db, inv.contactId, id, 'فروش', dr, 'اضافه به سرمایه (ریالی)')
    })
  },
  convert(id, { productId, amount, rial = null, date = null }) {
    mutate((db) => {
      const inv = db.investments.find((x) => x.id === id)
      if (!inv) return
      const oldProduct = db.products.find((p) => p.id === inv.productId)
      const newProduct = db.products.find((p) => p.id === productId)
      const oldAmount = Number(inv.amount) || 0
      const newAmount = Number(amount) || 0
      const c = db.contacts.find((x) => x.id === inv.contactId)

      db.inventoryAdjustments = db.inventoryAdjustments || []
      db.inventoryAdjustments.push({ id: uid('adj'), productId: inv.productId, delta: oldAmount, reason: 'convert-out', createdAt: nowISO() })
      db.inventoryAdjustments.push({ id: uid('adj'), productId, delta: -newAmount, reason: 'convert-in', createdAt: nowISO() })

      logInvestment(db, inv.contactId, id, 'convert',
        `سرمایه‌ی «${c?.name || ''}» از ${oldAmount} ${oldProduct?.name || ''} به ${newAmount} ${newProduct?.name || ''} تبدیل شد`,
        { from: oldProduct?.name, fromAmount: oldAmount, to: newProduct?.name, toAmount: newAmount,
          rial: rial != null ? Number(rial) : inv.receivedRial, date: date || nowISO() })

      inv.productId = productId
      inv.baseType = newProduct?.baseType
      inv.productName = newProduct?.name || ''
      inv.amount = newAmount
      if (rial != null) inv.receivedRial = Number(rial) || 0
    })
  },
  // برداشت با جزئیات
  withdraw(id, { quantity, rial = 0, paidProductId = null, paidQuantity = 0, date = null }) {
    mutate((db) => {
      const inv = db.investments.find((x) => x.id === id)
      if (!inv) return
      const w = Number(quantity) || 0
      const c = db.contacts.find((x) => x.id === inv.contactId)
      const paid = paidGoodsProduct(db, paidProductId)
      const meta = { quantity: w, rial: Number(rial) || 0, product: inv.productName,
        paidProduct: paid?.name || 'پول نقد', paidQuantity: Number(paidQuantity) || 0, date: date || nowISO() }
      if (w >= (Number(inv.amount) || 0)) {
        inv.status = 'closed'
        inv.closedAt = nowISO()
        logInvestment(db, inv.contactId, id, 'withdraw-all', `کل سرمایه‌ی «${c?.name || ''}» (${inv.amount} ${inv.productName}) برداشت و بسته شد`, meta)
      } else {
        inv.amount = (Number(inv.amount) || 0) - w
        logInvestment(db, inv.contactId, id, 'withdraw', `از سرمایه‌ی «${c?.name || ''}» ${w} ${inv.productName} برداشت شد`, meta)
      }
      if (!paid) investmentAccountEffect(db, inv.contactId, id, 'خرید', Number(paidQuantity) || 0, 'برداشت سرمایه (ریالی)')
    })
  },
  // درآمد: اضافه به سپرده یا برداشت درآمد
  setIncome(id, { op, amount, rial = 0, paidProductId = null, paidQuantity = 0, date = null }) {
    mutate((db) => {
      const inv = db.investments.find((x) => x.id === id)
      if (!inv) return
      const v = Number(amount) || 0
      const c = db.contacts.find((x) => x.id === inv.contactId)
      const paid = paidGoodsProduct(db, paidProductId)
      if (op === 'deposit' || op === 'add') {
        inv.income = (Number(inv.income) || 0) - v   // می‌تواند منفی شود؛ سودِ ماه‌های بعد جبرانش می‌کند
        inv.amount = (Number(inv.amount) || 0) + v
        logInvestment(db, inv.contactId, id, 'income-add', `درآمد «${c?.name || ''}» (${v}) به سپرده اضافه شد`, { amount: v, date: date || nowISO() })
      } else {
        inv.income = (Number(inv.income) || 0) - v
        logInvestment(db, inv.contactId, id, 'income-withdraw', `برداشت درآمد «${c?.name || ''}» به میزان ${v}`,
          { amount: v, rial: Number(rial) || 0, paidProduct: paid?.name || 'پول نقد', paidQuantity: Number(paidQuantity) || 0, date: date || nowISO() })
        if (!paid) investmentAccountEffect(db, inv.contactId, id, 'خرید', Number(paidQuantity) || 0, 'برداشت درآمد (ریالی)', { incomeWithdrawn: v })
      }
    })
  },
  update(id, patch) {
    mutate((db) => {
      const inv = db.investments.find((x) => x.id === id)
      if (!inv) return
      if (patch.productId) {
        const p = db.products.find((x) => x.id === patch.productId)
        if (p) { patch.baseType = p.baseType; patch.productName = p.name }
      }
      Object.assign(inv, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      const inv = db.investments.find((x) => x.id === id)
      if (inv) {
        const c = db.contacts.find((x) => x.id === inv.contactId)
        logInvestment(db, inv.contactId, id, 'delete', `سرمایه‌گذاری «${c?.name || ''}» حذف شد`)
      }
      db.transactions = (db.transactions || []).filter((t) => t.investmentId !== id)
      db.investments = db.investments.filter((x) => x.id !== id)
    })
  },
  monthlyIncome,
  // انباشت روزانه‌ی سود برای همه‌ی سرمایه‌گذاری‌های فعال
  tick() {
    const now = Date.now()
    mutate((db) => {
      for (const inv of db.investments || []) {
        if (inv.status === 'active') accrue(inv, now)
      }
    })
  },
}

export const investmentLogs = {
  list() {
    return getCollection('investmentLogs')
  },
  remove(id) {
    mutate((db) => {
      db.investmentLogs = (db.investmentLogs || []).filter((x) => x.id !== id)
    })
  },
}

/* ── عملیاتِ سرمایه‌گذاری با جریانِ پیش‌نویس/پرداخت ───────────────────
   تا وقتی «پرداخت» نخورده هیچ اثری روی سرمایه/حساب/انبار نمی‌گذارد؛ با
   «بازگشت» تمامِ اثرات (لاگ/تراکنشِ حساب/تعدیلِ انبار + عکسِ قبلیِ سرمایه)
   دقیقاً به حالتِ قبل برمی‌گردد — مثلِ ریزمعاملات. */
const CASH_OP = 'cash'

/**
 * کالایی که به مشتری داده شده — یا null اگر پول داده‌ایم.
 * محصولِ «ریالی» فهرستِ کالاها هم یعنی پولِ نقد؛ اگر کالا حسابش کنیم خطِ ریالیِ
 * روی حساب ساخته نمی‌شود و جمعِ فاکتور به‌غلط صفر می‌ماند.
 */
function paidGoodsProduct(db, productId) {
  if (!productId || productId === CASH_OP) return null
  const product = (db.products || []).find((x) => String(x.id) === String(productId))
  return product && !BASE_TYPES[product.baseType]?.isCash ? product : null
}
function paidGoodsId(db, p) {
  return paidGoodsProduct(db, p?.paidProduct)?.id ?? null
}

function logInvId(db, contactId, investmentId, type, text, meta = null) {
  const id = uid('ilog')
  db.investmentLogs = db.investmentLogs || []
  db.investmentLogs.push({ id, contactId, investmentId, type, text, meta, createdAt: nowISO() })
  return id
}
function acctEffectId(db, contactId, investmentId, mode, amount, label, values = {}) {
  if (!(Number(amount) > 0)) return null
  const id = uid('t')
  db.transactions.push({
    id, contactId, scope: 'dashboard', mode, productId: null, baseType: 'cash',
    productName: label, paymentKind: 'سرمایه‌گذاری', investmentId, values,
    amount: Number(amount) || 0, quantity: 0, settledAmount: 0, status: 'draft', createdAt: nowISO(),
  })
  return id
}
function fmtOp(n) {
  n = Number(n) || 0
  return String(n).replace(/\.?0+$/, '')
}
function describeOp(db, op, p, investmentId) {
  const prodName = (id) => (db.products.find((x) => x.id === id) || {}).name || ''
  const inv = investmentId ? (db.investments.find((x) => x.id === investmentId) || {}) : {}
  if (op === 'add') return `افزودن به سرمایه: ${fmtOp(p.amount)} ${prodName(p.capitalProduct)}`
  if (op === 'convert') return `تبدیل سرمایه‌ی «${inv.productName || ''}» به ${fmtOp(p.amount)} ${prodName(p.productId)}`
  if (op === 'withdraw') return `برداشت ${fmtOp(p.quantity)} از سرمایه‌ی «${inv.productName || ''}»`
  if (op === 'income') {
    return (p.incomeOp === 'withdraw')
      ? `برداشت درآمد «${inv.productName || ''}»: ${fmtOp(p.amount)}`
      : `افزودن درآمد «${inv.productName || ''}» به سپرده: ${fmtOp(p.amount)}`
  }
  return 'عملیات سرمایه‌گذاری'
}

function applyInvOp(db, o) {
  const rev = { createdInvestmentId: null, targetInvestmentId: null, before: null, txIds: [], logIds: [], adjIds: [], merged: false }
  const p = o.params || {}
  const contactId = o.contactId
  const contact = db.contacts.find((c) => c.id === contactId) || {}

  if (o.op === 'add') {
    const isCash = !p.receivedType || p.receivedType === CASH_OP
    const capitalProductId = p.capitalProduct || null
    const product = db.products.find((x) => x.id === capitalProductId)
    const amount = Number(p.amount) || 0
    const receivedQuantity = Number(p.receivedQuantity) || 0
    const isForward = !!p.isForward
    const isLegacy = !!p.isLegacy
    const monthlyRate = isForward ? 0 : Number(p.monthlyRate) || 0
    const months = isForward ? Number(p.months) || 0 : 0   // معمولی مدت ندارد
    const receivedRial = Number(p.receivedRial) || (isCash ? receivedQuantity : 0)

    // «پیشین» فقط یک نام است؛ سرمایه‌ی مشابه (هم‌نوع، هم‌سلف، هم‌درصد) در هر
    // حال یکی می‌شود، پیشین باشد یا نه
    const target = capitalProductId
      ? db.investments.find((i) => i.contactId === contactId && i.status === 'active' &&
          i.productId === capitalProductId && !!i.isForward === isForward && (isForward || Number(i.monthlyRate) === monthlyRate))
      : null

    let invId
    if (target) {
      rev.merged = true
      rev.targetInvestmentId = target.id
      rev.before = { amount: Number(target.amount) || 0, receivedRial: Number(target.receivedRial) || 0, priorIncome: target.priorIncome ?? null }
      target.amount = (Number(target.amount) || 0) + amount
      target.receivedRial = (Number(target.receivedRial) || 0) + receivedRial
      // «درآمد پیشین» برای گزارش‌گیری لازم است؛ با ادغام نباید گم شود
      if (isLegacy && Number(p.priorIncome) > 0) target.priorIncome = (Number(target.priorIncome) || 0) + Number(p.priorIncome)
      invId = target.id
      rev.logIds.push(logInvId(db, contactId, invId, 'add',
        `به سرمایه‌ی «${contact.name || ''}» ${amount} ${target.productName} افزوده شد`, { deltaQuantity: amount, deltaRial: receivedRial }))
    } else {
      const received = isCash ? null : db.products.find((x) => x.id === p.receivedType)
      const inv = {
        id: uid('inv'), contactId, productId: capitalProductId,
        baseType: product?.baseType, productName: product?.name || '',
        amount, receivedProductId: isCash ? null : (p.receivedType || null),
        receivedProductName: isCash ? 'پول نقد' : received?.name || '',
        receivedQuantity, receivedRial,
        monthlyRate, months, isLegacy, isForward, finalPrice: null, income: 0,
        startDate: p.startDate || nowISO(), lastAccrual: p.startDate || nowISO(),
        status: 'active', createdAt: nowISO(),
      }
      db.investments.push(inv)
      invId = inv.id
      rev.createdInvestmentId = inv.id
      rev.logIds.push(logInvId(db, contactId, inv.id, 'create',
        `ثبت سرمایه‌گذاری برای «${contact.name || ''}»: ${inv.amount} ${inv.productName}`,
        { received: inv.receivedProductName, received_quantity: receivedQuantity, received_rial: receivedRial }))
    }
    // موجودی: کالای سرمایه‌گذاری از انبار خارج می‌شود؛ دریافتیِ کالا وارد می‌شود.
    db.inventoryAdjustments = db.inventoryAdjustments || []
    if (capitalProductId && amount !== 0) {
      const a = uid('adj'); db.inventoryAdjustments.push({ id: a, productId: capitalProductId, delta: -amount, reason: 'invest-add', createdAt: nowISO() }); rev.adjIds.push(a)
    }
    if (!isCash && receivedQuantity !== 0) {
      const a = uid('adj'); db.inventoryAdjustments.push({ id: a, productId: p.receivedType, delta: receivedQuantity, reason: 'invest-received', createdAt: nowISO() }); rev.adjIds.push(a)
    }
    return rev
  }

  const inv = db.investments.find((x) => x.id === o.investmentId)
  if (!inv) return rev
  rev.targetInvestmentId = inv.id

  if (o.op === 'convert') {
    rev.before = { productId: inv.productId, baseType: inv.baseType, productName: inv.productName, amount: Number(inv.amount) || 0, receivedRial: Number(inv.receivedRial) || 0, monthlyRate: Number(inv.monthlyRate) || 0, income: Number(inv.income) || 0, status: inv.status, closedAt: inv.closedAt || null }
    const oldProduct = db.products.find((x) => x.id === inv.productId)
    const newProduct = db.products.find((x) => x.id === p.productId)
    const oldAmount = Number(inv.amount) || 0
    const newAmount = Number(p.amount) || 0
    db.inventoryAdjustments = db.inventoryAdjustments || []
    const a1 = uid('adj'); db.inventoryAdjustments.push({ id: a1, productId: inv.productId, delta: oldAmount, reason: 'convert-out', createdAt: nowISO() })
    const a2 = uid('adj'); db.inventoryAdjustments.push({ id: a2, productId: p.productId, delta: -newAmount, reason: 'convert-in', createdAt: nowISO() })
    rev.adjIds.push(a1, a2)
    const rial = (p.rial != null && p.rial !== '') ? Number(p.rial) : Number(inv.receivedRial) || 0
    rev.logIds.push(logInvId(db, contactId, inv.id, 'convert',
      `سرمایه‌ی «${contact.name || ''}» از ${oldAmount} ${oldProduct?.name || ''} به ${newAmount} ${newProduct?.name || ''} تبدیل شد`,
      { from: oldProduct?.name, fromAmount: oldAmount, to: newProduct?.name, toAmount: newAmount, rial, date: p.date || nowISO() }))
    /*
     | درآمدِ جمع‌شده تبدیل نمی‌شود و به واحدِ خودش پیشِ همان سرمایه می‌ماند:
     | ۱۰ گرم سودِ طلا، سودِ طلاست. پس سرمایه‌ی قبلی با مقدارِ صفر و همان سود
     | سرِ جایش می‌ماند تا برداشت شود، و مقدارِ تبدیل‌شده یک سرمایه‌ی تازه
     | می‌شود که از این به بعد سودِ ماهانه‌ی خودش را می‌گیرد.
     */
    inv.amount = Math.max(0, oldAmount - oldAmount)   // تبدیلِ کامل
    inv.receivedRial = 0
    const freshId = uid('inv')
    db.investments.push({
      id: freshId, contactId, productId: p.productId, baseType: newProduct?.baseType,
      productName: newProduct?.name || '', amount: newAmount,
      receivedProductId: oldProduct?.id || null, receivedProductName: oldProduct?.name || null,
      receivedQuantity: oldAmount, receivedRial: rial,
      monthlyRate: (!inv.isForward && p.monthlyRate != null && p.monthlyRate !== '')
        ? Math.max(0, Number(p.monthlyRate) || 0) : Number(inv.monthlyRate) || 0,
      autoRate: false, months: Number(inv.months) || 0,
      isLegacy: !!inv.isLegacy, isForward: !!inv.isForward, finalPrice: null,
      income: 0, priorIncome: null,
      startDate: p.date || nowISO(), lastAccrual: p.date || nowISO(),
      status: 'active', closedAt: null, createdAt: nowISO(),
    })
    rev.createdInvestmentId = freshId
    // سودی هم نمانده؟ ردیفِ صفر در «جاری» نماند
    if (Math.abs(Number(inv.income) || 0) < 1e-9) { inv.status = 'closed'; inv.closedAt = nowISO() }
    return rev
  }

  if (o.op === 'withdraw') {
    rev.before = { amount: Number(inv.amount) || 0, status: inv.status, closedAt: inv.closedAt || null }
    const w = Number(p.quantity) || 0
    const paidProductId = p.isLegacy ? null : paidGoodsId(db, p)
    const paid = paidProductId ? db.products.find((x) => x.id === paidProductId) : null
    const meta = { quantity: w, rial: Number(p.rial) || 0, product: inv.productName, paidProduct: p.isLegacy ? null : paid?.name || 'پول نقد', paidQuantity: p.isLegacy ? 0 : Number(p.paidQuantity) || 0, legacy: !!p.isLegacy, date: p.date || nowISO() }
    if (w >= (Number(inv.amount) || 0)) {
      inv.status = 'closed'; inv.closedAt = nowISO()
      rev.logIds.push(logInvId(db, contactId, inv.id, 'withdraw-all', `کل سرمایه‌ی «${contact.name || ''}» (${rev.before.amount} ${inv.productName}) برداشت و بسته شد`, meta))
    } else {
      inv.amount = (Number(inv.amount) || 0) - w
      rev.logIds.push(logInvId(db, contactId, inv.id, 'withdraw', `از سرمایه‌ی «${contact.name || ''}» ${w} ${inv.productName} برداشت شد`, meta))
    }
    // موجودی: کالای برداشت‌شده به انبار برمی‌گردد؛ اگر با کالای دیگر پرداخت شد، آن خارج می‌شود.
    db.inventoryAdjustments = db.inventoryAdjustments || []
    const wpq = Number(p.paidQuantity) || 0
    if (inv.productId && w !== 0 && !p.isLegacy) {
      const a = uid('adj'); db.inventoryAdjustments.push({ id: a, productId: inv.productId, delta: w, reason: 'invest-withdraw', createdAt: nowISO() }); rev.adjIds.push(a)
    }
    if (paid && wpq !== 0) {
      const a = uid('adj'); db.inventoryAdjustments.push({ id: a, productId: paid.id, delta: -wpq, reason: 'invest-withdraw-paid', createdAt: nowISO() }); rev.adjIds.push(a)
    }
    return rev
  }

  if (o.op === 'income') {
    const v = Number(p.amount) || 0
    const iop = p.incomeOp || 'deposit'
    if (iop === 'deposit' || iop === 'add') {
      rev.before = { income: Number(inv.income) || 0, amount: Number(inv.amount) || 0 }
      inv.income = (Number(inv.income) || 0) - v   // می‌تواند منفی شود؛ سودِ ماه‌های بعد جبرانش می‌کند
      inv.amount = (Number(inv.amount) || 0) + v
      rev.logIds.push(logInvId(db, contactId, inv.id, 'income-add', `درآمد «${contact.name || ''}» (${v}) به سپرده اضافه شد`, { amount: v, date: p.date || nowISO() }))
    } else {
      rev.before = { income: Number(inv.income) || 0 }
      const paidProductId = p.isLegacy ? null : paidGoodsId(db, p)
      const paid = paidProductId ? db.products.find((x) => x.id === paidProductId) : null
      inv.income = (Number(inv.income) || 0) - v
      const ipq = p.isLegacy ? 0 : Number(p.paidQuantity) || 0
      rev.logIds.push(logInvId(db, contactId, inv.id, 'income-withdraw', `برداشت درآمد «${contact.name || ''}» به میزان ${v}`,
        { amount: v, rial: Number(p.rial) || 0, paidProduct: p.isLegacy ? null : paid?.name || 'پول نقد', paidQuantity: ipq, legacy: !!p.isLegacy, date: p.date || nowISO() }))
      db.inventoryAdjustments = db.inventoryAdjustments || []
      if (paid && ipq !== 0) {
        const a = uid('adj'); db.inventoryAdjustments.push({ id: a, productId: paid.id, delta: -ipq, reason: 'invest-income-paid', createdAt: nowISO() }); rev.adjIds.push(a)
      }
    }
    return rev
  }
  return rev
}

function reverseInvOp(db, o) {
  const rev = o.reversal || {}
  if (rev.txIds?.length) db.transactions = db.transactions.filter((t) => !rev.txIds.includes(t.id))
  if (rev.logIds?.length) db.investmentLogs = (db.investmentLogs || []).filter((l) => !rev.logIds.includes(l.id))
  if (rev.adjIds?.length) db.inventoryAdjustments = (db.inventoryAdjustments || []).filter((a) => !rev.adjIds.includes(a.id))
  if (rev.createdInvestmentId) {
    const cid = rev.createdInvestmentId
    db.transactions = db.transactions.filter((t) => t.investmentId !== cid)
    db.investmentLogs = (db.investmentLogs || []).filter((l) => l.investmentId !== cid)
    db.investments = db.investments.filter((i) => i.id !== cid)
  }
  if (rev.targetInvestmentId && rev.before) {
    const inv = db.investments.find((i) => i.id === rev.targetInvestmentId)
    if (inv) Object.assign(inv, rev.before)
  }
}

// وضعیتِ عملیات از رویِ ریزمعامله‌ی حسابش خوانده می‌شود (تسویه شد = پرداخت‌شده).
// عملیاتِ بدونِ اثرِ ریالی (مثلِ تبدیل) چیزی برای پرداخت ندارد.
function invOpStatus(db, o) {
  if (!o.accountTxId) return 'paid'
  const t = (db.transactions || []).find((x) => x.id === o.accountTxId)
  // اگر ریزمعامله‌ی حساب پیدا نشد (حذف‌شده)، چیزی برای پرداخت نمانده است
  return !t || t.status === 'paid' ? 'paid' : 'draft'
}

/**
 * اثرِ ریالیِ عملیات روی حسابِ مشتری — در همان لحظه‌ی ثبت (پیش‌نویس) ساخته می‌شود.
 *   افزودن به سرمایه (نقدی) → حساب +   |   برداشت/برداشتِ درآمد (نقدی) → حساب −
 * تبدیل و دریافتِ کالا اثرِ ریالی ندارند.
 */
function draftAccountEffect(db, o) {
  const p = o.params || {}
  let mode = null
  let amount = 0
  let label = ''
  if (o.op === 'add') {
    // سرمایه‌ی پیشین از قبل نزدِ ما بوده؛ پولش داده شده و امروز چیزی روی حساب نمی‌نشیند
    if (p.isLegacy) return null
    const isCash = !p.receivedType || p.receivedType === CASH_OP
    if (!isCash) return null
    amount = Number(p.receivedRial) || Number(p.receivedQuantity) || 0
    mode = 'فروش'
    label = 'سرمایه‌گذاری (ریالی)'
  } else if (o.op === 'withdraw' || (o.op === 'income' && (p.incomeOp || 'deposit') === 'withdraw')) {
    // برداشتِ پیشین: پولش همان وقت داده شده؛ امروز چیزی از حساب کم نمی‌شود
    if (p.isLegacy) return null
    const paidProductId = paidGoodsId(db, p)
    if (paidProductId) return null
    amount = Number(p.paidQuantity) || 0
    mode = 'خرید'
    label = o.op === 'withdraw' ? 'برداشت سرمایه (ریالی)' : 'برداشت درآمد (ریالی)'
  }
  if (!mode || !(amount > 0)) return null
  return acctEffectId(db, o.contactId, o.investmentId, mode, amount, label)
}

/** همگام‌سازیِ عملیات‌ها با وضعیتِ ریزمعامله‌ی حسابشان (مادی‌شدن/برگشت) */
export function syncInvOps(db) {
  for (const o of db.investmentOps || []) {
    const t = o.accountTxId ? (db.transactions || []).find((x) => x.id === o.accountTxId) : null
    const isPaid = !o.accountTxId || !t || t.status === 'paid'
    if (isPaid && !o.reversal) {
      o.reversal = applyInvOp(db, o)
      o.paidAt = nowISO()
    } else if (!isPaid && o.reversal) {
      reverseInvOp(db, o)
      o.reversal = null
      o.paidAt = null
    }
  }
}

export const investmentOps = {
  list(contactId) {
    const db = getDB()
    const all = (getCollection('investmentOps') || []).map((o) => ({ ...o, status: invOpStatus(db, o) }))
    return contactId ? all.filter((o) => o.contactId === contactId) : all
  },
  // ثبت = فقط اثرِ ریالی روی حساب (پیش‌نویس). خودِ سرمایه بعدِ پرداخت ساخته می‌شود.
  add({ contactId, op, investmentId = null, params, invoiceGroup = null, invoiceName = null }) {
    let rec
    mutate((db) => {
      db.investmentOps = db.investmentOps || []
      rec = { id: uid('iop'), contactId, op, investmentId: investmentId || null, invoiceGroup, invoiceName, params, label: describeOp(db, op, params, investmentId), status: 'draft', reversal: null, accountTxId: null, createdAt: nowISO() }
      db.investmentOps.push(rec)
      rec.accountTxId = draftAccountEffect(db, rec)
      if (!rec.accountTxId) syncInvOps(db) // چیزی برای پرداخت ندارد → همان‌جا مادی شود
    })
    return rec
  },
  // ویرایشِ پیش‌نویس: اثراتِ قبلی + ریزمعامله‌ی حساب پاک و از نو ساخته می‌شود
  update(id, { op, investmentId, params }) {
    mutate((db) => {
      const o = (db.investmentOps || []).find((x) => x.id === id)
      if (!o || invOpStatus(db, o) !== 'draft') return
      purgeInvOp(db, o)
      if (op) o.op = op
      if (investmentId !== undefined) o.investmentId = investmentId || null
      if (params) o.params = params
      o.label = describeOp(db, o.op, o.params, o.investmentId)
      o.accountTxId = draftAccountEffect(db, o)
      if (!o.accountTxId) syncInvOps(db)
    })
  },
  remove(id) {
    mutate((db) => {
      const o = (db.investmentOps || []).find((x) => x.id === id)
      if (!o) return
      purgeInvOp(db, o)
      db.investmentOps = (db.investmentOps || []).filter((x) => x.id !== id)
    })
  },
}

/** حذفِ کاملِ اثرات: مادی‌شده‌ها + ریزمعامله‌ی حساب */
function purgeInvOp(db, o) {
  if (o.reversal) {
    reverseInvOp(db, o)
    o.reversal = null
    o.paidAt = null
  }
  if (o.accountTxId) {
    db.transactions = (db.transactions || []).filter((t) => t.id !== o.accountTxId)
    o.accountTxId = null
  }
}

// سرمایه‌گذارها: سرمایه‌های فعال، دسته‌شده بر اساسِ مخاطب.
//
// پیشین و عادی جدا نمی‌شوند — «پیشین» فقط یک نام است. جمع‌ها هم این‌جا زده
// نمی‌شوند: سرمایه‌ها واحدهای متفاوت دارند (گرم، عدد، ریال) و جمعِ ریالی‌شان
// معنایی ندارد، پس صفحه خودش به تفکیکِ محصول جمع می‌زند.
// «درآمد پیشین» در داده‌ی هر سرمایه می‌ماند (برای گزارش‌گیری) ولی نمایش داده نمی‌شود.
export function investorsSummary() {
  const invs = getCollection('investments').filter((i) => i.status === 'active')
  const byContact = new Map()
  for (const inv of invs) {
    const cur = byContact.get(inv.contactId) || { contactId: inv.contactId, items: [] }
    cur.items.push(inv)
    byContact.set(inv.contactId, cur)
  }
  const cs = contacts.list()
  return Array.from(byContact.values())
    .map((s) => ({ ...s, count: s.items.length, contact: cs.find((c) => c.id === s.contactId) }))
    .sort((a, b) => String(a.contact?.name || '').localeCompare(String(b.contact?.name || ''), 'fa'))
}

// ────────────────────────── هزینه‌ها ──────────────────────────
export const expenses = {
  list() {
    return getCollection('expenses')
  },
  add({ type, amount }) {
    const rec = { id: uid('exp'), type, amount: Number(amount) || 0, createdAt: nowISO() }
    mutate((db) => db.expenses.push(rec))
    return rec
  },
  remove(id) {
    mutate((db) => {
      db.expenses = db.expenses.filter((x) => x.id !== id)
    })
  },
}

// ────────────────────────── موجودی ──────────────────────────
export const inventory = {
  compute() {
    return computeInventory(getDB())
  },
  deposits() {
    return getCollection('inventoryDeposits')
  },
  addDeposit({ productId, quantity }) {
    const rec = { id: uid('dep'), productId, quantity: Number(quantity) || 0, createdAt: nowISO() }
    mutate((db) => {
      db.inventoryDeposits = db.inventoryDeposits || []
      db.inventoryDeposits.push(rec)
    })
    return rec
  },
  tomanId() {
    return cashProductId(getCollection('products'))
  },
  depositsThisMonth() {
    return depositsThisMonth(getDB(), jalaliMonthStartISO())
  },
}

// ────────────────────────── کارگاه ──────────────────────────
// چهار مرحله: received → repairing → in_shop → delivered
const WS_ORDER = ['received', 'repairing', 'in_shop', 'delivered']

export const workshop = {
  list() {
    return getCollection('workshop')
  },
  // مرحله‌ی اول: دریافت از مشتری
  add(data) {
    const rec = { id: uid('rep'), ...data, status: 'received', receivedAt: nowISO(), createdAt: nowISO() }
    mutate((db) => {
      db.workshop = db.workshop || []
      db.workshop.push(rec)
    })
    return rec
  },
  // مرحله‌ی دوم: انتخاب نام کارگاه → در حال تعمیر
  assign(id, { workshopNameId }) {
    mutate((db) => {
      const r = db.workshop.find((x) => x.id === id)
      if (!r) return
      const wn = (db.workshopNames || []).find((x) => x.id === workshopNameId)
      Object.assign(r, {
        workshopNameId,
        workshopName: wn?.name || r.workshopName || '',
        status: 'repairing',
        finishedAt: nowISO(),
      })
    })
  },
  // مرحله‌ی سوم: طلای اضافه + اجرت + پرداختی به کارگاه → موجود در مغازه
  toShop(id, payload = {}) {
    mutate((db) => {
      const r = db.workshop.find((x) => x.id === id)
      if (r) Object.assign(r, { ...payload, status: 'in_shop', inShopAt: nowISO() })
    })
  },
  // مرحله‌ی چهارم: باقیِ هزینه از مشتری → تحویل و تسویه
  deliver(id, payload = {}) {
    mutate((db) => {
      const r = db.workshop.find((x) => x.id === id)
      if (r) Object.assign(r, { ...payload, status: 'delivered', deliveredAt: nowISO(), paidAt: nowISO() })
    })
  },
  // بازگشت به مرحله‌ی قبل
  back(id) {
    mutate((db) => {
      const r = db.workshop.find((x) => x.id === id)
      if (!r) return
      const idx = WS_ORDER.indexOf(r.status)
      if (idx > 0) r.status = WS_ORDER[idx - 1]
    })
  },
  remove(id) {
    mutate((db) => {
      const r = db.workshop.find((x) => x.id === id)
      db.workshop = db.workshop.filter((x) => x.id !== id)
      if (r) archiveJob(db, 'workshop', r.customerName, r)
    })
  },
}

// ────────────────────────── نام‌های کارگاه ──────────────────────────
export const workshopNames = {
  list() {
    return getCollection('workshopNames')
  },
  add({ name, phone = '' }) {
    const rec = { id: uid('wn'), name, phone, createdAt: nowISO() }
    mutate((db) => {
      db.workshopNames = db.workshopNames || []
      db.workshopNames.push(rec)
    })
    return rec
  },
  update(id, patch) {
    mutate((db) => {
      const r = (db.workshopNames || []).find((x) => x.id === id)
      if (r) Object.assign(r, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      db.workshopNames = (db.workshopNames || []).filter((x) => x.id !== id)
    })
  },
}

// ── بایگانی حذف‌شده‌های کارگاه/آزمایشگاه ──
function archiveJob(db, kind, title, payload) {
  db.archivedJobs = db.archivedJobs || []
  db.archivedJobs.push({ id: uid('aj'), kind, title: title || '', payload, deletedAt: nowISO() })
}

// ── پرداخت به کارگاه ──
export const workshopPayments = {
  list() {
    return getCollection('workshopPayments')
  },
  add(data) {
    const rec = { id: uid('wp'), ...data, date: data.date || nowISO(), createdAt: nowISO() }
    mutate((db) => {
      db.workshopPayments = db.workshopPayments || []
      db.workshopPayments.push(rec)
    })
    return rec
  },
  remove(id) {
    mutate((db) => {
      db.workshopPayments = (db.workshopPayments || []).filter((x) => x.id !== id)
    })
  },
}

export const archivedJobs = {
  list(kind) {
    const all = getCollection('archivedJobs')
    return kind ? all.filter((x) => x.kind === kind) : all
  },
  remove(id) {
    mutate((db) => {
      db.archivedJobs = (db.archivedJobs || []).filter((x) => x.id !== id)
    })
  },
}

// ────────────────────────── آزمایشگاه ──────────────────────────
// آزمایشگاه‌ها (نام‌ها) و پرداخت‌هایشان — حالت محلی
export const labNames = {
  list: () => getCollection('labNames'),
  add: (data) => { mutate((db) => { db.labNames = db.labNames || []; db.labNames.push({ id: uid('ln'), ...data, createdAt: nowISO() }) }) },
  update: (id, patch) => { mutate((db) => { const x = (db.labNames || []).find((n) => n.id === id); if (x) Object.assign(x, patch) }) },
  remove: (id) => { mutate((db) => { db.labNames = (db.labNames || []).filter((n) => n.id !== id) }) },
}

export const labPayments = {
  list: () => getCollection('labPayments'),
  add: (data) => { mutate((db) => { db.labPayments = db.labPayments || []; db.labPayments.push({ id: uid('lp'), ...data, createdAt: nowISO() }) }) },
  remove: (id) => { mutate((db) => { db.labPayments = (db.labPayments || []).filter((p) => p.id !== id) }) },
}

export const lab = {
  list() {
    return getCollection('lab')
  },
  add(data) {
    // حالت جدید: چند متریال — نام نمایشیِ سکه برای هر متریال پر می‌شود
    let materials = Array.isArray(data.materials) ? data.materials.map((m) => ({
      ...m,
      coinType: m.coinProductId ? products.get(m.coinProductId)?.name || m.coinType || '' : m.coinType || '',
    })) : null
    // نام سکه از روی محصول انتخاب‌شده ذخیره می‌شود (سازگاری با حالت تک‌متریال)
    const coinName = data.coinProductId ? products.get(data.coinProductId)?.name : undefined
    const rec = {
      id: uid('lab'), ...data,
      materials,
      materialType: data.materialType || materials?.[0]?.materialType || null,
      coinType: coinName || data.coinType || '',
      status: 'converting', createdAt: nowISO(),
    }
    mutate((db) => {
      db.lab = db.lab || []
      db.lab.push(rec)
    })
    return rec
  },
  convert(id, { newWeight, newKarat, wage, addedGold }) {
    mutate((db) => {
      const r = db.lab.find((x) => x.id === id)
      if (r) Object.assign(r, { status: 'done', newWeight, newKarat, wage, addedGold, convertedAt: nowISO() })
    })
  },
  remove(id) {
    mutate((db) => {
      const r = db.lab.find((x) => x.id === id)
      db.lab = db.lab.filter((x) => x.id !== id)
      if (r) archiveJob(db, 'lab', r.coinType || r.materialType, r)
    })
  },
}

// ────────────────────────── پرسنل ──────────────────────────
export const users = {
  list() {
    return getCollection('users').map(sanitizeUser)
  },
  add({ name, username, password, role, phone }) {
    const rec = { id: uid('u'), name, username, password, role: role || 'staff', phone: phone || '' }
    mutate((db) => db.users.push(rec))
    return sanitizeUser(rec)
  },
  update(id, patch) {
    mutate((db) => {
      const u = db.users.find((x) => x.id === id)
      if (u) Object.assign(u, patch)
    })
  },
  remove(id) {
    mutate((db) => {
      db.users = db.users.filter((x) => x.id !== id)
    })
  },
}

// ────────────────────────── گزارشات ──────────────────────────
export function getReport() {
  const monthStart = new Date(jalaliMonthStartISO()).getTime()
  const txs = getCollection('transactions').concat(getCollection('archive'))
  const inThisMonth = (iso) => new Date(iso).getTime() >= monthStart

  let salesCount = 0, salesAmount = 0, buysCount = 0, buysAmount = 0
  for (const t of getCollection('transactions')) {
    if (!inThisMonth(t.createdAt)) continue
    // فقط قطعی‌ها: پیش‌نویس (و فاکتورِ برگشته به پیش‌نویس) در گزارش نیست
    if (t.status !== 'paid') continue
    if (t.mode === 'فروش') { salesCount++; salesAmount += Number(t.amount) || 0 }
    if (t.mode === 'خرید') { buysCount++; buysAmount += Number(t.amount) || 0 }
  }

  const invs = investments.activeList()
  const totalCapital = invs.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  const totalIncome = invs.reduce((s, i) => s + (Number(i.income) || 0), 0)
  const investorCount = new Set(invs.map((i) => i.contactId)).size

  const expensesThisMonth = getCollection('expenses')
    .filter((e) => inThisMonth(e.createdAt))
    .reduce((s, e) => s + (Number(e.amount) || 0), 0)

  const allDrafts = getCollection('transactions').filter((t) => t.status === 'draft').length
  const allPaid = getCollection('transactions').filter((t) => t.status === 'paid').length

  const inv = computeInventory(getDB())
  const profit = salesAmount - buysAmount - expensesThisMonth

  return {
    salesCount, salesAmount,
    buysCount, buysAmount,
    investorCount, totalCapital, totalIncome,
    contactsCount: getCollection('contacts').length,
    staffCount: getCollection('users').length,
    paidCount: allPaid,
    draftCount: allDrafts,
    inventory: inv,
    depositsThisMonth: inventory.depositsThisMonth(),
    expensesThisMonth,
    profit,
    monthlySeries: monthlyChart(),
  }
}

// سری ماهانه‌ی ۶ ماه اخیر برای نمودار
function monthlyChart() {
  const txs = getCollection('transactions').concat(getCollection('archive'))
  const exps = getCollection('expenses')
  const buckets = []
  const base = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1)
    const start = d.getTime()
    const end = new Date(base.getFullYear(), base.getMonth() - i + 1, 1).getTime()
    const j = toJalali(d)
    let sales = 0, buys = 0, exp = 0
    for (const t of txs) {
      if (t.status !== 'paid') continue
      const ts = new Date(t.createdAt).getTime()
      if (ts >= start && ts < end) {
        if (t.mode === 'فروش') sales += Number(t.amount) || 0
        if (t.mode === 'خرید') buys += Number(t.amount) || 0
      }
    }
    for (const e of exps) {
      const ts = new Date(e.createdAt).getTime()
      if (ts >= start && ts < end) exp += Number(e.amount) || 0
    }
    buckets.push({ month: j.monthName, فروش: sales, خرید: buys, سود: sales - buys - exp })
  }
  return buckets
}

export { BASE_TYPES }

// بایگانیِ حذف‌شده‌ها از گزارشِ فعالیتِ سرور می‌آید؛ در حالتِ آفلاین خالی است.
export const deletedRecords = {
  list: async () => [],
}
