// محاسبه‌ی «حساب» مخاطب از روی ریزمعاملات خرید/فروشِ تسویه‌نشده (بخش ۷).
//   خرید (ما می‌خریم) → پول از ما می‌رود → حساب منفی (−amount، قرمز)
//   فروش (ما می‌فروشیم) → پول به ما می‌رسد → حساب مثبت (+amount، سبز)
//   دریافت/پرداخت روی حساب اثری ندارند (حساب دریافت/پرداخت جداست).

import { MODE, BASE_TYPES, isGoldBaseType } from './products'
import { products as productsApi } from '../api'

/**
 * همه‌ی طلاها یک کاسه‌اند: «آبشده». نو، مستعمل، شکسته، پارسیان، شمش و تعمیرات
 * هرکدام جدا ثبت می‌شوند ولی حساب و موجودی‌شان روی آبشده می‌نشیند — مثبت یا منفی.
 * (همان قاعده‌ی سرور؛ مقدارها بدونِ تبدیلِ عیار جمع می‌شوند.)
 */
export function goldSink(baseType) {
  if (!isGoldBaseType(baseType)) return null
  return productsApi.list().find((p) => p.baseType === 'melted_gold') || null
}

// سهم علامت‌دار یک تراکنش در حساب
//   خرید → − ، فروش → +
//   ریالی: دریافت پول → + (به ما می‌رسد) ، پرداخت پول → − (از ما می‌رود)
export function signedContribution(t) {
  const amt = Number(t.amount) || 0
  if (t.mode === MODE.BUY) return -amt
  if (t.mode === MODE.SELL) return +amt
  if (BASE_TYPES[t.baseType]?.isCash) {
    const q = Number(t.quantity) || 0
    if (t.mode === MODE.RECEIVE) return +q
    if (t.mode === MODE.PAY) return -q
  }
  return 0
}

// مانده‌ی تسویه‌نشده‌ی یک تراکنش (با در نظر گرفتن تسویه‌ی جزئی)
export function outstanding(t) {
  const contrib = signedContribution(t)
  const settled = Number(t.settledAmount) || 0 // هم‌علامت با contrib
  return contrib - settled
}

// آیا این تراکنش روی حساب اثر می‌گذارد؟ (خرید/فروش یا دریافت/پرداختِ ریالی)
export function affectsAccount(t) {
  if (t.mode === MODE.BUY || t.mode === MODE.SELL) return true
  if (BASE_TYPES[t.baseType]?.isCash && (t.mode === MODE.RECEIVE || t.mode === MODE.PAY)) return true
  return false
}

// ریزمعاملات پیش‌نویس یک مخاطب در یک اسکوپ (dashboard/market)
export function contactDrafts(transactions, contactId, scope = 'dashboard') {
  return transactions.filter(
    (t) => t.contactId === contactId && t.scope === scope && t.status === 'draft'
  )
}

export function contactPaid(transactions, contactId, scope = 'dashboard') {
  return transactions.filter(
    (t) => t.contactId === contactId && t.scope === scope && t.status === 'paid'
  )
}

// ریزمعاملات مؤثر بر حساب یک مخاطب.
//   داشبورد: فقط پیش‌نویس‌ها (تسویه‌نشده)
//   بازار:   فقط معامله‌های قطعی؛ پیش‌نویسِ بازار هنوز اتفاق نیفتاده و روی حساب اثری
//            ندارد (مانده تا زمان تسویه/حواله باز می‌ماند و با settledAmount کم می‌شود)
export function accountTransactions(transactions, contactId, scope = 'dashboard') {
  const mine = transactions.filter((t) => t.contactId === contactId && t.scope === scope)
  return mine.filter((t) => (scope === 'market' ? t.status === 'paid' : t.status === 'draft'))
}

// مانده‌ی حساب مخاطب
export function accountBalance(transactions, contactId, scope = 'dashboard') {
  return accountTransactions(transactions, contactId, scope)
    .filter(affectsAccount)
    .reduce((s, t) => s + outstanding(t), 0)
}

