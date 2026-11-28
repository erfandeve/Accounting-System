// ابزارهای قالب‌بندی عدد، ریال، وزن

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']

export function toFaDigits(str) {
  return String(str).replace(/[0-9]/g, (d) => FA_DIGITS[+d])
}

export function toEnDigits(str) {
  return String(str)
    .replace(/[۰-۹]/g, (d) => FA_DIGITS.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
}

// عدد با جداکننده هزارگان (فارسی)
export function formatNumber(n, opts = {}) {
  const { faDigits = true, maxFrac = 3 } = opts
  const num = Number(n)
  if (!isFinite(num)) return faDigits ? '۰' : '0'
  const s = num.toLocaleString('en-US', { maximumFractionDigits: maxFrac })
  return faDigits ? toFaDigits(s) : s
}

// گرد کردن ریاضی به نزدیک‌ترین ۱۰٬۰۰۰ ریال (چهار رقم آخر صفر می‌شود)
//   ۱۰۰,۱۲۴,۰۰۰ → ۱۰۰,۱۲۰,۰۰۰   |   ۱۰۰,۱۲۶,۰۰۰ → ۱۰۰,۱۳۰,۰۰۰
export function roundRial(n) {
  const num = Number(n) || 0
  return Math.round(num / 10000) * 10000
}

// مبلغ ریالی (گردشده به هزار + جداکننده سه‌رقمی)
export function formatRial(n, opts = {}) {
  return `${formatNumber(roundRial(n), { ...opts, maxFrac: 0 })} ریال`
}

// مبلغ ریالی دقیق — بدون گِردکردن. برای جاهایی که باید خودِ عدد دیده شود، مثلِ
// تفکیکِ مالیاتِ طلا؛ وگرنه ۵,۳۳۱,۹۰۵ به شکلِ ۵,۳۳۰,۰۰۰ دیده می‌شد و فرمول
// اشتباه به نظر می‌رسید.
export function formatRialExact(n, opts = {}) {
  return `${formatNumber(Number(n) || 0, { ...opts, maxFrac: 0 })} ریال`
}

// مبلغ ریالی بدون واحد (برای جدول‌ها)
export function formatRialPlain(n, opts = {}) {
  return formatNumber(roundRial(n), { ...opts, maxFrac: 0 })
}

// نام قدیمی برای سازگاری — همان ریال است
export const formatToman = formatRial

// وزن به گرم
export function formatWeight(n, unit = 'گرم') {
  return `${formatNumber(n, { maxFrac: 3 })} ${unit}`
}

// مبلغ حساب با علامت و رنگ‌بندی (گردشده به هزار ریال)
export function accountLabel(n) {
  const num = roundRial(n)
  if (num > 0) return { text: `+${formatNumber(Math.abs(num), { maxFrac: 0 })}`, tone: 'pos' }
  if (num < 0) return { text: `−${formatNumber(Math.abs(num), { maxFrac: 0 })}`, tone: 'neg' }
  return { text: '۰', tone: 'zero' }
}

// خلاصه کردن عدد بزرگ (میلیون/میلیارد) برای کارت‌های خلاصه
export function abbreviate(n) {
  const num = Number(n) || 0
  const abs = Math.abs(num)
  if (abs >= 1e9) return toFaDigits((num / 1e9).toFixed(1)) + ' میلیارد'
  if (abs >= 1e6) return toFaDigits((num / 1e6).toFixed(1)) + ' میلیون'
  if (abs >= 1e3) return toFaDigits((num / 1e3).toFixed(0)) + ' هزار'
  return formatNumber(num, { maxFrac: 0 })
}

// ── شبا ──
// ورودی کاربر را تمیز می‌کند: فقط ۲۴ رقم بعد از IR
export function normalizeSheba(input) {
  const digits = toEnDigits(String(input || '')).replace(/[^\d]/g, '')
  return digits.slice(0, 24)
}

// فقط رقم‌ها، با سقفِ دلخواه — برای شماره کارت و شماره حساب
export function onlyDigits(input, max = 40) {
  return toEnDigits(String(input || '')).replace(/[^\d]/g, '').slice(0, max)
}

// دو رقمِ اول جدا، بقیه چهارتا چهارتا: ۰۶ ۰۱۷۰ ۰۰۰۰ …
function groupAfterTwo(digits) {
  if (digits.length <= 2) return digits
  return [digits.slice(0, 2), ...(digits.slice(2).match(/.{1,4}/g) || [])].join(' ')
}

// نمایش شبا: پیشوند IR، دو رقمِ کنترلی جدا، بعد چهارتا چهارتا — IR ۰۶ ۰۱۷۰ ۰۰۰۰ …
export function formatSheba(input) {
  const d = normalizeSheba(input)
  if (!d) return ''
  return 'IR ' + groupAfterTwo(d)
}

// شماره کارت: چهارتا چهارتا — ۶۰۳۷ ۹۹۱۱ ۱۲۳۴ ۵۶۷۸
export function formatCardNumber(input) {
  const d = onlyDigits(input, 19)
  return (d.match(/.{1,4}/g) || []).join(' ')
}

// شماره حساب: مثل شبا، دو رقمِ اول جدا و بعد چهارتا چهارتا
export function formatAccountNumber(input) {
  return groupAfterTwo(onlyDigits(input, 30))
}

// شناسه یکتا
export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}
