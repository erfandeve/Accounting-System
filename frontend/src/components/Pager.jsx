import { toFaDigits } from '../lib/format'

/** صفحه‌بندیِ ساده — «قبلی/بعدی» و شماره‌ی صفحه‌ها */
export default function Pager({ page, pageCount, onChange }) {
  // با صفحه‌های زیاد، فقط چند شماره‌ی اطرافِ صفحه‌ی جاری نشان داده می‌شود
  const nums = []
  for (let i = 1; i <= pageCount; i++) {
    if (i === 1 || i === pageCount || Math.abs(i - page) <= 1) nums.push(i)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }
  const btn = 'rounded-lg border px-2.5 py-1.5 text-[11px] transition disabled:opacity-40'

  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
      <button
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        className={`${btn} border-line bg-ink-850 text-gray-300 hover:border-gold-500/40 hover:text-gold-200`}
      >
        قبلی
      </button>
      {nums.map((n, i) =>
        n === '…' ? (
          <span key={`gap-${i}`} className="px-1 text-[11px] text-gray-600">…</span>
        ) : (
          <button
            key={n}
            onClick={() => onChange(n)}
            className={`${btn} nums ${
              n === page ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-300 hover:text-gold-200'
            }`}
          >
            {toFaDigits(n)}
          </button>
        )
      )}
      <button
        onClick={() => onChange(page + 1)}
        disabled={page >= pageCount}
        className={`${btn} border-line bg-ink-850 text-gray-300 hover:border-gold-500/40 hover:text-gold-200`}
      >
        بعدی
      </button>
    </div>
  )
}
