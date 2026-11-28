// پیاده‌سازی REST لایه‌ی api. خواندن‌ها از کش محلی (که از سرور hydrate شده) و
// نوشتن‌ها به بک‌اند Laravel می‌روند و سپس کش تازه می‌شود.

import * as local from './local'
import { getDB, subscribe, setSession } from '../lib/db'
import { http, hydrateAll, setToken, clearEtagCache, camelizePage } from './client'

export { subscribe }
export const BASE_TYPES = local.BASE_TYPES
export const jalaliMonthStartISO = local.jalaliMonthStartISO
export const getAccountBalance = local.getAccountBalance
export const getGoodsBalance = local.getGoodsBalance
export const getGoodsBreakdown = local.getGoodsBreakdown
export const investorsSummary = local.investorsSummary

function isSuper() {
  return getDB().session?.user?.role === 'super'
}

// تازه‌سازی کش از سرور — فقط مجموعه‌هایی که واقعاً عوض شده‌اند.
// اگر چند نوشتن پشت‌سرِهم انجام شود (مثلاً اقلامِ یک فاکتور)، کلیدهایشان با هم
// جمع می‌شود و همه روی یک تازه‌سازی می‌نشینند.
let pendingRefresh = null   // تازه‌سازیِ در حالِ اجرا
let queuedRefresh = null    // درخواستی که وسطِ آن رسیده
let queuedKeys = null       // کلیدهای جمع‌شده برای تازه‌سازیِ صف‌شده (null = همه)

// حالتِ دسته‌ای: بینِ begin/end هیچ تازه‌سازی‌ای اجرا نمی‌شود و کلیدها جمع می‌شوند،
// بعد یک‌بار همه با هم گرفته می‌شوند. برای فاکتور که چند نوشتن پشت‌سرِهم دارد.
let batchDepth = 0
let batchKeys = null

const unionKeys = (a, b) => {
  if (a === null || b === null) return null   // null یعنی «همه»
  return [...new Set([...a, ...b])]
}

export function beginBatch() {
  batchDepth++
  if (batchDepth === 1) batchKeys = []
}

export async function endBatch() {
  if (batchDepth === 0) return
  batchDepth--
  if (batchDepth > 0) return
  const keys = batchKeys
  batchKeys = null
  return refresh(keys)
}

export async function refresh(keys = null) {
  // در حالتِ دسته‌ای فقط کلیدها جمع می‌شوند
  if (batchDepth > 0) {
    batchKeys = unionKeys(batchKeys, keys)
    return
  }
  // اگر وسطِ یک تازه‌سازی درخواست بیاید، داده‌ی جدید ممکن است دیده نشده باشد؛
  // پس دقیقاً یک تازه‌سازیِ دیگر بعد از آن صف می‌شود (نه بیشتر).
  if (pendingRefresh) {
    queuedKeys = queuedRefresh ? unionKeys(queuedKeys, keys) : keys
    queuedRefresh = queuedRefresh || pendingRefresh.then(() => {
      const k = queuedKeys
      queuedKeys = null
      queuedRefresh = null
      return runRefresh(k)
    })
    return queuedRefresh
  }

  return runRefresh(keys)
}

async function runRefresh(keys) {
  pendingRefresh = (async () => {
    try {
      await hydrateAll(isSuper(), keys)
    } catch (e) {
      console.error('hydrate failed', e)
    } finally {
      pendingRefresh = null
    }
  })()

  return pendingRefresh
}

/*
 | نوشتن، بدونِ اینکه کاربر منتظرِ تازه‌سازی بماند.
 |
 | هر نوشتن دو مرحله داشت: «ثبت روی سرور» و بعد «گرفتنِ دوباره‌ی فهرست‌ها» — و
 | فرم تا پایانِ هر دو قفل می‌ماند. مرحله‌ی دوم ربطی به درستیِ ثبت ندارد؛ فقط
 | برای تازه‌شدنِ صفحه است. حالا به‌محضِ اینکه سرور ثبت را تأیید کرد، کار تمام
 | است و تازه‌سازی در پس‌زمینه انجام می‌شود؛ صفحه خودش با رسیدنِ داده به‌روز
 | می‌شود.
 |
 | عمداً *ثبت* را جلو نمی‌اندازیم: اگر سرور ردش کند (مثلاً قلم همین الان
 | پرداخت شده)، کاربر نباید پیامِ موفقیت دیده باشد. آنچه حذف شد انتظارِ
 | بی‌دلیل است، نه اطمینان از ثبت.
 |
 | هر جا قدمِ بعدی به دادهٔ تازه نیاز دارد، با afterRefresh() صبر می‌کند.
 */
