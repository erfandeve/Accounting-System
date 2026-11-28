// منطق تسویه‌ی «پرداخت تمامی ریزمعاملات» (بخش ۸).
// این توابع روی نسخه‌ی mutable دیتابیس عمل می‌کنند و توسط api صدا زده می‌شوند.

import { uid } from '../lib/format'
import { MODE } from './products'
import { accountTransactions, affectsAccount, outstanding, accountBalance, goodsBalance, signedContribution } from './account'
import { MODE as TX_MODE } from './products'

// تسویه‌ی مبلغ S روی پیش‌نویس‌های یک مخاطب: مانده‌ها را به‌ترتیب صفر می‌کند.
// S بدون علامت است (مقدار قدرمطلق). جهت از علامت حساب گرفته می‌شود.
function applySettlement(db, contactId, scope, absAmount, targetTxId = null, invoiceGroup = null) {
  let drafts = accountTransactions(db.transactions, contactId, scope).filter(affectsAccount)
  // تفکیک: فقط یک ریزمعامله‌ی مشخص تسویه شود (نه همه)
  if (targetTxId != null) drafts = drafts.filter((t) => t.id === targetTxId)
  // یا فقط اقلامِ یک فاکتور (شاملِ اثرِ ریالیِ سرمایه‌گذاری‌های همان فاکتور)
  if (invoiceGroup != null) {
    const opTxIds = new Set(
      (db.investmentOps || []).filter((o) => o.invoiceGroup === invoiceGroup && o.accountTxId).map((o) => o.accountTxId)
    )
    drafts = drafts.filter((t) => t.invoiceGroup === invoiceGroup || opTxIds.has(t.id))
  }
  let remaining = absAmount
  for (const t of drafts) {
    if (remaining <= 1e-6) break
    const out = outstanding(t) // علامت‌دار
    const outAbs = Math.abs(out)
    if (outAbs <= 1e-6) continue
    const take = Math.min(outAbs, remaining)
    const sign = out > 0 ? 1 : -1
    t.settledAmount = (Number(t.settledAmount) || 0) + sign * take
    remaining -= take
    // باقیمانده‌ی کمتر از یک واحدِ گردکردن (۱۰۰۰ ریال) → کاملاً پرداخت‌شده
    if (Math.abs(outstanding(t)) < 1000) {
      t.settledAmount = signedContribution(t) // دقیقاً صفر
      t.status = 'paid'
      t.paidAt = new Date().toISOString()
    }
  }
  return absAmount - remaining // مقدار واقعاً اعمال‌شده
}

// تسویه‌ی حالت «خروجی» یا «ورودی» با روش‌های ساده (کش/کارت/پوز/…)
// روی کل حساب مخاطب اعمال می‌شود.
export function settleDirect(db, { contactId, scope = 'dashboard', method, posDeviceId = null }) {
  const balance = accountBalance(db.transactions, contactId, scope)
  const abs = Math.abs(balance)

  // تراکنش‌های درگیر را پیش از تسویه نگه می‌داریم تا در حالت «پوز» علامت بخورند
  const affected = accountTransactions(db.transactions, contactId, scope)
    .filter(affectsAccount)
    .filter((t) => Math.abs(outstanding(t)) > 1e-6)

  const applied = applySettlement(db, contactId, scope, abs)

  // پول پوز فقط بعد از نیمه‌شبِ همان روز روی موجودی می‌نشیند
  if (method === 'پوز') {
    const settlesAt = new Date()
    settlesAt.setDate(settlesAt.getDate() + 1)
    settlesAt.setHours(0, 0, 0, 0)
    for (const t of affected) {
      t.posDeviceId = posDeviceId
      t.posSettlesAt = settlesAt.toISOString()
    }
  }

  db.settlements = db.settlements || []
  db.settlements.push({
    id: uid('stl'),
    contactId,
    scope,
    direction: balance > 0 ? 'in' : 'out',
    method,
    posDeviceId: method === 'پوز' ? posDeviceId : null,
    amount: applied,
    createdAt: new Date().toISOString(),
  })
  return { applied }
}

// اطلاعات کارت‌ها را از bank استخراج می‌کند (پشتیبانی از آرایه‌ی cards یا تک‌کارت قدیمی)
function bankCards(bank) {
  const cards = Array.isArray(bank?.cards) && bank.cards.length ? bank.cards : null
  if (cards) return cards
  return [{ cardNumber: bank?.cardNumber || '', sheba: bank?.sheba || '', holderName: bank?.holderName || '' }]
}

