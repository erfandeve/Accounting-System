import { useState } from 'react'
import { Share2, Check, X } from 'lucide-react'
import { formatAccountNumber, onlyDigits, toFaDigits } from '../lib/format'

/** کارت ۱۶ رقمی، چهارتا‌چهارتا */
function formatCard(v) {
  return (onlyDigits(v, 16).match(/.{1,4}/g) || []).join(' ')
}

/**
 * مشخصاتِ یک حساب به‌صورتِ متنِ آماده‌ی فرستادن.
 *
 * ارقام لاتین می‌مانند نه فارسی: گیرنده باید بتواند همین را کپی کند و در
 * اپِ بانکش بچسباند.
 */
export function accountText(acc = {}, extra = {}) {
  const holder = (acc.holderName || [acc.name, acc.family].filter(Boolean).join(' ') || '').trim()
  const card = onlyDigits(acc.cardNumber, 16)
  const sheba = onlyDigits(acc.sheba, 24)
  const number = onlyDigits(acc.accountNumber, 30)

  return [
    extra.title ? extra.title : null,
    acc.bankName ? `بانک: ${acc.bankName}` : null,
    holder ? `به نام: ${holder}` : null,
    card ? `شماره کارت: ${formatCard(card)}` : null,
    sheba ? `شبا: IR ${formatAccountNumber(sheba)}` : null,
    number ? `شماره حساب: ${formatAccountNumber(number)}` : null,
    extra.note || null,
  ].filter(Boolean).join('\n')
}

/** آیا این حساب چیزی برای فرستادن دارد؟ */
export function hasAccountInfo(acc = {}) {
  return !!(onlyDigits(acc.cardNumber, 16) || onlyDigits(acc.sheba, 24) || onlyDigits(acc.accountNumber, 30))
}

/**
 * دکمه‌ی اشتراک‌گذاریِ مشخصاتِ حساب.
 *
 * سه پله، تا هیچ‌وقت «زدم و هیچ کاری نکرد» پیش نیاید:
 *   ۱) پنجره‌ی اشتراکِ خودِ گوشی (واتساپ، پیام، …)
 *   ۲) اگر نبود، کپی در حافظه
 *   ۳) اگر آن هم نشد (مرورگرِ دسکتاپ بدونِ دسترسی)، متن را نشان می‌دهد تا
 *      کاربر خودش انتخاب و کپی کند
 */
export default function ShareAccount({ account, title = null, note = null, label = null, className = '' }) {
  const [state, setState] = useState('idle')   // idle | done | manual
  const text = accountText(account || {}, { title, note })

  if (!hasAccountInfo(account || {})) return null

  const share = async (e) => {
    e.stopPropagation()
    e.preventDefault()
    try {
      if (navigator.share) {
        await navigator.share({ text })
        setState('done')
      } else {
        await navigator.clipboard.writeText(text)
        setState('done')
      }
      setTimeout(() => setState('idle'), 1800)
    } catch (err) {
      // کاربر منصرف شد؟ چیزی نشان نده. وگرنه متن را باز کن.
      if (err?.name === 'AbortError') return
      setState('manual')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={share}
        title="فرستادن مشخصاتِ حساب"
        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-ink-900 px-2 py-1 text-[11px] text-gold-300 transition hover:bg-white/5 ${className}`}
      >
        {state === 'done' ? <Check size={13} /> : <Share2 size={13} />}
        {state === 'done' ? 'کپی شد' : (label ?? 'اشتراک')}
      </button>

      {state === 'manual' && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-3 sm:items-center"
          onClick={(e) => { e.stopPropagation(); setState('idle') }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-line bg-ink-900 p-3.5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12px] text-gold-200">مشخصاتِ حساب — انتخاب و کپی کنید</p>
              <button type="button" onClick={() => setState('idle')} className="rounded p-1 text-gray-500 hover:text-gray-200">
                <X size={14} />
              </button>
            </div>
            <textarea
              readOnly
              dir="ltr"
              value={text}
              rows={Math.min(8, text.split('\n').length + 1)}
              onFocus={(e) => e.target.select()}
              className="nums w-full resize-none rounded-xl border border-line bg-ink-850 px-3 py-2.5 text-[13px] leading-7 text-gray-100 outline-none focus:border-gold-500/60"
            />
            <p className="mt-1.5 text-[11px] text-gray-500">{toFaDigits('با Ctrl+C یا نگه‌داشتن و «Copy» بفرستید.')}</p>
          </div>
        </div>
      )}
    </>
  )
}