function write(promise, keys = null) {
  return Promise.resolve(promise)
    .then((res) => { refresh(keys); return res })
    .catch((e) => {
      console.error('write failed:', e.message)
      refresh(keys)
    })
}

/** مثلِ write، اما پاسخِ سرور را هم برمی‌گرداند (write فقط refresh می‌کند). */
async function writeReturn(promise, keys = null) {
  const res = await promise
  refresh(keys)
  return res
}

/**
 * مثلِ write، اما خطا را دوباره پرتاب می‌کند تا فرم بتواند پیامِ سرور را نشان دهد
 * (مثلاً «این شماره تکراری است»). فقط جایی به کار می‌رود که فرمْ خطا را می‌گیرد.
 */
function writeStrict(promise, keys = null) {
  return Promise.resolve(promise)
    .then((res) => {
      refresh(keys)
      return res      // رکوردِ ساخته‌شده — مثلاً برای بازکردنِ کارتِ مخاطبِ تازه
    })
    .catch((e) => {
      refresh(keys)
      throw e
    })
}

/**
 * صبر تا نشستنِ تازه‌سازیِ در جریان.
 *
 | جایی لازم است که بی‌درنگ بعد از نوشتن، خودِ داده‌ی تازه خوانده می‌شود
 | (نه اینکه صفحه دوباره رندر شود) — مثلِ «برگشت بزن و همان ردیف را برای
 | ویرایش باز کن».
 */
export async function afterRefresh() {
  // تازه‌سازی ممکن است همین الان شروع شده باشد یا یک قدم بعد؛ دو بار صبر
  // می‌کنیم تا هم خودش و هم صفِ پشتش تمام شود.
  await Promise.resolve()
  for (let i = 0; i < 3 && pendingRefresh; i++) {
    await pendingRefresh
  }
}

/* ── وابستگی‌ها ────────────────────────────────────────────────
   هر نوشتن فقط مجموعه‌هایی را تازه می‌کند که واقعاً می‌توانند عوض شده باشند.
   MONEY هرجا می‌آید که پول یا کالا جابه‌جا شود، چون موجودی و گزارش‌ها را
   سرور از روی همه‌ی جدول‌ها می‌سازد. سخاوتمندانه بسته شده تا چیزی بیات نماند. */
const MONEY = ['inventory', 'serverReport']
// ثبت/ویرایش/حذفِ معامله می‌تواند سرمایه‌گذاری را مادی کند، تسویه و بدهیِ جاری بسازد
// و رکوردِ حذف‌شده را به بایگانی ببرد.
//
// «contacts» هم هست چون ترتیبِ فهرستِ مخاطبین به «آخرین تراکنش»شان بستگی دارد
// (lastActivity را سرور می‌دهد)؛ بدونِ آن، مخاطبی که همین الان برایش معامله ثبت
// شده تا رفرشِ بعدی سرِ جای قبلی‌اش می‌ماند.
const TX_DEPS = [
  'contacts', 'transactions', 'settlements', 'currentPayments',
  'investments', ...MONEY,
]
const INVEST_DEPS = [
  'contacts', 'investments', 'transactions', 'settlements', ...MONEY,
]
const WORKSHOP_DEPS = [
  'workshop', 'workshopNames', 'workshopPayments', 'transactions', 'currentPayments',
  ...MONEY,
]
const LAB_DEPS = [
  'lab', 'labNames', 'labPayments', 'transactions', 'currentPayments',
  ...MONEY,
]

// ── احراز هویت ──
export const auth = {
  async login(username, password) {
    const res = await http.post('/login', { username, password })
    setToken(res.token)
    setSession(res.user)
    await refresh()
    return res.user
  },
  async logout() {
    try {
      await http.post('/logout')
    } catch {
      /* ignore */
    }
    setToken(null)
    setSession(null)
    // کشِ اثرانگشت‌ها مالِ همین کاربر بود
    clearEtagCache()
  },
  current() {
    return getDB().session?.user || null
  },
}

