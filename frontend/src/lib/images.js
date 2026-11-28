// آماده‌سازی و آپلود عکس — تنها راهِ تبدیلِ فایلِ کاربر به چیزی که در رکورد ذخیره می‌شود.
//
// پیش از این هر صفحه با readAsDataURL عکسِ خامِ گوشی (۳ تا ۵ مگابایت) را base64
// می‌کرد و همان رشته داخلِ ردیفِ دیتابیس می‌نشست؛ یک ردیفِ تسویه تا ۳ مگابایت
// می‌شد و هر گزارشی همه‌شان را به رم می‌آورد. حالا عکس اول کوچک می‌شود و بعد
// روی فضای ذخیره‌سازی می‌رود و فقط نشانی‌اش برمی‌گردد.
//
// خروجی در هر دو حالت یک «رشته» است، پس هیچ جای نمایشی تغییر نمی‌کند:
//   حالت متصل به سرور → https://…/api/attachments/…
//   حالت دمو (localStorage) → data:image/jpeg;base64,…

import { http } from '../api/client'
import { REMOTE } from './apiBase'

export const MAX_SIDE = 1600 // بلندترین ضلع
export const QUALITY = 0.8 // کیفیت JPEG

/** آیا این رشته عکسِ درون‌خطیِ قدیمی است؟ (رکوردهای پیش از انتقال) */
export const isInlineImage = (v) => typeof v === 'string' && v.startsWith('data:image')

/** فایلِ عکس → بوم کوچک‌شده. signal برای انصراف؛ با لغو، promise رد می‌شود. */
function toCanvas(file, signal) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    const cleanup = () => URL.revokeObjectURL(url)
    const onAbort = () => {
      cleanup()
      reject(new Error('cancelled'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    img.onload = () => {
      if (signal?.aborted) return
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      cleanup()
      resolve(canvas)
    }
    img.onerror = () => {
      cleanup()
      reject(new Error('bad image'))
    }
    img.src = url
  })
}

/** بوم → Blob فشرده (برای آپلود؛ نسبت به base64 یک‌سوم کوچک‌تر روی سیم است) */
function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('bad image'))),
      'image/jpeg',
      QUALITY,
    )
  })
}

/** بوم → data URL (حالت دمو، بدون سرور) */
export const canvasToDataUrl = (canvas) => canvas.toDataURL('image/jpeg', QUALITY)

/** آپلودِ یک Blob/File که از قبل آماده شده و برگرداندنِ نشانی‌اش. */
async function put(blob, name, signal) {
  const file = blob instanceof File ? blob : new File([blob], name || 'image.jpg', { type: 'image/jpeg' })
  const res = await http.upload('/attachments', file, { signal })
  return res?.url || null
}

/**
 * فایلِ انتخاب‌شده‌ی کاربر → رشته‌ای که در رکورد ذخیره می‌شود.
 * @param {File} file
 * @param {AbortSignal} [signal] برای انصراف وسطِ کار
 * @returns {Promise<string>} نشانیِ عکس، یا data URL در حالت دمو
 */
export async function prepareImage(file, signal) {
  const canvas = await toCanvas(file, signal)
  if (signal?.aborted) throw new Error('cancelled')

  if (!REMOTE) return canvasToDataUrl(canvas)

  const blob = await canvasToBlob(canvas)
  if (signal?.aborted) throw new Error('cancelled')
  return put(blob, file.name, signal)
}

/**
 * همین کار برای عکسی که همان لحظه با دوربین گرفته شده و از قبل بومِ کوچک‌شده است.
 * @returns {Promise<string>}
 */
export async function prepareCanvas(canvas, signal) {
  if (!REMOTE) return canvasToDataUrl(canvas)
  const blob = await canvasToBlob(canvas)
  if (signal?.aborted) throw new Error('cancelled')
  return put(blob, 'camera.jpg', signal)
}

/** حجمِ تقریبیِ یک data URL بر حسب کیلوبایت (فقط برای نمایش در حالت دمو) */
export function dataUrlKb(value) {
  if (!isInlineImage(value)) return 0
  const b64 = value.split(',')[1] || ''
  return Math.round((b64.length * 3) / 4 / 1024)
}
