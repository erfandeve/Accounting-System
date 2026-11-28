import { useMemo, useState } from 'react'
import { Hammer, Plus, Trash2, Pencil, Phone, Wallet, Coins } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Input, Select, NumberInput, MaxInput, Badge, EmptyState, ConfirmBar } from '../components/ui'
import JalaliDatePicker from '../components/JalaliDatePicker'
import { OutgoingFields, emptyBank } from '../components/CurrentPaymentFields'
import ProductPicker from '../components/ProductPicker'
import LegacyToggle, { LEGACY_METHOD } from '../components/LegacyToggle'
import { workshopNames, workshop, workshopPayments, bankAccounts, contacts as contactsApi, products as productsApi, inventory } from '../api'
import { isGoldBaseType } from '../domain/products'
import { useDB } from '../hooks/useDB'
import { accHolder } from '../components/ContactCard'
import { formatRial, formatNumber, toFaDigits } from '../lib/format'
import AccountSelect from '../components/AccountSelect'

// حساب هر کارگاه: طلای اضافه‌شده + اجرت، بدهیِ ما به کارگاه است (منفی) و پرداختی‌ها آن را کم می‌کند.
//   goldOwed = Σ addedWeight − Σ paidWeight   (مثبت = ما این‌قدر گرم بدهکاریم)
//   rialOwed = Σ wage       − Σ paidAmount    (مثبت = ما این‌قدر ریال بدهکاریم)
function accountOf(list, id, payments = []) {
  const rows = list.filter((r) => r.workshopNameId === id)
  const pays = payments.filter((p) => p.workshopNameId === id)
  const paidGold = pays.reduce((s, p) => s + (Number(p.goldWeight) || 0), 0)
  const paidRial = pays.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const goldOwed = rows.reduce((s, r) => s + (Number(r.addedWeight) || 0) - (Number(r.paidWeight) || 0), 0) - paidGold
  const rialOwed = rows.reduce((s, r) => s + (Number(r.wage) || 0) - (Number(r.paidAmount) || 0), 0) - paidRial
  return { goldOwed, rialOwed, count: rows.length, payCount: pays.length }
}

