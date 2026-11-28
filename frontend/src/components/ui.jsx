// مجموعه‌ای از کامپوننت‌های پایه‌ی UI با تم طلایی-مشکی و ریسپانسیو
import { X } from 'lucide-react'
import { toFaDigits, toEnDigits } from '../lib/format'

// ── دکمه ──
export function Button({ variant = 'primary', size = 'md', className = '', children, ...props }) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all active:scale-[.97] disabled:opacity-40 disabled:pointer-events-none select-none'
  const sizes = {
    sm: 'text-xs px-3 py-1.5',
    md: 'text-sm px-4 py-2.5',
    lg: 'text-base px-5 py-3',
    icon: 'p-2',
  }
  const variants = {
    primary:
      'bg-gradient-to-l from-gold-500 to-gold-400 text-ink-950 hover:from-gold-400 hover:to-gold-300 shadow-[0_6px_20px_-8px_rgba(232,185,35,0.6)]',
    ghost: 'text-gray-300 hover:bg-white/5 border border-line',
    outline: 'border border-gold-500/40 text-gold-300 hover:bg-gold-500/10',
    danger: 'bg-neg/15 text-neg border border-neg/30 hover:bg-neg/25',
    success: 'bg-pos/15 text-pos border border-pos/30 hover:bg-pos/25',
    subtle: 'bg-white/5 text-gray-200 hover:bg-white/10',
  }
  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  )
}

// ── فیلد ورودی ──
export function Field({ label, hint, error, children }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs text-gray-400">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-[11px] text-gray-500">{hint}</span>}
      {error && <span className="mt-1 block text-[11px] text-neg">{error}</span>}
    </label>
  )
}

const inputCls =
  'w-full rounded-xl bg-ink-850 border border-line px-3.5 py-2.5 text-sm text-gray-100 placeholder:text-gray-600 outline-none transition focus:border-gold-500/60 focus:ring-2 focus:ring-gold-500/15'

export function Input({ className = '', ...props }) {
  return <input className={`${inputCls} ${className}`} {...props} />
}

export function Select({ className = '', children, ...props }) {
  return (
    <select className={`${inputCls} ${className} appearance-none`} {...props}>
      {children}
    </select>
  )
}

// نمایش عدد با جداکننده‌ی هزارگانِ فارسی، ولی مقدار خروجی همیشه رقم خام لاتین است.
//   ۱۲۳۴۵۶۷ → «۱٬۲۳۴٬۵۶۷»  |  onChange → "1234567"
function groupDigits(raw) {
  if (raw === '' || raw == null) return ''
  const s = String(raw)
  const neg = s.startsWith('-')
  const [intPart, fracPart] = s.replace('-', '').split('.')
  const grouped = (intPart || '').replace(/\B(?=(\d{3})+(?!\d))/g, '٬')
  let out = (neg ? '-' : '') + grouped
  if (fracPart !== undefined) out += '٫' + fracPart // ممیز فارسی
  return toFaDigits(out)
}

export function NumberInput({ value, onChange, className = '', align = 'right', ...props }) {
  const handle = (e) => {
    // ورودی (چه فارسی چه لاتین) → رقم خام لاتین + نقطه.
    // ممیزِ فارسی «٫» به «.» و جداکننده‌ی هزارگانِ فارسی «٬» حذف می‌شود تا اعشار خراب نشود.
    const raw = toEnDigits(e.target.value)
      .replace(/٫/g, '.')
      .replace(/٬/g, '')
      .replace(/[^\d.]/g, '')
    onChange?.(raw)
  }
  return (
    <input
      inputMode="decimal"
      dir="ltr"
      className={`${inputCls} nums ${align === 'left' ? 'text-left' : 'text-right'} ${className}`}
      value={groupDigits(value)}
      onChange={handle}
      {...props}
    />
  )
}

/** مبلغ‌های ریالی سمتِ چپ نوشته می‌شوند، وزن/تعداد سمتِ راست. */
export function MoneyInput(props) {
  return <NumberInput align="left" {...props} />
}

/*
 | کلاسِ مشترکِ فیلدهای «ارزش ریالی».
 |
 | چیزی که عددِ دوازده‌رقمی را جا می‌دهد «طول» است نه «ارتفاع»: هرجا این کلاس
 | می‌آید فیلد تمامِ عرضِ فرم را دارد. ارتفاعش همان ارتفاعِ فیلدهای دیگر است و
 | فقط رقم‌هایش کمی بازتر نوشته می‌شود تا راحت خوانده شود — بلندترش کرده بودیم
 | و فرم گنده و ناجور شده بود.
 */
export const RIAL_FIELD = 'text-base tracking-wide'

/** عددِ سقف → رشته‌ی خامِ ورودی (بدونِ خرده‌ی شناورِ بی‌معنی) */
function capText(n) {
  return String(Number(Number(n).toFixed(4)))
}

