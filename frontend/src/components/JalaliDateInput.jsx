import { useState, useEffect } from 'react'
import { Select } from './ui'
import { jalaliMonths, toJalali, jalaliToISO } from '../lib/jalali'

// انتخابگر تاریخ شمسی سه‌بخشی که مقدار ISO خروجی می‌دهد.
export default function JalaliDateInput({ value, onChange }) {
  const init = value ? toJalali(value) : toJalali(new Date())
  const [jy, setJy] = useState(init.jy)
  const [jm, setJm] = useState(init.jm)
  const [jd, setJd] = useState(init.jd)

  useEffect(() => {
    onChange?.(jalaliToISO(jy, jm, jd))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jy, jm, jd])

  const thisYear = toJalali(new Date()).jy
  const years = Array.from({ length: 7 }, (_, i) => thisYear - 2 + i)
  const days = Array.from({ length: 31 }, (_, i) => i + 1)

  return (
    <div className="grid grid-cols-3 gap-2">
      <Select value={jd} onChange={(e) => setJd(+e.target.value)}>
        {days.map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </Select>
      <Select value={jm} onChange={(e) => setJm(+e.target.value)}>
        {jalaliMonths.map((m, i) => (
          <option key={m} value={i + 1}>{m}</option>
        ))}
      </Select>
      <Select value={jy} onChange={(e) => setJy(+e.target.value)}>
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </Select>
    </div>
  )
}
