import { useCallback, useEffect, useRef, useState } from 'react'
import { prepareImage } from './images'

/**
 * انتخاب و ارسالِ عکسِ فیش از یک <input type="file">.
 *
 * چهار جای مختلف در برنامه همین کار را با readAsDataURL انجام می‌دادند: عکسِ خامِ
 * گوشی را base64 می‌کردند و مستقیم در رکورد می‌گذاشتند — بدونِ فشرده‌سازی، بدونِ
 * نشانه‌ی انتظار، و بدونِ پیامِ خطا. حالا هر چهار جا از همین‌جا استفاده می‌کنند.
 *
 * @returns {{busy: boolean, error: string, pick: (event, onDone) => void}}
 */
export function useImageUpload() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef(null)

  // اگر کاربر وسطِ ارسال صفحه/پنجره را ببندد، کارِ نیمه‌تمام رها می‌شود
  useEffect(() => () => abortRef.current?.abort(), [])

  const pick = useCallback((event, onDone) => {
    const file = event.target.files?.[0]
    event.target.value = '' // تا انتخابِ دوباره‌ی همان فایل هم کار کند
    if (!file) return

    setError('')
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl

    prepareImage(file, ctrl.signal)
      .then((value) => { if (!ctrl.signal.aborted) onDone(value) })
      .catch((e) => {
        if (e?.name === 'AbortError' || e?.message === 'cancelled') return
        setError(e?.message === 'bad image' ? 'این فایل عکس خوانده نشد.' : 'ارسال عکس انجام نشد.')
      })
      .finally(() => {
        if (abortRef.current === ctrl) abortRef.current = null
        setBusy(false)
      })
  }, [])

  return { busy, error, pick }
}