// ── مخاطبین ──
export const contacts = {
  list: local.contacts.list,
  add: (data) => writeStrict(http.post('/contacts', data), ['contacts']),
  update: (id, patch) => writeStrict(http.put(`/contacts/${id}`, patch), ['contacts']),
  remove: (id) => write(http.delete(`/contacts/${id}`), ['contacts', ...TX_DEPS]),
}

// ── سر‌دسته‌های محصول ──
export const productCategories = {
  list: () => getDB().productCategories || [],
  add: (data) => writeStrict(http.post('/product-categories', data), ['productCategories', 'products']),
  update: (id, patch) => writeStrict(http.put(`/product-categories/${id}`, patch), ['productCategories', 'products']),
  remove: (id) => writeStrict(http.delete(`/product-categories/${id}`), ['productCategories', 'products']),
}

// ── محصولات ──
export const products = {
  list: local.products.list,
  get: local.products.get,
  add: (data) => writeStrict(http.post('/products', data), ['products', ...MONEY]),
  update: (id, patch) => writeStrict(http.put(`/products/${id}`, patch), ['products', ...MONEY]),
  remove: (id) => writeStrict(http.delete(`/products/${id}`), ['products', ...MONEY]),
}

// ── حساب‌های بانکی ──
export const bankAccounts = {
  list: local.bankAccounts.list,
  activeList: local.bankAccounts.activeList,
  payableList: local.bankAccounts.payableList.bind(local.bankAccounts),
  get: local.bankAccounts.get,
  add: (data) => write(http.post('/bank-accounts', data), ['bankAccounts', ...MONEY]),
  update: (id, patch) => write(http.put(`/bank-accounts/${id}`, patch), ['bankAccounts', ...MONEY]),
  remove: (id) => write(http.delete(`/bank-accounts/${id}`), ['bankAccounts', ...MONEY]),
  // گردشِ خط‌به‌خط — برای دفترِ صاحبِ حساب (پرسنل/همکار)
  movements: (id) => http.get(`/bank-accounts/${id}/movements`),
  // همان، برای صندوقِ نقد (که حسابِ بانکی نیست و شناسه‌اش «cash» است)
  cashMovements: () => http.get('/cash-box/movements'),
}

// ── دستگاه‌های پوز ──
export const posDevices = {
  list: local.posDevices.list,
  activeList: local.posDevices.activeList,
  get: local.posDevices.get,
  add: (data) => write(http.post('/pos-devices', data), ['posDevices', ...MONEY]),
  update: (id, patch) => write(http.put(`/pos-devices/${id}`, patch), ['posDevices', ...MONEY]),
  remove: (id) => write(http.delete(`/pos-devices/${id}`), ['posDevices', ...MONEY]),
  movements: (id) => http.get(`/pos-devices/${id}/movements`),
}


