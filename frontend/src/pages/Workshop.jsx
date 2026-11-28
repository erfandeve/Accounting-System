import { useMemo, useState } from 'react'
import { Hammer, Plus, ImagePlus, Check, Trash2, Store, Landmark, FileText, Search, ArrowRight, Undo2, Package, ChevronDown, Loader2 } from 'lucide-react'
import { motion } from 'framer-motion'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Input, Select, NumberInput, MaxInput, Badge, EmptyState, ConfirmBar } from '../components/ui'
import IncomingPayFields, { emptyIncoming, incomingOk, incomingPayload } from '../components/IncomingPayFields'
import ImageViewer from '../components/ImageViewer'
import JalaliDatePicker from '../components/JalaliDatePicker'
import { workshop, workshopNames, bankAccounts } from '../api'
import { useDB } from '../hooks/useDB'
import { formatRial, formatNumber, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'
import { useImageUpload } from '../lib/useImageUpload'

// چهار مرحله: دریافت از مشتری → در حال تعمیر → موجود در مغازه → تحویل و تسویه
const STAGES = [
  // short برای نوارِ مرحله‌ها در موبایل که هر چهارتا کنار هم جا شوند
  { id: 'received', label: 'دریافت شده از مشتری', short: 'دریافت' },
  { id: 'repairing', label: 'در حال تعمیر در کارگاه', short: 'تعمیر' },
  { id: 'in_shop', label: 'موجود در مغازه', short: 'در مغازه' },
  { id: 'delivered', label: 'تحویل و تسویه', short: 'تحویل' },
]

/* ── محاسبه‌ی مبلغی که مشتری باید بپردازد ──────────────────────────
   ارزشِ طلا = قیمتِ طلا × طلای اضافه‌شده
   پایه      = ارزشِ طلا + اجرتِ کارگاه
   سود       = درصدی از پایه، یا مبلغِ ریالیِ ثابت
   مبلغِ مشتری = پایه + سود − بیعانه
   (طلای اضافه‌شده و اجرت جداگانه بدهیِ ما به کارگاه هستند.) */
export function workshopCharge(r) {
  const goldValue = (Number(r.shopGoldPrice) || 0) * (Number(r.addedWeight) || 0)
  const base = goldValue + (Number(r.wage) || 0)
  const profit = Number(r.profit) || 0
  const profitAmt = (r.profitMode || 'percent') === 'percent' ? (base * profit) / 100 : profit
  const total = base + profitAmt
  const payable = total - (Number(r.deposit) || 0)
  return { goldValue, base, profitAmt, total, payable }
}

// وضعیت‌های قدیمی را به مراحل جدید نگاشت می‌کنیم تا رکوردهای قبلی هم درست دسته شوند
function stageOf(status) {
  if (status === 'done') return 'in_shop'
  if (status === 'paid') return 'delivered'
  return status
}

export default function Workshop() {
  useDB()
  const list = workshop.list()
  const [q, setQ] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [assignItem, setAssignItem] = useState(null)
  const [shopItem, setShopItem] = useState(null)
  const [deliverItem, setDeliverItem] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [openStages, setOpenStages] = useState({}) // مراحلِ کشویی (پیش‌فرض باز) — دسکتاپ
  const [tab, setTab] = useState('received')       // مرحله‌ی بازِ موبایل ('' یعنی همه بسته)
  const [imageView, setImageView] = useState(null) // تصویرِ در حالِ نمایش

  const filtered = useMemo(() => {
    const s = q.trim()
    if (!s) return list
    return list.filter((r) =>
      (r.customerName || '').includes(s) ||
      (r.workshopName || '').includes(s) ||
      (r.goldType || '').includes(s)
    )
  }, [list, q])

  const byStage = (id) => filtered.filter((r) => stageOf(r.status) === id)

  return (
    <div>
      <PageHeader
        icon={Hammer}
        title="کارگاه"
        subtitle="مدیریت تعمیرات طلا در چهار مرحله"
        actions={<Button size="sm" onClick={() => setNewOpen(true)}><Plus size={16} /> دریافت از مشتری</Button>}
      />

      {/* جست‌وجو در همه‌ی مراحل */}
      <div className="mb-5 relative">
        <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جست‌وجو بر اساس مشتری، کارگاه یا نوع طلا…"
          className="w-full rounded-xl border border-line bg-ink-850 py-2.5 pr-10 pl-3.5 text-sm text-gray-100 placeholder:text-gray-600 outline-none focus:border-gold-500/60"
        />
      </div>

      {/* ── موبایل: چهار مرحله کنار هم؛ با زدن روی هرکدام، لیستش زیرش باز می‌شود ── */}
      <div className="lg:hidden">
        <div className="grid grid-cols-4 gap-1.5">
          {STAGES.map((st) => {
            const n = byStage(st.id).length
            const active = tab === st.id
            return (
              <button
                key={st.id}
                onClick={() => setTab(active ? '' : st.id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2 transition ${
                  active
                    ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                    : 'border-line bg-ink-850/60 text-gray-400'
                }`}
              >
                <span className="text-[11px] font-medium leading-4">{st.short}</span>
                <span className="rounded-md bg-white/5 px-1.5 text-[10px] nums">{toFaDigits(n)}</span>
              </button>
            )
          })}
        </div>

        {STAGES.filter((st) => st.id === tab).map((st) => {
          const items = byStage(st.id)
          return (
            <div key={st.id} className="anim-expand mt-3 space-y-3">
              <h3 className="text-[12px] font-semibold text-gold-200">{st.label}</h3>
              {items.length === 0 ? (
                <EmptyState icon={Hammer} title="موردی نیست" />
              ) : (
                items.map((r) => (
                  <RepairCard
                    key={r.id}
                    r={r}
                    stage={st.id}
                    onAssign={() => setAssignItem(r)}
                    onToShop={() => setShopItem(r)}
                    onDeliver={() => setDeliverItem(r)}
                    onBack={() => workshop.back(r.id)}
                    onDelete={() => setConfirmDel(r)}
                    onViewImage={setImageView}
                  />
                ))
              )}
            </div>
          )
        })}
      </div>

      {/* ── دسکتاپ: چهار ستون، هرکدام کشویی ── */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-2 xl:grid-cols-4">
        {STAGES.map((st) => {
          const items = byStage(st.id)
          const isOpen = openStages[st.id] !== false // پیش‌فرض باز
          return (
            <div key={st.id}>
              {/* سرِ مرحله — کشویی */}
              <button
                onClick={() => setOpenStages((s) => ({ ...s, [st.id]: !isOpen }))}
                className="mb-3 flex w-full items-center gap-2 rounded-xl border border-line bg-ink-850/60 px-3 py-2 text-right transition hover:border-gold-500/30"
              >
                <motion.span animate={{ rotate: isOpen ? 180 : 0 }} className="text-gray-400">
                  <ChevronDown size={16} />
                </motion.span>
                <h3 className="flex-1 text-sm font-semibold text-gold-200">{st.label}</h3>
                <span className="rounded-md bg-white/5 px-1.5 text-[10px] text-gray-400 nums">{toFaDigits(items.length)}</span>
              </button>
              {isOpen && (
                <div className="anim-expand space-y-3">
                  {items.length === 0 ? (
                    <EmptyState icon={Hammer} title="موردی نیست" />
                  ) : (
                    items.map((r) => (
                      <RepairCard
                        key={r.id}
                        r={r}
                        stage={st.id}
                        onAssign={() => setAssignItem(r)}
                        onToShop={() => setShopItem(r)}
                        onDeliver={() => setDeliverItem(r)}
                        onBack={() => workshop.back(r.id)}
                        onDelete={() => setConfirmDel(r)}
                        onViewImage={setImageView}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <ImageViewer src={imageView} onClose={() => setImageView(null)} />
      <NewRepairModal open={newOpen} onClose={() => setNewOpen(false)} />
      {assignItem && <AssignModal item={assignItem} onClose={() => setAssignItem(null)} />}
      {shopItem && <ToShopModal item={shopItem} onClose={() => setShopItem(null)} />}
      {deliverItem && <DeliverModal item={deliverItem} onClose={() => setDeliverItem(null)} />}
      <ConfirmBar
        open={!!confirmDel}
        message="این تعمیر حذف و به بایگانی منتقل شود؟"
        confirmText="حذف و بایگانی"
        onConfirm={() => { workshop.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

function RepairCard({ r, stage, onAssign, onToShop, onDeliver, onBack, onDelete, onViewImage }) {
  const delivered = stage === 'delivered'
  const accounts = bankAccounts.list()
  const accName = (id) => accounts.find((a) => a.id === id)?.title

  return (
    <div className={`card overflow-hidden p-4 ${delivered ? 'border-pos/40 bg-pos/8' : ''}`}>
      {r.workshopName && (
        <div className="mb-2 flex items-center gap-1.5 text-[11px] text-gold-300">
          <Hammer size={12} /> کارگاه: {r.workshopName}
        </div>
      )}

      <div className="flex gap-3">
        {r.image ? (
          <button
            type="button"
            onClick={() => onViewImage?.(r.image)}
            title="مشاهده تصویر"
            className="h-16 w-16 shrink-0 overflow-hidden rounded-xl ring-gold-500/40 transition hover:ring-2"
          >
            <img src={r.image} alt="" className="h-full w-full object-cover" />
          </button>
        ) : (
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-ink-800 text-gray-600"><ImagePlus size={20} /></div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <p className="font-medium text-gray-100">{r.customerName}</p>
            {delivered && <Badge tone="pos"><Check size={11} /> تحویل شد</Badge>}
          </div>
          <p className="mt-0.5 text-[11px] text-gray-500 nums">{formatJalali(r.date)}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-400 nums">
            <span>وزن: {formatNumber(r.goldWeight, { maxFrac: 3 })}گ</span>
            {r.karat && <span>عیار: {toFaDigits(r.karat)}</span>}
            {(r.goldType || r.goldModel) && (
              <span>{[r.goldType, r.goldModel].filter(Boolean).join(' — ')}</span>
            )}
            <span>بیعانه: {formatRial(r.deposit)}</span>
          </div>
          {r.depositAccountId && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-info">
              <Landmark size={11} /> بیعانه به: {accName(r.depositAccountId) || '—'}
            </p>
          )}
        </div>
      </div>

      {r.description && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-line bg-ink-850/60 px-2.5 py-2">
          <FileText size={12} className="mt-0.5 shrink-0 text-gray-500" />
          <p className="text-[11px] leading-relaxed text-gray-300">{r.description}</p>
        </div>
      )}

      {/* اطلاعات مرحله‌ی سوم: طلای اضافه + اجرت (بدهی به کارگاه) + مبلغِ مشتری */}
      {(stage === 'in_shop' || stage === 'delivered') && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gold-300/80 nums">
          <span>طلای اضافه: {formatNumber(r.addedWeight, { maxFrac: 3 })}گ</span>
          <span>اجرت کارگاه: {formatRial(r.wage)}</span>
          {Number(r.shopGoldPrice) > 0 && <span>قیمت طلا: {formatRial(r.shopGoldPrice)}</span>}
          {Number(r.profit) > 0 && (
            <span>سود: {(r.profitMode || 'percent') === 'percent' ? `${toFaDigits(r.profit)}٪` : formatRial(r.profit)}</span>
          )}
          {stage === 'in_shop' && (
            <span className="text-gold-300">قابلِ پرداختِ مشتری: {formatRial(Math.max(0, workshopCharge(r).payable))}</span>
          )}
        </div>
      )}

      {delivered && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-pos nums">
          <span>تسویه از مشتری: {formatRial(r.finalAmount)}</span>
          {r.finalAccountId && <span>به حساب: {accName(r.finalAccountId) || '—'}</span>}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        {stage === 'received' && <Button size="sm" variant="outline" className="flex-1" onClick={onAssign}><ArrowRight size={14} /> ارسال به کارگاه</Button>}
        {stage === 'repairing' && <Button size="sm" variant="outline" className="flex-1" onClick={onToShop}><Store size={14} /> موجود در مغازه</Button>}
        {stage === 'in_shop' && <Button size="sm" variant="success" className="flex-1" onClick={onDeliver}><Package size={14} /> تحویل و تسویه</Button>}
        {stage !== 'received' && (
          <button onClick={onBack} title="بازگشت به مرحله‌ی قبل" className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-gold-300"><Undo2 size={15} /></button>
        )}
        <button onClick={onDelete} className="rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={15} /></button>
      </div>
    </div>
  )
}

// مرحله‌ی اول — دریافت از مشتری (بدون نام کارگاه)
function NewRepairModal({ open, onClose }) {
  const empty = {
    customerName: '', date: null, goldPrice: '', goldWeight: '',
    // نوع و مدل دستی وارد می‌شوند (مثلاً «طلا» و «انگشتر»)
    goldType: '', goldModel: '', karat: '', description: '', deposit: '', image: '',
  }

  const [form, setForm] = useState(empty)
  const [pay, setPay] = useState(emptyIncoming())   // روشِ دریافتِ بیعانه
  const accounts = bankAccounts.payableList()

  // عکس اول کوچک و بعد ارسال می‌شود؛ در رکورد فقط نشانی‌اش می‌ماند
  const upload = useImageUpload()
  const onFile = (e) => upload.pick(e, (url) => setForm((f) => ({ ...f, image: url })))

  const canSubmit = form.customerName.trim() && (!(Number(form.deposit) > 0) || incomingOk(pay))

  const submit = () => {
    if (!canSubmit) return
    // عددهای خالی صفر ثبت می‌شوند (بیعانه‌ی خالی نباید جلوی ثبت را بگیرد)
    workshop.add({
      ...form,
      goldPrice: Number(form.goldPrice) || 0,
      goldWeight: Number(form.goldWeight) || 0,
      deposit: Number(form.deposit) || 0,
      ...incomingPayload(pay, 'deposit'),
    })
    setForm(empty)
    setPay(emptyIncoming())
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="دریافت از مشتری"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit} disabled={!canSubmit}>ثبت</Button><Button variant="ghost" onClick={onClose}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <Field label="نام مشتری"><Input value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} autoFocus /></Field>
        <Field label="تاریخ"><JalaliDatePicker value={form.date} onChange={(iso) => setForm((f) => ({ ...f, date: iso }))} /></Field>
        {/* نوع و مدل دستی نوشته می‌شوند — هر چیزی ممکن است بیاید، نه فقط
            محصولاتِ فهرست */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="نوع">
            <Input value={form.goldType} onChange={(e) => setForm({ ...form, goldType: e.target.value })} placeholder="مثلاً طلا" />
          </Field>
          <Field label="مدل">
            <Input value={form.goldModel} onChange={(e) => setForm({ ...form, goldModel: e.target.value })} placeholder="مثلاً انگشتر" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="قیمت واحد (ریال)"><NumberInput align="left" value={form.goldPrice} onChange={(v) => setForm({ ...form, goldPrice: v })} /></Field>
          <Field label="وزن (گرم)"><NumberInput value={form.goldWeight} onChange={(v) => setForm({ ...form, goldWeight: v })} /></Field>
          <Field label="عیار"><NumberInput value={form.karat} onChange={(v) => setForm({ ...form, karat: v })} placeholder="مثلاً ۷۵۰" /></Field>
        </div>

        <Field label="توضیحات" hint="در باکس تعمیر نمایش داده می‌شود">
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3}
            placeholder="مثلاً: بند انگشتر شکسته، نیاز به لحیم‌کاری"
            className="w-full rounded-xl border border-line bg-ink-850 px-3.5 py-2.5 text-sm text-gray-100 placeholder:text-gray-600 outline-none transition focus:border-gold-500/60 focus:ring-2 focus:ring-gold-500/15"
          />
        </Field>

        <Field label="بیعانه (ریال)" hint="اگر مشتری بیعانه داد">
          <NumberInput align="left" value={form.deposit} onChange={(v) => setForm({ ...form, deposit: v })} />
        </Field>
        {/* روشِ دریافتِ بیعانه — همان چهار روشِ مشتری‌های عادی */}
        {Number(form.deposit) > 0 && <IncomingPayFields value={pay} onChange={setPay} label="بیعانه چطور دریافت شد؟" />}

        <Field label="عکس محصول">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line bg-ink-850 px-3 py-3 text-sm text-gray-400 hover:border-gold-500/40">
            {upload.busy ? <Loader2 size={18} className="animate-spin text-gold-300" /> : <ImagePlus size={18} />}
            {upload.busy ? 'در حال ارسال عکس…' : form.image ? 'تصویر انتخاب شد ✓' : 'انتخاب تصویر'}
            <input type="file" accept="image/*" className="hidden" disabled={upload.busy} onChange={onFile} />
          </label>
          {upload.error && <p className="mt-1 text-[11px] text-neg">{upload.error}</p>}
          {form.image && <img src={form.image} alt="" className="mt-2 h-24 rounded-xl object-cover" />}
        </Field>
      </div>
    </Modal>
  )
}

// مرحله‌ی دوم — انتخاب نام کارگاه (سرچ‌شونده)
function AssignModal({ item, onClose }) {
  const names = workshopNames.list()
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState(item.workshopNameId || '')
  const shown = names.filter((n) => !q.trim() || n.name.includes(q.trim()))

  const submit = () => {
    if (!picked) return
    workshop.assign(item.id, { workshopNameId: picked })
    onClose()
  }

  return (
    <Modal open onClose={onClose} title="ارسال به کارگاه" size="sm"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit} disabled={!picked}>ثبت و ارسال</Button><Button variant="ghost" onClick={onClose}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <p className="text-[11px] text-gray-500">مشتری: <span className="text-gray-300">{item.customerName}</span></p>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جست‌وجوی کارگاه…"
            className="w-full rounded-xl border border-line bg-ink-850 py-2.5 pr-9 pl-3 text-sm text-gray-100 placeholder:text-gray-600 outline-none focus:border-gold-500/60"
          />
        </div>
        {names.length === 0 ? (
          <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[11px] text-neg">
            هنوز کارگاهی ثبت نشده. ابتدا از صفحه‌ی «کارگاه‌ها (نام‌ها)» یک کارگاه اضافه کنید.
          </p>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {shown.map((n) => (
              <button
                key={n.id}
                onClick={() => setPicked(n.id)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm transition ${picked === n.id ? 'border-gold-500/60 bg-gold-500/10 text-gold-200' : 'border-line bg-ink-850 text-gray-300 hover:border-gold-500/30'}`}
              >
                <span>{n.name}</span>
                {picked === n.id && <Check size={15} className="text-gold-300" />}
              </button>
            ))}
            {shown.length === 0 && <p className="py-2 text-center text-[11px] text-gray-600">کارگاهی یافت نشد</p>}
          </div>
        )}
      </div>
    </Modal>
  )
}

// مرحله‌ی سوم — طلای اضافه + اجرت کارگاه + قیمتِ طلا + سود
function ToShopModal({ item, onClose }) {
  const [form, setForm] = useState({
    addedWeight: item.addedWeight ?? '',
    wage: item.wage ?? '',
    shopGoldPrice: item.shopGoldPrice ?? '',
    profit: item.profit ?? '',
    profitMode: item.profitMode || 'percent',
  })
  const calc = workshopCharge({ ...form, deposit: item.deposit })
  const submit = () => {
    workshop.toShop(item.id, { ...form })
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="موجود در مغازه" size="sm"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit}>ثبت</Button><Button variant="ghost" onClick={onClose}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] leading-relaxed text-gray-400">
          طلای اضافه‌شده → <span className="text-neg">بدهیِ طلاییِ</span> ما به کارگاه · اجرت → <span className="text-neg">بدهیِ ریالیِ</span> ما به کارگاه.
          قیمتِ طلا و سود فقط برای محاسبه‌ی مبلغی است که <span className="text-gold-300">مشتری</span> می‌پردازد.
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="طلای اضافه‌شده (گرم)"><NumberInput value={form.addedWeight} onChange={(v) => setForm({ ...form, addedWeight: v })} /></Field>
          <Field label="قیمت طلا (ریال/گرم)"><NumberInput align="left" value={form.shopGoldPrice} onChange={(v) => setForm({ ...form, shopGoldPrice: v })} /></Field>
          <Field label="اجرت کارگاه (ریال)"><NumberInput align="left" value={form.wage} onChange={(v) => setForm({ ...form, wage: v })} /></Field>
          <Field label={`سود (${form.profitMode === 'percent' ? '٪' : 'ریال'})`}>
            <div className="flex gap-2">
              <NumberInput className="flex-1" value={form.profit} onChange={(v) => setForm({ ...form, profit: v })} />
              <div className="flex shrink-0 overflow-hidden rounded-xl border border-line">
                {[{ id: 'percent', label: '٪' }, { id: 'rial', label: 'ریال' }].map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setForm({ ...form, profitMode: o.id })}
                    className={`px-2.5 text-[11px] transition ${form.profitMode === o.id ? 'bg-gold-500/20 font-medium text-gold-200' : 'bg-ink-850 text-gray-500 hover:text-gray-300'}`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </Field>
        </div>

        {/* تفکیکِ محاسبه */}
        <div className="space-y-1.5 rounded-xl border border-gold-500/25 bg-gold-500/5 p-3 text-[11px] nums">
          <Row2 label="ارزش طلای اضافه‌شده" value={formatRial(calc.goldValue)} />
          <Row2 label="اجرت کارگاه" value={formatRial(form.wage)} />
          <Row2 label="جمع (پایه)" value={formatRial(calc.base)} muted />
          <Row2 label="سود" value={formatRial(calc.profitAmt)} />
          <Row2 label="مبلغ کل" value={formatRial(calc.total)} />
          <Row2 label="بیعانه‌ی پرداخت‌شده" value={`− ${formatRial(item.deposit)}`} muted />
          <div className="mt-1 flex items-center justify-between border-t border-line pt-1.5">
            <span className="text-gray-300">مبلغِ قابلِ پرداختِ مشتری</span>
            <span className="font-bold text-gold-300">{formatRial(calc.payable)}</span>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function Row2({ label, value, muted }) {
  return (
    <div className="flex items-center justify-between">
      <span className={muted ? 'text-gray-500' : 'text-gray-400'}>{label}</span>
      <span className={muted ? 'text-gray-400' : 'text-gray-200'}>{value}</span>
    </div>
  )
}

// مرحله‌ی چهارم — تحویل و تسویه (باقیِ هزینه از مشتری + نحوه دریافت)
function DeliverModal({ item, onClose }) {
  const accounts = bankAccounts.payableList()
  // مبلغ خودکار محاسبه می‌شود ولی قابلِ تغییرِ دستی است
  const suggested = Math.max(0, Math.round(workshopCharge(item).payable))
  const [form, setForm] = useState({ finalAmount: item.finalAmount ?? String(suggested) })
  const [pay, setPay] = useState(emptyIncoming())   // روشِ دریافتِ باقیِ هزینه
  const canSubmit = !!form.finalAmount && (!(Number(form.finalAmount) > 0) || incomingOk(pay))
  const submit = () => {
    if (!canSubmit) return
    workshop.deliver(item.id, { finalAmount: form.finalAmount, ...incomingPayload(pay, 'final') })
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="تحویل و تسویه" size="sm"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit} disabled={!canSubmit}>ثبت تسویه</Button><Button variant="ghost" onClick={onClose}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <Field label="باقیِ هزینه از مشتری (ریال)" hint="خودکار محاسبه شده؛ «همه» همان مبلغِ محاسبه‌شده را می‌گذارد">
          <MaxInput
            align="left"
            value={form.finalAmount}
            onChange={(v) => setForm({ ...form, finalAmount: v })}
            max={suggested}
            title="کلِ مبلغِ محاسبه‌شده"
            autoFocus
          />
        </Field>
        {/* روشِ دریافت — همان چهار روشِ مشتری‌های عادی */}
        <IncomingPayFields value={pay} onChange={setPay} label="چطور دریافت شد؟" />
      </div>
    </Modal>
  )
}
