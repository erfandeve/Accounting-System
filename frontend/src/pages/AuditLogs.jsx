import { useEffect, useMemo, useState } from 'react'
import { ScrollText, ChevronDown, Search, RotateCcw, User as UserIcon } from 'lucide-react'
import { motion } from 'framer-motion'
import PageHeader from '../components/PageHeader'
import { Badge, Button, EmptyState, Select, Input } from '../components/ui'
import JalaliDatePicker from '../components/JalaliDatePicker'
import { auditLogs } from '../api'
import { toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'

// نامِ فارسیِ کنش‌ها
const ACTION_LABELS = {
  created: 'ثبت',
  updated: 'ویرایش',
  deleted: 'حذف',
  login: 'ورود',
  logout: 'خروج',
  login_failed: 'ورود ناموفق',
  settle: 'ریز پرداخت',
  settle_invoice: 'پرداخت فاکتور',
  revert_to_draft: 'بازگشت به پیش‌نویس',
  finalize_market: 'ثبت نهایی بازار',
  invoice_final_price: 'قیمت نهایی فاکتور',
}

const ACTION_TONE = {
  created: 'pos',
  updated: 'gold',
  deleted: 'neg',
  login: 'info',
  logout: 'default',
  login_failed: 'neg',
  settle: 'gold',
  settle_invoice: 'gold',
  revert_to_draft: 'neg',
  finalize_market: 'pos',
  invoice_final_price: 'gold',
}

const actionLabel = (a) => ACTION_LABELS[a] || a

const EMPTY_FILTERS = { userId: '', action: '', entityType: '', q: '', from: '', to: '' }

export default function AuditLogs() {
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [fromIso, setFromIso] = useState(null)
  const [toIso, setToIso] = useState(null)
  const [meta, setMeta] = useState({ users: [], actions: [], entities: [], labels: {} })
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState({})

  useEffect(() => {
    auditLogs.filters().then(setMeta).catch(() => {})
  }, [])

  const load = async (p = 1) => {
    setBusy(true)
    try {
      const res = await auditLogs.list({
        page: p,
        per_page: 50,
        user_id: filters.userId,
        action: filters.action,
        entity_type: filters.entityType,
        q: filters.q,
        from: filters.from,
        to: filters.to,
      })
      setRows(res?.data || [])
      setPage(res?.current_page || 1)
      setLastPage(res?.last_page || 1)
      setTotal(res?.total || 0)
    } catch {
      setRows([])
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load(1) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])

  const entityLabel = (t) => meta.labels?.[t] || t || '—'
  const hasFilter = useMemo(
    () => Object.values(filters).some((v) => v !== ''),
    [filters]
  )

  const reset = () => {
    setFilters(EMPTY_FILTERS)
    setFromIso(null)
    setToIso(null)
    setTimeout(() => load(1), 0)
  }

  return (
    <div>
      <PageHeader
        icon={ScrollText}
        title="گزارش فعالیت‌ها"
        subtitle="چه کسی، چه کاری، روی چه رکوردی و در چه زمانی — سابقه‌ی کاملِ تغییرات"
      />

      {/* فیلترها */}
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">کاربر</label>
          <Select value={filters.userId} onChange={(e) => setFilters({ ...filters, userId: e.target.value })}>
            <option value="">همه‌ی کاربران</option>
            {meta.users?.map((u) => (
              <option key={u.user_id} value={u.user_id}>{u.user_name || `#${u.user_id}`}</option>
            ))}
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">نوع فعالیت</label>
          <Select value={filters.action} onChange={(e) => setFilters({ ...filters, action: e.target.value })}>
            <option value="">همه</option>
            {meta.actions?.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">بخش</label>
          <Select value={filters.entityType} onChange={(e) => setFilters({ ...filters, entityType: e.target.value })}>
            <option value="">همه‌ی بخش‌ها</option>
            {meta.entities?.map((t) => <option key={t} value={t}>{entityLabel(t)}</option>)}
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">از تاریخ</label>
          <JalaliDatePicker
            value={fromIso}
            onChange={(iso) => { setFromIso(iso); setFilters((f) => ({ ...f, from: iso ? iso.slice(0, 10) : '' })) }}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">تا تاریخ</label>
          <JalaliDatePicker
            value={toIso}
            onChange={(iso) => { setToIso(iso); setFilters((f) => ({ ...f, to: iso ? iso.slice(0, 10) : '' })) }}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">جست‌وجو</label>
          <Input
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && load(1)}
            placeholder="شرح، نام کاربر یا شماره فاکتور…"
          />
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => load(1)} disabled={busy}>
          <Search size={15} /> {busy ? 'در حال جست‌وجو…' : 'اعمال فیلتر'}
        </Button>
        {hasFilter && (
          <Button size="sm" variant="ghost" onClick={reset}><RotateCcw size={14} /> پاک‌کردن</Button>
        )}
        <span className="text-[11px] text-gray-500 nums">{toFaDigits(total)} رکورد</span>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="فعالیتی مطابق فیلتر یافت نشد" />
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const isOpen = !!open[r.id]
            const hasDiff = r.before || r.after || r.context
            return (
              <div key={r.id} className="card overflow-hidden">
                <button
                  onClick={() => hasDiff && setOpen((o) => ({ ...o, [r.id]: !isOpen }))}
                  className="flex w-full items-start gap-2 px-3 py-2.5 text-right"
                >
                  {hasDiff ? (
                    <motion.span animate={{ rotate: isOpen ? 180 : 0 }} className="mt-0.5 shrink-0 text-gray-400">
                      <ChevronDown size={15} />
                    </motion.span>
                  ) : (
                    <span className="w-[15px] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={ACTION_TONE[r.action] || 'default'}>{actionLabel(r.action)}</Badge>
                      {r.entity_type && <Badge tone="default">{entityLabel(r.entity_type)}</Badge>}
                      <span className="min-w-0 truncate text-[12px] text-gray-200">{r.summary || '—'}</span>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500 nums">
                      <span className="flex items-center gap-1">
                        <UserIcon size={11} /> {r.user_name || '—'}
                        {r.user_role === 'super' && <span className="text-gold-300">(سوپرادمین)</span>}
                      </span>
                      <span>· {toFaDigits(formatJalali(r.created_at))}</span>
                      <span>· {toFaDigits(String(r.created_at).slice(11, 16))}</span>
                      {r.ip && <span>· {toFaDigits(r.ip)}</span>}
                    </p>
                  </div>
                </button>

                {isOpen && hasDiff && (
                  <div className="anim-expand space-y-2 border-t border-line px-3 py-2.5">
                    {r.before && <DiffBlock title="مقدار قبلی" data={r.before} tone="neg" />}
                    {r.after && <DiffBlock title="مقدار جدید" data={r.after} tone="pos" />}
                    {r.context && <DiffBlock title="اطلاعات مرتبط" data={r.context} tone="info" />}
                    <p className="text-[10px] text-gray-600 nums">
                      {r.method} /{r.route} · شناسه رکورد: {r.entity_id ?? '—'}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* صفحه‌بندی */}
      {lastPage > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button size="sm" variant="ghost" disabled={page <= 1 || busy} onClick={() => load(page - 1)}>قبلی</Button>
          <span className="text-[11px] text-gray-400 nums">
            صفحه {toFaDigits(page)} از {toFaDigits(lastPage)}
          </span>
          <Button size="sm" variant="ghost" disabled={page >= lastPage || busy} onClick={() => load(page + 1)}>بعدی</Button>
        </div>
      )}
    </div>
  )
}

/** نمایشِ کلید/مقدارِ یک بخش از تغییرات. */
function DiffBlock({ title, data, tone }) {
  const entries = Object.entries(data || {})
  if (!entries.length) return null
  const border = tone === 'neg' ? 'border-neg/25' : tone === 'pos' ? 'border-pos/25' : 'border-line'
  return (
    <div className={`rounded-lg border ${border} bg-ink-850/60 px-3 py-2`}>
      <p className="mb-1 text-[10px] text-gray-500">{title}</p>
      <div className="space-y-0.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-start gap-2 text-[11px]">
            <span className="shrink-0 text-gray-500">{k}:</span>
            <span className="min-w-0 flex-1 break-words text-gray-300 nums">
              {v === null || v === undefined
                ? '—'
                : typeof v === 'object'
                  ? JSON.stringify(v, null, 0)
                  : String(v)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
