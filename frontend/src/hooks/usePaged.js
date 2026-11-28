import { useMemo, useState } from 'react'

/**
 * صفحه‌بندیِ یک فهرستِ آماده (سمتِ مرورگر).
 *
 * صفحه‌های بایگانی کلِ فهرست را یک‌جا می‌کشیدند؛ با چند هزار ردیف، مرورگر باید
 * چند هزار کارت می‌ساخت و صفحه کُند و سنگین باز می‌شد. این‌طور فقط یک صفحه
 * ساخته می‌شود.
 *
 * اگر فهرست کوتاه‌تر شد (مثلاً بعدِ حذف یا فیلتر) و صفحه‌ی جاری دیگر وجود
 * نداشت، خودش روی آخرین صفحه‌ی موجود می‌افتد؛ وگرنه کاربر صفحه‌ی خالی می‌دید.
 */
export function usePaged(list, perPage = 20) {
  const [page, setPage] = useState(1)
  const rows = Array.isArray(list) ? list : []
  const pageCount = Math.max(1, Math.ceil(rows.length / perPage))
  const current = Math.min(Math.max(1, page), pageCount)

  const items = useMemo(
    () => rows.slice((current - 1) * perPage, current * perPage),
    [rows, current, perPage]
  )

  return { items, page: current, pageCount, setPage, total: rows.length }
}