/**
 * تفکیک حساب بازار بر اساس دسته‌ی محصول — مشخص می‌کند چقدر از مانده بابت طلا،
 * چقدر نقد، چقدر ارز و… است. (بخش بازار)
 * خروجی: [{ category, label, amount, quantity }]
 */
export function accountBreakdown(transactions, productsList, contactId, scope = 'market') {
  const byId = new Map(productsList.map((p) => [p.id, p]))
  const buckets = new Map()

  for (const t of accountTransactions(transactions, contactId, scope)) {
    const cat = byId.get(t.productId)?.category || 'other'
    const cur = buckets.get(cat) || { category: cat, amount: 0, quantity: 0 }
    if (!affectsAccount(t)) continue // دریافت/پرداخت حساب جداگانه دارد
    cur.amount += outstanding(t)
    const q = Number(t.quantity) || 0
    cur.quantity += t.mode === MODE.BUY ? q : -q
    buckets.set(cat, cur)
  }

  return Array.from(buckets.values()).filter((b) => Math.abs(b.amount) > 1e-6 || Math.abs(b.quantity) > 1e-6)
}

// جهت تسویه بر اساس علامت حساب
export function settleDirection(balance) {
  if (balance > 0) return 'in' // ورودی: پول از مشتری به ما
  if (balance < 0) return 'out' // خروجی: ما به مشتری پرداخت می‌کنیم
  return 'zero'
}

/* ── حساب دریافت و پرداخت (جنسی) ─────────────────────────────
   بازاری‌ها دو حساب دارند:
     ۱) حساب خرید و فروش  → ریالی، از خرید/فروش (accountBalance)
     ۲) حساب دریافت و پرداخت → جنسی، از دریافت/پرداخت و حواله
   علامت حساب دوم: دریافت = + (جنس به ما رسیده، پس بدهکاریم)
                   پرداخت = − (جنس از ما رفته، پس طلبکاریم)
   ─────────────────────────────────────────────────────────── */
export function isGoodsMove(t) {
  return t.mode === MODE.RECEIVE || t.mode === MODE.PAY
}

export function signedQuantity(t) {
  const q = Number(t.quantity) || 0
  if (t.mode === MODE.RECEIVE) return q
  if (t.mode === MODE.PAY) return -q
  return 0
}

// ریزمعاملات دریافت/پرداخت جنسیِ یک بازاری (محصولِ «ریالی» جزو جنس نیست؛ صندوق است)
export function goodsTransactions(transactions, contactId) {
  return transactions.filter(
    (t) =>
      t.contactId === contactId &&
      t.scope === 'market' &&
      t.status === 'paid' &&   // پیش‌نویسِ بازار هنوز اتفاق نیفتاده
      isGoodsMove(t) &&
      !BASE_TYPES[t.baseType]?.isCash
  )
}

// مانده‌ی کل حساب دریافت/پرداخت (اختیاری: فقط یک محصول)
export function goodsBalance(transactions, contactId, productId = null) {
  return goodsTransactions(transactions, contactId)
    .filter((t) => productId === null || t.productId === productId)
    .reduce((s, t) => s + signedQuantity(t), 0)
}

/* ── علامتِ دفترِ بازار ─────────────────────────────────────────
   یک قاعده برای همه‌ی عددهای بازار:  + یعنی «ما به این همکار بدهکاریم».

     دریافت  → کالا +   (جنسش را گرفته‌ایم و باید پس بدهیم)
     پرداخت  → کالا −   (جنسش را داده‌ایم)
     خرید    → کالا −   و ریالی +   (جنس مالِ ما شد، پولش را بدهکاریم)
     فروش    → کالا +   و ریالی −   (جنس را دادیم، پولش را طلبکاریم)

   مثالِ کارِ روزمره: ۸ گرم «دریافت» می‌کنیم (+۸ بدهکارِ جنس)، بعد همان را
   «خرید» می‌کنیم (−۸ → جنس صفر می‌شود) و به‌جایش ریالی‌اش را بدهکار می‌شویم.
   ─────────────────────────────────────────────────────────── */
