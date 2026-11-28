import { useState, useMemo, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronRight, ChevronLeft, X } from 'lucide-react'
import {
  jalaliMonths,
  toJalali,
  jalaliToISO,
  formatJalaliLong,
  daysInJalaliMonth,
  firstWeekdayOfJalaliMonth,
  isSameJalaliDay,
} from '../lib/jalali'
import { toFaDigits } from '../lib/format'

const WEEK = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

/**
 * انتخابگر تاریخ شمسی به‌صورت تقویم — کاربر فقط روی روز کلیک می‌کند.
 * خروجی: ISO string
 */
export default function JalaliDatePicker({ value, onChange, placeholder = 'انتخاب تاریخ' }) {
  const today = toJalali(new Date())
  const initial = value ? toJalali(value) : today
  const [open, setOpen] = useState(false)
  const [view, setView] = useState({ jy: initial.jy, jm: initial.jm })

  const grid = useMemo(() => {
    const total = daysInJalaliMonth(view.jy, view.jm)
    const lead = firstWeekdayOfJalaliMonth(view.jy, view.jm)
    const cells = Array(lead).fill(null)
    for (let d = 1; d <= total; d++) cells.push(d)
    return cells
  }, [view])

  const move = (delta) => {
    setView((v) => {
      let jm = v.jm + delta
      let jy = v.jy
      if (jm < 1) { jm = 12; jy -= 1 }
      if (jm > 12) { jm = 1; jy += 1 }
      return { jy, jm }
    })
  }

  const pick = (d) => {
    onChange?.(jalaliToISO(view.jy, view.jm, d))
    setOpen(false)
  }

  // وقتی تقویم باز است: قفلِ اسکرول پس‌زمینه (روی موبایل باعث می‌شد کاربر گیر کند)
  // + بستن با کلید Esc. با بسته‌شدن یا unmount، همه‌چیز برمی‌گردد.
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative">
      <div className="flex w-full items-center rounded-xl border border-line bg-ink-850 transition focus-within:border-gold-500/40 hover:border-gold-500/40">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex flex-1 items-center justify-between px-3.5 py-2.5 text-sm text-gray-100"
        >
          <span className={value ? 'nums' : 'text-gray-600'}>
            {value ? toFaDigits(formatJalaliLong(value)) : placeholder}
          </span>
          <Calendar size={16} className="text-gray-500" />
        </button>
        {/* پاک کردن تاریخِ انتخاب‌شده */}
        {value && (
          <button
            type="button"
            onClick={() => onChange?.(null)}
            className="ml-1 mr-0.5 shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-neg/10 hover:text-neg"
            aria-label="پاک کردن تاریخ"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* تقویم با Portal مستقیم روی body باز می‌شود تا هیچ‌وقت داخل لایه‌ی transformِ مودال گیر نکند */}
      {open && createPortal(
        // کلیک/تپ روی هر جای پس‌زمینه (بیرونِ کارت) تقویم را می‌بندد؛
        // خودِ کارت با stopPropagation جلوی بسته‌شدن را می‌گیرد.
        <div
          className="anim-fade fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="anim-slide-up relative z-10 w-full max-w-[320px] rounded-2xl border border-line bg-ink-900 p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* نوار بالا: بستن + جابه‌جایی ماه */}
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => move(-1)} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
                <ChevronRight size={16} />
              </button>
              <span className="text-sm font-medium text-gold-200">
                {jalaliMonths[view.jm - 1]} {toFaDigits(view.jy)}
              </span>
              <div className="flex items-center">
                <button type="button" onClick={() => move(1)} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
                  <ChevronLeft size={16} />
                </button>
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg" aria-label="بستن">
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* روزهای هفته */}
            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] text-gray-500">
              {WEEK.map((w) => <span key={w}>{w}</span>)}
            </div>

            {/* روزها */}
            <div className="grid grid-cols-7 gap-1">
              {grid.map((d, i) => {
                if (d === null) return <span key={`e${i}`} />
                const selected = isSameJalaliDay(value, view.jy, view.jm, d)
                const isToday = today.jy === view.jy && today.jm === view.jm && today.jd === d
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => pick(d)}
                    className={`nums rounded-lg py-1.5 text-xs transition ${
                      selected
                        ? 'bg-gold-400 font-bold text-ink-950'
                        : isToday
                          ? 'border border-gold-500/40 text-gold-300 hover:bg-white/5'
                          : 'text-gray-300 hover:bg-white/5'
                    }`}
                  >
                    {toFaDigits(d)}
                  </button>
                )
              })}
            </div>

            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => { onChange?.(new Date().toISOString()); setOpen(false) }}
                className="flex-1 rounded-lg border border-line py-1.5 text-[11px] text-gray-400 hover:text-gold-300"
              >
                امروز
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-lg border border-line py-1.5 text-[11px] text-gray-400 hover:text-gray-200"
              >
                بستن
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
