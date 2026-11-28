import { useState } from 'react'
import { PackagePlus, Plus, Minus, Coins } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Select, NumberInput, StatCard, EmptyState } from '../components/ui'
import { products as productsApi, inventory } from '../api'
import { BASE_TYPES, measureUnit } from '../domain/products'
import { useDB } from '../hooks/useDB'
import { formatNumber, formatRial } from '../lib/format'

export default function Inventory() {
  useDB()
  const list = productsApi.list()
  const inv = inventory.compute()
  const cashId = inventory.tomanId()
  const [open, setOpen] = useState(false)
  // dir: افزودن به موجودی یا کم‌کردن از آن — کم‌کردن همان سپرده با علامتِ منفی است
  const [form, setForm] = useState({ productId: '', quantity: '', dir: 'add' })

  const submit = () => {
    if (!form.productId || !form.quantity) return
    const qty = Math.abs(Number(form.quantity) || 0)
    if (!qty) return
    inventory.addDeposit({ productId: form.productId, quantity: form.dir === 'sub' ? -qty : qty })
    setForm({ productId: '', quantity: '', dir: 'add' })
    setOpen(false)
  }

  const unitOf = (p) => (BASE_TYPES[p.baseType]?.isCash ? 'ریال' : measureUnit(BASE_TYPES[p.baseType]?.measure))

  return (
    <div>
      <PageHeader
        icon={PackagePlus}
        title="ثبت موجودی / سپرده"
        subtitle="افزودن موجودی به هر محصول و مشاهده‌ی موجودی جاری"
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus size={16} /> ثبت سپرده</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="موجودی ریالی" tone="gold" icon={Coins} value={formatRial(inv[cashId] || 0)} />
        <StatCard label="سپرده‌ی این ماه" value={formatNumber(inventory.depositsThisMonth(), { maxFrac: 0 })} />
        <StatCard label="تعداد محصولات" value={formatNumber(list.length, { maxFrac: 0 })} />
      </div>

      {list.length === 0 ? (
        <EmptyState icon={PackagePlus} title="محصولی برای نمایش موجودی نیست" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="text-xs text-gray-500">
              <tr className="border-b border-line">
                <th className="p-3 font-medium">محصول</th>
                <th className="p-3 font-medium">نوع پایه</th>
                <th className="p-3 font-medium">موجودی</th>
              </tr>
            </thead>
            <tbody className="nums">
              {list.map((p) => (
                <tr key={p.id} className="border-b border-line/50 last:border-0">
                  <td className="p-3 text-gray-200">{p.name}</td>
                  <td className="p-3 text-gray-500">{BASE_TYPES[p.baseType]?.label}</td>
                  <td className={`p-3 font-medium ${(inv[p.id] || 0) < 0 ? 'text-neg' : 'text-gold-300'}`}>
                    {formatNumber(inv[p.id] || 0, { maxFrac: 3 })} <span className="text-[11px] text-gray-500">{unitOf(p)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="ثبت موجودی / سپرده"
        size="sm"
        footer={
          <div className="flex gap-2">
            <Button className="flex-1" onClick={submit} disabled={!form.productId || !form.quantity}>
              {form.dir === 'sub' ? 'کم کردن از موجودی' : 'افزودن به موجودی'}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>انصراف</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="نوع محصول">
            <Select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
              <option value="">— انتخاب —</option>
              {list.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </Field>

          {/* افزودن یا کم‌کردن — کم‌کردن همان سپرده است با علامتِ منفی */}
          <Field label="نوع ثبت">
            <div className="grid grid-cols-2 gap-2">
              {[{ id: 'add', label: 'افزودن به سپرده', Icon: Plus }, { id: 'sub', label: 'کم کردن از سپرده', Icon: Minus }].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setForm({ ...form, dir: o.id })}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                    form.dir === o.id ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
                  }`}
                >
                  <o.Icon size={14} /> {o.label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="میزان" hint={form.dir === 'sub' ? 'به همین اندازه از موجودی کم می‌شود' : 'به همین اندازه به موجودی اضافه می‌شود'}>
            <NumberInput value={form.quantity} onChange={(v) => setForm({ ...form, quantity: v })} placeholder="۰" />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
