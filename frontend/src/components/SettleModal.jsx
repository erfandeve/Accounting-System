import { useState, useMemo } from 'react'
import { ArrowDownLeft, ArrowUpRight, Check, Plus, Trash2 } from 'lucide-react'
import { Modal, Button, Field, Input, Select, NumberInput, Badge } from './ui'
import JalaliDatePicker from './JalaliDatePicker'
import AccountSelect from './AccountSelect'
import { LEGACY_METHOD } from './LegacyToggle'
import { OutgoingFields, IncomingAlloc, emptyBank } from './CurrentPaymentFields'
import { settlement, bankAccounts, currentPayments, contacts as contactsApi, posDevices, beginBatch, endBatch } from '../api'
import { outstanding } from '../domain/account'
import { accHolder } from './ContactCard'
import { formatRial, uid, toFaDigits, formatAccountNumber, formatSheba, normalizeSheba, onlyDigits } from '../lib/format'

// روش‌های ریز پرداخت. «کش» به صندوقِ نقدِ داخلی می‌رود؛ روش‌های حسابی به یک حساب.
const CURRENT = 'پرداختنی جاری'
const PARTNER = 'مشتری به همکار'
const POS = 'پوز'
// «پوز» فقط برای دریافت (کارت‌خوان پول می‌گیرد، پول نمی‌دهد)
//
// «قدیمی» اینجا نیست: روشِ پرداخت نیست، بلکه ویژگیِ خودِ معامله است. با تیکِ
// «این معامله قدیمی است» در خرید/فروش (یا در فاکتور) معامله همان‌جا تسویه‌شده
// ثبت می‌شود و دیگر کسی نباید از این فهرست انتخابش کند.
const METHODS_IN = ['کش', 'حساب به حساب', POS, PARTNER, CURRENT]
const METHODS_OUT = ['کش', 'حساب به حساب', PARTNER, CURRENT]
const ACCOUNT_METHODS = ['حساب به حساب']

function newLine() {
  return {
    id: uid('ln'), method: 'کش', amount: '', bankAccountId: '', bank: { ...emptyBank },
    alloc: {}, receipts: {}, partnerId: '', partnerAccIdx: '',
    posDeviceId: '',                                   // «پوز»: کدام دستگاه
    newAcc: null,                                      // «مشتری به همکار»: کارت/شبای تازه
  }
}
// جمعِ تخصیصِ یک خطِ «پرداختنی جاریِ ورودی»
const allocSum = (a) => Object.values(a || {}).reduce((s, v) => s + (Number(v) || 0), 0)

/**
 * پرداخت تمامی ریزمعاملات — به‌صورت «ریز پرداخت»:
 * مبلغ حساب بین چند روش تقسیم می‌شود؛ هر روش مبلغ خودش را دارد.
 * مستقل از مثبت/منفی بودن حساب کار می‌کند.
 */
