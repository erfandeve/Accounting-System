import { X, Download, Share2 } from 'lucide-react'

/** اشتراک‌گذاری تصویر؛ اگر مرورگر پشتیبانی نکرد در تبِ جدید باز می‌شود. */
async function shareImage(src) {
  try {
    const blob = await (await fetch(src)).blob()
    const file = new File([blob], 'image.png', { type: blob.type || 'image/png' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] })
      return
    }
  } catch {
    /* به بازکردن در تبِ جدید برمی‌گردیم */
  }
  window.open(src, '_blank', 'noopener')
}

/**
 * نمایشِ تصویرِ ثبت‌شده‌ی یک مورد (فاکتور، ریزمعامله، رسید و…).
 * با src خالی چیزی رندر نمی‌شود.
 */
export default function ImageViewer({ src, onClose, title = 'تصویر ثبت‌شده' }) {
  if (!src) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-ink-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="text-sm font-medium text-gray-100">{title}</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => shareImage(src)}
              title="اشتراک‌گذاری"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"
            >
              <Share2 size={16} />
            </button>
            <a
              href={src}
              target="_blank"
              rel="noreferrer"
              title="بازکردن در تبِ جدید"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"
            >
              <Download size={16} />
            </a>
            <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gray-200">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="bg-black">
          <img src={src} alt="" className="max-h-[75vh] w-full object-contain" />
        </div>
      </div>
    </div>
  )
}
