import { useState } from 'react'
import { Archive, Trash2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Pager from '../components/Pager'
import { Badge, EmptyState, ConfirmBar } from '../components/ui'
import { archive, contacts } from '../api'
import { useServerPage } from '../hooks/useServerPage'
import { formatRial, formatNumber, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'
import { MODE } from '../domain/products'

const MODE_TONE = { [MODE.RECEIVE]: 'info', [MODE.PAY]: 'neg', [MODE.BUY]: 'pos', [MODE.SELL]: 'gold' }

export default function ArchivePage({ embedded = false }) {

  // بایگانی موقعِ ورود بارگذاری نمی‌شود؛ همین‌جا که باز شد گرفته می‌شود
  // فقط همان صفحه از سرور خوانده می‌شود، نه کلِ بایگانی
  const { rows: items, total, loading, error, page, pageCount, setPage } = useServerPage(
    ({ page: p, perPage }) => archive.page({ page: p, perPage }), [], 25
  )
  const cs = contacts.list()
  const nameOf = (id) => cs.find((c) => c.id === id)?.name || '—'
  const [confirmDel, setConfirmDel] = useState(null)

  return (
    <div>
      {!embedded && <PageHeader icon={Archive} title="بایگانی ریزمعاملات" subtitle="ریزمعاملات حذف‌شده" />}
      {error ? (
        <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] text-neg">{error}</p>
      ) : loading && items.length === 0 ? (
        <EmptyState icon={Archive} title="در حال بارگذاری بایگانی…" />
      ) : total === 0 ? (
        <EmptyState icon={Archive} title="بایگانی خالی است" />
      ) : (
        <div className="space-y-2">
          {items.map((t) => (
            <div key={t.id} className="card flex items-center justify-between p-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={MODE_TONE[t.mode]}>{t.mode}</Badge>
                  <span className="truncate text-sm text-gray-200">{t.productName}</span>
                  <Badge tone={t.scope === 'market' ? 'info' : 'default'}>{t.scope === 'market' ? 'بازار' : 'داشبورد'}</Badge>
                </div>
                <p className="mt-1 text-[11px] text-gray-500 nums">
                  {nameOf(t.contactId)} · میزان {formatNumber(t.quantity, { maxFrac: 3 })}
                  {(t.mode === MODE.BUY || t.mode === MODE.SELL) && ` · ${formatRial(t.amount)}`} · حذف: {formatJalali(t.deletedAt)}
                </p>
              </div>
              <button onClick={() => setConfirmDel(t)} className="rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      )}
      {pageCount > 1 && <Pager page={page} pageCount={pageCount} onChange={setPage} />}
      {total > 0 && <p className="mt-2 text-center text-[11px] text-gray-500 nums">{toFaDigits(total)} ردیف</p>}
      <ConfirmBar open={!!confirmDel} message="این رکورد برای همیشه حذف شود؟" onConfirm={() => { archive.remove(confirmDel.id); setConfirmDel(null) }} onCancel={() => setConfirmDel(null)} />
    </div>
  )
}