export function marketSignedQuantity(t) {
  const q = Number(t.quantity) || 0
  if (t.mode === MODE.SELL || t.mode === MODE.RECEIVE) return q
  if (t.mode === MODE.BUY || t.mode === MODE.PAY) return -q
  return 0
}

/**
 * سهمِ یک معامله در «بدهکاریِ ما به این همکار» (دفترِ بازار).
 *
 * حسابِ داخلیِ سامانه (signedContribution) خرید را − و فروش را + می‌گیرد —
 * آن قاعده‌ی حسابِ مشتریِ داشبورد است. دفترِ بازار برعکسش را نشان می‌دهد:
 * خریدی که کرده‌ایم یعنی پولش را بدهکاریم. دریافت و پرداختِ ریالی در هر دو
 * یکی است (پول گرفتن = بدهکارتر شدن).
 */
export function marketOwed(t) {
  if (t.mode === MODE.BUY || t.mode === MODE.SELL) return -outstanding(t)
  return outstanding(t)
}

/** مانده‌ی ریالیِ دفترِ بازار — مثبت یعنی ما به او بدهکاریم */
export function marketOwedBalance(transactions, contactId) {
  return accountTransactions(transactions, contactId, 'market')
    .filter(affectsAccount)
    .reduce((s, t) => s + marketOwed(t), 0)
}

// تفکیک هر محصولِ جنسیِ یک بازاری (ریالی/صندوق کنار گذاشته می‌شود)
export function marketBreakdown(transactions, contactId) {
  const buckets = new Map()
  for (const t of transactions) {
    if (t.contactId !== contactId || t.scope !== 'market') continue
    if (t.status !== 'paid') continue            // پیش‌نویسِ بازار هنوز اتفاق نیفتاده
    if (BASE_TYPES[t.baseType]?.isCash) continue // ریالی صندوق است، نه جنس
    const sink = goldSink(t.baseType)
    const id = sink ? sink.id : t.productId
    const cur = buckets.get(id) || { productId: id, productName: sink ? sink.name : t.productName, quantity: 0 }
    cur.quantity += marketSignedQuantity(t)
    buckets.set(id, cur)
  }
  return Array.from(buckets.values()).filter((b) => Math.abs(b.quantity) > 1e-6)
}

// تفکیک حساب دریافت/پرداخت به‌ازای هر محصول
export function goodsBreakdown(transactions, contactId) {
  const buckets = new Map()
  for (const t of goodsTransactions(transactions, contactId)) {
    const sink = goldSink(t.baseType)
    const id = sink ? sink.id : t.productId
    const cur = buckets.get(id) || { productId: id, productName: sink ? sink.name : t.productName, balance: 0 }
    cur.balance += signedQuantity(t)
    buckets.set(id, cur)
  }
  return Array.from(buckets.values()).filter((b) => Math.abs(b.balance) > 1e-6)
}

/**
 * آخرین «قیمتِ واحد» ثبت‌شده برای یک محصول — از روی آخرین خرید/فروشی که
 * هم مبلغ داشته هم مقدار. برای پیشنهادِ ارزشِ ریالیِ روزِ یک سرمایه به کار می‌رود.
 * برنمی‌گرداند اگر معامله‌ای با قیمت پیدا نشود.
 */
export function lastUnitPrice(transactions, productId) {
  if (!productId) return null
  const rows = transactions
    .filter(
      (t) =>
        String(t.productId) === String(productId) &&
        (t.mode === MODE.BUY || t.mode === MODE.SELL) &&
        (Number(t.amount) || 0) > 0 &&
        (Number(t.quantity) || 0) > 0
    )
    .sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0))
  if (!rows.length) return null
  const t = rows[0]
  return {
    unitPrice: (Number(t.amount) || 0) / (Number(t.quantity) || 1),
    date: t.date || t.createdAt,
  }
}