// یک رکورد بدهیِ جاری می‌سازد (مبلغ مشخص) — استفاده در پرداختنی جاری و ریز پرداخت
function makeCurrentPayment(db, contactId, amount, bank, label, settlementId = null) {
  const contact = (db.contacts || []).find((c) => c.id === contactId)
  const cards = bankCards(bank)
  const record = {
    id: uid('cp'),
    contactId,
    settlementId,
    contactName: contact ? contact.name : '',
    amount,
    remaining: amount,
    direction: 'out',
    productLabel: bank?.productLabel || label || '',
    cardNumber: cards[0].cardNumber || '',
    sheba: cards[0].sheba || '',
    holderName: cards[0].holderName || '',
    cards,
    phone: bank?.phone || (contact ? contact.phone : ''),
    dueDate: bank?.dueDate || null,
    dueTime: bank?.dueTime || null,
    status: 'open',
    createdAt: new Date().toISOString(),
  }
  db.currentPayments = db.currentPayments || []
  db.currentPayments.push(record)
  return record
}

// حالت «خروجی» با روش «پرداختنی جاری»: یک رکورد بدهی به مشتری ساخته می‌شود
// و پیش‌نویس‌های مخاطب تسویه (به پرداخت‌شده) می‌روند.
export function settleOutgoingCurrent(db, { contactId, scope = 'dashboard', bank }) {
  const balance = accountBalance(db.transactions, contactId, scope)
  const abs = Math.abs(balance)
  const record = makeCurrentPayment(db, contactId, abs, bank)
  applySettlement(db, contactId, scope, abs)
  return { record }
}

/**
 * ریز پرداخت: مبلغ کل بین چند روش تقسیم می‌شود. هر خط روی حساب اعمال می‌شود؛
 * خطوط «پرداختنی جاری» یک بدهیِ آینده هم می‌سازند. مستقل از علامت حساب.
 * lines: [{ method, amount, bankAccountId?, bank? }]
 */
export function settleSplit(db, { contactId, scope = 'dashboard', lines = [], date = null, targetTransactionId = null, note = null, invoiceGroup = null }) {
  const balance = accountBalance(db.transactions, contactId, scope)
  const stlId = uid('stl')
  let total = 0
  const recorded = []
  for (const line of lines) {
    const amt = Number(line.amount) || 0
    if (amt <= 0) continue
    const applied = applySettlement(db, contactId, scope, amt, targetTransactionId)
    total += applied
    if (line.method === 'پرداختنی جاری' && applied > 1e-6) {
      makeCurrentPayment(db, contactId, applied, line.bank, null, stlId)
    }
    recorded.push({ method: line.method, amount: applied, bankAccountId: line.bankAccountId || null })
  }
  db.settlements = db.settlements || []
  db.settlements.push({
    id: stlId,
    contactId,
    scope,
    direction: balance >= 0 ? 'in' : 'out',
    method: 'ریز پرداخت',
    invoiceGroup,
    amount: total,
    allocations: recorded,
    // توضیحاتی که موقعِ پرداخت نوشته شده — روی فاکتور دیده می‌شود
    note,
    date: date || new Date().toISOString(),
    createdAt: new Date().toISOString(),
  })
  return { applied: total, lines: recorded }
}