export default function SettleModal({ open, onClose, contactId, scope = 'dashboard', balance, targetTx = null, targetTxs = null, invoiceGroup = null }) {
  // تفکیک: اگر ریزمعامله‌های مشخصی هدف باشند (یک قلم یا کلِ یک فاکتور)،
  // فقط ماندهٔ همان‌ها تسویه می‌شود، نه کلِ حساب.
  const targets = targetTxs && targetTxs.length ? targetTxs : targetTx ? [targetTx] : null
  const effectiveBalance = targets ? targets.reduce((s2, t) => s2 + outstanding(t), 0) : balance
  const direction = effectiveBalance > 0 ? 'in' : 'out'
  // مبلغ گِرد نمی‌شود؛ وگرنه باقیمانده‌ی گِردکردن (تا ۵٬۰۰۰ ریال) تسویه‌نشده می‌ماند
  // و معامله هیچ‌وقت «پرداخت‌شده» نمی‌شود.
  const abs = Math.abs(effectiveBalance)
  // مبلغِ پیشنهادیِ پرداخت تا ۴ رقمِ آخر رند می‌شود (بدون ممیز و خرده)
  const round4 = (n) => Math.round(n / 10000) * 10000
  const accounts = bankAccounts.payableList()
  const devices = posDevices.activeList()
  const METHODS = direction === 'in' ? METHODS_IN : METHODS_OUT

  const [lines, setLines] = useState([newLine()])
  const [date, setDate] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const openPayments = currentPayments.openList()

  // خطِ «پرداختنی جاریِ ورودی» مبلغش از تخصیص‌ها می‌آید، نه فیلد مبلغ
  const isInAlloc = (l) => direction === 'in' && l.method === CURRENT
  const lineAmount = (l) => (isInAlloc(l) ? allocSum(l.alloc) : Number(l.amount) || 0)

  const allocated = useMemo(() => lines.reduce((s, l) => s + lineAmount(l), 0), [lines, direction])
  const remaining = abs - allocated

  const reset = () => { setLines([newLine()]); setDate(null); setError('') }
  const close = () => { reset(); onClose() }

  const setLine = (id, patch) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const addLine = () => setLines((ls) => [...ls, { ...newLine(), amount: remaining > 0 ? String(round4(remaining)) : '' }])
  const removeLine = (id) => setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls))
  const fillRest = (id) => {
    const others = lines.filter((l) => l.id !== id).reduce((s, l) => s + lineAmount(l), 0)
    setLine(id, { amount: String(round4(Math.max(0, abs - others))) })
  }

  const partners = contactsApi.list('market')
  const partnerAccount = (l) => {
    if (l.partnerAccIdx === '__new__') {
      const n = l.newAcc || {}
      // کارت/شبای تازه فقط وقتی معتبر است که نام و یکی از کارت/شبا پر باشد
      return (n.holderName || '').trim() && ((n.accountNumber || '').trim() || (n.sheba || '').trim()) ? n : null
    }
    const p = partners.find((c) => c.id === l.partnerId)
    return l.partnerAccIdx !== '' ? (p?.partnerAccounts || [])[Number(l.partnerAccIdx)] : null
  }
  const accountLinesOk = lines.every(
    (l) => !ACCOUNT_METHODS.includes(l.method) || lineAmount(l) <= 0 || !!l.bankAccountId
  )
  // خطوطِ «پوز» باید دستگاه انتخاب‌شده داشته باشند
  const posLinesOk = lines.every((l) => l.method !== POS || lineAmount(l) <= 0 || !!l.posDeviceId)
  // خطوطِ «مشتری به همکار» باید همکار و حساب انتخاب‌شده داشته باشند
  const partnerLinesOk = lines.every((l) => l.method !== PARTNER || lineAmount(l) <= 0 || (l.partnerId && partnerAccount(l)))
  // عکس فیشِ تخصیص اختیاری است (می‌توان بعداً در لیست پرداختنی جاری بارگذاری کرد)
  // تا ۵٬۰۰۰ ریال اختلافِ گِردکردن مجاز است (اقلامِ فاکتور در پایان بسته می‌شوند)
  const canSubmit = allocated > 0 && allocated <= abs + 5000 && accountLinesOk && partnerLinesOk && posLinesOk

  const submit = async () => {
    if (!canSubmit || busy) return
    // خطوطِ ریز پرداخت: همه‌ی خطوط به‌جز «پرداختنی جاریِ ورودی» و «مشتری به همکار»
    const payload = lines
      .filter((l) => !isInAlloc(l) && l.method !== PARTNER && lineAmount(l) > 0)
      .map((l) => ({
        method: l.method,
        amount: lineAmount(l),
        bankAccountId: ACCOUNT_METHODS.includes(l.method) ? l.bankAccountId || null : null,
        posDeviceId: l.method === POS ? l.posDeviceId || null : null,
        bank: l.method === CURRENT ? l.bank : null,
      }))
    const partnerLines = lines.filter((l) => l.method === PARTNER && lineAmount(l) > 0)
    // خطوطِ «پرداختنی جاریِ ورودی» → تخصیص به بدهی‌های باز (عکس فیشِ جداگانه برای هر بدهی)
    const allocations = lines
      .filter(isInAlloc)
      .flatMap((l) => Object.entries(l.alloc).map(([paymentId, amount]) => ({ paymentId, amount: Number(amount) || 0, receipt: l.receipts?.[paymentId] || null })))
      .filter((a) => a.amount > 0)

    /*
     | ترتیب و پشتِ‌سرِهم بودن مهم است:
     |   ۱) «مشتری به همکار»  ۲) تخصیص به پرداختنی جاری  ۳) بستنِ فاکتور
     | بستنِ فاکتور باید آخر باشد، چون سرور آن را بی‌پرداخت نمی‌بندد؛ اگر زودتر
     | فرستاده شود، پول‌ها هنوز روی حساب ننشسته‌اند و فاکتور باز می‌ماند
     | («پول کم شد ولی فاکتور پرداخت نشد»).
     */
    setBusy(true); setError('')
    beginBatch()
    try {
      for (const l of partnerLines) {
        await settlement.partnerPayment({ customerId: contactId, scope, partnerId: l.partnerId, account: partnerAccount(l), amount: lineAmount(l), invoiceGroup })
      }
      if (allocations.length) await settlement.incomingCurrent({ contactId, scope, allocations })

      if (invoiceGroup) {
        // کلِ فاکتور همیشه بسته می‌شود — حتی اگر همه‌ی مبلغ با «مشتری به همکار»
        // یا تخصیص به پرداختنی جاری رفته باشد و خطِ ریز پرداختی نمانده باشد.
        await settlement.invoice({ contactId, scope, invoiceGroup, lines: payload, date })
      } else if (payload.length) {
        await settlement.split({ contactId, scope, lines: payload, date, targetTransactionId: targets ? targets[0].id : null })
      }
    } catch (e) {
      setError(e?.message || 'ثبتِ پرداخت انجام نشد.')
      return
    } finally {
      await endBatch()
      setBusy(false)
    }

    close()
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        targets && targets.length > 1 ? `پرداخت فاکتور — ${toFaDigits(targets.length)} قلم`
        : targets ? `پرداخت: ${targets[0].productName || 'ریزمعامله'}`
        : 'پرداخت تمامی ریز معاملات'
      }
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit || busy}>
            <Check size={16} /> {busy ? 'در حال ثبت…' : 'ثبت ریز پرداخت'}
          </Button>
          <Button variant="ghost" onClick={close} disabled={busy}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <p className="rounded-xl border border-neg/30 bg-neg/8 px-3 py-2 text-[11px] leading-5 text-neg">{error}</p>
        )}
        {/* خلاصه‌ی حساب */}
        <div className={`flex items-center justify-between rounded-xl border p-3 ${direction === 'in' ? 'border-pos/30 bg-pos/8' : 'border-neg/30 bg-neg/8'}`}>
          <div className="flex items-center gap-2">
            {direction === 'in' ? <ArrowDownLeft className="text-pos" size={20} /> : <ArrowUpRight className="text-neg" size={20} />}
            <div>
              <p className={`text-sm font-bold ${direction === 'in' ? 'text-pos' : 'text-neg'}`}>
                {direction === 'in' ? 'ورودی — دریافت از مشتری' : 'خروجی — پرداخت به مشتری'}
              </p>
              <p className="text-[11px] text-gray-500">مبلغ را می‌توانید بین چند روش تقسیم کنید</p>
            </div>
          </div>
          <span className="nums text-lg font-bold text-gray-100">{formatRial(abs)}</span>
        </div>

        {/* تاریخِ ریز پرداخت */}
        <Field label="تاریخ ریز پرداخت" hint="خالی یعنی امروز">
          <JalaliDatePicker value={date} onChange={setDate} />
        </Field>


        {/* نوار باقیمانده */}
        <div className="flex items-center justify-between rounded-xl border border-line bg-ink-850 px-3 py-2 text-xs">
          <span className="text-gray-400">جمع ریز پرداخت‌ها: <span className="nums text-gray-100">{formatRial(allocated)}</span></span>
          <Badge tone={remaining < -1 ? 'neg' : remaining > 1 ? 'gold' : 'pos'}>
            {remaining > 1 ? `باقیمانده: ${formatRial(remaining)}` : remaining < -1 ? `${formatRial(-remaining)} بیشتر از حساب` : 'کامل'}
          </Badge>
        </div>

        {/* خطوط ریز پرداخت */}
        {lines.map((line, i) => (
          <div key={line.id} className="space-y-3 rounded-xl border border-line bg-ink-850 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-gold-200/90">روش {toFaDigits(i + 1)}</span>
              {lines.length > 1 && (
                <button type="button" onClick={() => removeLine(line.id)} className="rounded p-1 text-gray-500 hover:text-neg">
                  <Trash2 size={14} />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLine(line.id, { method: m })}
                  className={`rounded-xl border px-2 py-2 text-[11px] font-medium transition ${
                    line.method === m ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-900 text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* مبلغ — برای «پرداختنی جاریِ ورودی» از تخصیص‌ها می‌آید و پنهان است */}
            {!isInAlloc(line) && (
              <Field label="مبلغ (ریال)">
                <div className="flex gap-2">
                  <NumberInput align="left" className="flex-1" value={line.amount} onChange={(v) => setLine(line.id, { amount: v })} placeholder="۰" />
                  <button
                    type="button"
                    onClick={() => fillRest(line.id)}
                    className="shrink-0 rounded-xl border border-line bg-ink-900 px-3 text-[11px] text-gold-300 hover:bg-white/5"
                  >
                    همه
                  </button>
                </div>
                {/* ماندهٔ بعد از این خط — مثلاً ۱۰۰ تومن، ۲۰ تومن حساب → مانده ۸۰ تومن */}
                {lineAmount(line) > 0 && (
                  <span className="mt-1 block text-[11px] nums text-gray-500">
                    مانده تا این لحظه:{' '}
                    <span className={remaining > 1 ? 'text-gold-300' : remaining < -1 ? 'text-neg' : 'text-pos'}>
                      {remaining > 1 ? formatRial(remaining) : remaining < -1 ? `${formatRial(-remaining)} بیشتر از حساب` : 'صفر — کامل شد'}
                    </span>
                  </span>
                )}
              </Field>
            )}

            {/* پوز → انتخاب دستگاه؛ پوزِ همکارها هم در همین لیست است */}
            {line.method === POS && (
              <Field label="کدام دستگاه پوز؟" hint="پولِ پوز بعد از نیمه‌شب روی حساب می‌نشیند">
                <Select value={line.posDeviceId} onChange={(e) => setLine(line.id, { posDeviceId: e.target.value })}>
                  <option value="">— انتخاب دستگاه —</option>
                  {devices.map((d) => {
                    const owner = d.contactId ? partners.find((c) => String(c.id) === String(d.contactId)) : null
                    return (
                      <option key={d.id} value={d.id}>
                        {d.title}{owner ? ` — پوزِ ${owner.name}` : ''}
                      </option>
                    )
                  })}
                </Select>
                {devices.length === 0 && (
                  <span className="mt-1 block text-[11px] text-neg">دستگاهی تعریف نشده؛ از «دستگاه‌های پوز» اضافه کنید.</span>
                )}
              </Field>
            )}

            {/* کش → صندوق نقدِ داخلی (بدون انتخاب) */}
            {line.method === LEGACY_METHOD && (
              <p className="rounded-lg border border-gold-500/25 bg-gold-500/5 px-3 py-2 text-[11px] leading-5 text-gold-200/90">
                پولش قبلاً و بیرون از سیستم جابه‌جا شده: حساب و کارت نمی‌خواهد و روی
                صندوق و موجودیِ امروز اثری ندارد. فقط حسابِ این مخاطب تسویه می‌شود.
              </p>
            )}
            {line.method === 'کش' && (
              <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">
                به «صندوق نقد» می‌نشیند و در گزارش صندوق‌ها اعمال می‌شود.
              </p>
            )}

            {/* روش‌های حسابی → انتخاب حساب مقصد */}
            {ACCOUNT_METHODS.includes(line.method) && (
              <Field label="به کدام حساب؟">
                <AccountSelect accounts={accounts} value={line.bankAccountId} onChange={(e) => setLine(line.id, { bankAccountId: e.target.value })} />
                {accounts.length === 0 && (
                  <span className="mt-1 block text-[11px] text-neg">حسابی تعریف نشده؛ از «حساب‌های بانکی» اضافه کنید.</span>
                )}
              </Field>
            )}

            {/* مشتری به همکار → انتخاب همکار و یکی از حساب‌هایش */}
            {line.method === PARTNER && (
              <div className="space-y-2">
                <Field label="همکار">
                  <Select value={line.partnerId} onChange={(e) => setLine(line.id, { partnerId: e.target.value, partnerAccIdx: '' })}>
                    <option value="">— انتخاب همکار —</option>
                    {partners.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </Field>
                {line.partnerId && (
                  <Field label="حساب همکار">
                    {(() => {
                      const accs = partners.find((c) => c.id === line.partnerId)?.partnerAccounts || []
                      return (
                        <>
                          <Select
                            value={line.partnerAccIdx}
                            onChange={(e) => {
                              const v = e.target.value
                              // «__new__» یعنی کارت/شبای تازه که همین‌جا وارد می‌شود
                              setLine(line.id, {
                                partnerAccIdx: v,
                                newAcc: v === '__new__' ? { holderName: '', accountNumber: '', sheba: '' } : null,
                              })
                            }}
                          >
                            <option value="">— انتخاب حساب —</option>
                            {accs.map((a, i) => (
                              <option key={i} value={i}>
                                {accHolder(a)} — {toFaDigits(a.accountNumber ? formatAccountNumber(a.accountNumber) : formatSheba(a.sheba))}
                              </option>
                            ))}
                            <option value="__new__">+ کارت/شبای جدید</option>
                          </Select>
                          {accs.length === 0 && line.partnerAccIdx !== '__new__' && (
                            <span className="mt-1 block text-[11px] text-gray-500">
                              این همکار حسابی ندارد؛ «کارت/شبای جدید» را انتخاب کنید.
                            </span>
                          )}
                          {line.partnerAccIdx === '__new__' && (
                            <div className="mt-2 space-y-2 rounded-lg border border-line bg-ink-900/50 p-2.5">
                              <Field label="نام و نام خانوادگی">
                                <Input
                                  value={line.newAcc?.holderName || ''}
                                  onChange={(e) => setLine(line.id, { newAcc: { ...line.newAcc, holderName: e.target.value } })}
                                  placeholder="مثلاً علی رضایی"
                                />
                              </Field>
                              {/* دو رقمِ اول جدا، بعد چهارتا‌چهارتا — مثلِ شبا */}
                              <Field label="شماره کارت/حساب">
                                <Input
                                  className="nums tracking-wider" dir="ltr" inputMode="numeric"
                                  value={toFaDigits(formatAccountNumber(line.newAcc?.accountNumber || ''))}
                                  onChange={(e) => setLine(line.id, { newAcc: { ...line.newAcc, accountNumber: onlyDigits(e.target.value, 30) } })}
                                  placeholder="60 3799 9999 9999"
                                />
                              </Field>
                              <Field label="شماره شبا" hint="بدونِ IR">
                                <Input
                                  className="nums tracking-wider" dir="ltr"
                                  value={toFaDigits(formatAccountNumber(line.newAcc?.sheba || ''))}
                                  onChange={(e) => setLine(line.id, { newAcc: { ...line.newAcc, sheba: normalizeSheba(e.target.value) } })}
                                  placeholder="00 0000 0000 0000 0000 0000"
                                />
                              </Field>
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </Field>
                )}
              </div>
            )}

            {/* پرداختنی جاری: خروجی → اطلاعات کارت | ورودی → لیست بدهی‌های باز */}
            {line.method === CURRENT && (
              direction === 'out' ? (
                <OutgoingFields bank={line.bank} onChange={(bank) => setLine(line.id, { bank })} />
              ) : openPayments.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-gray-500">مبلغ دریافتی را بابت بدهی‌های باز کم کنید:</p>
                  <IncomingAlloc
                    payments={openPayments}
                    alloc={line.alloc}
                    onChange={(alloc) => setLine(line.id, { alloc })}
                    cap={abs}
                    receipts={line.receipts}
                    onReceipts={(r) => setLine(line.id, { receipts: r })}
                  />
                </div>
              ) : (
                <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-neg">پرداختنی جاریِ بازی وجود ندارد.</p>
              )
            )}
          </div>
        ))}

        {remaining > 1 && (
          <Button variant="outline" size="sm" className="w-full" onClick={addLine}>
            <Plus size={15} /> افزودن روش پرداخت
          </Button>
        )}
      </div>
    </Modal>
  )
}
