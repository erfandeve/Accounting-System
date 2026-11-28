import { useSyncExternalStore } from 'react'
import { subscribe, getDB } from '../lib/db'

// هوکی که با هر تغییر دیتابیس، کامپوننت را re-render می‌کند.
// selector اختیاری برای انتخاب بخشی از داده.
export function useDB(selector) {
  const snap = useSyncExternalStore(
    subscribe,
    () => versionRef.value,
    () => versionRef.value
  )
  // snap فقط برای تریگر re-render است؛ داده‌ی تازه را مستقیم می‌خوانیم.
  void snap
  return selector ? selector(getDB()) : getDB()
}

// شمارنده‌ی نسخه برای getSnapshot پایدار
const versionRef = { value: 0 }
subscribe(() => {
  versionRef.value++
})

/**
 * فقط شماره‌ی نسخه‌ی داده — با هر نوشتنی یکی بالا می‌رود.
 *
 * برای فهرست‌هایی است که مستقیم از سرور صفحه‌به‌صفحه خوانده می‌شوند و در
 * کشِ محلی نمی‌نشینند: با عوض‌شدنِ این عدد، همان صفحه دوباره خوانده می‌شود.
 */
export function useDBVersion() {
  return useSyncExternalStore(
    subscribe,
    () => versionRef.value,
    () => versionRef.value
  )
}