// ── ریزمعاملات ──
export const transactions = {
  list: local.transactions.list,
  add: ({ contactId, scope = 'dashboard', mode, productId, values, date, bankAccountId, posDeviceId, paymentKind, settleAmount, bank, allocations, invoiceGroup, invoiceName, invoiceNote }) =>
    write(http.post('/transactions', {
      contactId, scope, mode, productId, values,
      invoiceGroup: invoiceGroup || null,
      invoiceName: invoiceName || null,
      invoiceNote: invoiceNote || null,
      date: date || null,
      bankAccountId: bankAccountId || null,
      posDeviceId: posDeviceId || null,
      paymentKind: paymentKind || null,
      settleAmount: settleAmount || null,
      bank: bank || null,
      allocations: allocations || null,
    }), TX_DEPS),
  /*
   | مثلِ add، ولی خودِ ریزمعامله‌ی ساخته‌شده را برمی‌گرداند و خطا را هم پرتاب
   | می‌کند. برای «معامله‌ی قدیمی» لازم است: اول ساخته می‌شود، بعد با همان
   | شناسه و مبلغ، بی‌درنگ تسویه می‌شود.
   */
  addReturn: ({ contactId, scope = 'dashboard', mode, productId, values, date, paymentKind, settleAmount }) =>
    writeStrict(http.post('/transactions', {
      contactId, scope, mode, productId, values, date: date || null,
      paymentKind: paymentKind || null,
      settleAmount: settleAmount || null,
    }), TX_DEPS),
  // ویرایش خطا را پرتاب می‌کند تا فرم نشانش بدهد؛ ویرایشی که بی‌صدا ذخیره نشود
  // (مثلاً چون همان لحظه کسی پرداختش کرده) بدترین حالت است.
  update: (id, { mode, productId, values }) =>
    writeStrict(http.put(`/transactions/${id}`, { mode, productId, values }), TX_DEPS),
  finalize: ({ contactId, scope = 'dashboard', finalAmount, invoiceGroup = null }) =>
    write(http.post('/transactions/finalize', { contactId, scope, finalAmount, invoiceGroup }), TX_DEPS),
  // برداشتنِ «قیمت نهایی» از یک فاکتور (خطِ تخفیفش پاک می‌شود)
  clearFinalPrice: ({ contactId, scope = 'dashboard', invoiceGroup }) =>
    write(http.post('/transactions/finalize', { contactId, scope, finalAmount: null, invoiceGroup }), TX_DEPS),
  // توضیحاتِ فاکتور — روی همه‌ی اقلامِ همان فاکتور می‌نشیند
  setInvoiceNote: ({ invoiceGroup, note }) =>
    write(http.post('/transactions/invoice-note', { invoiceGroup, note: note || null }), TX_DEPS),

  // تاریخِ فاکتور روی همه‌ی اقلامش می‌نشیند (تاریخ دیگر قلم‌به‌قلم پرسیده نمی‌شود)
  setInvoiceDate: ({ invoiceGroup, date }) =>
    write(http.post('/transactions/invoice-date', { invoiceGroup, date: date || null }), TX_DEPS),
  toDraft: (id) => writeStrict(http.post(`/transactions/${id}/to-draft`), TX_DEPS),
  toPaid: (id) => write(http.post(`/transactions/${id}/to-paid`), TX_DEPS),
  // اگر جمعِ فاکتور صفر باشد، همه‌ی اقلامش مستقیم پرداخت‌شده می‌شوند
  // پاسخ شاملِ remaining است: چه‌قدر از فاکتور هنوز پول می‌خواهد
  settleZeroInvoice: ({ contactId, invoiceGroup = null, transactionIds = null }) =>
    writeReturn(http.post('/transactions/settle-zero-invoice', { contactId, invoiceGroup, transactionIds }), TX_DEPS),
  remove: (id) => write(http.delete(`/transactions/${id}`), TX_DEPS),
}

export const archive = {
  list: local.archive.list,
  // فقط همان صفحه از سرور خوانده می‌شود، نه کلِ بایگانی
  page: ({ page = 1, perPage = 25 } = {}) =>
    http.get(`/archive?page=${page}&per_page=${perPage}`).then(camelizePage),
  remove: (id) => write(http.delete(`/archive/${id}`)),
}

// ── تسویه ──
export const settlement = {
  direct: ({ contactId, scope = 'dashboard', method, posDeviceId }) => {
    const bal = local.getAccountBalance(contactId, scope)
    return write(http.post('/settlements', {
      contactId, scope, direction: bal > 0 ? 'in' : 'out', method,
      posDeviceId: posDeviceId || null,
    }), TX_DEPS)
  },
  outgoingCurrent: ({ contactId, scope = 'dashboard', bank }) =>
    write(http.post('/settlements', { contactId, scope, direction: 'out', method: 'پرداختنی جاری', bank }), TX_DEPS),
  /*
   | خطوطِ تسویه با writeStrict می‌روند نه write: خطای سرور باید به فرم برسد.
   | با write، پیامِ «این فاکتور مانده دارد» فقط در کنسول می‌نشست و کاربر
   | می‌دید که «پول کم شد ولی فاکتور پرداخت نشد».
   */
  // ریز پرداخت — تقسیم مبلغ بین چند روش
  split: ({ contactId, scope = 'dashboard', lines, date = null, targetTransactionId = null, note = null }) =>
    writeStrict(http.post('/settlements/split', { contactId, scope, lines, date, targetTransactionId, note }), TX_DEPS),
  // پرداختِ کلِ یک فاکتور (اقلامِ خنثی‌شونده هم بسته می‌شوند)
  invoice: ({ contactId, scope = 'dashboard', invoiceGroup, lines, date = null, note = null }) =>
    writeStrict(http.post('/settlements/invoice', { contactId, scope, invoiceGroup, lines, date, note }), TX_DEPS),
  incomingCurrent: ({ contactId, scope = 'dashboard', allocations }) =>
    writeStrict(http.post('/settlements', { contactId, scope, direction: 'in', method: 'پرداختنی جاری', allocations }), TX_DEPS),
  // مشتری به همکار — تسویه‌ی حساب مشتری با پرداخت به حسابِ یک همکار
  partnerPayment: ({ customerId, scope = 'dashboard', partnerId, account, amount, invoiceGroup = null }) =>
    writeStrict(http.post('/settlements/partner-payment', { customerId, scope, partnerId, account, amount, invoiceGroup }), TX_DEPS),
  // حواله بین دو بازاری — خطای اعتبارسنجی را به بالا پاس می‌دهد
  hawala: async ({ productId, quantity, payerContactId, receiverContactId }) => {
    const res = await http.post('/settlements/hawala', {
      productId, quantity, payerContactId, receiverContactId,
    })
    await refresh(TX_DEPS)
    return res
  },
  // ویرایش حواله — هر دو طرف با هم به‌روزرسانی می‌شوند
  hawalaUpdate: async (group, { productId, quantity, payerContactId, receiverContactId }) => {
    const res = await http.put(`/settlements/hawala/${group}`, {
      productId, quantity, payerContactId, receiverContactId,
    })
    await refresh(TX_DEPS)
    return res
  },
}

