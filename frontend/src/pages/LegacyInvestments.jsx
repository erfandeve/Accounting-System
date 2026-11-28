import { useState } from 'react'
import { History, Trash2, Users } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Pager from '../components/Pager'
import { usePaged } from '../hooks/usePaged'
import { Badge, EmptyState, StatCard, ConfirmBar } from '../components/ui'
import { investments, contacts } from '../api'
import { useDB } from '../hooks/useDB'
import { formatNumber, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'
import { displayIncome } from '../domain/investmentDisplay'

export default function LegacyInvestments() {
  useDB()
  const list = [...investments.legacyList()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  // فهرست می‌تواند بلند باشد؛ هر بار یک صفحه ساخته می‌شود (آمارِ بالا روی کلِ فهرست است)
  const { items, page, pageCount, setPage } = usePaged(list, 25)
  const cs = contacts.list()
  const nameOf = (id) => cs.find((c) => c.id === id)?.name || '—'
  const [confirmDel, setConfirmDel] = useState(null)

  const totalIncome = list.reduce((s, i) => s + displayIncome(i.income), 0)

  return (
    <div>
      <PageHeader icon={History} title="سرمایه‌گذاری‌های پیشین" subtitle="سرمایه‌گذاری‌های قدیمی — خارج از موجودی و لیست‌های جاری" />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="تعداد" value={toFaDigits(list.length)} icon={History} />
        <StatCard label="سرمایه‌گذارها" value={toFaDigits(new Set(list.map((i) => i.contactId)).size)} icon={Users} />
        <StatCard label="جمع درآمد" tone="pos" value={formatNumber(totalIncome, { maxFrac: 0 })} />
      </div>

      {list.length === 0 ? (
        <EmptyState icon={History} title="سرمایه‌گذاری پیشینی ثبت نشده" hint="هنگام ثبت سرمایه‌گذاری، گزینه‌ی «قدیمی» را بزنید" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="text-xs text-gray-500">
              <tr className="border-b border-line">
                <th className="p-3 font-medium">مخاطب</th>
                <th className="p-3 font-medium">نوع سرمایه</th>
                <th className="p-3 font-medium">مقدار</th>
                <th className="p-3 font-medium">سود ماهانه</th>
                <th className="p-3 font-medium">تعداد ماه</th>
                <th className="p-3 font-medium">درآمد</th>
                <th className="p-3 font-medium">تاریخ</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody className="nums">
              {items.map((i) => (
                <tr key={i.id} className="border-b border-line/50 last:border-0">
                  <td className="p-3 text-gray-200">{nameOf(i.contactId)}</td>
                  <td className="p-3 text-gray-300">{i.productName} <Badge tone="gold">قدیمی</Badge></td>
                  <td className="p-3 text-gray-300">{formatNumber(i.amount, { maxFrac: 3 })}</td>
                  <td className="p-3 text-gray-400">{toFaDigits(i.monthlyRate)}٪</td>
                  <td className="p-3 text-gray-400">{toFaDigits(i.months)}</td>
                  <td className={`p-3 font-medium ${i.income >= 0 ? 'text-pos' : 'text-neg'}`}>{formatNumber(displayIncome(i.income), { maxFrac: 0 })}</td>
                  <td className="p-3 text-gray-500 text-xs">{formatJalali(i.createdAt)}</td>
                  <td className="p-3">
                    <button onClick={() => setConfirmDel(i)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 && <Pager page={page} pageCount={pageCount} onChange={setPage} />}
      <ConfirmBar open={!!confirmDel} message="این سرمایه‌گذاری پیشین حذف شود؟" onConfirm={() => { investments.remove(confirmDel.id); setConfirmDel(null) }} onCancel={() => setConfirmDel(null)} />
    </div>
  )
}
