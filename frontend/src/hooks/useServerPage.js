import { useCallback, useEffect, useState } from 'react'
import { useDBVersion } from './useDB'

/**
 * فهرستِ صفحه‌بندی‌شده، مستقیم از سرور.
 *
 * پیش از این کلِ فهرست یک‌جا گرفته می‌شد و مرورگر خودش تکه‌تکه نشانش می‌داد؛
 * یعنی برای دیدنِ ۲۵ ردیف، هزاران ردیف دانلود و نگه‌داری می‌شد. حالا هر صفحه
 * که باز شود، فقط همان صفحه از دیتابیس خوانده می‌شود.
 *
 * با هر نوشتنِ تازه (هر تغییری در داده‌ی پنل) صفحه‌ی جاری دوباره خوانده
 * می‌شود، تا چیزی که کاربر همین الان ثبت یا حذف کرده را ببیند.
 *
 * @param {(args: {page: number, perPage: number}) => Promise<{rows: any[], total: number}>} fetcher
 * @param {any[]} deps وابستگی‌هایی که با عوض‌شدنشان باید از صفحه‌ی اول شروع شود
 */
export function useServerPage(fetcher, deps = [], perPage = 25) {
  const version = useDBVersion()
  const [page, setPage] = useState(1)
  const [state, setState] = useState({ rows: [], total: 0, loading: true, error: '' })

  // با عوض‌شدنِ فیلتر (مثلاً زبانه‌ی بایگانی) دوباره از صفحه‌ی اول
  useEffect(() => { setPage(1) }, deps) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (p) => {
    setState((s) => ({ ...s, loading: true, error: '' }))
    try {
      const res = await fetcher({ page: p, perPage })
      const rows = Array.isArray(res?.rows) ? res.rows : Array.isArray(res) ? res : []
      const total = Number(res?.total ?? rows.length) || 0
      return { rows, total, loading: false, error: '' }
    } catch (e) {
      return { rows: [], total: 0, loading: false, error: e?.message || 'خواندنِ فهرست انجام نشد.' }
    }
    // fetcher هر رندر تازه ساخته می‌شود؛ وابستگی‌اش همان deps بیرونی است
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perPage, ...deps])

  useEffect(() => {
    let alive = true
    load(page).then((next) => { if (alive) setState(next) })

    return () => { alive = false }
    // version: بعد از هر نوشتن، همین صفحه دوباره خوانده شود
  }, [load, page, version])

  const pageCount = Math.max(1, Math.ceil(state.total / perPage))
  // اگر ردیف‌ها کم شدند و صفحه‌ی جاری دیگر وجود ندارد، برگرد عقب
  useEffect(() => {
    if (page > pageCount) setPage(pageCount)
  }, [page, pageCount])

  return { ...state, page, pageCount, setPage, perPage }
}