export const currentPayments = {
  list: local.currentPayments.list,
  openList: local.currentPayments.openList,
  pay: (id, { accountId = null, amount, receipt = null } = {}) =>
    write(http.post(`/current-payments/${id}/pay`, { accountId, amount, receipt }), ['currentPayments', ...MONEY]),
  // مشتری‌هایی که حسابشان مثبت و تسویه‌نشده است
  payableCustomers: () => http.get('/current-payments/payable-customers'),
  payFromCustomer: (id, { customerId, amount, receipt = null }) =>
    writeStrict(http.post(`/current-payments/${id}/pay-from-customer`, { customerId, amount, receipt }), ['currentPayments', ...TX_DEPS]),
  remove: (id) => write(http.delete(`/current-payments/${id}`), ['currentPayments', ...MONEY]),
  addReceipt: (id, receipt) => write(http.post(`/current-payments/${id}/receipt`, { receipt }), ['currentPayments']),
  entryReceipt: (id, index, receipt) => write(http.post(`/current-payments/${id}/entry-receipt`, { index, receipt }), ['currentPayments']),
}

export const settlements = {
  list: local.settlements.list,
  forContact: local.settlements.forContact,
  remove: (id) => write(http.delete(`/settlements/${id}`), TX_DEPS),
}

// ── سرمایه‌گذاری ──
export const investments = {
  list: local.investments.list,
  activeList: local.investments.activeList,
  legacyList: local.investments.legacyList,
  monthlyIncome: local.investments.monthlyIncome,
  add: (data) => write(http.post('/investments', data), INVEST_DEPS),
  addAmount: (id, payload) => write(http.post(`/investments/${id}/add-amount`, payload), INVEST_DEPS),
  convert: (id, payload) => write(http.post(`/investments/${id}/convert`, payload), INVEST_DEPS),
  withdraw: (id, payload) => write(http.post(`/investments/${id}/withdraw`, payload), INVEST_DEPS),
  setIncome: (id, payload) => write(http.post(`/investments/${id}/set-income`, payload), INVEST_DEPS),
  update: (id, patch) => write(http.put(`/investments/${id}`, patch), INVEST_DEPS),
  remove: (id) => write(http.delete(`/investments/${id}`), INVEST_DEPS),
  tick: () => {}, // در حالت REST، انباشت سود توسط کران‌جاب سرور انجام می‌شود
}

export const investmentLogs = {
  list: local.investmentLogs.list,
  /*
   | این فهرست در کشِ محلی نمی‌نشیند: بزرگ‌ترین جدولِ در حالِ رشد است و هیچ
   | محاسبه‌ای به آن بسته نیست — فقط دو جا نشان داده می‌شود (بایگانی و کارتِ
   | مخاطب) و هر کدام همان چیزی را که لازم دارند مستقیم می‌گیرند.
   */
  page: ({ page = 1, perPage = 25, contactId = null, excludeType = null } = {}) => {
    const q = new URLSearchParams({ page: String(page), per_page: String(perPage) })
    if (contactId) q.set('contact_id', String(contactId))
    if (excludeType) q.set('exclude_type', excludeType)
    return http.get(`/investment-logs?${q}`).then(camelizePage)
  },
  // همه‌ی ریزهای یک مخاطب (کارتِ مخاطب) — بی‌صفحه‌بندی، ولی فقط همان مخاطب
  forContact: (contactId) => http.get(`/investment-logs?contact_id=${contactId}`).then((r) => camelizePage(r).rows),
  remove: (id) => write(http.delete(`/investment-logs/${id}`)),
}

