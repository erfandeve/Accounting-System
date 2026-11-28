import { useState, useEffect } from 'react'
import { CreditCard, Plus, Trash2, Pencil, Check, X, Clock } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import OwnerSelect, { ownerLabel } from '../components/OwnerSelect'
import { Modal, Button, Field, Input, Select, Badge, EmptyState, ConfirmBar } from '../components/ui'
import { posDevices, bankAccounts, getReport } from '../api'
import { useDB } from '../hooks/useDB'
import { toFaDigits, formatRial } from '../lib/format'
import AccountSelect from '../components/AccountSelect'

export default function PosDevices() {
  useDB()
  const list = posDevices.list()
  const accounts = bankAccounts.list()
  const posBalances = getReport().posBalances || []
  const accName = (id) => accounts.find((a) => a.id === id)?.title
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)

  return (
    <div>
      <PageHeader
        icon={CreditCard}
        title="دستگاه‌های پوز"
        subtitle="هنگام دریافت با «پوز» انتخاب می‌شوند"
        actions={<Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus size={16} /> دستگاه جدید</Button>}
      />

      {/* موجودی دستگاه‌های پوز */}
      {posBalances.length > 0 && (
        <div className="mb-5 card p-4">
          <h3 className="mb-3 text-sm font-semibold text-gold-200">موجودی دستگاه‌های پوز</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {posBalances.map((b) => (
              <div key={b.id} className="rounded-xl border border-line bg-ink-850 p-3">
                <span className="text-xs text-gray-300">{b.title}</span>
                <p className={`mt-1.5 nums text-lg font-bold ${b.balance < 0 ? 'text-neg' : 'text-gold-300'}`}>{formatRial(b.balance)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* یادآوری قانون نیمه‌شب */}
      <div className="mb-5 flex items-start gap-2 rounded-xl border border-info/25 bg-info/8 px-3 py-2.5 text-[11px] text-info">
        <Clock size={14} className="mt-0.5 shrink-0" />
        <span>مبالغ دریافتی از دستگاه پوز، فقط بعد از ساعت ۱۲ شب (نیمه‌شب) به موجودی ریالی اضافه می‌شوند.</span>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={CreditCard} title="دستگاهی ثبت نشده" hint="اولین دستگاه پوز را اضافه کنید" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((d) => (
            <div key={d.id} className={`card p-4 ${d.isActive === false ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="font-medium text-gray-100">{d.title}</p>
                  {d.bankName && <p className="text-[11px] text-gray-500">{d.bankName}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {d.isActive === false ? <Badge tone="neg">غیرفعال</Badge> : <Badge tone="pos"><Check size={11} /> فعال</Badge>}
                  <button onClick={() => { setEditing(d); setOpen(true) }} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"><Pencil size={15} /></button>
                  <button onClick={() => setConfirmDel(d)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={15} /></button>
                </div>
              </div>
              <div className="mt-2 grid gap-1 text-[11px] text-gray-400 nums">
                {d.terminalNumber && <span>شماره ترمینال: {toFaDigits(d.terminalNumber)}</span>}
                {d.bankAccountId && <span>واریز به حساب: {accName(d.bankAccountId) || '—'}</span>}
                {d.contactId && <span className="text-info">متصل به {ownerLabel(d.contactId)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      <DeviceFormModal open={open} editing={editing} onClose={() => { setOpen(false); setEditing(null) }} />
      <ConfirmBar
        open={!!confirmDel}
        message={`دستگاه «${confirmDel?.title}» حذف شود؟`}
        onConfirm={() => { posDevices.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

function DeviceFormModal({ open, editing, onClose }) {
  const empty = { title: '', terminalNumber: '', bankName: '', bankAccountId: '', contactId: '', isActive: true }
  const [form, setForm] = useState(empty)
  const accounts = bankAccounts.activeList()

  useEffect(() => {
    if (open) setForm(editing ? { ...empty, ...editing } : empty)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing])

  const canSubmit = form.title.trim()
  const submit = () => {
    if (!canSubmit) return
    const payload = {
      title: form.title,
      terminalNumber: form.terminalNumber,
      bankName: form.bankName,
      bankAccountId: form.bankAccountId || null,
      contactId: form.contactId || null,
      isActive: form.isActive,
    }
    if (editing) posDevices.update(editing.id, payload)
    else posDevices.add(payload)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'ویرایش دستگاه پوز' : 'دستگاه پوز جدید'}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit}>{editing ? 'ذخیره' : 'ثبت دستگاه'}</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="نام دستگاه" hint="مثلاً «پوز ملت - صندوق ۱»">
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="شماره ترمینال"><Input value={form.terminalNumber} onChange={(e) => setForm({ ...form, terminalNumber: e.target.value })} className="nums" /></Field>
          <Field label="نام بانک"><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>
        </div>
        <Field label="پول این دستگاه به کدام حساب می‌نشیند؟">
          <AccountSelect accounts={accounts} value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })} />
        </Field>
        <Field
          label="این پوز مالِ کیست؟"
          hint="اگر پوزِ یکی از پرسنل یا همکارهاست، هر پولی که با آن کشیده شود در دفترِ همان نفر دیده می‌شود. اگر حسابِ بانکیِ این پوز هم مالِ همان نفر است، پول یک بار حساب می‌شود، نه دو بار."
        >
          <OwnerSelect value={form.contactId} onChange={(v) => setForm({ ...form, contactId: v })} />
        </Field>
        <button
          type="button"
          onClick={() => setForm((s) => ({ ...s, isActive: !s.isActive }))}
          className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-right transition ${
            form.isActive ? 'border-gold-500/50 bg-gold-500/10' : 'border-line bg-ink-850'
          }`}
        >
          <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${form.isActive ? 'border-gold-400 bg-gold-400 text-ink-950' : 'border-gray-500'}`}>
            {form.isActive ? <Check size={14} /> : <X size={14} className="opacity-0" />}
          </span>
          <span className="text-sm text-gray-200">دستگاه فعال است</span>
        </button>
      </div>
    </Modal>
  )
}
