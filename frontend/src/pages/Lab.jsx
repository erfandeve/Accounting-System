import { useState } from 'react'
import { FlaskConical, Plus, Check, Trash2, X } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Select, NumberInput, Badge, EmptyState, ConfirmBar } from '../components/ui'
import { lab, labNames, products as productsApi } from '../api'
import { useDB } from '../hooks/useDB'
import { formatNumber, formatRial, toFaDigits } from '../lib/format'

const STAGES = [
  { id: 'converting', label: 'در حال تبدیل', empty: 'متریالی در حال تبدیل نیست' },
  { id: 'done', label: 'تبدیل شده', empty: 'متریال تبدیل‌شده‌ای نیست' },
]

const MATERIALS = [
  { id: 'gold', label: 'طلا' },
  { id: 'silver', label: 'نقره' },
  { id: 'coin', label: 'سکه' },
]

function matLabel(id) {
  return MATERIALS.find((m) => m.id === id)?.label || id
}

// متریال‌های یک نوبت (حالت جدید = آرایه، حالت قدیمی = تک‌رکورد)
function materialsOf(r) {
  if (Array.isArray(r.materials) && r.materials.length) return r.materials
  return [{ materialType: r.materialType, weight: r.weight, karat: r.karat, coinType: r.coinType, count: r.count }]
}

// معادلِ عیارِ ۷۵۰ یک قطعه: وزن × عیار ÷ ۷۵۰
function to750(weight, karat) {
  return ((Number(weight) || 0) * (Number(karat) || 0)) / 750
}

// مجموعِ معادلِ ۷۵۰ِ ورودی‌ها (پایه‌ی محاسبه‌ی طلای اضافه)
function inputProductSum(mats) {
  return mats.reduce((s, m) => s + to750(m.weight, m.karat), 0)
}