// ── عملیاتِ سرمایه‌گذاری با جریانِ پیش‌نویس/پرداخت ──
export const investmentOps = {
  // وضعیت را سرور می‌دهد (بر اساسِ تسویه‌ی ریزمعامله‌ی حساب)
  list: (contactId) => {
    const all = getDB().investmentOps || []
    return contactId ? all.filter((o) => o.contactId === contactId) : all
  },
  // عملیاتِ همین مخاطب، مستقیم از سرور (کارتِ مخاطب) — کلِ جدول لازم نیست
  forContact: (contactId) => http.get(`/investment-ops?contact_id=${contactId}`).then((r) => camelizePage(r).rows),
  add: (data) => write(http.post('/investment-ops', data), INVEST_DEPS),
  update: (id, patch) => writeStrict(http.put(`/investment-ops/${id}`, patch), INVEST_DEPS),
  // عملیاتی که ریزمعامله‌ی حساب ندارد (سرمایه‌ی پیشین یا اثرِ ریالیِ صفر) چرخه‌ی
  // پیش‌نویس/پرداختش را خودش نگه می‌دارد؛ این دو مسیر همان را جابه‌جا می‌کنند.
  // writeStrict نه write: پیامِ سرور («اول این‌ها را برگردانید») باید به کاربر
  // برسد. با write فقط در کنسول می‌نشست و کاربر می‌دید دکمه هیچ کاری نکرد.
  toDraft: (id) => writeStrict(http.post(`/investment-ops/${id}/to-draft`), INVEST_DEPS),
  pay: (id) => writeStrict(http.post(`/investment-ops/${id}/pay`), INVEST_DEPS),
  remove: (id) => writeStrict(http.delete(`/investment-ops/${id}`), INVEST_DEPS),
}

// ── بایگانیِ حذف‌شده‌ها — فقط خواندنی، از عکسِ لحظه‌ی حذف در گزارشِ فعالیت ──
export const deletedRecords = {
  list: (type) => http.get(`/deleted-records?type=${encodeURIComponent(type)}`),
}

// ── هزینه‌ها ──
export const expenses = {
  list: local.expenses.list,
  add: (data) => write(http.post('/expenses', data), ['expenses', ...MONEY]),
  remove: (id) => write(http.delete(`/expenses/${id}`), ['expenses', ...MONEY]),
}

// ── موجودی (محاسبه‌شده‌ی سرور) ──
export const inventory = {
  compute: () => getDB().serverInventory || {},
  deposits: () => [],
  addDeposit: (data) => write(http.post('/inventory/deposits', data), MONEY),
  tomanId: () => getDB().serverInventoryMeta?.cashProductId ?? null,
  depositsThisMonth: () => getDB().serverInventoryMeta?.depositsThisMonth ?? 0,
}

// ── کارگاه ──
export const workshop = {
  list: local.workshop.list,
  add: (data) => write(http.post('/workshop', data), WORKSHOP_DEPS),
  assign: (id, payload) => write(http.post(`/workshop/${id}/assign`, payload), WORKSHOP_DEPS),
  toShop: (id, payload = {}) => write(http.post(`/workshop/${id}/to-shop`, payload), WORKSHOP_DEPS),
  deliver: (id, payload = {}) => write(http.post(`/workshop/${id}/deliver`, payload), WORKSHOP_DEPS),
  back: (id) => write(http.post(`/workshop/${id}/back`), WORKSHOP_DEPS),
  remove: (id) => write(http.delete(`/workshop/${id}`), WORKSHOP_DEPS),
}

// ── نام‌های کارگاه ──
export const workshopNames = {
  list: local.workshopNames.list,
  add: (data) => write(http.post('/workshop-names', data), ['workshopNames']),
  update: (id, patch) => write(http.put(`/workshop-names/${id}`, patch), ['workshopNames', 'workshop']),
  remove: (id) => write(http.delete(`/workshop-names/${id}`), WORKSHOP_DEPS),
}

