import { useMemo, useState, useEffect } from 'react'
import { Modal, Button, Field, Select, NumberInput, Badge } from './ui'
import { Wallet, Plus, Trash2 } from 'lucide-react'
import JalaliDatePicker from './JalaliDatePicker'
import ImageField from './ImageField'
import ProductPicker from './ProductPicker'
import { ownerLabel } from './OwnerSelect'
import { OutgoingFields, IncomingAlloc, emptyBank } from './CurrentPaymentFields'
import LegacyToggle, { LEGACY_METHOD } from './LegacyToggle'
import AccountSelect from './AccountSelect'
import { transactions, products as productsApi, bankAccounts, posDevices, currentPayments, settlement } from '../api'
import { uid } from '../lib/format'
import {
  MODE,
  ALL_MODES,
  BASE_TYPES,
  getModeSchema,
  allowedModes,
  computeTransaction,
  goldBreakdown,
  bullionConverted,
  bullionBreakdown,
  sortProducts,
  VAT_RATE,
  AMOUNT_MODE,
} from '../domain/products'
import { formatRial, formatRialExact, formatNumber, toFaDigits } from '../lib/format'

// روش‌های پرداخت محصولِ «ریالی» در بازار. کش → صندوق نقد؛ روش‌های حسابی → یک حساب.
const CURRENT = 'پرداختنی جاری'
const ACCOUNT_METHODS = ['حساب به حساب']
// پرداختنی جاری برای هر دو جهت هست: پرداخت → ساخت بدهی | دریافت → تخصیص به بدهی‌های باز
// «پوز» فقط برای دریافت (کارت‌خوان) — شامل دستگاه‌های پوزِ همکار هم می‌شود
const POS = 'پوز'
const IN_METHODS = ['کش', 'حساب به حساب', POS, CURRENT]
const OUT_METHODS = ['کش', 'حساب به حساب', CURRENT]

// یک خطِ ریز پرداخت برای پرداختِ ریالیِ بازار (مثل مشتری‌های معمولی)
function newSplitLine() {
  return { id: uid('ln'), method: 'کش', amount: '', bankAccountId: '', bank: { ...emptyBank } }
}

const MODE_TONE = {
  [MODE.RECEIVE]: 'info',
  [MODE.PAY]: 'neg',
  [MODE.BUY]: 'pos',
  [MODE.SELL]: 'gold',
}

/**
 * onSaved: ویرایشِ یک قلم داخلِ فاکتور. آن‌جا پرداخت با خودِ فاکتور است، پس این
 * پنجره فقط ذخیره می‌کند و برمی‌گردد (نه «پیش‌نویس/پرداختِ» تک‌قلم).
 */
/**
 * initial: پیش‌پرکردنِ فرم بدونِ «ویرایشِ رکوردِ ثبت‌شده» — برای ویرایشِ قلمی که
 * هنوز فقط داخلِ سبدِ فاکتور است و در سرور چیزی ندارد. فرم دقیقاً مثلِ افزودنِ
 * قلمِ تازه کار می‌کند، فقط با مقدارهای همان قلم.
 */
