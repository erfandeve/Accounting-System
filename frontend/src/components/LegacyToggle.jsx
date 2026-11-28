import { Check } from 'lucide-react'

/** روشِ پرداختِ تراکنش‌های قدیمی — همان رشته‌ای که بک‌اند با آن می‌شناسدشان */
export const LEGACY_METHOD = 'قدیمی'

/**
 * «این تراکنش قدیمی است» — برای پرداختی که پیش از راه‌افتادنِ سیستم انجام شده.
 *
 * وقتی تیک بخورد دیگر روشِ پرداخت پرسیده نمی‌شود: پرداخت فقط به‌عنوانِ سابقه ثبت
 * می‌شود و چون آن پول قبلاً جابه‌جا شده، روی صندوق و حساب‌های امروزِ ما نمی‌نشیند.
 * بدهی/طلبِ طرفِ حساب اما مثلِ هر پرداختِ دیگری تسویه می‌شود.
 */
export default function LegacyToggle({ value, onChange, className = '' }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-right transition ${
        value ? 'border-gold-500/50 bg-gold-500/10' : 'border-line bg-ink-850'
      } ${className}`}
    >
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${value ? 'border-gold-400 bg-gold-400 text-ink-950' : 'border-gray-500'}`}>
        {value && <Check size={14} />}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] text-gray-200">این تراکنش قدیمی است</span>
        <span className="block text-[10px] leading-4 text-gray-500">
          {value ? 'روشِ پرداخت لازم نیست؛ فقط به‌عنوانِ سابقه ثبت می‌شود و روی صندوق اثر ندارد' : 'اگر این پرداخت قبلاً و بیرون از سیستم انجام شده، تیک بزنید'}
        </span>
      </span>
    </button>
  )
}
