import { formatNumber, toFaDigits } from '../lib/format'
import { qtyParts } from '../domain/investmentDisplay'
import { BASE_TYPES } from '../domain/products'

/**
 * قیمتِ واحد، زیرِ هر فیلدِ «ارزش ریالی».
 *
 * عددی که کاربر وارد می‌کند ارزشِ کلِ آن مقدار است؛ ولی چیزی که در بازار با آن
 * کار می‌شود قیمتِ هر گرم یا هر عدد است. پس همان‌جا تقسیم می‌شود و نشان داده
 * می‌شود تا کاربر بفهمد عددی که زده با نرخِ روز می‌خواند یا نه.
 *
 * تا وقتی هر دو طرف پر نشده‌اند چیزی نشان داده نمی‌شود — فیلدِ نیمه‌پر پیامِ
 * بی‌معنی نمی‌دهد.
 */
export default function UnitPrice({ rial, quantity, item, label = 'قیمت واحد' }) {
  const total = Number(rial) || 0
  const qty = Number(quantity) || 0
  if (!(total > 0) || !(qty > 0)) return null

  // فقط «ریالی» قیمتِ واحد ندارد (ریال بر ریال بی‌معنی است). بقیه همه دارند:
  // وزنی «هر گرم»، سکه «هر عدد»، و ارز به نامِ خودش «هر دلار».
  if (BASE_TYPES[item?.baseType]?.isCash) return null
  const { unit, name } = qtyParts(item)
  const per = unit || name || 'واحد'

  return (
    <span className="mt-1 block text-[11px] nums text-gray-400">
      {label}:{' '}
      <span className="font-bold text-gold-300">
        {toFaDigits(formatNumber(total / qty, { maxFrac: 0 }))}
      </span>
      {' '}ریال به ازای هر {per}
    </span>
  )
}
