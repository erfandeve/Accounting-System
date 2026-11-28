import { useEffect, useState } from 'react'
import { refresh, REMOTE } from '../api'

/**
 * گرفتنِ مجموعه‌هایی که موقعِ ورود به پنل بارگذاری نمی‌شوند.
 *
 * بایگانی‌ها سالی صد هزار ردیف می‌شوند و دلیلی ندارد هر بار که کاربر وارد پنل
 * می‌شود منتظرشان بماند؛ فقط وقتی صفحه‌ی مربوطه باز شد گرفته می‌شوند.
 *
 * @param {string[]} keys کلیدهای مجموعه، مثل ['archive']
 * @returns {boolean} تا وقتی داده نرسیده true است
 */
export function useLazyCollection(keys) {
  const [loading, setLoading] = useState(REMOTE)

  useEffect(() => {
    if (!REMOTE) return
    let alive = true
    setLoading(true)
    refresh(keys)
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false) })

    return () => { alive = false }
    // کلیدها ثابت‌اند؛ با رشته‌کردنشان از اجرای دوباره‌ی بی‌مورد جلوگیری می‌شود
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join(',')])

  return loading
}