// مشتری به همکار: تسویه‌ی حساب مشتری با پرداخت به حسابِ یک همکار + ثبت در معاملاتِ همکار
export function partnerPayment(db, { customerId, scope = 'dashboard', partnerId, account, amount, invoiceGroup = null }) {
  const amt = Number(amount) || 0
  if (amt <= 0) return { applied: 0 }
  const applied = applySettlement(db, customerId, scope, amt, null, invoiceGroup)
  const customer = (db.contacts || []).find((c) => c.id === customerId)
  const partner = (db.contacts || []).find((c) => c.id === partnerId)
  const at = new Date().toISOString()

  const stlId = uid('stl')
  const partnerTxId = uid('t')

  // کارت/شبای تازه از این به بعد جزوِ حساب‌های همان همکار است
  rememberPartnerAccount(partner, account)

  db.settlements = db.settlements || []
  db.settlements.push({
    id: stlId, contactId: customerId, scope, invoiceGroup, direction: 'in', method: 'مشتری به همکار',
    // شناسه‌ی معامله‌ی همکار می‌ماند تا با برگشتِ فاکتور به پیش‌نویس، همان‌قدر
    // از حسابِ همکار هم برگردد
    amount: applied,
    allocations: [{ method: 'مشتری به همکار', amount: applied, partnerId, partnerName: partner?.name, account, partnerTxId }],
    date: at, createdAt: at,
  })

  // عنوان عمداً نامِ صاحبِ کارت را ندارد: این ردیف در کارتِ خودِ همکار می‌نشیند
  // و باید به نامِ او شناخته شود؛ جزئیاتِ حساب در values می‌ماند.
  db.transactions.push({
    id: partnerTxId, contactId: partnerId, scope: 'market', mode: TX_MODE.PAY,
    productId: null, baseType: 'cash', productName: 'مشتری به همکار',
    paymentKind: 'مشتری به همکار', values: { account, fromCustomer: customer?.name, settlementId: stlId, invoiceGroup },
    amount: 0, quantity: applied, settledAmount: 0, status: 'paid', paidAt: at, createdAt: at,
  })
  return { applied }
}

/** حسابِ تازه‌واردشده را به فهرستِ حساب‌های همکار اضافه می‌کند (بدونِ تکرار). */
function rememberPartnerAccount(partner, account) {
  const key = (a) => `${(a?.accountNumber || '').trim()}|${(a?.sheba || '').trim()}`
  if (!partner || key(account) === '|') return
  const list = partner.partnerAccounts || []
  if (list.some((a) => key(a) === key(account))) return
  partner.partnerAccounts = [...list, account]
}

/**
 * برگرداندنِ سهمی از یک پرداختِ «مشتری به همکار» از معاملاتِ خودِ همکار.
 * پولی که مشتری به حسابِ همکار ریخته بود با برگشتِ فاکتور دیگر پرداخت‌نشده
 * است؛ صفر که شد، آن خط از بازارِ همکار پاک می‌شود.
 */
function shrinkPartnerTransaction(db, allocation, cut) {
  const txId = allocation?.partnerTxId
  if (!txId || cut <= 1e-6) return
  const tx = (db.transactions || []).find((x) => x.id === txId)
  if (!tx) return
  tx.quantity = (Number(tx.quantity) || 0) - cut
  if ((Number(tx.quantity) || 0) <= 1e-6) {
    db.transactions = db.transactions.filter((x) => x.id !== txId)
  }
}

// حذف یک تسویه و برگرداندن کاملِ اثر آن
export function reverseSettlement(db, settlementId) {
  const s = (db.settlements || []).find((x) => x.id === settlementId)
  if (!s) return
  db.currentPayments = db.currentPayments || []
  // بدهی‌های ساخته‌شده از این تسویه (ریز پرداختِ خروجی) پاک شوند
  db.currentPayments = db.currentPayments.filter((c) => c.settlementId !== settlementId)
  // بدهی‌هایی که این تسویه به آن‌ها تخصیص داده بود (ورودی) برگردانده شوند، و
  // خطِ «مشتری به همکار» از معاملاتِ همان همکار برداشته شود
  for (const a of s.allocations || []) {
    shrinkPartnerTransaction(db, a, Number(a.amount) || 0)
    if (!a.paymentId) continue
    const cp = db.currentPayments.find((c) => c.id === a.paymentId)
    if (cp) {
      cp.remaining = (Number(cp.remaining) || 0) + (Number(a.amount) || 0)
      if (cp.remaining > 1e-6) { cp.status = 'open'; cp.settledAt = null }
    }
  }

  let remaining = Number(s.amount) || 0
  const rows = (db.transactions || [])
    .filter((t) => t.contactId === s.contactId && t.scope === (s.scope || 'dashboard') && affectsAccount(t) && Math.abs(Number(t.settledAmount) || 0) > 1e-6)
    .sort((a, b) => (a.id < b.id ? 1 : -1))
  for (const t of rows) {
    if (remaining <= 1e-6) break
    const settled = Math.abs(Number(t.settledAmount) || 0)
    const take = Math.min(settled, remaining)
    const sign = t.settledAmount > 0 ? 1 : -1
    t.settledAmount = (Number(t.settledAmount) || 0) - sign * take
    if (Math.abs(t.settledAmount) < 1000) { t.settledAmount = 0; t.status = 'draft'; t.paidAt = null }
    remaining -= take
  }
  db.settlements = db.settlements.filter((x) => x.id !== settlementId)
}

