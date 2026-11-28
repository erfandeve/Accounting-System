import { useState } from 'react'
import { Archive, Trash2, Hammer, FlaskConical } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Pager from '../components/Pager'
import { Badge, EmptyState, ConfirmBar } from '../components/ui'
import { archivedJobs } from '../api'
import { useServerPage } from '../hooks/useServerPage'
import { formatNumber, formatRial, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'

const KINDS = [
  { id: 'all', label: 'همه' },
  { id: 'workshop', label: 'کارگاه' },
  { id: 'lab', label: 'آزمایشگاه' },
]

export default function JobsArchive({ embedded = false }) {
  const [kind, setKind] = useState('all')
  const [confirmDel, setConfirmDel] = useState(null)

  // فقط همان صفحه از سرور، و فیلترِ نوع هم همان‌جا اعمال می‌شود
  const { rows: items, total, loading, error, page, pageCount, setPage } = useServerPage(
    ({ page: p, perPage }) => archivedJobs.page({ page: p, perPage, kind }), [kind], 25
  )

  return (
    <div>
      {!embedded && <PageHeader icon={Archive} title="بایگانی کارگاه و آزمایشگاه" subtitle="موارد حذف‌شده" />}

      <div className="mb-4 grid grid-cols-3 gap-2 sm:max-w-sm">
        {KINDS.map((k) => (
          <button
            key={k.id}
            onClick={() => setKind(k.id)}
            className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
              kind === k.id ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] text-neg">{error}</p>
      ) : loading && items.length === 0 ? (
        <EmptyState icon={Archive} title="در حال بارگذاری بایگانی…" />
      ) : total === 0 ? (
        <EmptyState icon={Archive} title="بایگانی خالی است" />
      ) : (
        <div className="space-y-2">
          {items.map((j) => (
            <div key={j.id} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={j.kind === 'workshop' ? 'gold' : 'info'}>
                      {j.kind === 'workshop' ? <Hammer size={11} /> : <FlaskConical size={11} />}
                      {j.kind === 'workshop' ? 'کارگاه' : 'آزمایشگاه'}
                    </Badge>
                    <span className="truncate text-sm text-gray-200">{j.title || '—'}</span>
                  </div>
                  <JobDetails kind={j.kind} p={j.payload || {}} />
                  <p className="mt-1 text-[10px] text-gray-600 nums">حذف: {formatJalali(j.deletedAt, true)}</p>
                </div>
                <button onClick={() => setConfirmDel(j)} className="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {pageCount > 1 && <Pager page={page} pageCount={pageCount} onChange={setPage} />}
      {total > 0 && <p className="mt-2 text-center text-[11px] text-gray-500 nums">{toFaDigits(total)} ردیف</p>}
      <ConfirmBar
        open={!!confirmDel}
        message="این رکورد بایگانی برای همیشه حذف شود؟"
        onConfirm={() => { archivedJobs.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

function JobDetails({ kind, p }) {
  if (kind === 'workshop') {
    return (
      <p className="mt-1 text-[11px] text-gray-500 nums">
        {p.workshopName && `کارگاه: ${p.workshopName} · `}
        وزن {formatNumber(p.goldWeight, { maxFrac: 3 })}گ · عیار {toFaDigits(p.karat ?? '—')} · بیعانه {formatRial(p.deposit)}
      </p>
    )
  }
  return (
    <p className="mt-1 text-[11px] text-gray-500 nums">
      {p.materialType === 'coin'
        ? `سکه: ${p.coinType || '—'} · تعداد ${toFaDigits(p.count ?? 0)}`
        : `وزن ${formatNumber(p.weight, { maxFrac: 3 })}گ${p.karat ? ` · عیار ${toFaDigits(p.karat)}` : ''}`}
    </p>
  )
}