export default function TransactionModal({ open, onClose, contactId, scope = 'dashboard', editing, initial, onDone, onPay, onAddToCart, onSaved }) {
  const allProducts = productsApi.list()
  const seed = editing || initial
  const [mode, setMode] = useState(seed?.mode || MODE.BUY)
  const [productId, setProductId] = useState(seed?.productId || '')
  const [values, setValues] = useState(seed?.values || {})
  const [bankAccountId, setBankAccountId] = useState('')
  const [payMethod, setPayMethod] = useState('کش')
  // «این معامله قدیمی است» — خرید/فروشی که پولش قبلاً و بیرون از سیستم رد
  // و بدل شده. روشِ پرداخت نمی‌خواهد و همان‌جا تسویه‌شده ثبت می‌شود.
  const [legacy, setLegacy] = useState(!!seed?.legacy)
  const [posDeviceId, setPosDeviceId] = useState('')
  const [bank, setBank] = useState(emptyBank)
  const [alloc, setAlloc] = useState({}) // دریافت ریالی + پرداختنی جاری → تخصیص به بدهی‌ها
  const [allocReceipts, setAllocReceipts] = useState({}) // عکس فیشِ هر تخصیص (به‌ازای هر بدهی)
  const [date, setDate] = useState(null)
  // ریز پرداختِ ریالیِ بازار (پرداخت): تقسیم مبلغ بین چند روش، مثل مشتری‌های معمولی
  const [splitLines, setSplitLines] = useState([newSplitLine()])
  // ویزارد مرحله‌ای (فقط برای ثبتِ جدیدِ داشبورد)
  const [step, setStep] = useState(1)
  // تا وقتی عکس آماده نشده، ثبت قفل است
  const [imageBusy, setImageBusy] = useState(false)
  // ذخیره‌ی ویرایش: تا جوابِ سرور نیامده دکمه قفل است، و اگر رد شد پیامش می‌ماند
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  // بازنشانی هنگام باز/بسته شدن
  useEffect(() => {
    if (open) {
      setStep(1)
      setSaving(false)
      setSaveError('')
      setMode(seed?.mode || MODE.BUY)
      setProductId(seed?.productId || '')
      setValues(seed?.values || {})
      setBankAccountId(editing?.bankAccountId || '')
      setPayMethod(editing?.paymentKind || 'کش')
      setPosDeviceId(editing?.posDeviceId || '')
      setBank(emptyBank)
      setAlloc({})
      setAllocReceipts({})
      setSplitLines([newSplitLine()])
      setLegacy(!!seed?.legacy)
      setDate(seed?.date || null)
    }
    // به شناسه وابسته است نه به خودِ آبجکت: فهرستِ اقلامِ فاکتور در هر رندر
    // تازه ساخته می‌شود و اگر editing در وابستگی‌ها بیاید، فرم با هر رندر به
    // مقدارِ اولیه برمی‌گردد و هرچه کاربر تایپ کرده پاک می‌شود.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, initial?.key])

  // مودهای مجاز: مشتری‌های معمولی فقط خرید/فروش | بازار همه‌ی چهار حالت
  const availableModes = scope === 'market'
    ? ALL_MODES
    : ALL_MODES.filter((m) => m === MODE.BUY || m === MODE.SELL)

  // محصولاتِ مجاز برای این مود. محصولِ نقدی («ریالی») فقط در بازار برای دریافت/پرداخت.
  const eligibleProducts = useMemo(
    () =>
      sortProducts(
        allProducts.filter((p) => {
          // «ریالی» در همه‌ی بخش‌ها هست؛ فقط مودهای مجازِ خودش (دریافت/پرداخت) را دارد
          if (!allowedModes(p.baseType).includes(mode)) return false
          return true
        })
      ),
    [allProducts, mode, scope]
  )


  const product = allProducts.find((p) => p.id === productId)
  const schema = product ? getModeSchema(product.baseType, mode) : null
  const accounts = bankAccounts.payableList()

  // محصولِ «ریالی» در بازار: جابه‌جایی پول با روش پرداخت
  const isRial = scope === 'market' && !!BASE_TYPES[product?.baseType]?.isCash
  const moneyOut = mode === MODE.PAY          // پرداخت ریالی = پول از صندوق خارج می‌شود
  const rialMethods = moneyOut ? OUT_METHODS : IN_METHODS
  const isCurrent = isRial && payMethod === CURRENT
  const rialAmount = Number(values.amount) || 0
  const openPayments = currentPayments.openList()
  // دریافت ریالی + پرداختنی جاری → مبلغ از تخصیص‌ها می‌آید
  const isInAlloc = isCurrent && !moneyOut
  /*
   | تیکِ «قدیمی» — معامله‌ای که پولش قبلاً و بیرون از سیستم رد و بدل شده، پس
   | روشِ پرداخت نمی‌خواهد:
   |   داشبورد → خرید/فروشِ مشتریِ عادی (چه تنها، چه قلمِ یک فاکتور؛ آن‌جا خودِ
   |             فاکتور با روشِ «قدیمی» بسته می‌شود)
   |   بازار   → دریافت و پرداختِ ریالی، که همان‌جا روشِ پرداخت می‌خواهد
   | خرید/فروشِ بازار روشِ پرداخت نمی‌پرسد (حسابش باز می‌ماند)، پس معنا ندارد.
   */
  const canBeLegacy = ! editing && ! onSaved && (
    (scope === 'dashboard' && (mode === MODE.BUY || mode === MODE.SELL))
    || (isRial && (mode === MODE.RECEIVE || mode === MODE.PAY))
  )
  const legacyOn = legacy && canBeLegacy
  // پرداختِ ریالیِ بازار → ریز پرداختِ تیکه‌تیکه (مثل مشتری‌های معمولی).
  // «قدیمی» پرداختی ندارد که تیکه‌تیکه شود.
  const isPaySplit = isRial && moneyOut && !editing && !legacyOn
  const splitTotal = splitLines.reduce((s, l) => s + (Number(l.amount) || 0), 0)
  const setSplitLine = (id, patch) => setSplitLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const addSplitLine = () => setSplitLines((ls) => [...ls, newSplitLine()])
  const removeSplitLine = (id) => setSplitLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls))

  // اگر روشِ انتخاب‌شده برای جهتِ فعلی مجاز نیست، به «کش» برگردد
  useEffect(() => {
    if (isRial && !rialMethods.includes(payMethod)) setPayMethod('کش')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRial, moneyOut])

  // دریافتِ ریالی + پرداختنی جاری: مبلغِ معامله = جمعِ تخصیص‌ها
  useEffect(() => {
    if (isInAlloc) {
      const total = Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0)
      setValues((s) => ({ ...s, amount: total ? String(total) : '' }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alloc, isInAlloc])

  // پرداختِ ریالیِ تیکه‌تیکه: مبلغِ معامله = جمعِ خطوطِ ریز پرداخت
  useEffect(() => {
    if (isPaySplit) setValues((s) => ({ ...s, amount: splitTotal ? String(splitTotal) : '' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [splitTotal, isPaySplit])

  const gold = useMemo(() => goldBreakdown(values), [values])

  const preview = useMemo(() => {
    if (!product || !schema) return null
    return computeTransaction(product.baseType, mode, values)
  }, [product, schema, mode, values])

  const setVal = (k, v) => setValues((s) => ({ ...s, [k]: v }))

  const allocList = Object.entries(alloc)
    .map(([paymentId, amount]) => ({ paymentId, amount: Number(amount) || 0, receipt: allocReceipts[paymentId] || null }))
    .filter((a) => a.amount > 0)

  const fieldsFilled = product && schema && schema.fields.every((f) => f.optional || f.type === 'computed' || (values[f.key] !== undefined && values[f.key] !== ''))
  // خطوطِ ریز پرداختِ حسابی باید حساب مقصد داشته باشند
  const splitLinesOk = splitLines.every(
    (l) => !ACCOUNT_METHODS.includes(l.method) || !(Number(l.amount) > 0) || !!l.bankAccountId
  )
  // ریالی: مبلغ + روشِ معتبر؛ روش‌های حسابی باید حساب مقصد داشته باشند.
  // پرداختِ ریالی → ریز پرداخت؛ دریافت + پرداختنی جاری → دست‌کم یک تخصیص لازم است.
  const rialReady =
    !isRial ||
    // «قدیمی»: فقط مبلغ لازم است — نه روش، نه حساب
    (legacyOn
      ? rialAmount > 0
      : isPaySplit
        ? splitTotal > 0 && splitLinesOk
        : isInAlloc
          ? allocList.length > 0
          : rialAmount > 0 && (ACCOUNT_METHODS.includes(payMethod) ? !!bankAccountId : payMethod === POS ? !!posDeviceId : true))
  const canSubmit = fieldsFilled && rialReady && !imageBusy

  // ذخیره‌ی ویرایش. اگر سرور رد کند (مثلاً قلم همین الان پرداخت شده)، پنجره
  // باز می‌ماند و دلیلش نوشته می‌شود؛ بستنِ بی‌صدا یعنی کاربر فکر کند ذخیره شد.
  const saveEdit = async () => {
    if (!editing || saving) return false
    setSaving(true)
    setSaveError('')
    try {
      await transactions.update(editing.id, { mode, productId, values })
      return true
    } catch (e) {
      setSaveError(e?.message || 'ذخیره نشد؛ دوباره تلاش کنید.')
      return false
    } finally {
      setSaving(false)
    }
  }

  // ویرایشِ قلمِ فاکتور: ذخیره و برگشت به فاکتور
  const saveAndReturn = async () => {
    if (!(await saveEdit())) return
    onSaved?.()
    onClose()
  }

  const submit = async () => {
    if (!canSubmit) return
    if (editing) {
      if (!(await saveEdit())) return
    } else if (isPaySplit) {
      // پرداختِ ریالیِ بازار = یک معامله (خنثی نسبت به صندوق) + یک ریز پرداختِ تقسیم‌شده،
      // دقیقاً مثل مشتری‌های معمولی. ابتدا معامله ساخته می‌شود تا مانده شکل بگیرد.
      await transactions.add({
        contactId, scope, mode, productId, values, date,
        paymentKind: 'ریز پرداخت', settleAmount: splitTotal,
      })
      const lines = splitLines
        .filter((l) => Number(l.amount) > 0)
        .map((l) => ({
          method: l.method,
          amount: Number(l.amount) || 0,
          bankAccountId: ACCOUNT_METHODS.includes(l.method) ? l.bankAccountId || null : null,
          bank: l.method === CURRENT ? l.bank : null,
        }))
      try {
        await settlement.split({ contactId, scope, lines })
      } catch (e) {
        // معامله ثبت شده ولی ریز پرداختش نه؛ پنجره باز می‌ماند تا کاربر ببیند
        setSaveError(e?.message || 'ریز پرداخت ثبت نشد؛ از حسابِ مخاطب دوباره پرداخت را بزنید.')
        return
      }
    } else if (legacyOn && scope === 'market') {
      /*
       | دریافت/پرداختِ ریالیِ قدیمیِ بازار: معامله‌ی بازار از همان لحظه قطعی
       | است، پس فقط روشش «قدیمی» ثبت می‌شود. «قدیمی» به صندوق و حساب‌های ما
       | نمی‌رسد، پس خزانه دست نمی‌خورد و فقط حسابِ همین بازاری جابه‌جا می‌شود.
       */
      try {
        await transactions.addReturn({
          contactId, scope, mode, productId, values, date,
          paymentKind: LEGACY_METHOD,
          settleAmount: isRial ? rialAmount : null,
        })
      } catch (e) {
        setSaveError(e?.message || 'ثبت نشد؛ دوباره تلاش کنید.')
        return
      }
    } else if (legacyOn) {
      /*
       | ثبت و تسویه در یک حرکت: معامله ساخته می‌شود و بی‌درنگ با روشِ «قدیمی»
       | تسویه می‌شود. «قدیمی» از روش‌هایی است که به صندوقِ ما نمی‌رسد، پس
       | موجودیِ امروز دست نمی‌خورد و فقط حسابِ مشتری صفر می‌شود.
       */
      try {
        const created = await transactions.addReturn({ contactId, scope, mode, productId, values, date })
        const amount = Math.abs(Number(created?.amount) || 0)
        if (amount > 0) {
          await settlement.split({
            contactId, scope, date,
            lines: [{ method: LEGACY_METHOD, amount }],
            targetTransactionId: created.id,
          })
        }
      } catch (e) {
        setSaveError(e?.message || 'ثبت نشد؛ دوباره تلاش کنید.')
        return
      }
    } else {
      transactions.add({
        contactId, scope, mode, productId, values, date,
        bankAccountId: isRial && ACCOUNT_METHODS.includes(payMethod) ? bankAccountId || null : null,
        posDeviceId: isRial && payMethod === POS ? posDeviceId || null : null,
        paymentKind: isRial ? payMethod : null,
        settleAmount: isRial ? rialAmount : null,
        // پرداختِ ریالی + پرداختنی جاری → بدهیِ جاری ساخته می‌شود
        bank: isCurrent && moneyOut ? bank : null,
        // دریافتِ ریالی + پرداختنی جاری → تخصیص به بدهی‌های باز
        allocations: isInAlloc ? allocList : null,
      })
    }
    onDone?.()
    onClose()
  }

  const affectsAccount = mode === MODE.BUY || mode === MODE.SELL

  // ویزارد مرحله‌ای برای ثبتِ جدید یا ویرایشِ پیش‌نویسِ داشبورد (بازار/معامله‌ی پرداخت‌شده فرمِ ساده)
  const wizard = scope === 'dashboard' && (!editing || editing.status === 'draft')
  const step1Ok = !!productId
  const step2Ok = fieldsFilled

  // «پایان»: ثبت/به‌روزرسانیِ پیش‌نویس | «پرداخت»: همان + بازکردنِ تسویه توسط والد
  const finishDraft = () => { submit() }
  const finishAndPay = async () => {
    if (editing) {
      if (!(await saveEdit())) return
    } else {
      await transactions.add({ contactId, scope, mode, productId, values, date })
    }
    onDone?.()
    onClose()
    onPay?.()
  }

  // حالتِ سبد/فاکتور: به‌جای ثبتِ مستقیم، مورد را به فاکتور اضافه می‌کند
  const addToCart = () => {
    const amt = preview?.amount || 0
    // علامت مثلِ حسابِ مشتری: خرید پول از ما می‌رود (‎−‎)، فروش پول به ما می‌رسد (‎+‎)
    const signed = mode === MODE.BUY ? -amt : mode === MODE.SELL ? amt : 0
    onAddToCart?.({
      kind: 'tx',
      mode,
      productId,
      values,
      date,
      amount: amt,
      signedAmount: signed,           // برای جمعِ علامت‌دارِ سبد
      // معامله‌ی قدیمی: کلِ فاکتور همان‌جا با روشِ «قدیمی» تسویه می‌شود
      legacy: legacy && canBeLegacy,
      label: `${mode} · ${product?.name || ''} — ${formatRial(amt)}${legacy && canBeLegacy ? ' · قدیمی' : ''}`,
    })
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={wizard ? `${onAddToCart ? 'افزودن ریزمعامله به فاکتور' : onSaved ? 'ویرایش قلمِ فاکتور' : editing ? 'ویرایش ریز معامله' : 'ثبت ریز معامله'} — مرحله ${toFaDigits(step)} از ${onSaved ? '۲' : '۳'}` : editing ? 'ویرایش ریز معامله' : 'ثبت ریز معامله'}
      footer={
        wizard ? (
          <div className="flex gap-2">
            {step > 1 && <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>قبلی</Button>}
            {step === 1 && <Button className="flex-1" onClick={() => setStep(2)} disabled={!step1Ok}>مرحله بعد</Button>}
            {/* در حالتِ فاکتور، پایانِ مرحله‌ی ۲ یعنی خودِ مورد به فاکتور اضافه شود */}
            {step === 2 && (
              <Button
                className="flex-1"
                onClick={() => (onAddToCart ? addToCart() : onSaved ? saveAndReturn() : setStep(3))}
                disabled={!step2Ok || saving}
              >
                {onAddToCart ? 'افزودن به فاکتور' : onSaved ? (saving ? 'در حال ذخیره…' : 'ذخیره تغییرات') : 'مرحله بعد'}
              </Button>
            )}
            {step === 3 && (onAddToCart || onSaved ? null : (<>
              <Button variant="ghost" className="flex-1" onClick={finishDraft}>پایان (پیش‌نویس)</Button>
              <Button className="flex-1" onClick={finishAndPay}>پرداخت</Button>
            </>))}
          </div>
        ) : (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={submit} disabled={!canSubmit || saving}>
              {editing ? 'ذخیره تغییرات' : 'ثبت معامله'}
            </Button>
            <Button variant="ghost" onClick={onClose}>انصراف</Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {saveError && (
          <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] leading-5 text-neg">{saveError}</p>
        )}
        {/* ── مرحله ۱: نوع معامله + محصول ── */}
        {(!wizard || step === 1) && (<>
        {/* نوع معامله */}
        <Field label="نوع معامله">
          <div className={`grid gap-2 ${availableModes.length === 2 ? 'grid-cols-2' : 'grid-cols-4'}`}>
            {availableModes.map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m)
                  // اگر محصول فعلی این مود را ندارد، پاک شود
                  if (product && !allowedModes(product.baseType).includes(m)) {
                    setProductId('')
                    setValues({})
                  }
                }}
                className={`rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
                  mode === m
                    ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                    : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </Field>

        {/* نوع محصول — اول سر‌دسته، بعد مدل */}
        <ProductPicker
          products={eligibleProducts}
          value={productId}
          onChange={(v) => { setProductId(v); setValues({}) }}
        />
        {eligibleProducts.length === 0 && (
          <span className="-mt-2 block text-[11px] text-neg">هیچ محصولی برای مود «{mode}» تعریف نشده است.</span>
        )}

        </>)}

        {/* ── مرحله ۲: مقادیر + قیمت + تخفیف ── */}
        {(!wizard || step === 2) && (<>
        {/* فیلدهای دینامیک — برای دریافتِ پرداختنی‌جاری و پرداختِ تیکه‌تیکه پنهان (مبلغ از خطوط می‌آید) */}
        {schema && !isInAlloc && !isPaySplit && (
          <div className="grid grid-cols-2 gap-3">
            {schema.fields.map((f) => {
              // مبلغ‌های ریالی سمتِ چپ نوشته می‌شوند، وزن/تعداد سمتِ راست
              const align = f.unit === 'ریال' ? 'left' : 'right'
              // فیلدِ محاسبه‌شده (مثل «تبدیل عیاری قیمت») — فقط‌خواندنی، خودکار پر می‌شود
              if (f.type === 'computed') {
                return (
                  <Field key={f.key} label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`}>
                    <input
                      dir="ltr"
                      readOnly
                      value={toFaDigits(formatNumber(f.compute(values), { maxFrac: 0 }))}
                      className={`w-full rounded-xl border border-line bg-ink-900 px-3.5 py-2.5 text-sm text-gold-300 nums outline-none ${align === 'left' ? 'text-left' : 'text-right'}`}
                    />
                  </Field>
                )
              }
              // فیلد دوحالته (اجرت/سود): درصدی یا ریالی
              if (f.type === 'dual') {
                // نام مجزا تا با mode معامله اشتباه/shadow نشود
                const amountMode = values[f.modeKey] || AMOUNT_MODE.PERCENT
                const isPercent = amountMode === AMOUNT_MODE.PERCENT
                return (
                  <Field key={f.key} label={`${f.label} (${isPercent ? '٪' : 'ریال'})`}>
                    <div className="flex gap-2">
                      <NumberInput
                        className="flex-1"
                        align={isPercent ? 'right' : 'left'}
                        value={values[f.key]}
                        onChange={(v) => setVal(f.key, v)}
                        placeholder="۰"
                      />
                      <div className="flex shrink-0 overflow-hidden rounded-xl border border-line">
                        {[
                          { id: AMOUNT_MODE.PERCENT, label: '٪' },
                          { id: AMOUNT_MODE.RIAL, label: 'ریال' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setVal(f.modeKey, opt.id)}
                            className={`px-2.5 text-[11px] transition ${
                              amountMode === opt.id
                                ? 'bg-gold-500/20 font-medium text-gold-200'
                                : 'bg-ink-850 text-gray-500 hover:text-gray-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </Field>
                )
              }
              return (
                <Field key={f.key} label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`}>
                  <NumberInput align={align} value={values[f.key]} onChange={(v) => setVal(f.key, v)} placeholder="۰" />
                </Field>
              )
            })}
          </div>
        )}

        {/* بازار — پرداختِ ریالی: ریز پرداختِ تیکه‌تیکه، دقیقاً مثل مشتری‌های معمولی */}
        {isPaySplit && (
          <div className="space-y-3 rounded-xl border border-gold-500/25 bg-gold-500/5 p-3">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-medium text-gold-200">
                <Wallet size={13} /> پرداخت ریالی — ریز پرداخت
              </p>
              <span className="nums text-sm font-bold text-gray-100">{formatRial(splitTotal)}</span>
            </div>

            {splitLines.map((line, i) => (
              <div key={line.id} className="space-y-3 rounded-xl border border-line bg-ink-850 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-gold-200/90">روش {toFaDigits(i + 1)}</span>
                  {splitLines.length > 1 && (
                    <button type="button" onClick={() => removeSplitLine(line.id)} className="rounded p-1 text-gray-500 hover:text-neg">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {OUT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSplitLine(line.id, { method: m })}
                      className={`rounded-xl border px-2 py-2 text-[11px] font-medium transition ${
                        line.method === m ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-900 text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <Field label="مبلغ (ریال)">
                  <NumberInput align="left" value={line.amount} onChange={(v) => setSplitLine(line.id, { amount: v })} placeholder="۰" />
                </Field>

                {line.method === 'کش' && (
                  <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">به «صندوق نقد» می‌نشیند.</p>
                )}
                {ACCOUNT_METHODS.includes(line.method) && (
                  <Field label="از کدام حساب؟">
                    <AccountSelect accounts={accounts} value={line.bankAccountId} onChange={(e) => setSplitLine(line.id, { bankAccountId: e.target.value })} />
                  </Field>
                )}
                {line.method === CURRENT && <OutgoingFields bank={line.bank} onChange={(bank) => setSplitLine(line.id, { bank })} />}
              </div>
            ))}

            <Button variant="outline" size="sm" className="w-full" onClick={addSplitLine}>
              <Plus size={15} /> افزودن روش پرداخت
            </Button>
            <p className="text-[11px] text-gray-500">مبلغ بین چند روش تقسیم می‌شود و یک «ریز پرداخت» برای این بازاری ثبت خواهد شد.</p>
          </div>
        )}

        {/* خرید/فروشِ قدیمی — پولش قبلاً جابه‌جا شده، پس روشِ پرداخت نمی‌خواهد */}
        {canBeLegacy && (
          <div className="space-y-2">
            <LegacyToggle value={legacy} onChange={setLegacy} />
            {legacy && (
              <p className="rounded-lg border border-gold-500/25 bg-gold-500/5 px-3 py-2 text-[11px] leading-5 text-gold-200/90">
                {scope === 'market'
                  ? 'پولش قبلاً و بیرون از سیستم جابه‌جا شده: روشِ پرداخت نمی‌خواهد و روی صندوق و حساب‌های امروز اثری ندارد — فقط حسابِ همین بازاری جابه‌جا می‌شود.'
                  : onAddToCart
                    ? 'کلِ این فاکتور تسویه‌شده ثبت می‌شود: نه روشِ پرداخت می‌خواهد، نه روی صندوق و حساب‌های امروز اثری دارد. حسابِ مشتری هم با همین تسویه می‌شود.'
                    : 'همین حالا تسویه‌شده ثبت می‌شود: نه روشِ پرداخت می‌خواهد، نه روی صندوق و حساب‌های امروز اثری دارد. حسابِ مشتری هم با همین تسویه می‌شود.'}
              </p>
            )}
          </div>
        )}

        {/* بازار — «ریالی» دریافت: روش + حساب/کارت. اثر روی صندوق نقد یا حساب. */}
        {isRial && !isPaySplit && !legacyOn && (
          <div className="space-y-3 rounded-xl border border-gold-500/25 bg-gold-500/5 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-gold-200">
              <Wallet size={13} /> {moneyOut ? 'پرداخت ریالی — پول از صندوق خارج می‌شود' : 'دریافت ریالی — پول به صندوق می‌آید'}
            </p>

            <Field label="روش">
              <div className="grid grid-cols-2 gap-2">
                {rialMethods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                      payMethod === m
                        ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                        : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </Field>

            {payMethod === 'کش' && (
              <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">
                به «صندوق نقد» می‌نشیند و در گزارش صندوق‌ها اعمال می‌شود.
              </p>
            )}

            {ACCOUNT_METHODS.includes(payMethod) && (
              <Field label="به/از کدام حساب؟">
                <AccountSelect accounts={accounts} value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} />
                {accounts.length === 0 && (
                  <span className="mt-1 block text-[11px] text-neg">حسابی تعریف نشده است.</span>
                )}
              </Field>
            )}

            {/* پوز: انتخاب دستگاه — شامل دستگاه‌های پوزِ همکار */}
            {payMethod === POS && (
              <Field label="کدام دستگاه پوز؟" hint="پوزِ مغازه یا همکار">
                <Select value={posDeviceId} onChange={(e) => setPosDeviceId(e.target.value)}>
                  <option value="">— انتخاب دستگاه —</option>
                  {posDevices.activeList().map((d) => (
                    <option key={d.id} value={d.id}>{d.title}{d.contactId ? ` (${ownerLabel(d.contactId)})` : ''}</option>
                  ))}
                </Select>
                {posDevices.activeList().length === 0 && (
                  <span className="mt-1 block text-[11px] text-neg">دستگاه پوزی تعریف نشده است.</span>
                )}
              </Field>
            )}

            {/* پرداختنی جاری: پرداخت → اطلاعات کارت | دریافت → تخصیص به بدهی‌های باز */}
            {isCurrent && moneyOut && <OutgoingFields bank={bank} onChange={setBank} />}
            {isInAlloc && (
              openPayments.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-gray-500">مبلغ دریافتی را بابت بدهی‌های باز کم کنید:</p>
                  <IncomingAlloc payments={openPayments} alloc={alloc} onChange={setAlloc} cap={1e15} receipts={allocReceipts} onReceipts={setAllocReceipts} />
                </div>
              ) : (
                <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-neg">پرداختنی جاریِ بازی وجود ندارد.</p>
              )
            )}

            <p className="text-[11px] text-gray-500">
              {isCurrent
                ? moneyOut
                  ? 'یک بدهی جاری به همین مبلغ ساخته می‌شود و در «پرداخت‌های جاری» پیگیری خواهد شد.'
                  : 'مبلغ دریافتی از بدهی‌های جاریِ باز کم می‌شود.'
                : 'پس از ثبت، مبلغ در صندوق مقصد اعمال و معامله در «پرداخت‌شده‌ها» ثبت می‌شود.'}
            </p>
          </div>
        )}

        {/* پیش‌نمایش محاسبه */}
        {preview && (
          <div className="rounded-xl border border-line bg-ink-850 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs text-gray-400">پیش‌نمایش</span>
              <Badge tone={MODE_TONE[mode]}>{mode}</Badge>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">میزان محصول</span>
              <span className="nums text-gray-100">{formatNumber(preview.quantity, { maxFrac: 3 })}</span>
            </div>
            {/* شمش: قیمت نهایی = وزن × تبدیل عیاری قیمت (بدون اجرت/سود/مالیات) */}
            {schema?.isBullion && (
              <div className="mt-1.5 flex items-center justify-between text-sm">
                <span className="text-gray-400">تبدیل عیاری قیمت (هرگرم)</span>
                <span className="nums text-gold-300">{formatRial(bullionConverted(values))}</span>
              </div>
            )}
            {/* تفکیک محاسبه (هرگرم، بعد × وزن): فروش طلا یا شمش (خرید طلای معمولی مالیات ندارد) */}
            {((schema?.isGold && !schema?.isBuy && !schema?.isBullion) || schema?.isBullion) && (() => {
              const bd = schema?.isBullion ? bullionBreakdown(values) : gold
              return (
                <div className="mt-2 space-y-1.5 rounded-lg border border-line bg-ink-900/60 p-2.5 text-[11px]">
                  <Row label={schema?.isBullion ? 'تبدیل عیاری قیمت (هرگرم)' : 'قیمت پایه (هرگرم)'} value={formatRialExact(bd.basePrice)} />
                  <Row
                    label={`اجرت${(values.wageMode || AMOUNT_MODE.PERCENT) === AMOUNT_MODE.PERCENT ? ` (${toFaDigits(values.wage || 0)}٪)` : ''}`}
                    value={formatRialExact(bd.wageAmt)}
                  />
                  <Row label="بعد از اجرت (هرگرم)" value={formatRialExact(bd.afterWage)} muted />
                  <Row
                    label={`سود${(values.profitMode || AMOUNT_MODE.PERCENT) === AMOUNT_MODE.PERCENT ? ` (${toFaDigits(values.profit || 0)}٪ از عددِ جدید)` : ''}`}
                    value={formatRialExact(bd.profitAmt)}
                  />
                  <Row label="بعد از سود (هرگرم)" value={formatRialExact(bd.afterProfit)} muted />
                  {/* جمع‌ها — تا معلوم باشد مالیات روی چه عددی و چه‌قدر شده */}
                  <div className="my-1 border-t border-line" />
                  <Row label="ارزش طلا (پایه × وزن)" value={formatRialExact(bd.basePrice * bd.weight)} muted />
                  <Row label="جمع قبل از مالیات (بعدازسود × وزن)" value={formatRialExact(bd.afterProfit * bd.weight)} />
                  <Row label="مبنای مالیات (اختلافِ این دو)" value={formatRialExact(bd.diff * bd.weight)} muted />
                  <Row label={`مالیات (${toFaDigits(VAT_RATE)}٪ از مبنا)`} value={formatRialExact(bd.tax * bd.weight)} tone="gold" />
                  <Row label="قیمتِ هرگرم (با مالیات)" value={formatRialExact(bd.perGram)} muted />
                </div>
              )
            })()}

            {affectsAccount ? (
              <div className="mt-1.5 flex items-center justify-between text-sm">
                <span className="text-gray-400">{(schema?.isGold && !schema?.isBuy) || schema?.isBullion ? 'قیمت نهایی' : 'مبلغ (اثر روی حساب)'}</span>
                <span className="nums font-bold text-gold-300">
                  {(schema?.isGold && !schema?.isBuy) || schema?.isBullion ? formatRialExact(preview.amount) : formatRial(preview.amount)}
                </span>
              </div>
            ) : (
              /*
               | دریافت/پرداختِ جنسی هر دو اثر را دارد و باید همین‌جا دیده شود:
               |   موجودیِ مغازه  → دریافت + ، پرداخت −
               |   حسابِ همکار    → همان علامت (دریافت یعنی جنسش پیشِ ماست و
               |                     بدهکارش هستیم؛ پرداخت یعنی پسش داده‌ایم)
               | پیش از این این‌جا نوشته بود «روی حساب اثر ندارد» که اشتباه بود.
               */
              (() => {
                const q = Number(preview.quantity) || 0
                const sign = mode === MODE.PAY ? -1 : 1
                const signed = sign * q
                const txt = `${signed > 0 ? '+' : signed < 0 ? '−' : ''}${formatNumber(Math.abs(signed), { maxFrac: 3 })}`
                const tone = signed > 0 ? 'text-pos' : signed < 0 ? 'text-neg' : 'text-gray-400'
                return (
                  <div className="mt-1.5 space-y-1 border-t border-line pt-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-400">اثر روی موجودیِ مغازه</span>
                      <span className={`nums font-medium ${tone}`}>{toFaDigits(txt)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-400">اثر روی حسابِ این شخص</span>
                      <span className={`nums font-medium ${tone}`}>{toFaDigits(txt)}</span>
                    </div>
                    <p className="text-[10px] leading-5 text-gray-500">
                      {mode === MODE.PAY
                        ? 'جنس از مغازه خارج می‌شود و از حسابِ جنسیِ این شخص هم کم می‌شود. سرِ ریالی ندارد؛ پولش جداگانه ثبت می‌شود.'
                        : 'جنس به مغازه می‌آید و در حسابِ جنسیِ این شخص هم به‌عنوان بدهیِ ما می‌نشیند. سرِ ریالی ندارد؛ پولش جداگانه ثبت می‌شود.'}
                    </p>
                  </div>
                )
              })()
            )}
          </div>
        )}

        {/* عکسِ اختیاری برای این ریزمعامله */}
        <ImageField value={values.image || null} onChange={(v) => setVal('image', v)} onBusyChange={setImageBusy} />

        {/*
          تاریخ، آخرِ کار و فقط یک بار.
          قلمِ فاکتور تاریخ نمی‌گیرد — تاریخِ خودِ فاکتور روی همه‌ی اقلامش
          می‌نشیند. بازار فاکتور ندارد، پس تاریخش همین پایینِ فرم است.
        */}
        {!onAddToCart && !onSaved && (
          <Field label="تاریخ معامله" hint="خالی یعنی امروز">
            <JalaliDatePicker value={date} onChange={setDate} />
          </Field>
        )}

        </>)}

        {/* ── مرحله ۳: پرداخت یا پایان ── */}
        {wizard && step === 3 && (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-ink-850 p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{product?.name} · {mode}</span>
                <span className="nums font-bold text-gold-300">{formatRial(preview?.amount || 0)}</span>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-gray-400">
              {onAddToCart
                ? 'این مورد به فاکتور اضافه می‌شود؛ می‌توانید موردِ دیگری (ریزمعامله یا سرمایه‌گذاری) هم اضافه کنید و در پایان همه را باهم پرداخت کنید.'
                : 'با «پرداخت» این سند ثبت و بلافاصله پنجره‌ی تسویه باز می‌شود تا روشِ پرداخت را انتخاب کنید. با «پایان» به‌صورت پیش‌نویس ذخیره می‌شود و بعداً از «پرداخت تمامی ریزمعاملات» تسویه می‌کنید.'}
            </p>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ردیف تفکیک محاسبه
function Row({ label, value, tone, muted }) {
  return (
    <div className="flex items-center justify-between">
      <span className={muted ? 'text-gray-500' : 'text-gray-400'}>{label}</span>
      <span className={`nums ${tone === 'gold' ? 'font-medium text-gold-300' : 'text-gray-300'}`}>{value}</span>
    </div>
  )
}
