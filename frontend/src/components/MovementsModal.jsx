import { useEffect, useState } from 'react'
import { Wallet, Trash2, Loader2, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Modal, Badge, EmptyState, ConfirmBar } from './ui'
import { settlements as settlementsApi } from '../api'
import { formatRialExact, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'

/**
 * ریزِ گردشِ یک صندوق/حساب/روشِ پرداخت — خط به خط: کِی، بابتِ چه، مالِ که، چه‌قدر.
 *
 * خطوط را خودِ سرور می‌سازد (AccountMovements) و جمعشان دقیقاً همان موجودیِ
 * خزانه است؛ اینجا فقط نمایش داده می‌شوند. خطی که از یک تسویه آمده باشد شناسه‌ی
 * همان تسویه را همراه دارد، پس می‌شود از همین‌جا حذفش کرد — حذف از مسیرِ خودِ
 * تسویه انجام می‌شود تا اثرش روی دفترِ طرفِ حساب هم برگردد.
 */
export default function MovementsModal({ open, title, subtitle, load, onClose, canDelete = false }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(null)

  const fetch = async () => {
    setBusy(true); setError('')
    try {
      setData(await load())
    } catch (e) {
      setError(e?.message || 'خواندنِ گردش انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!open) { setData(null); setError(''); return }
    fetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, title])

  const remove = async () => {
    const id = confirmDel?.ref?.id
    setConfirmDel(null)
    if (!id) return
    await settlementsApi.remove(id)
    fetch()
  }

  const lines = data?.lines || []

  return (
    <>
      <Modal open={open} onClose={onClose} title={title} size="lg">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-500/25 bg-gold-500/[0.07] px-3 py-2.5">
            <span className="text-xs text-gray-300">{subtitle || 'جمعِ خطوط'}</span>
            <span className={`nums text-base font-bold ${(data?.balance || 0) < 0 ? 'text-neg' : 'text-gold-300'}`}>
              {(data?.balance || 0) < 0 ? '−' : ''}{formatRialExact(Math.abs(data?.balance || 0))}
            </span>
          </div>

          {busy && (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-400">
              <Loader2 size={16} className="animate-spin" /> در حال خواندن…
            </div>
          )}
          {!!error && <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] text-neg">{error}</p>}

          {!busy && !error && lines.length === 0 && (
            <EmptyState icon={Wallet} title="تراکنشی ثبت نشده" hint="هنوز پولی از این‌جا رد نشده است" />
          )}

          {!busy && lines.length > 0 && (
            <>
              <p className="text-[11px] text-gray-500 nums">
                {toFaDigits(data.count)} تراکنش
                {data.count > lines.length && ` — ${toFaDigits(lines.length)} موردِ آخر نشان داده شده`}
              </p>
              <div className="space-y-2">
                {lines.map((l, i) => (
                  <div key={i} className="flex items-start gap-2.5 rounded-xl border border-line bg-ink-850 p-2.5">
                    <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${l.amount >= 0 ? 'bg-pos/12 text-pos' : 'bg-neg/12 text-neg'}`}>
                      {l.amount >= 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] leading-6 text-gray-100">{l.title}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                        <Badge>{l.source}</Badge>
                        <span className="nums">{l.date ? formatJalali(l.date, true) : '—'}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {/* علامت جلوی عدد نوشته می‌شود، وگرنه منفی در چیدمانِ راست‌به‌چپ ته عدد می‌افتد */}
                      <span className={`nums text-[13px] font-medium ${l.amount >= 0 ? 'text-pos' : 'text-neg'}`}>
                        {l.amount < 0 ? '−' : '+'}{formatRialExact(Math.abs(l.amount))}
                      </span>
                      {canDelete && l.ref?.kind === 'settlement' && (
                        <button
                          onClick={() => setConfirmDel(l)}
                          title="حذفِ این تسویه"
                          className="rounded-lg p-1.5 text-gray-500 transition hover:bg-neg/10 hover:text-neg"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmBar
        open={!!confirmDel}
        message={`«${confirmDel?.title}» به مبلغ ${formatRialExact(confirmDel?.amount || 0)} حذف شود؟ اثرش روی دفترِ طرفِ حساب هم برمی‌گردد.`}
        onConfirm={remove}
        onCancel={() => setConfirmDel(null)}
      />
    </>
  )
}