/**
 * برگرداندنِ فقط «یک ریزمعامله»ی پرداخت‌شده به پیش‌نویس (بدون دست‌زدن به بقیه):
 * فقط سهمِ همین ریزمعامله از تسویه/پرداختنیِ جاری کم می‌شود.
 */
export function reverseTransactionSettlement(db, txId) {
  const t = (db.transactions || []).find((x) => x.id === txId)
  if (!t || t.status !== 'paid') return
  const portion = Math.abs(Number(t.settledAmount) || 0)
  t.settledAmount = 0
  t.status = 'draft'
  t.paidAt = null
  if (portion <= 1e-6) return // بازار یا تسویه‌نشده

  db.currentPayments = db.currentPayments || []
  const scope = t.scope || 'dashboard'
  const settlements = (db.settlements || [])
    .filter((s) => s.contactId === t.contactId && (s.scope || 'dashboard') === scope && (Number(s.amount) || 0) > 0)
    .sort((a, b) => (a.id < b.id ? 1 : -1))

  let remaining = portion
  for (const s of settlements) {
    if (remaining <= 1e-6) break
    const take = Math.min(Number(s.amount) || 0, remaining)

    // پرداختنی‌های جاریِ این تسویه (جدیدترین اول) به‌اندازه‌ی take کم شوند
    let left = take
    const cps = db.currentPayments.filter((c) => c.settlementId === s.id).sort((a, b) => (a.id < b.id ? 1 : -1))
    for (const cp of cps) {
      if (left <= 1e-6) break
      const cut = Math.min(Number(cp.amount) || 0, left)
      cp.amount = (Number(cp.amount) || 0) - cut
      cp.remaining = Math.max(0, (Number(cp.remaining) || 0) - cut)
      left -= cut
    }
    db.currentPayments = db.currentPayments.filter((c) => c.settlementId !== s.id || (Number(c.amount) || 0) > 1e-6)

    // خطوطِ تخصیص از آخر کم شوند
    let leftA = take
    const allocs = [...(s.allocations || [])]
    for (let i = allocs.length - 1; i >= 0 && leftA > 1e-6; i--) {
      const amt = Number(allocs[i].amount) || 0
      if (amt <= 0) continue
      const cut = Math.min(amt, leftA)
      allocs[i] = { ...allocs[i], amount: amt - cut }
      shrinkPartnerTransaction(db, allocs[i], cut)
      leftA -= cut
    }
    s.allocations = allocs.filter((a) => (Number(a.amount) || 0) > 1e-6)
    s.amount = (Number(s.amount) || 0) - take

    if ((Number(s.amount) || 0) <= 1e-6) {
      db.currentPayments = db.currentPayments.filter((c) => c.settlementId !== s.id)
      db.settlements = db.settlements.filter((x) => x.id !== s.id)
    }
    remaining -= take
  }
}

/**
 * حواله: جنس مستقیم از پرداخت‌کننده به دریافت‌کننده می‌رود.
 * از نظر دفترداری = ما از پرداخت‌کننده دریافت کردیم و به دریافت‌کننده پرداخت کردیم،
 * پس همان دو ریزمعامله ثبت می‌شود و حساب دریافت/پرداختِ هر دو به صفر میل می‌کند.
 */
