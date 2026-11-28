import { Select } from './ui'
import { jalaliMonths, toJalali, jalaliToISO, daysInJalaliMonth } from '../lib/jalali'
import { toFaDigits } from '../lib/format'

/**
 * انتخاب روز و ماه شمسی بدون سال (برای موعد واریز).
 * سال به‌صورت داخلی سال جاری در نظر گرفته می‌شود و خروجی ISO است.
 */
export default function JalaliDayMonthInput({ value, onChange }) {
  const today = toJalali(new Date())
  const cur = value ? toJalali(value) : today
  const jy = cur.jy || today.jy

  const setPart = (part, val) => {
    const jm = part === 'jm' ? Number(val) : cur.jm
    const maxDay = daysInJalaliMonth(jy, jm)
    const jd = part === 'jd' ? Number(val) : Math.min(cur.jd, maxDay)
    onChange?.(jalaliToISO(jy, jm, jd))
  }

  const days = Array.from({ length: daysInJalaliMonth(jy, cur.jm) }, (_, i) => i + 1)

  return (
    <div className="grid grid-cols-2 gap-2">
      <Select value={cur.jd} onChange={(e) => setPart('jd', e.target.value)}>
        {days.map((d) => (
          <option key={d} value={d}>{toFaDigits(d)}</option>
        ))}
      </Select>
      <Select value={cur.jm} onChange={(e) => setPart('jm', e.target.value)}>
        {jalaliMonths.map((m, i) => (
          <option key={m} value={i + 1}>{m}</option>
        ))}
      </Select>
    </div>
  )
}
