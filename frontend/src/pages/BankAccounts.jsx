import { useState, useEffect } from 'react'
import { Landmark, Plus, Trash2, Pencil, Check, X, List } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Input, Badge, EmptyState, ConfirmBar } from '../components/ui'
import { bankAccounts, getReport } from '../api'
import { useDB } from '../hooks/useDB'
import { toFaDigits, formatRial, formatSheba, formatCardNumber, formatAccountNumber, normalizeSheba, onlyDigits } from '../lib/format'
import OwnerSelect, { ownerLabel } from '../components/OwnerSelect'
import MovementsModal from '../components/MovementsModal'
import ShareAccount from '../components/ShareAccount'

export default function BankAccounts() {
  useDB()
  const list = bankAccounts.list()
  const report = getReport()
  const boxes = report.boxes || []
  const flows = report.accountFlows || []
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  // صندوقی که گردشش باز است — صندوقِ نقد یا یکی از حساب‌ها
  const [showing, setShowing] = useState(null)

  return (
    <div>
      <PageHeader
        icon={Landmark}
        title="حساب‌های بانکی"
        subtitle="حساب‌هایی که در کارگاه، بازار و گزارشات انتخاب می‌شوند"
        actions={<Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus size={16} /> حساب جدید</Button>}
      />

      {/* موجودی صندوق‌ها: صندوق نقد + هر حساب بانکی */}
      {boxes.length > 0 && (
        <div className="mb-5 card p-4">
          <h3 className="mb-1 text-sm font-semibold text-gold-200">موجودی صندوق‌ها</h3>
          <p className="mb-3 text-[11px] text-gray-500">روی هر صندوق بزنید تا تمامِ تراکنش‌هایش را ببینید</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {boxes.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setShowing({ id: b.id, kind: b.kind, title: b.title })}
                className={`rounded-xl border p-3 text-right transition hover:border-gold-500/50 ${b.kind === 'cash' ? 'border-gold-500/30 bg-gold-500/8' : 'border-line bg-ink-850'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-300">{b.title}</span>
                  <span className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] ${b.kind === 'cash' ? 'bg-gold-500/20 text-gold-200' : 'bg-white/5 text-gray-400'}`}>
                    <List size={10} /> {b.kind === 'cash' ? 'نقد' : 'حساب'}
                  </span>
                </div>
                <p className={`mt-1.5 nums text-lg font-bold ${b.balance < 0 ? 'text-neg' : 'text-gold-300'}`}>{formatRial(b.balance)}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* گردش حساب‌ها در این ماه */}
      {flows.length > 0 && (
        <div className="mb-5 card p-4">
          <h3 className="mb-3 text-sm font-semibold text-gold-200">گردش حساب‌ها در این ماه</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="text-xs text-gray-500">
                <tr className="border-b border-line">
                  <th className="p-2 font-medium">حساب</th>
                  <th className="p-2 font-medium">ورودی</th>
                  <th className="p-2 font-medium">خروجی</th>
                  <th className="p-2 font-medium">خالص</th>
                </tr>
              </thead>
              <tbody className="nums">
                {flows.map((a) => (
                  <tr key={a.id} className="border-b border-line/50 last:border-0">
                    <td className="p-2 text-gray-200">{a.title}</td>
                    <td className="p-2 text-pos">{formatRial(a.in)}</td>
                    <td className="p-2 text-neg">{formatRial(a.out)}</td>
                    <td className={`p-2 font-medium ${a.net >= 0 ? 'text-gold-300' : 'text-neg'}`}>{formatRial(a.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState icon={Landmark} title="حسابی ثبت نشده" hint="اولین حساب بانکی را اضافه کنید" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((a) => (
            <div key={a.id} className={`card p-4 ${a.isActive === false ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="font-medium text-gray-100">{a.title}</p>
                  {a.bankName && <p className="text-[11px] text-gray-500">{a.bankName}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {a.isActive === false ? <Badge tone="neg">غیرفعال</Badge> : <Badge tone="pos"><Check size={11} /> فعال</Badge>}
                  {/* فرستادنِ مشخصاتِ حساب برای طرفِ حساب */}
                  <ShareAccount account={a} title={a.title} label={null} />
                  <button onClick={() => setShowing({ id: a.id, kind: 'account', title: a.title })} title="تراکنش‌های این حساب" className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"><List size={15} /></button>
                  <button onClick={() => { setEditing(a); setOpen(true) }} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"><Pencil size={15} /></button>
                  <button onClick={() => setConfirmDel(a)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={15} /></button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] text-gray-400 nums">
                {a.accountNumber && <span>شماره حساب: {toFaDigits(formatAccountNumber(a.accountNumber))}</span>}
                {a.cardNumber && <span>کارت: {toFaDigits(formatCardNumber(a.cardNumber))}</span>}
                {a.sheba && <span dir="ltr" className="text-right">{toFaDigits(formatSheba(a.sheba))}</span>}
                {a.holderName && <span>به‌نام: {a.holderName}</span>}
                {a.contactId && <span className="text-info">متصل به {ownerLabel(a.contactId)}</span>}
              </div>
              <button
                onClick={() => setShowing({ id: a.id, kind: 'account', title: a.title })}
                className="mt-2.5 w-full rounded-lg border border-line bg-ink-850 py-1.5 text-[11px] text-gray-300 transition hover:border-gold-500/40 hover:text-gold-200"
              >
                مشاهده‌ی تمام تراکنش‌ها
              </button>
            </div>
          ))}
        </div>
      )}

      <MovementsModal
        open={!!showing}
        title={`تراکنش‌های «${showing?.title || ''}»`}
        subtitle="موجودیِ فعلی"
        // صندوقِ نقد حسابِ بانکی نیست و مسیرِ خودش را دارد
        load={() => (showing?.kind === 'cash' ? bankAccounts.cashMovements() : bankAccounts.movements(showing.id))}
        canDelete
        onClose={() => setShowing(null)}
      />

      <AccountFormModal open={open} editing={editing} onClose={() => { setOpen(false); setEditing(null) }} />
      <ConfirmBar
        open={!!confirmDel}
        message={`حساب «${confirmDel?.title}» حذف شود؟`}
        onConfirm={() => { bankAccounts.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

// فیلدِ درشتِ شماره‌ها — کارت/حساب/شبا باید کامل و یک‌خطی دیده شوند
const bigField =
  'nums w-full rounded-xl border border-line bg-ink-850 px-3.5 py-3 text-base tracking-wider text-gray-100 placeholder:text-gray-600 outline-none transition focus:border-gold-500/60 focus:ring-2 focus:ring-gold-500/15'

function AccountFormModal({ open, editing, onClose }) {
  const empty = { title: '', bankName: '', accountNumber: '', cardNumber: '', sheba: '', holderName: '', contactId: '', isActive: true }
  const [form, setForm] = useState(empty)

  useEffect(() => {
    if (open) setForm(editing ? { ...empty, ...editing } : empty)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing])

  const canSubmit = form.title.trim()
  const submit = () => {
    if (!canSubmit) return
    const payload = {
      title: form.title, bankName: form.bankName, accountNumber: form.accountNumber,
      cardNumber: form.cardNumber, sheba: form.sheba, holderName: form.holderName, isActive: form.isActive,
      contactId: form.contactId || null,
    }
    if (editing) bankAccounts.update(editing.id, payload)
    else bankAccounts.add(payload)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'ویرایش حساب' : 'حساب بانکی جدید'}
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit}>{editing ? 'ذخیره' : 'ثبت حساب'}</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="عنوان حساب" hint="مثلاً «صندوق فروشگاه» یا «ملت - جاری»">
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="نام بانک"><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>
          <Field label="به‌نام"><Input value={form.holderName} onChange={(e) => setForm({ ...form, holderName: e.target.value })} /></Field>
        </div>
        {/* هر سه شماره تمام‌عرض و درشت‌اند: باید یک‌جا دیده شوند تا اشتباه وارد نشوند */}
        <Field label="شماره حساب" hint="دو رقمِ اول جدا، بعد چهارتا چهارتا">
          <input
            value={formatAccountNumber(form.accountNumber)}
            onChange={(e) => setForm({ ...form, accountNumber: onlyDigits(e.target.value, 30) })}
            inputMode="numeric"
            dir="ltr"
            placeholder="00 0000 0000 0000"
            className={bigField}
          />
        </Field>
        <Field label="شماره کارت" hint="۱۶ رقم">
          <input
            value={formatCardNumber(form.cardNumber)}
            onChange={(e) => setForm({ ...form, cardNumber: onlyDigits(e.target.value, 19) })}
            inputMode="numeric"
            dir="ltr"
            placeholder="0000 0000 0000 0000"
            className={bigField}
          />
        </Field>
        <Field label="شماره شبا" hint="۲۴ رقم بعد از IR">
          <div className="flex items-stretch gap-0" dir="ltr">
            <span className="grid shrink-0 place-items-center rounded-r-xl border border-l-0 border-line bg-ink-800 px-3 text-sm font-bold text-gold-300">IR</span>
            <input
              value={formatSheba(form.sheba).replace(/^IR /, '')}
              onChange={(e) => setForm({ ...form, sheba: normalizeSheba(e.target.value) })}
              inputMode="numeric"
              placeholder="00 0000 0000 0000 0000 0000 00"
              className={`${bigField} min-w-0 rounded-r-none text-[13px]`}
            />
          </div>
        </Field>
        <Field
          label="این حساب مالِ کیست؟"
          hint="اگر حسابِ یکی از پرسنل یا همکارهاست، هر پولی که به آن ریخته یا از آن پرداخت شود در دفترِ همان نفر دیده می‌شود"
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
          <span className="text-sm text-gray-200">حساب فعال است</span>
        </button>
      </div>
    </Modal>
  )
}