export function settleHawala(db, { productId, quantity, payerContactId, receiverContactId }) {
  if (payerContactId === receiverContactId) throw new Error('پرداخت‌کننده و دریافت‌کننده نمی‌توانند یکی باشند.')
  if (!(quantity > 0)) throw new Error('مقدار حواله باید بزرگ‌تر از صفر باشد.')

  const product = (db.products || []).find((p) => p.id === productId)
  if (!product) throw new Error('محصول حواله انتخاب نشده است.')

  const group = uid('hw')
  const at = new Date().toISOString()

  const leg = (contactId, mode, counterpartyId) => ({
    id: uid('t'),
    contactId,
    scope: 'market',
    mode,
    productId,
    baseType: product.baseType,
    productName: product.name,
    // طرفِ مقابلِ حواله برای نمایشِ «به/از فلان همکار»
    values: { quantity, hawala: true, counterparty: (db.contacts || []).find((c) => c.id === counterpartyId)?.name || null },
    amount: 0,
    quantity,
    settledAmount: 0,
    paymentKind: 'حواله',
    hawalaGroup: group,
    status: 'paid',
    paidAt: at,
    createdAt: at,
  })

  db.transactions.push(leg(payerContactId, TX_MODE.RECEIVE, receiverContactId))
  db.transactions.push(leg(receiverContactId, TX_MODE.PAY, payerContactId))

  return {
    hawalaGroup: group,
    quantity,
    payerBalance: goodsBalance(db.transactions, payerContactId, productId),
    receiverBalance: goodsBalance(db.transactions, receiverContactId, productId),
  }
}

// ویرایش حواله: هر دو طرف (لِنگِ دریافت=پرداخت‌کننده، لِنگِ پرداخت=دریافت‌کننده) با هم تغییر می‌کنند
export function updateHawala(db, { group, productId, quantity, payerContactId, receiverContactId }) {
  if (payerContactId === receiverContactId) throw new Error('پرداخت‌کننده و دریافت‌کننده نمی‌توانند یکی باشند.')
  if (!(quantity > 0)) throw new Error('مقدار حواله باید بزرگ‌تر از صفر باشد.')
  const product = (db.products || []).find((p) => p.id === productId)
  if (!product) throw new Error('محصول حواله انتخاب نشده است.')

  const legs = db.transactions.filter((x) => x.hawalaGroup === group)
  const recvLeg = legs.find((x) => x.mode === TX_MODE.RECEIVE) // پرداخت‌کننده
  const payLeg = legs.find((x) => x.mode === TX_MODE.PAY)      // دریافت‌کننده
  if (!recvLeg || !payLeg) throw new Error('حواله برای ویرایش یافت نشد.')

  const apply = (leg, contactId) => {
    leg.contactId = contactId
    leg.productId = productId
    leg.baseType = product.baseType
    leg.productName = product.name
    leg.values = { quantity, hawala: true }
    leg.quantity = quantity
  }
  apply(recvLeg, payerContactId)
  apply(payLeg, receiverContactId)

  return { hawalaGroup: group, quantity }
}

// حالت «ورودی» با روش «پرداختنی جاری»: مبلغ ورودی به یک یا چند پرداختنی جاری
// تخصیص داده می‌شود. allocations: [{ paymentId, amount }]
export function settleIncomingCurrent(db, { contactId, scope = 'dashboard', allocations }) {
  const balance = accountBalance(db.transactions, contactId, scope)
  if (balance <= 0) return { applied: 0 }

  db.currentPayments = db.currentPayments || []
  const byContact = (db.contacts || []).find((c) => c.id === contactId)?.name || ''
  let totalAllocated = 0

  for (const a of allocations || []) {
    const rec = db.currentPayments.find((p) => p.id === a.paymentId)
    if (!rec || rec.status !== 'open') continue
    const amt = Math.min(Number(a.amount) || 0, rec.remaining, balance - totalAllocated)
    if (amt <= 0) continue
    // ثبتِ جزئیاتِ تخصیص روی بدهی (چه شخصی، تاریخ، مبلغ، عکس فیش)
    rec.payments = Array.isArray(rec.payments) ? rec.payments : []
    rec.payments.push({ kind: 'تخصیص دریافتی', amount: amt, receipt: a.receipt || null, date: new Date().toISOString(), byContactId: contactId, byContact })
    rec.remaining = Math.max(0, rec.remaining - amt)
    if (rec.remaining <= 1e-6) {
      rec.status = 'settled'
      rec.settledAt = new Date().toISOString()
    }
    totalAllocated += amt
  }

  // همان مقدار تخصیص‌یافته، حساب مخاطبِ ورودی را کاهش می‌دهد.
  const applied = applySettlement(db, contactId, scope, totalAllocated)

  db.settlements = db.settlements || []
  db.settlements.push({
    id: uid('stl'),
    contactId,
    scope,
    direction: 'in',
    method: 'پرداختنی جاری',
    amount: applied,
    allocations,
    createdAt: new Date().toISOString(),
  })
  return { applied: totalAllocated }
}