export default function Lab() {
  useDB()
  const list = lab.list()
  const converting = list.filter((r) => r.status === 'converting')
  const done = list.filter((r) => r.status === 'done')
  const [newOpen, setNewOpen] = useState(false)
  const [convertItem, setConvertItem] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [tab, setTab] = useState('converting')   // مرحله‌ی باز

  return (
    <div>
      <PageHeader
        icon={FlaskConical}
        title="آزمایشگاه"
        subtitle="ثبت و تبدیل چند متریال در یک نوبت"
        actions={<Button size="sm" onClick={() => setNewOpen(true)}><Plus size={16} /> ثبت جدید</Button>}
      />

      {/* مرحله‌ها کنارِ هم؛ با زدن روی هرکدام، لیستش با انیمیشن زیرش باز می‌شود */}
      <div className="grid grid-cols-2 gap-2">
        {STAGES.map((st) => {
          const items = st.id === 'converting' ? converting : done
          const active = tab === st.id
          return (
            <button
              key={st.id}
              onClick={() => setTab(active ? '' : st.id)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-2 py-2.5 transition ${
                active
                  ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                  : 'border-line bg-ink-850/60 text-gray-400 hover:text-gray-200'
              }`}
            >
              <span className="text-[12px] font-medium">{st.label}</span>
              <span className="rounded-md bg-white/5 px-1.5 text-[10px] nums">{toFaDigits(items.length)}</span>
            </button>
          )
        })}
      </div>

      {STAGES.filter((st) => st.id === tab).map((st) => {
        const items = st.id === 'converting' ? converting : done
        return (
          <div key={st.id} className="anim-expand mt-3 space-y-3">
            {items.length === 0 ? (
              <EmptyState icon={st.id === 'converting' ? FlaskConical : Check} title={st.empty} />
            ) : (
              items.map((r) => (
                <MaterialCard
                  key={r.id}
                  r={r}
                  onConvert={st.id === 'converting' ? () => setConvertItem(r) : undefined}
                  onDelete={() => setConfirmDel(r)}
                />
              ))
            )}
          </div>
        )
      })}

      <NewMaterialModal open={newOpen} onClose={() => setNewOpen(false)} />
      {convertItem && <ConvertModal item={convertItem} onClose={() => setConvertItem(null)} />}
      <ConfirmBar open={!!confirmDel} message="این مورد حذف شود؟" onConfirm={() => { lab.remove(confirmDel.id); setConfirmDel(null) }} onCancel={() => setConfirmDel(null)} />
    </div>
  )
}

function Column({ title, count, children }) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <h3 className="text-sm font-semibold text-gold-200">{title}</h3>
        <span className="rounded-md bg-white/5 px-1.5 text-[10px] text-gray-400 nums">{toFaDigits(count)}</span>
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

function MaterialCard({ r, onConvert, onDelete }) {
  const done = r.status === 'done'
  const mats = materialsOf(r)
  return (
    <div className={`card p-4 ${done ? 'border-pos/30' : ''}`}>
      <div className="flex items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="gold">{toFaDigits(mats.length)} متریال</Badge>
          {r.labName && <Badge tone="info"><FlaskConical size={11} /> {r.labName}</Badge>}
          {done && <Badge tone="pos"><Check size={11} /> تبدیل شد</Badge>}
        </div>
        <button onClick={onDelete} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={15} /></button>
      </div>

      {Number(r.stoneDeficit) > 0 && (
        <p className="mt-2 text-[11px] text-gray-500 nums">
          تخمین کسری نگین: <span className="text-gold-300">{formatNumber(r.stoneDeficit, { maxFrac: 3 })}</span> گرم
        </p>
      )}

      <div className="mt-2 space-y-1">
        {mats.map((m, i) => (
          <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-gray-400 nums">
            <span className="text-gray-300">{matLabel(m.materialType)}</span>
            {Number(m.weight) > 0 && <span>وزن: {formatNumber(m.weight, { maxFrac: 3 })}گ</span>}
            {m.karat && <span>عیار: {toFaDigits(m.karat)}</span>}
            {m.materialType === 'coin' && m.coinType && <span>نوع: {m.coinType}</span>}
            {m.materialType === 'coin' && Number(m.count) > 0 && <span>تعداد: {toFaDigits(m.count)}</span>}
          </div>
        ))}
      </div>

      {done && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-line pt-2 text-[11px] text-gold-300/80 nums">
          <span>وزن جدید: {formatNumber(r.newWeight, { maxFrac: 3 })}گ</span>
          <span>عیار جدید: {toFaDigits(r.newKarat)}</span>
          <span>اجرت: {formatNumber(r.wage, { maxFrac: 3 })}گ</span>
          <span>طلای اضافه: {formatNumber(r.addedGold, { maxFrac: 3 })}</span>
        </div>
      )}
      {r.status === 'converting' && <Button size="sm" variant="outline" className="mt-3 w-full" onClick={onConvert}>تبدیل شد</Button>}
    </div>
  )
}

const emptyMat = () => ({ materialType: 'gold', weight: '', karat: '', coinProductId: '', count: '' })

/* ── سکه: وزن و عیار استاندارد ─────────────────────────────
   تمام‌بهار (سکه امامی) = ۸٫۱۳۳ گرم | نیم‌سکه = نصف | ربع‌سکه = یک‌چهارم
   عیارِ همه‌ی سکه‌ها = ۹۰۰ — پس از کاربر فقط «نوع» و «تعداد» گرفته می‌شود. */
const FULL_COIN_WEIGHT = 8.133
const COIN_KARAT = 900

function coinUnitWeight(name = '') {
  if (name.includes('ربع')) return FULL_COIN_WEIGHT / 4
  if (name.includes('نیم')) return FULL_COIN_WEIGHT / 2
  return FULL_COIN_WEIGHT
}
// وزنِ کلِ سکه‌ها = وزنِ واحد × تعداد
function coinTotalWeight(products, coinProductId, count) {
  const name = products.find((p) => p.id === coinProductId)?.name || ''
  return coinUnitWeight(name) * (Number(count) || 0)
}

function NewMaterialModal({ open, onClose }) {
  const [rows, setRows] = useState([emptyMat()])
  const [labNameId, setLabNameId] = useState('')
  const [stoneDeficit, setStoneDeficit] = useState('')
  const names = labNames.list()
  const coinProducts = productsApi.list().filter((p) => p.category === 'coin')

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const addRow = () => setRows((rs) => [...rs, emptyMat()])
  const removeRow = (i) => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : rs))

  const reset = () => { setRows([emptyMat()]); setLabNameId(''); setStoneDeficit('') }
  const submit = () => {
    const materials = rows.map((r) => {
      const isCoin = r.materialType === 'coin'
      return {
        materialType: r.materialType,
        // سکه: وزن از نوع×تعداد و عیار ثابتِ ۹۰۰ محاسبه می‌شود
        weight: isCoin ? coinTotalWeight(coinProducts, r.coinProductId, r.count) : r.weight,
        karat: isCoin ? COIN_KARAT : r.karat,
        coinProductId: isCoin ? (r.coinProductId || null) : null,
        count: isCoin ? r.count : null,
      }
    })
    lab.add({ materials, labNameId: labNameId || null, stoneDeficit: stoneDeficit === '' ? null : stoneDeficit })
    reset()
    onClose()
  }

  return (
    <Modal open={open} onClose={() => { reset(); onClose() }} title="ثبت جدید"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit}>ثبت</Button><Button variant="ghost" onClick={() => { reset(); onClose() }}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="آزمایشگاه" hint="کار به کدام آزمایشگاه سپرده می‌شود">
            <Select value={labNameId} onChange={(e) => setLabNameId(e.target.value)}>
              <option value="">— انتخاب آزمایشگاه —</option>
              {names.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </Select>
          </Field>
          <Field label="تخمین کسری نگین (گرم)" hint="اختیاری">
            <NumberInput value={stoneDeficit} onChange={setStoneDeficit} placeholder="۰" />
          </Field>
        </div>

        {rows.map((row, i) => (
          <div key={i} className="rounded-xl border border-line bg-ink-850/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] text-gray-500">متریال {toFaDigits(i + 1)}</span>
              {rows.length > 1 && (
                <button onClick={() => removeRow(i)} className="rounded-lg p-1 text-gray-500 hover:bg-neg/10 hover:text-neg"><X size={14} /></button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {MATERIALS.map((m) => (
                <button key={m.id} onClick={() => setRow(i, { materialType: m.id })}
                  className={`rounded-xl border px-2 py-2 text-xs transition ${row.materialType === m.id ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-400'}`}>
                  {m.label}
                </button>
              ))}
            </div>

            {/* سکه: فقط نوع و تعداد — وزن و عیار خودکار محاسبه می‌شوند */}
            {row.materialType === 'coin' ? (
              <>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Field label="نوع سکه">
                    <Select value={row.coinProductId} onChange={(e) => setRow(i, { coinProductId: e.target.value })}>
                      <option value="">— انتخاب سکه —</option>
                      {coinProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="تعداد"><NumberInput value={row.count} onChange={(v) => setRow(i, { count: v })} /></Field>
                </div>
                {row.coinProductId && Number(row.count) > 0 && (() => {
                  const unit = coinUnitWeight(coinProducts.find((p) => p.id === row.coinProductId)?.name)
                  const total = unit * Number(row.count)
                  return (
                    <p className="mt-2 rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-400 nums">
                      وزن هر سکه: <span className="text-gold-300">{formatNumber(unit, { maxFrac: 3 })}</span> گرم ·
                      وزن کل: <span className="text-gold-300">{formatNumber(total, { maxFrac: 3 })}</span> گرم ·
                      عیار: <span className="text-gold-300">{toFaDigits(COIN_KARAT)}</span>
                    </p>
                  )
                })()}
              </>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label="وزن (گرم)"><NumberInput value={row.weight} onChange={(v) => setRow(i, { weight: v })} /></Field>
                <Field label="عیار"><NumberInput value={row.karat} onChange={(v) => setRow(i, { karat: v })} /></Field>
              </div>
            )}
          </div>
        ))}

        <Button variant="ghost" size="sm" className="w-full" onClick={addRow}><Plus size={14} /> افزودن متریال</Button>
      </div>
    </Modal>
  )
}

function ConvertModal({ item, onClose }) {
  const mats = materialsOf(item)
  const inSum = inputProductSum(mats)
  const [form, setForm] = useState({ newWeight: '', newKarat: '', wage: '', addedGold: '', touched: false })

  // هر دو سر به معادلِ عیارِ ۷۵۰ تبدیل می‌شوند؛ قدرمطلقِ تفاضل = طلای اضافه‌شده
  // (فرقی ندارد کدام سنگین‌تر باشد، عددِ «طلای اضافه‌شده» همیشه مثبت است)
  const finalProduct = to750(form.newWeight, form.newKarat)
  const autoAdded = Math.abs(inSum - finalProduct)
  const addedGold = form.touched ? form.addedGold : (form.newWeight && form.newKarat ? String(round3(autoAdded)) : '')

  const submit = () => {
    lab.convert(item.id, {
      newWeight: form.newWeight,
      newKarat: form.newKarat,
      wage: form.wage,
      addedGold: addedGold === '' ? null : addedGold,
    })
    onClose()
  }

  return (
    <Modal open onClose={onClose} title="تبدیل متریال" size="sm"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit}>ثبت تبدیل</Button><Button variant="ghost" onClick={onClose}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-gray-400 nums">
          معادلِ عیار ۷۵۰ِ ورودی‌ها: <span className="text-gold-300">{formatNumber(inSum, { maxFrac: 3 })}</span> گرم
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="وزن جدید (گرم)"><NumberInput value={form.newWeight} onChange={(v) => setForm((f) => ({ ...f, newWeight: v }))} /></Field>
          <Field label="عیار جدید"><NumberInput value={form.newKarat} onChange={(v) => setForm((f) => ({ ...f, newKarat: v }))} /></Field>
          <Field label="اجرت (گرم طلا)"><NumberInput value={form.wage} onChange={(v) => setForm((f) => ({ ...f, wage: v }))} /></Field>
          <Field label="طلای اضافه‌شده (محاسبه‌ی خودکار)" hint="در صورت نیاز قابل ویرایش">
            <NumberInput value={addedGold} onChange={(v) => setForm((f) => ({ ...f, addedGold: v, touched: true }))} />
          </Field>
        </div>
        {Number(form.newWeight) > 0 && Number(form.newKarat) > 0 && (
          <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] leading-5 text-gray-400 nums">
            معادلِ عیار ۷۵۰ِ خروجی: <span className="text-gold-300">{formatNumber(finalProduct, { maxFrac: 3 })}</span> گرم
            {' · '}تفاضل: <span className="text-gold-300">{formatNumber(Math.abs(inSum - finalProduct), { maxFrac: 3 })}</span> گرم
          </p>
        )}
      </div>
    </Modal>
  )
}

function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000
}
