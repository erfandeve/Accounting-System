import { BASE_TYPES } from './products'

// منطق سود سرمایه‌گذاری (بخش ۹).
//   سود ماهانه = مقدار سرمایه × درصد سود ماهانه
//   انباشت روزانه = سود ماهانه ÷ تعداد روز آن ماه، هر روز به «درآمد» اضافه می‌شود
//   اگر تعداد ماه < ۱۲ باشد، هیچ سودی تعلق نمی‌گیرد.
//   درآمد می‌تواند با «برداشت درآمد» منفی شود و به‌مرور با انباشت به صفر برگردد.

// حالتِ تست: اگر VITE_INVEST_ACCRUAL_TEST_MINUTES > 0 باشد، به‌جای انباشتِ ماهانه،
// هر چند دقیقه یک «سود ماهانه‌ی کامل» اضافه می‌شود تا سریع دیده شود سود می‌دهد یا نه.
const TEST_MINUTES = Number(import.meta.env.VITE_INVEST_ACCRUAL_TEST_MINUTES) || 0

// پایان دوره — فقط «سلف» مدت‌دار است. سرمایه‌گذاری معمولی سقف زمانی ندارد.
export function periodEnd(inv) {
  const months = Number(inv.months) || 0
  if (!inv.isForward || months <= 0) return new Date(8640000000000000)
  const d = new Date(inv.startDate)
  d.setMonth(d.getMonth() + months)
  return d
}

export function earnsInterest(inv) {
  // سلف سود درصدی نمی‌گیرد (قیمت نهایی از پیش مشخص است)
  if (inv.isForward) return false
  // سرمایه‌گذاری معمولی مدت‌دار نیست: تا وقتی فعال و ثبت است سود می‌گیرد
  return true
}

/**
 * درصدِ سودِ خودکار — وقتی کاربر درصد را خالی گذاشته باشد، از روی نوعِ سرمایه و
 * مدتی که از تاریخِ شروعش گذشته:
 *   ریالی:  زیر ۱۵ روز ۰٪ | تا ۳ ماه ۲٫۵٪ | بیشتر از ۳ ماه ۳٫۵٪
 *   کالایی: تا ۶ ماه ۰٪   | بیشتر از ۶ ماه ۱٪
 * (همان قاعده‌ی سرور — سرمایه‌ی پیشین هم از تاریخِ خودش حساب می‌شود.)
 */
export function autoRate(baseType, startDate, at = Date.now()) {
  const start = new Date(startDate || Date.now()).getTime()
  const now = new Date(at).getTime()
  if (!(now >= start)) return 0
  const plusMonths = (ms, n) => {
    const d = new Date(ms)
    const day = d.getDate()
    d.setMonth(d.getMonth() + n)
    if (d.getDate() < day) d.setDate(0)
    return d.getTime()
  }
  if (BASE_TYPES[baseType]?.isCash) {
    if ((now - start) / 86400000 < 15) return 0
    return now <= plusMonths(start, 3) ? 2.5 : 3.5
  }
  return now <= plusMonths(start, 6) ? 0 : 1
}

/** درصدِ سودِ این سرمایه در یک لحظه (خودکار یا همان درصدِ واردشده) */
export function rateAt(inv, at = Date.now()) {
  if (!earnsInterest(inv)) return 0
  if (!inv.autoRate) return Number(inv.monthlyRate) || 0
  return autoRate(inv.baseType, inv.startDate, at)
}

export function monthlyIncome(inv) {
  if (!earnsInterest(inv)) return 0
  // با درصدِ خودکار، سودِ ماهِ بعد با درصدِ همان موقع حساب می‌شود
  const next = new Date()
  next.setMonth(next.getMonth() + 1)
  return (Number(inv.amount) || 0) * (rateAt(inv, next.getTime()) / 100)
}

// انباشت سود از lastAccrual تا now (محدود به بازه‌ی [startDate, periodEnd]).
// نسخه‌ی mutate: inv را به‌روز می‌کند و مقدار افزوده‌شده را برمی‌گرداند.
export function accrue(inv, now = Date.now()) {
  if (inv.status !== 'active') return 0
  if (!earnsInterest(inv)) {
    inv.lastAccrual = new Date(now).toISOString()
    return 0
  }
  // حالت تست: هر TEST_MINUTES دقیقه یک سود ماهانه‌ی کامل اضافه می‌شود
  if (TEST_MINUTES > 0) {
    const step = TEST_MINUTES * 60000
    let c = new Date(inv.lastAccrual || inv.startDate).getTime()
    const monthly = (Number(inv.amount) || 0) * (rateAt(inv, now) / 100)
    let addedT = 0
    let g = 0
    while (c + step <= now && g < 5000) { addedT += monthly; c += step; g++ }
    inv.income = (Number(inv.income) || 0) + addedT
    inv.lastAccrual = new Date(c).toISOString()
    return addedT
  }

  const end = periodEnd(inv).getTime()
  const start = new Date(inv.startDate).getTime()
  let cursor = new Date(inv.lastAccrual || inv.startDate).getTime()
  cursor = Math.max(cursor, start)
  const target = Math.min(now, end)

  const principal = Number(inv.amount) || 0
  let added = 0

  // ماه‌به‌ماه جلو می‌رویم؛ ماهِ ناتمام چیزی اضافه نمی‌کند
  let guard = 0
  const nextMonth = (ms) => {
    const d = new Date(ms)
    const day = d.getDate()
    d.setMonth(d.getMonth() + 1)
    // سرریزِ ماه‌های کوتاه (۳۱ → ۳۰/۲۸) اصلاح می‌شود
    if (d.getDate() < day) d.setDate(0)
    return d.getTime()
  }
  while (nextMonth(cursor) <= target && guard < 4000) {
    cursor = nextMonth(cursor)
    // درصد برای هر ماه جداگانه: با درصدِ خودکار هرچه بماند بالاتر می‌رود
    added += principal * (rateAt(inv, cursor) / 100)
    guard++
  }
  inv.income = (Number(inv.income) || 0) + added
  inv.lastAccrual = new Date(cursor).toISOString()
  if (now >= end) inv.status = 'active' // دوره تمام شده اما رکورد می‌ماند تا برداشت
  return added
}