export default function WorkshopNames() {
  useDB()
  const names = workshopNames.list()
  const jobs = workshop.list()
  const pays = workshopPayments.list()
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [payFor, setPayFor] = useState(null)   // کارگاهی که می‌خواهیم بدهیِ ریالی‌اش را بپردازیم
  const [goldPayFor, setGoldPayFor] = useState(null) // پرداختِ طلاییِ بدهیِ طلا

  const withAcc = useMemo(
    () => names.map((n) => ({ ...n, acc: accountOf(jobs, n.id, pays) })),
    [names, jobs, pays]
  )

  return (
    <div>
      <PageHeader
        icon={Hammer}
        title="کارگاه‌ها (نام‌ها)"
        subtitle="کارگاه‌هایی که کار به آن‌ها سپرده می‌شود + حساب طلا/اجرتِ هرکدام"
        actions={<Button size="sm" onClick={() => { setEditing(null); setModal(true) }}><Plus size={16} /> کارگاه جدید</Button>}
      />

      {withAcc.length === 0 ? (
        <EmptyState icon={Hammer} title="کارگاهی ثبت نشده" hint="اولین نام کارگاه را اضافه کنید" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {withAcc.map((n) => (
            <div key={n.id} className="card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-medium text-gray-100">{n.name}</p>
                  {n.phone && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500 nums">
                      <Phone size={11} /> {toFaDigits(n.phone)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => { setEditing(n); setModal(true) }} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"><Pencil size={14} /></button>
                  <button onClick={() => setConfirmDel(n)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={14} /></button>
                </div>
              </div>

              {/* حساب ما با این کارگاه */}
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-ink-850 p-3">
                  <p className="text-[11px] text-gray-500">حساب طلا (گرم)</p>
                  <p className={`mt-1 nums font-bold ${n.acc.goldOwed > 1e-6 ? 'text-neg' : n.acc.goldOwed < -1e-6 ? 'text-pos' : 'text-gray-300'}`}>
                    {n.acc.goldOwed > 1e-6
                      ? `${formatNumber(n.acc.goldOwed, { maxFrac: 3 })} بدهکاریم`
                      : n.acc.goldOwed < -1e-6
                        ? `${formatNumber(-n.acc.goldOwed, { maxFrac: 3 })} طلبکاریم`
                        : 'تسویه'}
                  </p>
                  {n.acc.goldOwed > 1e-6 && (
                    <button
                      onClick={() => setGoldPayFor(n)}
                      className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-gold-500/40 bg-gold-500/10 px-2 py-1.5 text-[11px] font-medium text-gold-200 transition hover:bg-gold-500/20"
                    >
                      <Coins size={12} /> پرداخت طلایی
                    </button>
                  )}
                </div>
                <div className="rounded-xl border border-line bg-ink-850 p-3">
                  <p className="text-[11px] text-gray-500">حساب اجرت (ریال)</p>
                  <p className={`mt-1 nums font-bold ${n.acc.rialOwed > 1e-6 ? 'text-neg' : n.acc.rialOwed < -1e-6 ? 'text-pos' : 'text-gray-300'}`}>
                    {n.acc.rialOwed > 1e-6
                      ? `${formatRial(n.acc.rialOwed)} بدهکاریم`
                      : n.acc.rialOwed < -1e-6
                        ? `${formatRial(-n.acc.rialOwed)} طلبکاریم`
                        : 'تسویه'}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Badge tone="default">{toFaDigits(n.acc.count)} کار</Badge>
                  {n.acc.payCount > 0 && <Badge tone="info">{toFaDigits(n.acc.payCount)} پرداخت</Badge>}
                </div>
                {(n.acc.rialOwed > 1e-6 || n.acc.goldOwed > 1e-6) && (
                  <Button size="sm" variant="outline" onClick={() => setPayFor(n)}>
                    <Wallet size={14} /> پرداخت بدهی
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && <NameModal editing={editing} onClose={() => { setModal(false); setEditing(null) }} />}
      {payFor && <WorkshopPayModal workshop={payFor} onClose={() => setPayFor(null)} />}
      {goldPayFor && <GoldPayModal workshop={goldPayFor} onClose={() => setGoldPayFor(null)} />}
      <ConfirmBar
        open={!!confirmDel}
        message={`کارگاه «${confirmDel?.name}» حذف شود؟`}
        onConfirm={() => { workshopNames.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

const PAY_METHODS = ['کش', 'حساب به حساب', 'پرداختنی جاری', 'مشتری به همکار']

/**
 * پرداختِ بدهی به یک کارگاه — با همان روش‌های پرداختِ مشتری‌های معمولی.
 * می‌توان هم مبلغِ ریالی و هم طلا (گرم) پرداخت کرد.
 */
function WorkshopPayModal({ workshop: wn, onClose }) {
  const accounts = bankAccounts.payableList()
  const partners = contactsApi.list('market')
  const [method, setMethod] = useState('کش')
  const [amount, setAmount] = useState('')
  const [goldWeight, setGoldWeight] = useState('')
  const [bankAccountId, setBankAccountId] = useState('')
  const [bank, setBank] = useState({ ...emptyBank })
  const [partnerId, setPartnerId] = useState('')
  const [partnerAccIdx, setPartnerAccIdx] = useState('')
  const [date, setDate] = useState(null)
  // پرداختی که قبلاً و بیرون از سیستم انجام شده — روشِ پرداخت نمی‌خواهد
  const [legacy, setLegacy] = useState(false)

  const partner = partners.find((c) => c.id === partnerId)
  const partnerAccount = partnerAccIdx !== '' ? (partner?.partnerAccounts || [])[Number(partnerAccIdx)] : null

  const amt = Number(amount) || 0
  const gold = Number(goldWeight) || 0
  const ok =
    (amt > 0 || gold > 0) &&
    (legacy || (
      (method !== 'حساب به حساب' || !!bankAccountId) &&
      (method !== 'مشتری به همکار' || (!!partnerId && !!partnerAccount))
    ))

  const submit = () => {
    if (!ok) return
    // تراکنشِ قدیمی: نه روشِ پرداختی دارد، نه حساب و همکاری
    workshopPayments.add({
      workshopNameId: wn.id,
      method: legacy ? LEGACY_METHOD : method,
      amount: amt,
      goldWeight: gold,
      bankAccountId: !legacy && method === 'حساب به حساب' ? bankAccountId || null : null,
      partnerId: !legacy && method === 'مشتری به همکار' ? partnerId || null : null,
      account: !legacy && method === 'مشتری به همکار' ? partnerAccount : null,
      bank: !legacy && method === 'پرداختنی جاری' ? bank : null,
      date,
    })
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`پرداخت بدهی — ${wn.name}`}
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!ok}>ثبت پرداخت</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-neg/30 bg-neg/8 px-3 py-2 text-[11px] leading-relaxed text-gray-300">
          بدهیِ فعلی: <span className="nums text-neg">{formatRial(Math.max(0, wn.acc.rialOwed))}</span>
          {wn.acc.goldOwed > 1e-6 && <> · <span className="nums text-neg">{formatNumber(wn.acc.goldOwed, { maxFrac: 3 })} گرم طلا</span></>}
        </div>

        <LegacyToggle value={legacy} onChange={setLegacy} />

        {!legacy && (
          <Field label="روش پرداخت">
            <div className="grid grid-cols-2 gap-2">
              {PAY_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                    method === m ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          {/* «همه» = کلِ بدهیِ همین کارگاه */}
          <Field label="مبلغ (ریال)">
            <MaxInput align="left" value={amount} onChange={setAmount} max={Math.max(0, wn.acc.rialOwed)} title="کلِ بدهیِ ریالی" placeholder="۰" />
          </Field>
          <Field label="طلای پرداختی (گرم)" hint="اختیاری">
            <MaxInput value={goldWeight} onChange={setGoldWeight} max={Math.max(0, wn.acc.goldOwed)} title="کلِ بدهیِ طلایی" placeholder="۰" />
          </Field>
        </div>

        {!legacy && method === 'کش' && (
          <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">از «صندوق نقد» پرداخت می‌شود.</p>
        )}

        {!legacy && method === 'حساب به حساب' && (
          <Field label="از کدام حساب؟">
            <AccountSelect accounts={accounts} value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} />
          </Field>
        )}

        {!legacy && method === 'پرداختنی جاری' && <OutgoingFields bank={bank} onChange={setBank} />}

        {!legacy && method === 'مشتری به همکار' && (
          <>
            <Field label="همکار">
              <Select value={partnerId} onChange={(e) => { setPartnerId(e.target.value); setPartnerAccIdx('') }}>
                <option value="">— انتخاب همکار —</option>
                {partners.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            {partner && (
              <Field label="حساب همکار">
                <Select value={partnerAccIdx} onChange={(e) => setPartnerAccIdx(e.target.value)}>
                  <option value="">— انتخاب حساب —</option>
                  {(partner.partnerAccounts || []).map((a, i) => (
                    <option key={i} value={i}>{`${accHolder(a)} — ${a.accountNumber || a.sheba || ''}`}</option>
                  ))}
                </Select>
                {(partner.partnerAccounts || []).length === 0 && (
                  <span className="mt-1 block text-[11px] text-neg">برای این همکار حسابی ثبت نشده است.</span>
                )}
              </Field>
            )}
          </>
        )}

        <Field label="تاریخ" hint="خالی یعنی امروز">
          <JalaliDatePicker value={date} onChange={setDate} />
        </Field>
      </div>
    </Modal>
  )
}

/**
 * «پرداخت طلایی» — بدهیِ طلای کارگاه با خودِ طلا تسویه می‌شود.
 * وزن + نوعِ طلا گرفته می‌شود و همان مقدار از موجودیِ همان محصول کم می‌شود.
 */
function GoldPayModal({ workshop: wn, onClose }) {
  const goldProducts = useMemo(
    () => productsApi.list().filter((p) => isGoldBaseType(p.baseType)),
    []
  )
  const [productId, setProductId] = useState('')
  const [weight, setWeight] = useState('')
  const [date, setDate] = useState(null)

  const inv = inventory.compute()
  const w = Number(weight) || 0
  const product = goldProducts.find((p) => String(p.id) === String(productId))
  const inStock = Number(inv[productId]) || 0
  const ok = w > 0 && !!productId

  const submit = () => {
    if (!ok) return
    workshopPayments.add({
      workshopNameId: wn.id,
      method: 'طلا',
      amount: 0,
      goldWeight: w,
      productId,
      date,
    })
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`پرداخت طلایی — ${wn.name}`}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!ok}>ثبت پرداخت</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-neg/30 bg-neg/8 px-3 py-2 text-[11px] leading-relaxed text-gray-300">
          بدهیِ طلا: <span className="nums text-neg">{formatNumber(wn.acc.goldOwed, { maxFrac: 3 })} گرم</span>
        </div>

        <ProductPicker
          label="نوع طلای پرداختی"
          products={goldProducts}
          value={productId}
          onChange={setProductId}
        />

        <Field label="وزن پرداختی (گرم)">
          <NumberInput value={weight} onChange={setWeight} placeholder="۰" />
        </Field>

        {product && (
          <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">
            موجودیِ فعلیِ «{product.name}»: <span className="nums text-gray-300">{formatNumber(inStock, { maxFrac: 3 })}</span> گرم
            {w > 0 && (
              <> · بعد از پرداخت: <span className={`nums ${inStock - w < 0 ? 'text-neg' : 'text-gray-300'}`}>{formatNumber(inStock - w, { maxFrac: 3 })}</span> گرم</>
            )}
          </p>
        )}

        {w > wn.acc.goldOwed + 1e-6 && (
          <p className="rounded-lg border border-gold-500/30 bg-gold-500/8 px-3 py-2 text-[11px] text-gold-200">
            وزنِ پرداختی از بدهی بیشتر است؛ مابه‌التفاوت طلبِ ما از کارگاه می‌شود.
          </p>
        )}

        <Field label="تاریخ" hint="خالی یعنی امروز">
          <JalaliDatePicker value={date} onChange={setDate} />
        </Field>
      </div>
    </Modal>
  )
}

function NameModal({ editing, onClose }) {
  const [form, setForm] = useState({ name: editing?.name || '', phone: editing?.phone || '' })
  const submit = () => {
    if (!form.name.trim()) return
    if (editing) workshopNames.update(editing.id, form)
    else workshopNames.add(form)
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={editing ? 'ویرایش کارگاه' : 'کارگاه جدید'} size="sm"
      footer={<div className="flex gap-2"><Button className="flex-1" onClick={submit} disabled={!form.name.trim()}>{editing ? 'ذخیره' : 'ثبت'}</Button><Button variant="ghost" onClick={onClose}>انصراف</Button></div>}
    >
      <div className="space-y-3">
        <Field label="نام کارگاه"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
        <Field label="تلفن (اختیاری)"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="nums" /></Field>
      </div>
    </Modal>
  )
}