/**
 * مقدار + دکمه‌ی «همه» — سقف را یک‌جا می‌گذارد.
 *
 * هرجا مبلغ یا مقداری از یک موجودیِ مشخص برداشته می‌شود (درآمد، سرمایه، بدهیِ
 * جاری، ماندهٔ فاکتور) کاربر نباید عددِ روی صفحه را دستی تایپ کند؛ یک ضربه.
 * سقفِ خالی/صفر → دکمه نشان داده نمی‌شود.
 */
export function MaxInput({ value, onChange, max, align = 'right', title = 'همهٔ موجودی', className = '', stack = false, ...props }) {
  const cap = Number(max)
  const show = Number.isFinite(cap) && cap > 0

  if (!show) {
    return <NumberInput align={align} value={value} onChange={onChange} className={className} {...props} />
  }

  const maxButton = (
    <button
      type="button"
      title={title}
      onClick={() => onChange?.(capText(cap))}
      className={`rounded-xl border border-line bg-ink-900 text-[11px] text-gold-300 transition hover:bg-white/5 ${
        stack ? 'w-full py-1.5' : 'shrink-0 px-3'
      }`}
    >
      همه
    </button>
  )

  /*
   | stack: دکمه زیرِ فیلد می‌رود تا خودِ عدد تمامِ عرض را داشته باشد. برای
   | مبلغ‌های بلند لازم است — کنارِ هم، عدد در فیلدِ باریک جا نمی‌شد.
   */
  if (stack) {
    return (
      <div className="space-y-1.5">
        <NumberInput align={align} className={`w-full ${className}`} value={value} onChange={onChange} {...props} />
        {maxButton}
      </div>
    )
  }

  return (
    <div className="flex gap-2">
      <NumberInput align={align} className={`flex-1 ${className}`} value={value} onChange={onChange} {...props} />
      {maxButton}
    </div>
  )
}

// ── مودال ──
// بدون AnimatePresence: با رندر شرطی ساده تضمین می‌شود که وقتی بسته است هیچ
// لایه‌ای در DOM نمی‌ماند (وگرنه backdrop نامرئی کل کلیک‌های صفحه را می‌گیرد).
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="anim-fade absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`anim-slide-up relative z-10 flex max-h-[92vh] w-full flex-col ${widths[size]} card bg-ink-900 rounded-t-3xl sm:rounded-2xl`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-4">
          <h3 className="font-bold text-gold-200">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gray-200">
            <X size={18} />
          </button>
        </div>
        <div className="grow overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  )
}

// ── نشان (Badge) ──
export function Badge({ tone = 'default', children, className = '' }) {
  const tones = {
    default: 'bg-white/5 text-gray-300 border-line',
    gold: 'bg-gold-500/12 text-gold-300 border-gold-500/25',
    pos: 'bg-pos/12 text-pos border-pos/25',
    neg: 'bg-neg/12 text-neg border-neg/25',
    info: 'bg-info/12 text-info border-info/25',
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}

// ── حالت خالی ──
export function EmptyState({ icon: Icon, title, hint, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
      {Icon && (
        <div className="rounded-2xl bg-white/5 p-4 text-gray-500">
          <Icon size={28} />
        </div>
      )}
      <div>
        <p className="text-gray-300">{title}</p>
        {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

// ── کارت خلاصه‌ی آماری ──
export function StatCard({ label, value, sub, tone = 'default', icon: Icon }) {
  const toneCls = {
    default: 'text-gray-100',
    gold: 'text-gold-300',
    pos: 'text-pos',
    neg: 'text-neg',
  }
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">{label}</span>
        {Icon && <Icon size={16} className="text-gray-500" />}
      </div>
      <p className={`mt-2 text-xl font-bold nums ${toneCls[tone]}`}>{value}</p>
      {sub && <p className="mt-1 text-[11px] text-gray-500 nums">{sub}</p>}
    </div>
  )
}

// عدد فارسی‌شده‌ی ساده
export function Fa({ children }) {
  return <span className="nums">{toFaDigits(children ?? '')}</span>
}

// ── Toast ساده ──
export function ConfirmBar({ open, message, onConfirm, onCancel, confirmText = 'حذف', danger = true }) {
  return (
    <Modal open={open} onClose={onCancel} title="تأیید" size="sm"
      footer={
        <div className="flex gap-2">
          <Button variant={danger ? 'danger' : 'primary'} className="flex-1" onClick={onConfirm}>{confirmText}</Button>
          <Button variant="ghost" className="flex-1" onClick={onCancel}>انصراف</Button>
        </div>
      }
    >
      <p className="text-sm text-gray-300">{message}</p>
    </Modal>
  )
}
