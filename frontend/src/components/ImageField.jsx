import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Camera, X, RotateCcw, Check, Loader2, Eye } from 'lucide-react'
import { Field, Button } from './ui'
import ImageViewer from './ImageViewer'
import { MAX_SIDE, prepareImage, prepareCanvas, isInlineImage, dataUrlKb } from '../lib/images'

/**
 * فیلدِ عکسِ اختیاری — برای مراحلِ ثبت (خرید/فروش/سرمایه‌گذاری و…).
 *
 * عکس اول کوچک می‌شود و بعد روی فضای ذخیره‌سازی می‌رود؛ چیزی که در رکورد ذخیره
 * می‌شود نشانیِ آن است، نه خودِ عکس. (در حالتِ دمو بدون سرور، data URL می‌ماند.)
 *
 * onBusyChange: تا وقتی عکس آماده و آپلود نشده true است تا فرم اجازه‌ی ثبت ندهد.
 */
export default function ImageField({
  value,
  onChange,
  label = 'عکس (اختیاری)',
  hint = 'اگر لازم بود عکس فاکتور یا کالا را اضافه کنید',
  onBusyChange,
}) {
  const [cam, setCam] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState(false)
  const abortRef = useRef(null)

  useEffect(() => { onBusyChange?.(busy) }, [busy, onBusyChange])
  // اگر کاربر وسطِ آماده‌سازی پنجره را ببندد، کار نیمه‌تمام رها می‌شود
  useEffect(() => () => abortRef.current?.abort(), [])

  /** هر کاری که عکس آماده می‌کند، با همین پوشش اجرا می‌شود: لودینگ، انصراف، خطا. */
  const run = async (task) => {
    setError('')
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      onChange(await task(ctrl.signal))
    } catch (e) {
      if (e?.name !== 'AbortError' && e?.message !== 'cancelled') {
        setError(e?.message === 'bad image' ? 'این فایل عکس خوانده نشد.' : 'ارسال عکس انجام نشد. دوباره تلاش کنید.')
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null
      setBusy(false)
    }
  }

  const accept = (file) => file && run((signal) => prepareImage(file, signal))
  const cancel = () => { abortRef.current?.abort(); setBusy(false) }

  const pick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // تا انتخابِ دوباره‌ی همان فایل هم کار کند
    accept(file)
  }

  return (
    <>
      <Field label={label} hint={value || busy ? '' : hint}>
        {busy ? (
          <div className="flex items-center gap-3 rounded-xl border border-gold-500/30 bg-gold-500/5 px-3 py-3">
            <Loader2 size={16} className="animate-spin text-gold-300" />
            <span className="flex-1 text-[12px] text-gold-200">در حال ارسال عکس…</span>
            <button
              type="button"
              onClick={cancel}
              className="rounded-lg border border-line px-2 py-1 text-[11px] text-gray-400 hover:text-neg"
            >
              انصراف
            </button>
          </div>
        ) : value ? (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-ink-850 p-2">
            <button type="button" onClick={() => setView(true)} className="shrink-0" title="مشاهده تصویر">
              <img src={value} alt="" className="h-16 w-16 rounded-lg object-cover ring-gold-500/40 hover:ring-2" />
            </button>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setView(true)}
                className="flex items-center gap-1 text-[11px] text-info hover:underline"
              >
                <Eye size={12} /> مشاهده تصویر
              </button>
              {isInlineImage(value) && (
                <p className="mt-0.5 text-[10px] text-gray-500 nums">حدود {dataUrlKb(value)} کیلوبایت</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onChange(null)}
              title="حذف عکس"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"
            >
              <X size={15} />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCam(true)}
              className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-ink-850 px-3 py-3 text-[12px] text-gray-400 transition hover:border-gold-500/40 hover:text-gold-200"
            >
              <Camera size={16} /> گرفتن عکس
            </button>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-ink-850 px-3 py-3 text-[12px] text-gray-400 transition hover:border-gold-500/40 hover:text-gold-200">
              <ImagePlus size={16} /> انتخاب از گالری
              <input type="file" accept="image/*" className="hidden" onChange={pick} />
            </label>
          </div>
        )}
        {error && <span className="mt-1 block text-[11px] text-neg">{error}</span>}
      </Field>

      {cam && (
        <CameraCapture
          onClose={() => setCam(false)}
          onCapture={(canvas) => { setCam(false); run((signal) => prepareCanvas(canvas, signal)) }}
          onFile={(file) => { setCam(false); accept(file) }}
        />
      )}
      <ImageViewer src={view ? value : null} onClose={() => setView(false)} />
    </>
  )
}

/** پنجره‌ی دوربین — تصویرِ زنده + دکمه‌ی عکس‌گرفتن، با پیش‌نمایش و امکانِ گرفتنِ دوباره. */
function CameraCapture({ onClose, onCapture, onFile }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const fileRef = useRef(null)
  const shotRef = useRef(null)      // بومِ عکسِ گرفته‌شده، تا دوباره فشرده نشود
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        // دوربینِ پشت؛ اگر نبود هر دوربینی که هست
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
      } catch {
        if (!cancelled) setError('دسترسی به دوربین ممکن نشد. می‌توانید از گالری انتخاب کنید.')
      }
    })()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const take = () => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    // همان‌جا کوچک می‌شود تا حجمِ ارسالی کم بماند
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(v.videoWidth * scale)
    canvas.height = Math.round(v.videoHeight * scale)
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height)
    shotRef.current = canvas
    setPreview(canvas.toDataURL('image/jpeg', 0.7)) // فقط برای پیش‌نمایش
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-ink-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="text-sm font-medium text-gray-100">گرفتن عکس</span>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gray-200">
            <X size={16} />
          </button>
        </div>

        <div className="bg-black">
          {preview ? (
            <img src={preview} alt="" className="max-h-[60vh] w-full object-contain" />
          ) : (
            <video ref={videoRef} playsInline muted className="max-h-[60vh] w-full object-contain" />
          )}
        </div>

        {error && <p className="px-4 pt-3 text-[11px] text-neg">{error}</p>}

        <div className="flex gap-2 p-3">
          {preview ? (
            <>
              <Button className="flex-1" onClick={() => onCapture(shotRef.current)}><Check size={15} /> استفاده از این عکس</Button>
              <Button variant="ghost" onClick={() => { shotRef.current = null; setPreview(null) }}><RotateCcw size={15} /> دوباره</Button>
            </>
          ) : (
            <>
              <Button className="flex-1" onClick={take} disabled={!!error}><Camera size={15} /> عکس بگیر</Button>
              <Button variant="ghost" onClick={() => fileRef.current?.click()}><ImagePlus size={15} /> گالری</Button>
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }}
        />
      </div>
    </div>
  )
}
