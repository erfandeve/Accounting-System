// آدرس بک‌اند از سه جا خوانده می‌شود، به همین ترتیب:
//   ۱) public/config.js  → قابل ویرایش روی سرور، بدون بیلد دوباره
//   ۲) VITE_API_BASE     → موقع بیلد جاسازی می‌شود (برای توسعه‌ی محلی)
//   ۳) پیش‌فرض           → همان دامنه، مسیر /api
//
// مقدار ویژه‌ی 'local' یعنی بدون بک‌اند، با دیتای localStorage کار کن.

const runtime = (typeof window !== 'undefined' && window.__TALA_CONFIG__?.apiBase) || ''
const buildTime = import.meta.env.VITE_API_BASE || ''
const configured = (runtime || buildTime).trim()

// حالت دمو: بدون سرور، همه‌چیز در localStorage
export const LOCAL_ONLY = configured === 'local'

// در حالت توسعه اگر هیچ آدرسی ست نشده باشد، حالت localStorage استفاده می‌شود؛
// در بیلد نهایی همیشه به /api همان دامنه وصل می‌شویم.
const fallback = import.meta.env.PROD ? '/api' : ''

export const API_BASE = LOCAL_ONLY ? '' : (configured || fallback)
export const REMOTE = !LOCAL_ONLY && !!API_BASE
