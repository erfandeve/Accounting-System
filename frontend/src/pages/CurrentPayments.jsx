import { useEffect, useState } from 'react'
import { CreditCard, Check, Wallet, ImagePlus, Image as ImageIcon, ListChecks, Share2, Trash2, ChevronLeft, Loader2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import JalaliDatePicker from '../components/JalaliDatePicker'
import { Badge, EmptyState, StatCard, Button, Modal, Field, Select, NumberInput, MaxInput, ConfirmBar } from '../components/ui'
import { currentPayments, bankAccounts } from '../api'
import { useDB } from '../hooks/useDB'
import { formatRial, toFaDigits, formatSheba, formatCardNumber } from '../lib/format'
import { formatJalali, formatJalaliLong } from '../lib/jalali'
import { useImageUpload } from '../lib/useImageUpload'
import AccountSelect from '../components/AccountSelect'
import ShareAccount from '../components/ShareAccount'

const SHIFTS = [
  { key: 'all', label: 'همه شیفت‌ها' },
  { key: 'صبح', label: 'صبح (۱۰ تا ۱۴)' },
  { key: 'بعدازظهر', label: 'بعدازظهر' },
]

// تشخیص خودکار شیفت از ساعتِ موعد واریز: ۱۰:۰۰ تا ۱۴:۰۰ صبح، بقیه بعدازظهر
function shiftOf(p) {
  if (!p.dueTime) return null
  const h = Number(String(p.dueTime).split(':')[0])
  if (Number.isNaN(h)) return null
  return h >= 10 && h < 14 ? 'صبح' : 'بعدازظهر'
}

// کلیدِ مرتب‌سازی بر اساس نزدیک‌ترین موعد واریز (بدون موعد → انتها)
function dueSortKey(p) {
  return p.dueDate ? new Date(p.dueDate).getTime() : Number.POSITIVE_INFINITY
}

// embedded = داخلِ صفحه‌ی «دریافت و پرداخت» رندر می‌شود، پس سرصفحه‌ی خودش را نمی‌خواهد
export default function CurrentPayments({ embedded = false }) {
  useDB()
  const [shift, setShift] = useState('all')
  const [day, setDay] = useState('')      // فیلتر تاریخِ شمسیِ روز موعد «۱۴۰۵/۰۲/۱۲»
  const [dayIso, setDayIso] = useState(null) // همان تاریخ به‌صورت ISO (برای انتخابگر)
  const [payTarget, setPayTarget] = useState(null)
  const [receiptView, setReceiptView] = useState(null)
  const [detailsView, setDetailsView] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [showSettled, setShowSettled] = useState(false)

  let list = [...currentPayments.list()]
  // مرتب‌سازی: نزدیک‌ترین موعد واریز اول (بازها بالاتر، تسویه‌شده‌ها پایین)
  list.sort((a, b) => {
    if ((a.status === 'settled') !== (b.status === 'settled')) return a.status === 'settled' ? 1 : -1
    return dueSortKey(a) - dueSortKey(b)
  })

  const filtered = list.filter((p) => {
    if (shift !== 'all' && shiftOf(p) !== shift) return false
    if (day && (!p.dueDate || formatJalali(p.dueDate) !== day)) return false
    return true
  })

  const open = filtered.filter((p) => p.status === 'open')
  const settled = filtered.filter((p) => p.status === 'settled')
  const totalOpen = open.reduce((s, p) => s + (Number(p.remaining) || 0), 0)

  const cardProps = { onPay: setPayTarget, onDetails: setDetailsView, onReceipt: setReceiptView, onDelete: setConfirmDel }

  return (
    <div>
      {!embedded && (
        <PageHeader icon={CreditCard} title="پرداخت‌های جاری" subtitle="بدهی‌های ثبت‌شده به‌صورت پرداختنی جاری" />
      )}

      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard label="جمع بدهی باز" tone="neg" value={formatRial(totalOpen)} />
        <StatCard label="تعداد رکورد باز" value={toFaDigits(open.length)} />
      </div>

      {/* فیلترها: شیفت + روزِ موعد */}
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="min-w-[9rem] flex-1">
          <label className="mb-1 block text-[11px] text-gray-500">شیفت (بر اساس ساعت موعد)</label>
          <Select value={shift} onChange={(e) => setShift(e.target.value)}>
            {SHIFTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </Select>
        </div>
        <div className="min-w-[9rem] flex-1">
          <label className="mb-1 block text-[11px] text-gray-500">روزِ موعد</label>
          {/* انتخابِ تاریخ از تقویم — خروجی ISO است، برای فیلتر به «۱۴۰۵/۰۲/۱۲» تبدیل می‌شود */}
          <JalaliDatePicker value={dayIso} onChange={(iso) => { setDayIso(iso); setDay(iso ? formatJalali(iso) : '') }} />
        </div>
        {(shift !== 'all' || day) && (
          <Button variant="ghost" onClick={() => { setShift('all'); setDay(''); setDayIso(null) }}>پاک‌کردن فیلتر</Button>
        )}
      </div>

      {open.length === 0 ? (
        <EmptyState icon={CreditCard} title="پرداختنی جاریِ بازی مطابق فیلتر یافت نشد" />
      ) : (
        <div className="space-y-3">
          {open.map((p) => <PaymentCard key={p.id} p={p} {...cardProps} />)}
        </div>
      )}

      {/* تسویه‌شده‌ها — از لیستِ اصلی خارج و در بخشِ کشویی */}
      {settled.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setShowSettled((o) => !o)}
            className="mb-3 flex w-full items-center gap-2 rounded-lg px-1 py-1 text-right hover:bg-white/5"
          >
            <ChevronLeft size={15} className={`text-gray-500 transition ${showSettled ? '-rotate-90' : ''}`} />
            <span className="text-sm font-semibold text-pos">تسویه‌شده‌ها</span>
            <span className="rounded-md bg-white/5 px-1.5 text-[10px] text-gray-400 nums">{toFaDigits(settled.length)}</span>
          </button>
          {showSettled && (
            <div className="space-y-3">
              {settled.map((p) => <PaymentCard key={p.id} p={p} {...cardProps} />)}
            </div>
          )}
        </div>
      )}

      {payTarget && <PayModal item={payTarget} onClose={() => setPayTarget(null)} />}
      {receiptView && <ReceiptModal item={receiptView} onClose={() => setReceiptView(null)} />}
      {detailsView && <DetailsModal item={detailsView} onClose={() => setDetailsView(null)} />}
      <ConfirmBar
        open={!!confirmDel}
        message={`این بدهیِ جاری «${confirmDel?.contactName}» از لیست حذف شود؟`}
        onConfirm={() => { currentPayments.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

// کارت یک بدهیِ جاری
function PaymentCard({ p, onPay, onDetails, onReceipt, onDelete }) {
  const sh = shiftOf(p)
  const receipts = (p.payments || []).filter((x) => x.receipt)
  const upload = useImageUpload()
  const onAddReceipt = (e) => upload.pick(e, (url) => currentPayments.addReceipt(p.id, url))
  return (
    <div className={`card p-4 ${p.status === 'settled' ? 'border-pos/30 bg-pos/6' : ''}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="font-medium text-gray-100">{p.contactName}</p>
          {p.holderName && <p className="text-[11px] text-gray-500">به‌نام: {p.holderName}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          {sh && <Badge tone={sh === 'صبح' ? 'gold' : 'info'}>{sh}</Badge>}
          {p.status === 'settled' ? (
            <Badge tone="pos"><Check size={11} /> پرداخت شد</Badge>
          ) : (
            <Badge tone="neg">باز</Badge>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-gray-400 nums sm:grid-cols-3">
        <Info label="مبلغ کل" value={formatRial(p.amount)} />
        <Info label="مانده" value={formatRial(p.remaining)} tone={p.remaining > 0 ? 'neg' : 'pos'} />
        <Info label="موعد واریز" value={dueLabel(p)} />
        {p.cardNumber && <Info label="شماره کارت" value={toFaDigits(formatCardNumber(p.cardNumber))} />}
        {p.sheba && <Info label="شبا" value={formatSheba(p.sheba)} />}
        {p.phone && <Info label="تماس" value={toFaDigits(p.phone)} />}
        <Info label="تاریخ ثبت" value={formatJalali(p.createdAt)} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {p.status === 'open' && (
          <Button size="sm" onClick={() => onPay(p)}>
            <Wallet size={14} /> پرداخت از حساب
          </Button>
        )}
        {/* مشخصاتِ حسابِ طرف — برای فرستادن به کسی که قرار است واریز کند */}
        <ShareAccount
          account={{ cardNumber: p.cardNumber, sheba: p.sheba, holderName: p.holderName || p.contactName }}
          title={`حسابِ ${p.contactName || ''}`}
          label="اشتراکِ حساب"
        />
        {(p.payments || []).length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onDetails(p)}>
            <ListChecks size={14} /> نمایش جزئیات ({toFaDigits((p.payments || []).length)})
          </Button>
        )}
        {receipts.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onReceipt(p)}>
            <ImageIcon size={14} /> مشاهده فیش ({toFaDigits(receipts.length)})
          </Button>
        )}
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs text-gray-300 hover:bg-white/5">
          {upload.busy ? <Loader2 size={14} className="animate-spin text-gold-300" /> : <ImagePlus size={14} />}
          {upload.busy ? 'در حال ارسال…' : 'افزودن فیش'}
          <input type="file" accept="image/*" className="hidden" disabled={upload.busy} onChange={onAddReceipt} />
        </label>
        <button onClick={() => onDelete(p)} className="mr-auto rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg">
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  )
}

// ── مودال جزئیاتِ پرداخت/تخصیص ──
function DetailsModal({ item, onClose }) {
  const accounts = bankAccounts.list()
  const accName = (id) => accounts.find((a) => a.id === id)?.title || 'صندوق نقد'
  const rows = item.payments || []
  const [shown, setShown] = useState({}) // ردیف‌هایی که عکسشان نمایش داده می‌شود

  const upload = useImageUpload()
  const onAdd = (index) => (e) => upload.pick(e, (url) => {
    currentPayments.entryReceipt(item.id, index, url)
    setShown((s) => ({ ...s, [index]: true }))
  })

  return (
    <Modal open onClose={onClose} title={`جزئیات «${item.contactName}»`}>
      <div className="space-y-2">
        {rows.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-gray-500">جزئیاتی ثبت نشده.</p>
        ) : (
          rows.map((x, i) => (
            <div key={i} className="rounded-xl border border-line bg-ink-850 p-3 text-[11px] nums">
              <div className="mb-1 flex items-center justify-between">
                <Badge tone="gold">{x.kind || 'پرداخت'}</Badge>
                {Number(x.amount) > 0 && <span className="text-gold-300 font-bold">{formatRial(x.amount)}</span>}
              </div>
              <div className="space-y-0.5 text-gray-400">
                {x.byContact && <p>توسط: <span className="text-gray-200">{x.byContact}</span></p>}
                {x.accountId !== undefined && x.kind !== 'تخصیص دریافتی' && x.kind !== 'فیش' && <p>حساب: <span className="text-gray-200">{accName(x.accountId)}</span></p>}
                <p>تاریخ: <span className="text-gray-200">{toFaDigits(formatJalali(x.date))}</span></p>
              </div>

              {/* عکس فیش — پشتِ دکمه؛ درجا نمایش داده نمی‌شود */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {x.receipt ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setShown((s) => ({ ...s, [i]: !s[i] }))}>
                      <ImageIcon size={13} /> {shown[i] ? 'بستن تصویر' : 'مشاهده تصویر'}
                    </Button>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-gray-300 hover:bg-white/5">
                      <ImagePlus size={13} /> تغییر عکس
                      <input type="file" accept="image/*" className="hidden" onChange={onAdd(i)} />
                    </label>
                    <button onClick={() => { currentPayments.entryReceipt(item.id, i, null); setShown((s) => ({ ...s, [i]: false })) }} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={13} /></button>
                  </>
                ) : (
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-gray-300 hover:bg-white/5">
                    <ImagePlus size={13} /> افزودن عکس
                    <input type="file" accept="image/*" className="hidden" onChange={onAdd(i)} />
                  </label>
                )}
              </div>
              {x.receipt && shown[i] && (
                <div className="mt-2">
                  <img src={x.receipt} alt="" className="max-h-56 w-full rounded-lg object-contain" />
                  <Button size="sm" variant="ghost" className="mt-1.5 w-full" onClick={() => shareImage(x.receipt)}>
                    <Share2 size={13} /> اشتراک عکس
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </Modal>
  )
}

// ── مودال پرداخت از حساب ──
function PayModal({ item, onClose }) {
  const accounts = bankAccounts.activeList()
  const [source, setSource] = useState('account')  // 'account' = از حساب/صندوق | 'customer' = از طلبِ یک مشتری
  const [accountId, setAccountId] = useState('')
  const [customers, setCustomers] = useState([])   // مشتری‌های با حسابِ مثبت
  const [customerId, setCustomerId] = useState('')
  const [amount, setAmount] = useState(String(item.remaining || ''))
  const [receipt, setReceipt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // فهرستِ مشتری‌های بدهکار فقط وقتی لازم شد از سرور گرفته می‌شود
  useEffect(() => {
    if (source !== 'customer' || customers.length) return
    let alive = true
    currentPayments.payableCustomers()
      .then((rows) => { if (alive) setCustomers(Array.isArray(rows) ? rows : []) })
      .catch(() => { if (alive) setCustomers([]) })
    return () => { alive = false }
  }, [source, customers.length])

  const customer = customers.find((c) => String(c.id) === String(customerId))

  const upload = useImageUpload()
  const onFile = (e) => upload.pick(e, setReceipt)

  const amt = Number(amount) || 0
  // سقف: ماندهٔ بدهی، و در حالتِ «پرداخت مشتری» طلبِ همان مشتری هم سقف است
  const cap = source === 'customer'
    ? Math.min(Number(item.remaining) || 0, Number(customer?.balance) || 0)
    : Number(item.remaining) || 0
  const canSubmit =
    amt > 0 && amt <= cap + 1e-6 && !busy &&
    (source !== 'customer' || !!customerId)

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true); setError('')
    try {
      if (source === 'customer') {
        await currentPayments.payFromCustomer(item.id, { customerId, amount: amt, receipt })
      } else {
        await currentPayments.pay(item.id, { accountId: accountId || null, amount: amt, receipt })
      }
      onClose()
    } catch (e) {
      setError(e?.message || 'پرداخت انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`پرداخت به «${item.contactName}»`}
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit}>ثبت پرداخت</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-gray-400 nums">
          مانده‌ی بدهی: <span className="text-neg">{formatRial(item.remaining)}</span>
        </div>
        {/* منبعِ پرداخت: حساب/صندوقِ خودمان یا طلبی که از یک مشتری داریم */}
        <Field label="پرداخت از کجا؟">
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'account', label: 'پرداخت از حساب' },
              { id: 'customer', label: 'پرداخت مشتری' },
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => { setSource(o.id); setError('') }}
                className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  source === o.id
                    ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                    : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </Field>

        {source === 'account' ? (
          <Field label="پرداخت از کدام حساب؟" hint="خالی = پرداخت نقدی">
            <AccountSelect
              accounts={accounts}
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder="— صندوق نقد —"
            />
          </Field>
        ) : (
          <Field label="از طلبِ کدام مشتری؟" hint="مشتری‌هایی که حسابشان مثبت و تسویه‌نشده است">
            <Select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value)
                const c = customers.find((x) => String(x.id) === String(e.target.value))
                // مبلغ روی کمترینِ «ماندهٔ بدهی» و «طلبِ مشتری» تنظیم می‌شود
                if (c) setAmount(String(Math.min(Number(item.remaining) || 0, Number(c.balance) || 0)))
              }}
            >
              <option value="">— انتخاب مشتری —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} — طلب: {formatRial(c.balance)}</option>
              ))}
            </Select>
            {customers.length === 0 && (
              <span className="mt-1 block text-[11px] text-neg">مشتری‌ای با حسابِ مثبت و تسویه‌نشده وجود ندارد.</span>
            )}
            {customer && (
              <span className="mt-1 block text-[11px] nums text-gray-500">
                طلبِ ما از «{customer.name}»: <span className="text-pos">{formatRial(customer.balance)}</span>
                {' · '}حداکثرِ قابلِ انتقال: <span className="text-gold-300">{formatRial(cap)}</span>
              </span>
            )}
          </Field>
        )}
        <Field label="مبلغ پرداخت (ریال)" hint="«همه» حداکثرِ قابلِ پرداخت را می‌گذارد">
          <MaxInput align="left" value={amount} onChange={setAmount} max={cap} title="حداکثرِ قابلِ پرداخت" autoFocus />
        </Field>
        {error && <p className="text-[11px] text-neg">{error}</p>}

        <Field label="عکس رسید" hint="رسیدِ واریز را پیوست کنید">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line bg-ink-850 px-3 py-3 text-sm text-gray-400 hover:border-gold-500/40">
            {upload.busy ? <Loader2 size={18} className="animate-spin text-gold-300" /> : <ImagePlus size={18} />}
            {upload.busy ? 'در حال ارسال عکس…' : receipt ? 'رسید انتخاب شد ✓' : 'انتخاب تصویر رسید'}
            <input type="file" accept="image/*" className="hidden" disabled={upload.busy} onChange={onFile} />
          </label>
          {upload.error && <p className="mt-1 text-[11px] text-neg">{upload.error}</p>}
          {receipt && <img src={receipt} alt="" className="mt-2 h-28 rounded-xl object-cover" />}
        </Field>
      </div>
    </Modal>
  )
}

// ── مودال مشاهده‌ی رسیدها ──
// اشتراک‌گذاری عکس فیش: از Web Share API استفاده می‌کند؛ در نبودِ آن، عکس در تبِ جدید باز می‌شود.
async function shareImage(dataUrl) {
  try {
    const blob = await (await fetch(dataUrl)).blob()
    const file = new File([blob], 'receipt.png', { type: blob.type || 'image/png' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'فیش واریزی' })
      return
    }
  } catch { /* ادامه به fallback */ }
  const w = window.open()
  if (w) w.document.write(`<img src="${dataUrl}" style="max-width:100%">`)
}

function ReceiptModal({ item, onClose }) {
  const accounts = bankAccounts.list()
  const accName = (id) => accounts.find((a) => a.id === id)?.title || 'صندوق نقد'
  const pays = (item.payments || []).filter((x) => x.receipt)
  return (
    <Modal open onClose={onClose} title={`فیش‌های «${item.contactName}»`}>
      <div className="space-y-4">
        {pays.map((x, i) => (
          <div key={i} className="rounded-xl border border-line p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] text-gray-400 nums">
              <span>{x.byContact ? `توسط ${x.byContact}` : accName(x.accountId)} — {formatRial(x.amount)}</span>
              <span className="text-gray-600">{toFaDigits(formatJalali(x.date))}</span>
            </div>
            <img src={x.receipt} alt="" className="max-h-[60vh] w-full rounded-lg object-contain" />
            <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => shareImage(x.receipt)}>
              <Share2 size={14} /> اشتراک عکس
            </Button>
          </div>
        ))}
      </div>
    </Modal>
  )
}

// موعد واریز: روز و ماه (بدون سال) + ساعت
function dueLabel(p) {
  if (!p.dueDate) return '—'
  const long = formatJalaliLong(p.dueDate)          // «۱۲ اردیبهشت ۱۴۰۵»
  const dayMonth = toFaDigits(long.split(' ').slice(0, 2).join(' '))
  const time = p.dueTime ? ` ساعت ${toFaDigits(p.dueTime)}` : ''
  return `${dayMonth}${time}`
}

function Info({ label, value, tone }) {
  return (
    <div>
      <span className="text-gray-600">{label}: </span>
      <span className={tone === 'neg' ? 'text-neg' : tone === 'pos' ? 'text-pos' : 'text-gray-300'}>{value}</span>
    </div>
  )
}
