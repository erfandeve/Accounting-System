import { useState } from 'react'
import { PiggyBank, Trash2, Plus, ArrowRightLeft, Minus, X } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Badge, EmptyState, ConfirmBar } from '../components/ui'
import { investmentLogs } from '../api'
import { useServerPage } from '../hooks/useServerPage'
import Pager from '../components/Pager'
import { formatJalali } from '../lib/jalali'
import { formatNumber, toFaDigits } from '../lib/format'

const TYPE_META = {
  create: { tone: 'pos', icon: Plus, label: 'ثبت' },
  add: { tone: 'info', icon: Plus, label: 'افزایش' },
  convert: { tone: 'gold', icon: ArrowRightLeft, label: 'تبدیل' },
  withdraw: { tone: 'neg', icon: Minus, label: 'برداشت' },
  'withdraw-all': { tone: 'neg', icon: X, label: 'برداشت کامل' },
  delete: { tone: 'neg', icon: Trash2, label: 'حذف' },
  'income-add': { tone: 'pos', icon: Plus, label: 'افزودن درآمد' },
  'income-withdraw': { tone: 'neg', icon: Minus, label: 'برداشت درآمد' },
}

export default function InvestmentArchive({ embedded = false }) {
  /*
   | فقط همان صفحه از سرور خوانده می‌شود.
   |
   | این بایگانی سریع‌ترین جدولِ در حالِ رشدِ سامانه است؛ پیش از این کلش در
   | مرورگر می‌نشست (هم موقعِ ورود، هم بعد از هر نوشتن) و همه‌ی کارت‌هایش
   | ساخته می‌شد. حالا بیست‌وپنج‌تا در هر صفحه، مستقیم از دیتابیس.
   */
  const { rows, total, loading, error, page, pageCount, setPage } = useServerPage(
    ({ page: p, perPage }) => investmentLogs.page({ page: p, perPage }), [], 25
  )
  const items = rows
  const [confirmDel, setConfirmDel] = useState(null)

  return (
    <div>
      {!embedded && <PageHeader icon={PiggyBank} title="بایگانی سرمایه‌گذاری" subtitle="لاگ تمام رویدادهای سرمایه‌گذاری" />}
      {error ? (
        <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] text-neg">{error}</p>
      ) : loading && items.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">در حال خواندن…</p>
      ) : total === 0 ? (
        <EmptyState icon={PiggyBank} title="رویدادی ثبت نشده" />
      ) : (
        <div className="space-y-2">
          {items.map((l) => {
            const meta = TYPE_META[l.type] || { tone: 'default', icon: PiggyBank, label: l.type }
            const Icon = meta.icon
            return (
              <div key={l.id} className="card flex items-center gap-3 p-4">
                <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/5 text-gray-300`}><Icon size={16} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <span className="text-[11px] text-gray-500 nums">{formatJalali(l.createdAt, true)}</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-gray-200">{l.text}</p>
                </div>
                <button onClick={() => setConfirmDel(l)} className="rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={16} /></button>
              </div>
            )
          })}
        </div>
      )}
      {pageCount > 1 && <Pager page={page} pageCount={pageCount} onChange={setPage} />}
      {total > 0 && (
        <p className="mt-2 text-center text-[11px] text-gray-500 nums">{toFaDigits(total)} رویداد</p>
      )}
      <ConfirmBar open={!!confirmDel} message="این رکورد بایگانی حذف شود؟" onConfirm={() => { investmentLogs.remove(confirmDel.id); setConfirmDel(null) }} onCancel={() => setConfirmDel(null)} />
    </div>
  )
}