// ── پرداخت به کارگاه ──
export const workshopPayments = {
  list: local.workshopPayments.list,
  add: (data) => write(http.post('/workshop-payments', data), WORKSHOP_DEPS),
  remove: (id) => write(http.delete(`/workshop-payments/${id}`), WORKSHOP_DEPS),
}

// ── بایگانی حذف‌شده‌های کارگاه/آزمایشگاه ──
export const archivedJobs = {
  list: local.archivedJobs.list,
  page: ({ page = 1, perPage = 25, kind = null } = {}) => {
    const q = new URLSearchParams({ page: String(page), per_page: String(perPage) })
    if (kind && kind !== 'all') q.set('kind', kind)
    return http.get(`/archived-jobs?${q}`).then(camelizePage)
  },
  remove: (id) => write(http.delete(`/archived-jobs/${id}`)),
}

// ── آزمایشگاه‌ها (نام‌ها) و پرداخت به آزمایشگاه ──
export const labNames = {
  list: () => getDB().labNames || [],
  add: (data) => write(http.post('/lab-names', data), ['labNames']),
  update: (id, patch) => write(http.put(`/lab-names/${id}`, patch), ['labNames', 'lab']),
  remove: (id) => write(http.delete(`/lab-names/${id}`), LAB_DEPS),
}

export const labPayments = {
  list: () => getDB().labPayments || [],
  add: (data) => write(http.post('/lab-payments', data), LAB_DEPS),
  remove: (id) => write(http.delete(`/lab-payments/${id}`), LAB_DEPS),
}

// ── آزمایشگاه ──
export const lab = {
  list: local.lab.list,
  add: (data) => write(http.post('/lab', data), LAB_DEPS),
  convert: (id, payload) => write(http.post(`/lab/${id}/convert`, payload), LAB_DEPS),
  remove: (id) => write(http.delete(`/lab/${id}`), LAB_DEPS),
}

// ── پرسنل ──
export const users = {
  list: local.users.list,
  // نامِ کاربریِ تکراری باید به فرم برگردد، نه اینکه بی‌صدا رد شود
  add: (data) => writeStrict(http.post('/users', data), ['users']),
  update: (id, patch) => writeStrict(http.put(`/users/${id}`, patch), ['users']),
  remove: (id) => write(http.delete(`/users/${id}`), ['users']),
}

// ── گزارشِ فعالیت‌ها (Audit Log) ──
// صفحه‌بندی‌شده و جدا از کشِ اصلی — با هر نوشتن گرفته نمی‌شود.
export const auditLogs = {
  list: (params = {}) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v != null)
    ).toString()
    return http.get(`/audit-logs${q ? `?${q}` : ''}`)
  },
  filters: () => http.get('/audit-logs/filters'),
}

// ── دستیار ──
// گفت‌وگو جایی ذخیره نمی‌شود؛ هر بار کلِ تاریخچه می‌رود و جواب برمی‌گردد.
// کلیدِ OpenAI فقط روی سرور است و هیچ‌وقت به مرورگر نمی‌آید.
export const assistant = {
  status: () => http.get('/assistant/status'),
  chat: (messages) => http.post('/assistant/chat', { messages }),
}

// ── گزارشات (محاسبه‌ی سرور) ──
// گزارشِ بازه‌ی دلخواه — هر بار از سرور خوانده می‌شود، چون به تاریخ‌ها بستگی دارد
export const reports = {
  range: ({ from = null, to = null } = {}) => {
    const q = new URLSearchParams(Object.entries({ from, to }).filter(([, v]) => v)).toString()
    return http.get(`/reports/range${q ? `?${q}` : ''}`)
  },
  // ریزِ یک روشِ پرداخت: «با کش چه چیزهایی جابه‌جا شده؟»
  byMethod: (method) => http.get(`/reports/by-method?method=${encodeURIComponent(method)}`),
}

export function getReport() {
  return (
    getDB().serverReport || {
      salesCount: 0, salesAmount: 0, buysCount: 0, buysAmount: 0,
      investorCount: 0, totalCapital: 0, totalIncome: 0,
      contactsCount: 0, staffCount: 0, paidCount: 0, draftCount: 0,
      inventory: {}, cashProductId: null, depositsThisMonth: 0,
      expensesThisMonth: 0, profit: 0, monthlySeries: [],
    }
  )
}

// برای سازگاری با local (بدون کاربرد در REST)
export const resetDB = () => {}
export const wipeDB = () => {
  setToken(null)
  setSession(null)
  clearEtagCache()
}
