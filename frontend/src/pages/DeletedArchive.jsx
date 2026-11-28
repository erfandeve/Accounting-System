import { useEffect, useState } from 'react'
import { Trash2, Users, PiggyBank, Search, X } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Pager from '../components/Pager'
import { usePaged } from '../hooks/usePaged'
import { Badge, EmptyState, Input } from '../components/ui'
import { deletedRecords } from '../api'
import { formatJalali } from '../lib/jalali'
import { formatNumber, formatRial, toFaDigits } from '../lib/format'
import { BASE_TYPES } from '../domain/products'

/**
 * بایگانیِ حذف‌شده‌ها — مخاطبین و سرمایه‌گذاری‌ها.
 *
 * فقط خواندنی است و از عکسی می‌آید که گزارشِ فعالیت در لحظه‌ی حذف نگه داشته،
 * پس جدولِ تازه‌ای لازم نیست و روی بقیه‌ی سیستم اثری ندارد.
 */
export default function DeletedArchive({ type = 'contacts', embedded = false }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    let alive = true
    setRows(null); setError('')
    deletedRecords.list(type)
      .then((r) => { if (alive) setRows(Array.isArray(r) ? r : []) })
      .catch((e) => { if (alive) setError(e?.message || 'خواندنِ بایگانی انجام نشد.') })
    return () => { alive = false }
  }, [type])

  const needle = q.trim().toLowerCase()
  const list = (rows || []).filter((r) => !needle
    || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(needle)))
  // بایگانی می‌تواند هزاران ردیف باشد؛ هر بار یک صفحه ساخته می‌شود
  const { items, page, pageCount, setPage } = usePaged(list, 25)

  const isContacts = type === 'contacts'
  const Icon = isContacts ? Users : PiggyBank

  return (
    <div>
      {!embedded && (
        <PageHeader
          icon={Trash2}
          title={isContacts ? 'مخاطبینِ حذف‌شده' : 'سرمایه‌گذاری‌های حذف‌شده'}
          subtitle="آنچه حذف شده — فقط برای سابقه، برگشت‌پذیر نیست"
        />
      )}

      <div className="mb-3 relative">
        <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={isContacts ? 'جستجو در نام، شماره یا کد ملی…' : 'جستجو در نامِ سرمایه‌گذار یا محصول…'}
          className="pr-9"
        />
        {q && (
          <button onClick={() => setQ('')} className="absolute left-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-500 hover:text-gray-200">
            <X size={14} />
          </button>
        )}
      </div>

      {error && <p className="mb-3 rounded-xl border border-neg/30 bg-neg/8 px-3 py-2 text-[12px] text-neg">{error}</p>}

      {rows === null ? (
        <p className="py-6 text-center text-[12px] text-gray-500">در حال خواندن…</p>
      ) : list.length === 0 ? (
        <EmptyState icon={Icon} title={isContacts ? 'مخاطبِ حذف‌شده‌ای نیست' : 'سرمایه‌گذاریِ حذف‌شده‌ای نیست'} />
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-gray-500">{toFaDigits(list.length)} مورد</p>
          {items.map((r) => (
            <div key={r.id} className="card flex items-start gap-3 p-3.5">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-neg/10 text-neg">
                <Icon size={16} />
              </div>
              <div className="min-w-0 flex-1">
                {isContacts ? <ContactRow r={r} /> : <InvestmentRow r={r} />}
                <p className="mt-1 text-[10px] text-gray-500">
                  حذف‌شده در {toFaDigits(formatJalali(r.deletedAt))}
                  {r.deletedBy ? ` · توسطِ ${r.deletedBy}` : ''}
                </p>
              </div>
            </div>
          ))}
          {pageCount > 1 && <Pager page={page} pageCount={pageCount} onChange={setPage} />}
        </div>
      )}
    </div>
  )
}

function ContactRow({ r }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-medium text-gray-100">{r.name}</span>
        {r.isStaff && <Badge tone="info">پرسنل</Badge>}
        {r.scope === 'market' && <Badge tone="gold">بازار</Badge>}
      </div>
      <p className="mt-0.5 text-[11px] text-gray-400 nums">
        {[r.phone && `تلفن: ${toFaDigits(r.phone)}`, r.nationalId && `کد ملی: ${toFaDigits(r.nationalId)}`]
          .filter(Boolean).join(' · ') || '—'}
      </p>
    </>
  )
}

function InvestmentRow({ r }) {
  const isCash = !!BASE_TYPES[r.baseType]?.isCash
  const qty = isCash ? formatRial(r.amount) : `${toFaDigits(formatNumber(r.amount, { maxFrac: 3 }))} ${r.productName}`
  const income = isCash ? formatRial(r.income) : toFaDigits(formatNumber(r.income, { maxFrac: 3 }))

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-medium text-gray-100">{r.investor || `مخاطبِ #${toFaDigits(r.contactId ?? '؟')}`}</span>
        <Badge tone="default">{r.productName}</Badge>
        {r.isLegacy && <Badge tone="gold">قدیمی</Badge>}
        {r.isForward && <Badge tone="info">سلف</Badge>}
      </div>
      <p className="mt-0.5 text-[11px] text-gray-400 nums">
        مقدار: <span className="text-gray-300">{qty}</span>
        {' · '}درآمد: <span className={r.income < 0 ? 'text-neg' : 'text-pos'}>{income}</span>
        {r.monthlyRate > 0 && <> · {toFaDigits(formatNumber(r.monthlyRate, { maxFrac: 3 }))}٪ ماهانه</>}
      </p>
      {r.startDate && (
        <p className="mt-0.5 text-[10px] text-gray-500">شروع: {toFaDigits(formatJalali(r.startDate))}</p>
      )}
    </>
  )
}
