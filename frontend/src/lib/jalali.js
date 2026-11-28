// تبدیل تاریخ میلادی/جلالی بر پایه الگوریتم jalaali (بدون وابستگی خارجی)

function div(a, b) {
  return Math.floor(a / b)
}

function g2j(gy, gm, gd) {
  const gDaysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  let gy2 = gm > 2 ? gy + 1 : gy
  let days =
    355666 +
    365 * gy +
    div(gy2 + 3, 4) -
    div(gy2 + 99, 100) +
    div(gy2 + 399, 400) +
    gd +
    gDaysInMonth.slice(0, gm - 1).reduce((a, b) => a + b, 0)
  let jy = -1595 + 33 * div(days, 12053)
  days %= 12053
  jy += 4 * div(days, 1461)
  days %= 1461
  if (days > 365) {
    jy += div(days - 1, 365)
    days = (days - 1) % 365
  }
  let jm, jd
  if (days < 186) {
    jm = 1 + div(days, 31)
    jd = 1 + (days % 31)
  } else {
    jm = 7 + div(days - 186, 30)
    jd = 1 + ((days - 186) % 30)
  }
  return { jy, jm, jd }
}

function j2g(jy, jm, jd) {
  let gy = jy <= 979 ? 621 : 1600
  jy -= jy <= 979 ? 0 : 979
  let days =
    365 * jy +
    div(jy, 33) * 8 +
    div((jy % 33) + 3, 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186)
  gy += 400 * div(days, 146097)
  days %= 146097
  if (days > 36524) {
    gy += 100 * div(--days, 36524)
    days %= 36524
    if (days >= 365) days++
  }
  gy += 4 * div(days, 1461)
  days %= 1461
  if (days > 365) {
    gy += div(days - 1, 365)
    days = (days - 1) % 365
  }
  let gd = days + 1
  const sal_a = [
    0,
    31,
    (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ]
  let gm = 0
  for (gm = 0; gm < 13; gm++) {
    const v = sal_a[gm]
    if (gd <= v) break
    gd -= v
  }
  return { gy, gm, gd }
}

const MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
]

const WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']

// از تاریخ (ISO یا Date) به رشته‌ی شمسی
export function toJalali(input) {
  const d = input ? new Date(input) : new Date()
  const { jy, jm, jd } = g2j(d.getFullYear(), d.getMonth() + 1, d.getDate())
  return { jy, jm, jd, monthName: MONTHS[jm - 1] }
}

export function formatJalali(input, withTime = false) {
  const d = input ? new Date(input) : new Date()
  const { jy, jm, jd } = g2j(d.getFullYear(), d.getMonth() + 1, d.getDate())
  const pad = (n) => String(n).padStart(2, '0')
  let out = `${jy}/${pad(jm)}/${pad(jd)}`
  if (withTime) out += ` - ${pad(d.getHours())}:${pad(d.getMinutes())}`
  return out
}

export function formatJalaliLong(input) {
  const d = input ? new Date(input) : new Date()
  const { jy, jm, jd } = g2j(d.getFullYear(), d.getMonth() + 1, d.getDate())
  return `${jd} ${MONTHS[jm - 1]} ${jy}`
}

// از اجزای شمسی به ISO (برای ذخیره)
export function jalaliToISO(jy, jm, jd) {
  const { gy, gm, gd } = j2g(Number(jy), Number(jm), Number(jd))
  const d = new Date(gy, gm - 1, gd, 12, 0, 0)
  return d.toISOString()
}

export function todayJalali() {
  return toJalali(new Date())
}

// تعداد روزهای یک ماه شمسی (اسفند ۲۹ یا ۳۰ روز)
export function daysInJalaliMonth(jy, jm) {
  if (jm <= 6) return 31
  if (jm <= 11) return 30
  const back = toJalali(jalaliToISO(jy, 12, 30))
  return back.jm === 12 && back.jd === 30 ? 30 : 29
}

// ایندکس روز هفته‌ی اولین روز ماه (۰ = شنبه … ۶ = جمعه)
export function firstWeekdayOfJalaliMonth(jy, jm) {
  const d = new Date(jalaliToISO(jy, jm, 1))
  return (d.getDay() + 1) % 7 // getDay: 0=یکشنبه → شنبه = 0
}

// مقایسه‌ی دو تاریخ شمسی
export function isSameJalaliDay(iso, jy, jm, jd) {
  if (!iso) return false
  const j = toJalali(iso)
  return j.jy === jy && j.jm === jm && j.jd === jd
}

export { MONTHS as jalaliMonths, WEEKDAYS as jalaliWeekdays, g2j, j2g }
