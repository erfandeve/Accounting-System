import { useState } from 'react'
import { Receipt, Plus, Trash2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Input, NumberInput, StatCard, EmptyState, ConfirmBar } from '../components/ui'
import { expenses } from '../api'
import { useDB } from '../hooks/useDB'
import { formatRial } from '../lib/format'
import { formatJalali } from '../lib/jalali'

export default function Expenses() {
  useDB()
  const list = [...expenses.list()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  const total = list.reduce((s, e) => s + (Number(e.amount) || 0), 0)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ type: '', amount: '' })
  const [confirmDel, setConfirmDel] = useState(null)

  const submit = () => {
    if (!form.type.trim() || !form.amount) return
    expenses.add(form)
    setForm({ type: '', amount: '' })
    setOpen(false)
  }

  return (
    <div>
      <PageHeader
        icon={Receipt}
        title="هزینه‌ها"
        subtitle="ثبت و مدیریت هزینه‌های فروشگاه"
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus size={16} /> ثبت هزینه</Button>}
      />

      <div className="mb-5"><StatCard label="جمع کل هزینه‌ها" tone="neg" value={formatRial(total)} /></div>

      {list.length === 0 ? (
        <EmptyState icon={Receipt} title="هزینه‌ای ثبت نشده" />
      ) : (
        <div className="space-y-2">
          {list.map((e) => (
            <div key={e.id} className="card flex items-center justify-between p-4">
              <div>
                <p className="text-gray-100">{e.type}</p>
                <p className="mt-0.5 text-[11px] text-gray-500 nums">{formatJalali(e.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="nums font-bold text-neg">{formatRial(e.amount)}</span>
                <button onClick={() => setConfirmDel(e)} className="rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="ثبت هزینه"
        size="sm"
        footer={
          <div className="flex gap-2">
            <Button className="flex-1" onClick={submit} disabled={!form.type.trim() || !form.amount}>ثبت هزینه</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>انصراف</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="نوع هزینه"><Input value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} placeholder="مثلاً حقوق پرسنل" autoFocus /></Field>
          <Field label="مبلغ (ریال)"><NumberInput align="left" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} placeholder="۰" /></Field>
        </div>
      </Modal>

      <ConfirmBar
        open={!!confirmDel}
        message="این هزینه حذف شود؟"
        onConfirm={() => { expenses.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}
