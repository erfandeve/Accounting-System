// ثبت حواله: جنس مستقیم از یک بازاری به بازاری دیگر منتقل می‌شود.
// مثال: ما باید ۱۰ گرم طلا به «الف» بدهیم و «ب» باید ۱۰ گرم به ما بدهد؛
// با یک حواله «ب» همان ۱۰ گرم را به «الف» می‌دهد و حساب دریافت/پرداختِ هر دو صفر می‌شود.

import { useState, useEffect, useMemo } from 'react'
import { ArrowLeftRight, AlertCircle, Check } from 'lucide-react'
import { Modal, Button, Field, Select, NumberInput } from './ui'
import ProductPicker from './ProductPicker'
import { settlement, products as productsApi, contacts as contactsApi, transactions as txApi, getGoodsBalance } from '../api'
import { formatNumber } from '../lib/format'
import { BASE_TYPES } from '../domain/products'

// مانده‌ی جنسی: مثبت = ما بدهکاریم | منفی = او بدهکار است
function balanceLabel(b) {
  if (Math.abs(b) < 1e-6) return { text: 'تسویه', tone: 'text-gray-500' }
  const n = formatNumber(Math.abs(b), { maxFrac: 3 })
  return b > 0
    ? { text: `${n} بدهکاریم`, tone: 'text-neg' }
    : { text: `${n} طلبکاریم`, tone: 'text-pos' }
}

export default function HawalaModal({ open, onClose, defaultPayerId = '', editTx = null }) {
  const isEdit = !!editTx?.hawalaGroup
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [payerId, setPayerId] = useState(defaultPayerId)
  const [receiverId, setReceiverId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    if (isEdit) {
      // پیش‌پر کردن از هر دو لِنگِ حواله: لِنگِ «دریافت»=پرداخت‌کننده، لِنگِ «پرداخت»=دریافت‌کننده
      const legs = txApi.list().filter((x) => x.hawalaGroup === editTx.hawalaGroup)
      const recvLeg = legs.find((x) => x.mode === 'دریافت')
      const payLeg = legs.find((x) => x.mode === 'پرداخت')
      setProductId(editTx.productId || '')
      setQuantity(String(editTx.quantity ?? ''))
      setPayerId(recvLeg?.contactId || '')
      setReceiverId(payLeg?.contactId || '')
      setError(''); setBusy(false)
    } else {
      setProductId(''); setQuantity(''); setPayerId(defaultPayerId)
      setReceiverId(''); setError(''); setBusy(false)
    }
  }, [open, defaultPayerId, isEdit, editTx])

  // حواله برای جنس و همچنین «ریالی» (انتقال پول بین دو همکار)
  const goodsProducts = productsApi.list()
  const market = contactsApi.list('market')

  // مانده‌ی هر بازاری روی همین محصول، کنار نامش نمایش داده می‌شود
  const withBalance = useMemo(
    () => market.map((c) => ({ ...c, bal: productId ? getGoodsBalance(c.id, productId) : 0 })),
    [market, productId]
  )

  // پرسنل و همکارها در دو دسته‌ی جدا دیده می‌شوند، نه قاتیِ هم
  const groups = useMemo(() => [
    { label: 'پرسنل', items: withBalance.filter((c) => c.isStaff) },
    { label: 'همکارها', items: withBalance.filter((c) => !c.isStaff) },
  ].filter((g) => g.items.length > 0), [withBalance])

  const payer = withBalance.find((c) => c.id === payerId)
  const receiver = withBalance.find((c) => c.id === receiverId)

  const canSubmit = productId && Number(quantity) > 0 && payerId && receiverId && payerId !== receiverId && !busy

  const submit = async () => {
    if (!canSubmit) return
    setError(''); setBusy(true)
    try {
      const payload = {
        productId,
        quantity: Number(quantity),
        payerContactId: payerId,
        receiverContactId: receiverId,
      }
      if (isEdit) {
        await settlement.hawalaUpdate(editTx.hawalaGroup, payload)
      } else {
        await settlement.hawala(payload)
      }
      onClose()
    } catch (e) {
      setError(e?.message || 'خطا در ثبت حواله')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'ویرایش حواله' : 'ثبت حواله'}
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit}>
            <Check size={16} /> {isEdit ? 'ذخیره تغییرات' : 'ثبت حواله'}
          </Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="flex items-start gap-2 rounded-xl border border-gold-500/25 bg-gold-500/5 p-3 text-[11px] leading-relaxed text-gray-400">
          <ArrowLeftRight size={14} className="mt-0.5 shrink-0 text-gold-300" />
          جنس مستقیم از پرداخت‌کننده به دریافت‌کننده منتقل می‌شود و از حساب دریافت/پرداختِ
          هر دو به همان اندازه کم می‌شود.
        </p>

        <ProductPicker
          label="نوع جنسی که حواله می‌شود"
          products={goodsProducts}
          value={productId}
          onChange={setProductId}
        />
        {goodsProducts.length === 0 && (
          <span className="-mt-2 block text-[11px] text-neg">محصولی تعریف نشده است.</span>
        )}

        <Field label="مقدار حواله">
          <NumberInput value={quantity} onChange={setQuantity} placeholder="۰" />
        </Field>

        <Field label="پرداخت‌کننده‌ی حواله (جنس را می‌دهد)">
          <Select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
            <option value="">— انتخاب بازاری —</option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.id === receiverId}>
                    {c.name}
                    {productId ? ` — ${balanceLabel(c.bal).text}` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          {payer && productId && (
            <span className={`mt-1 block text-[11px] ${balanceLabel(payer.bal).tone}`}>
              مانده‌ی فعلی: {balanceLabel(payer.bal).text}
            </span>
          )}
        </Field>

        <Field label="دریافت‌کننده‌ی حواله (جنس را می‌گیرد)">
          <Select value={receiverId} onChange={(e) => setReceiverId(e.target.value)}>
            <option value="">— انتخاب بازاری —</option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.id === payerId}>
                    {c.name}
                    {productId ? ` — ${balanceLabel(c.bal).text}` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          {receiver && productId && (
            <span className={`mt-1 block text-[11px] ${balanceLabel(receiver.bal).tone}`}>
              مانده‌ی فعلی: {balanceLabel(receiver.bal).text}
            </span>
          )}
        </Field>

        {/* پیش‌نمایش اثر حواله روی حساب دو طرف */}
        {productId && Number(quantity) > 0 && payer && receiver && (
          <div className="space-y-1.5 rounded-xl border border-line bg-ink-850 p-3 text-[11px]">
            <p className="mb-1 text-gold-200/90">پس از ثبت</p>
            <Row name={payer.name} before={payer.bal} after={payer.bal + Number(quantity)} />
            <Row name={receiver.name} before={receiver.bal} after={receiver.bal - Number(quantity)} />
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[11px] text-neg">
            <AlertCircle size={14} /> {error}
          </div>
        )}
      </div>
    </Modal>
  )
}

function Row({ name, before, after }) {
  const b = balanceLabel(before)
  const a = balanceLabel(after)
  return (
    <div className="flex items-center justify-between">
      <span className="truncate text-gray-400">{name}</span>
      <span className="flex items-center gap-1.5 nums">
        <span className={b.tone}>{b.text}</span>
        <span className="text-gray-600">←</span>
        <span className={`font-medium ${a.tone}`}>{a.text}</span>
      </span>
    </div>
  )
}
