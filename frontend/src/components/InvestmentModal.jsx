import { useState, useMemo, useEffect } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { Modal, Button, Field, Select, NumberInput, MaxInput, Badge, RIAL_FIELD } from './ui'
import JalaliDatePicker from './JalaliDatePicker'
import ImageField from './ImageField'
import ProductPicker from './ProductPicker'
import UnitPrice from './UnitPrice'
import { investments, investmentOps, products as productsApi, transactions as txApi } from '../api'
import { BASE_TYPES } from '../domain/products'
import { lastUnitPrice } from '../domain/account'
import { autoRate } from '../domain/investmentIncome'
import { formatNumber, formatRial, toFaDigits } from '../lib/format'
import { formatQty, formatIncome, incomeCap, incomeValue, qtyParts, subjectText, sumByProduct } from '../domain/investmentDisplay'

const OPS = [
  { id: 'add', label: 'اضافه کردن به سرمایه' },
  { id: 'convert', label: 'تبدیل به سرمایه' },
  { id: 'withdraw', label: 'برداشت' },
  { id: 'income', label: 'محاسبه درآمد' },
]

const CASH = 'cash' // مقدار ویژه‌ی «پول نقد» در انتخاب محصول دریافتی

function unitLabel(baseType) {
  const bt = BASE_TYPES[baseType]
  if (!bt) return 'مقدار'
  if (bt.isCash) return 'مبلغ (ریال)'
  if (bt.measure === 'count') return 'تعداد'
  if (bt.measure === 'amount') return 'مقدار'
  return 'وزن (گرم)'
}

/**
 * پنجره‌ی سرمایه‌گذاری:
 *   - editing (سرمایه‌ی فعال) → ویرایشِ مستقیمِ همان سرمایه (بدون مرحله).
 *   - editingOp (پیش‌نویسِ عملیات) یا حالتِ جدید → ویزاردِ سه‌مرحله‌ای:
 *       ۱) انتخابِ عملیات (+ سرمایه/محصولِ دریافتی)  ۲) مقدارها  ۳) پرداخت یا پیش‌نویس.
 */
// onSaved: ویرایشِ یک قلمِ فاکتور — فقط ذخیره و برگشت؛ پرداخت با خودِ فاکتور است.
// initialOp: پیش‌پرکردنِ فرم بدونِ ویرایشِ رکورد — برای قلمی که هنوز فقط در سبدِ
// فاکتور است و در سرور چیزی ندارد.
export default function InvestmentModal({ open, onClose, contactId, editing = null, editingOp = null, initialOp = null, onAddToCart = null, onSaved = null }) {
  const allProducts = productsApi.list()
  const activeInvest = investments.list(contactId)
  const legacyInvest = investments.legacyList().filter((i) => i.contactId === contactId)
  const myInvest = [...activeInvest, ...legacyInvest]
  // فقط سرمایه‌های فعال — پیشین‌های بسته‌شده هم در legacyList هستند
  const activeMine = myInvest.filter((i) => i.status === 'active')

  const [op, setOp] = useState('add')
  const [step, setStep] = useState(1)
  // اضافه کردن به سرمایه
  const [addForm, setAddForm] = useState(emptyAdd())
  // تبدیل
  const [convId, setConvId] = useState('')
  const [conv, setConv] = useState(emptyConv())
  // تا وقتی عکس آماده نشده، ثبت قفل است
  const [imageBusy, setImageBusy] = useState(false)
  // ذخیره: تا جوابِ سرور نیامده قفل؛ اگر رد شد، پیامش در پنجره می‌ماند
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  // برداشت
  const [wId, setWId] = useState('')
  const [wForm, setWForm] = useState(emptyWithdraw())
  // درآمد
  const [incId, setIncId] = useState('')
  const [incOp, setIncOp] = useState('deposit')
  const [incForm, setIncForm] = useState(emptyIncome())

  const editMode = !!editing            // ویرایشِ مستقیمِ سرمایه‌ی فعال (بدون مرحله)
  const wizard = !editing               // ویزارد برای «جدید» و «ویرایشِ پیش‌نویس»

  useEffect(() => {
    if (!open) return
    setStep(1)
    setSaving(false)
    setSaveError('')
    if (editing) {
      setOp('add')
      setAddForm({
        receivedType: editing.receivedProductId || CASH,
        receivedQuantity: String(editing.receivedQuantity ?? ''),
        receivedRial: String(editing.receivedRial ?? ''),
        capitalProduct: editing.productId || '',
        amount: String(editing.amount ?? ''),
        isForward: !!editing.isForward,
        months: String(editing.months ?? ''),
        monthlyRate: String(editing.monthlyRate ?? ''),
        isLegacy: !!editing.isLegacy,
        startDate: editing.startDate || null,
      })
    } else if (editingOp || initialOp) {
      const src0 = editingOp || initialOp
      const p = src0.params || {}
      setOp(src0.op)
      if (src0.op === 'add') {
        setAddForm({
          receivedType: p.receivedType || CASH,
          receivedQuantity: String(p.receivedQuantity ?? ''),
          receivedRial: String(p.receivedRial ?? ''),
          capitalProduct: p.capitalProduct || '',
          amount: String(p.amount ?? ''),
          isForward: !!p.isForward,
          months: String(p.months ?? ''),
          monthlyRate: String(p.monthlyRate ?? ''),
          isLegacy: !!p.isLegacy,
          priorIncome: String(p.priorIncome ?? ''),
          startDate: p.startDate || null,
          image: p.image || null,
        })
      } else if (src0.op === 'convert') {
        setConvId(src0.investmentId || '')
        // عملیاتِ قدیمی درصدِ تازه نداشت؛ همان درصدِ خودِ سرمایه
        const src = myInvest.find((i) => String(i.id) === String(src0.investmentId))
        const rate = p.monthlyRate ?? src?.monthlyRate
        setConv({ productId: p.productId || '', fromAmount: String(p.fromAmount ?? ''), amount: String(p.amount ?? ''), rial: String(p.rial ?? ''), monthlyRate: rate == null ? '' : String(rate), date: p.date || null, image: p.image || null })
      } else if (src0.op === 'withdraw') {
        setWId(src0.investmentId || '')
        setWForm({ quantity: String(p.quantity ?? ''), rial: String(p.rial ?? ''), paidProduct: p.paidProduct === CASH ? '' : (p.paidProduct || ''), paidQuantity: String(p.paidQuantity ?? ''), isLegacy: !!p.isLegacy, date: p.date || null, image: p.image || null })
      } else if (src0.op === 'income') {
        setIncId(src0.investmentId || '')
        setIncOp(p.incomeOp || 'deposit')
        setIncForm({ amount: String(p.amount ?? ''), rial: String(p.rial ?? ''), paidProduct: p.paidProduct === CASH ? '' : (p.paidProduct || ''), paidQuantity: String(p.paidQuantity ?? ''), isLegacy: !!p.isLegacy, monthlyRate: p.monthlyRate == null ? '' : String(p.monthlyRate), date: p.date || null, image: p.image || null })
      }
    } else {
      reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // به شناسه وابسته است نه به خودِ آبجکت — وگرنه با هر رندرِ کارت، فرم به
    // مقدارِ اولیه برمی‌گردد و ویرایشِ کاربر پاک می‌شود.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, editingOp?.id, initialOp?.key])

  function reset() {
    setOp('add'); setAddForm(emptyAdd())
    setConvId(''); setConv(emptyConv())
    setWId(''); setWForm(emptyWithdraw())
    setIncId(''); setIncOp('deposit'); setIncForm(emptyIncome())
  }
  const close = () => { reset(); setStep(1); onClose() }

  const receivedIsCash = addForm.receivedType === CASH
  const capitalProduct = allProducts.find((p) => p.id === addForm.capitalProduct)
  const convInv = myInvest.find((i) => i.id === convId)
  // باقی‌ماندهٔ سرمایه اگر فقط بخشی تبدیل شود
  const convRemainder = convInv
    ? Math.max(0, (Number(convInv.amount) || 0) - (Number(conv.fromAmount) || Number(convInv.amount) || 0))
    : 0
  const convNewProduct = allProducts.find((p) => String(p.id) === String(conv.productId))
  // ارزشِ روز از روی آخرین قیمتِ ثبت‌شده: اگر سرمایه‌ی جدید کالاست، قیمتِ همان
  // کالا × مقدارِ جدید؛ اگر ریالی می‌شود، قیمتِ کالای قبلی × مقدارِ تبدیل‌شده.
  const suggestedRial = useMemo(() => {
    const txs = () => txApi.list('dashboard').concat(txApi.list('market'))
    const newIsCash = !!BASE_TYPES[convNewProduct?.baseType]?.isCash
    const pid = newIsCash ? convInv?.productId : conv.productId
    const qty = newIsCash
      ? (String(conv.fromAmount).trim() === '' ? Number(convInv?.amount) : Number(conv.fromAmount)) || 0
      : Number(conv.amount) || 0
    if (!pid || qty <= 0 || (newIsCash && BASE_TYPES[convInv?.baseType]?.isCash)) return null
    const last = lastUnitPrice(txs(), pid)
    if (!last) return null
    return {
      productName: allProducts.find((x) => String(x.id) === String(pid))?.name || '',
      unitPrice: last.unitPrice,
      qty,
      value: last.unitPrice * qty,
    }
  }, [conv.productId, conv.amount, conv.fromAmount, convInv, convNewProduct, allProducts])

  // ── تبدیل: ارزشِ ریالی خودش از روی مقدار پر می‌شود (و دستی قابلِ تغییر است) ──
  // «مقدار جدید» هیچ‌وقت خودکار پر نمی‌شود — حتی وقتی سرمایه‌ی جدید ریالی است —
  // چون همان عدد است که باید دستی و آگاهانه وارد شود.
  const pickConvInv = (id) => {
    setConvId(id)
    const inv = myInvest.find((i) => i.id === id)
    setConv((c) => {
      const rial = convRialOf(inv, '')
      return {
        ...c,
        fromAmount: '',
        rial,
        // درصدِ سودِ فعلیِ همین سرمایه پیش‌فرض است؛ سلف درصد ندارد
        monthlyRate: inv && !inv.isForward ? String(inv.monthlyRate ?? '') : '',
      }
    })
  }
  const setConvFrom = (v) =>
    setConv((c) => ({ ...c, fromAmount: v, rial: convRialOf(convInv, v) }))
  const setConvProduct = (v) =>
    setConv((c) => ({
      ...c,
      productId: v,
      // واحد عوض شد (گرم ↔ ریال)؛ عددِ قبلی دیگر معنا ندارد و پاک می‌شود
      ...(isCashProduct(v) !== isCashProduct(c.productId) ? { amount: '' } : {}),
    }))
  const setConvAmount = (v) => setConv((c) => ({ ...c, amount: v, ...(isCashProduct(c.productId) ? { rial: v } : {}) }))
  const setConvRial = (v) => setConv((c) => ({ ...c, rial: v }))
  // سودِ هر ماه از این به بعد، با درصدِ تازه
  const convMonthly = convInv && !convInv.isForward && convNewProduct
    ? (Number(conv.amount) || 0) * ((Number(conv.monthlyRate) || 0) / 100)
    : null
  // درآمدِ جمع‌شده تبدیل نمی‌شود؛ به واحدِ خودش پیشِ همان سرمایه می‌ماند
  // (۱۰ گرم سودِ طلا، سودِ طلاست). در تبدیلِ کامل، ردیفِ قبلی با مقدارِ صفر و
  // همان سود سرِ جایش می‌ماند تا مشتری بگیردش.
  const convIncomeStays = (() => {
    if (!convInv || Math.abs(Number(convInv.income) || 0) < 1e-12) return null
    return Number(convInv.income) || 0
  })()
  const wInv = myInvest.find((i) => i.id === wId)
  const incInv = myInvest.find((i) => i.id === incId)
  const intoProduct = allProducts.find((p) => String(p.id) === String(incForm.intoProduct))
  const cashProductId = allProducts.find((p) => BASE_TYPES[p.baseType]?.isCash)?.id || ''

  // آیا آنچه به مشتری داده می‌شود پول است؟ هم مقدارِ ویژه‌ی «پول نقد»، هم محصولِ
  // ریالیِ فهرستِ کالاها یک معنا دارند؛ اگر پول باشد باید روی حسابِ مشتری بنشیند
  // نه اینکه معامله‌ی روبه‌روی برداشت ثبت شود و جمعِ فاکتور صفر بماند.
  const isCashProduct = (id) => !!BASE_TYPES[allProducts.find((p) => String(p.id) === String(id))?.baseType]?.isCash
  const paidIsCash = (v) =>
    !v || String(v) === CASH || !!BASE_TYPES[allProducts.find((p) => String(p.id) === String(v))?.baseType]?.isCash
  // «ارزش ریالی» و «مقدار پرداختی» به هم وصل‌اند وقتی به مشتری پول می‌دهیم و خودِ
  // سرمایه کالایی است (در سرمایه‌ی ریالی، هر دو از خودِ مقدار پر می‌شوند).
  const linkRial = (paidProduct, inv) => !!inv && paidIsCash(paidProduct) && !BASE_TYPES[inv.baseType]?.isCash

  // برداشت: به‌محضِ انتخابِ سرمایه، محصولِ پرداختی همان محصولِ سرمایه می‌شود و
  // مقدار/ارزشِ ریالیِ پرداختی با مقدار/ارزشِ برداشت یکی می‌ماند (قابلِ تغییرِ دستی).
  useEffect(() => {
    if (op !== 'withdraw' || !wInv) return
    // پیش‌فرض: پول نقد به مشتری داده می‌شود (قابلِ تغییر به هر محصولِ دیگر)
    setWForm((f) => (f.paidProduct ? f : { ...f, paidProduct: CASH }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op, wId])

  // مقدارِ پرداختی به مشتری خودش پر می‌شود (و دستی هم قابلِ تغییر است، چون این
  // اثر فقط با عوض‌شدنِ خودِ برداشت اجرا می‌شود نه با تایپ‌کردنِ مبلغِ پرداختی).
  useEffect(() => {
    if (op !== 'withdraw' || !wInv) return
    const invIsCash = !!BASE_TYPES[wInv.baseType]?.isCash
    setWForm((f) => {
      const next = { ...f }
      // سرمایه‌ی ریالی: مقدار همان مبلغ است، پس ارزشِ ریالی هم همان
      if (invIsCash) next.rial = f.quantity
      // پرداختِ نقدی: پولی که می‌دهیم همان ارزشِ ریالیِ برداشت است
      if (paidIsCash(f.paidProduct)) next.paidQuantity = next.rial
      // پرداخت با همان کالای سرمایه: مقدارِ پرداختی = مقدارِ برداشت
      else if (String(f.paidProduct) === String(wInv.productId)) next.paidQuantity = f.quantity
      return next.rial === f.rial && next.paidQuantity === f.paidQuantity ? f : next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op, wId, wForm.quantity, wForm.rial, wForm.paidProduct])

  // برداشتِ درآمد: پیش‌فرض با پول پرداخت می‌شود (قابلِ تغییر به هر کالایی). اگر
  // خالی می‌ماند، سرور هم نقدی حسابش می‌کرد ولی فرم چیزی نشان نمی‌داد.
  useEffect(() => {
    if (op !== 'income' || !incInv) return
    setIncForm((f) => (f.paidProduct ? f : { ...f, paidProduct: CASH }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op, incId])

  // سرمایه‌ی کالایی: با عوض‌شدنِ محصولِ پرداختی، مقدارِ پرداختی از طرفِ درست پر
  // می‌شود — پول ← ارزشِ ریالی، همان کالای سرمایه ← مقدارِ درآمد.
  const setIncPaidProduct = (v) =>
    setIncForm((f) => {
      const next = { ...f, paidProduct: v }
      const invIsCash = !!BASE_TYPES[incInv?.baseType]?.isCash
      if (paidIsCash(v)) next.paidQuantity = invIsCash ? f.amount : f.rial
      else if (String(v) === String(incInv?.productId)) next.paidQuantity = f.amount
      // کالای دیگری انتخاب شده (مثلاً درآمدِ ریالی را با طلا می‌دهیم):
      // مقدارش را خودِ کاربر می‌زند، پس عددِ قبلی پاک می‌شود
      else next.paidQuantity = ''
      return next
    })

  // درآمدِ سرمایه‌ی ریالی: خودِ درآمد ریالی است، پس ارزشِ ریالی همان عددِ واردشده است.
  // مقدارِ پرداختی فقط وقتی خودکار پر می‌شود که با پول پرداخت شود؛ اگر کالایی
  // انتخاب شده (مثلاً درآمدِ ریالی را با طلا می‌دهیم)، مقدارش دستِ کاربر است.
  useEffect(() => {
    if (op !== 'income' || !incInv || !BASE_TYPES[incInv.baseType]?.isCash) return
    setIncForm((f) => {
      const next = { ...f }
      // درآمدِ ریالی با پول پس داده می‌شود، پس روی حسابِ مشتری می‌نشیند
      if (!f.paidProduct) next.paidProduct = CASH
      if (f.rial !== f.amount) next.rial = f.amount
      if (paidIsCash(next.paidProduct) && f.paidQuantity !== f.amount) next.paidQuantity = f.amount
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op, incId, incForm.amount, incForm.paidProduct, incInv?.baseType])



  // پیش‌پرِ «نوع سرمایه» از نوعِ دریافتی و «مقدار سرمایه» از مبلغ/مقدارِ دریافتی — قابلِ تغییرِ دستی.
  useEffect(() => {
    if (editMode || editingOp || initialOp) return
    setAddForm((s) => ({
      ...s,
      capitalProduct: s.receivedType === CASH ? cashProductId : s.receivedType,
      amount: s.receivedQuantity,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addForm.receivedType, addForm.receivedQuantity])

  // «کالا به کالا»ی هم‌محصول: مشتری ۱۰۰ گرم طلا داده و همان ۱۰۰ گرم طلا سرمایه شده.
  // در این حالت ارزشِ ریالی اختیاری است؛ ولی اگر کالای دیگری بخواهد (طلا داده، زعفران
  // می‌خواهد) ارزشِ ریالی اجباری است چون مبنای دو معامله‌ی ثبت‌شده همان است.
  const sameGoods =
    !receivedIsCash &&
    !!addForm.receivedType &&
    String(addForm.receivedType) === String(addForm.capitalProduct)

  // سرمایه‌ی مشابهِ قبلی برای ادغام خودکار — همان قاعده‌ی سرور: هم‌نوع، هم‌سلف،
  // هم‌درصد. «پیشین» بودن در هیچ طرف مهم نیست؛ فقط یک نام است.
  const mergeTarget = useMemo(() => {
    if (editMode || !addForm.capitalProduct) return null
    return myInvest.find(
      (i) =>
        i.status === 'active' &&
        String(i.productId) === String(addForm.capitalProduct) &&
        !!i.isForward === !!addForm.isForward &&
        (addForm.isForward || Number(i.monthlyRate) === Number(addForm.monthlyRate))
    ) || null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, addForm, activeInvest, legacyInvest])

  // درصدی که همین حالا برای این سرمایه خودکار در نظر گرفته می‌شود
  const autoRatePreview = autoRate(capitalProduct?.baseType, addForm.startDate || Date.now())

  // آیا فیلدهای مرحله‌ی مقدارها کامل است؟
  const fieldsOk = useMemo(() => {
    if (op === 'add') {
      if (!addForm.receivedType || !addForm.receivedQuantity) return false
      if (!addForm.capitalProduct || !addForm.amount) return false
      const rial = Number(addForm.receivedRial) || (receivedIsCash ? Number(addForm.receivedQuantity) : 0)
      if (!sameGoods && !(rial > 0)) return false
      // درصد سود اجباری نیست؛ خالی یعنی صفر (بدون سود)
      return addForm.isForward ? Number(addForm.months) > 0 : true
    }
    if (op === 'convert') return !!convId && !!conv.productId && Number(conv.amount) > 0
    if (op === 'withdraw') return !!wId && Number(wForm.quantity) > 0
    if (op === 'income') return !!incId && Number(incForm.amount) > 0
    return false
  }, [op, addForm, receivedIsCash, sameGoods, convId, conv, wId, wForm, incId, incForm])

  // اگر فرم کامل نیست، دلیلش نوشته می‌شود — وگرنه دکمه بی‌صدا خاموش می‌ماند و
  // معلوم نیست کدام فیلد مانده (مثلاً بعد از عوض‌کردنِ محصولِ دریافتی، ارزشِ
  // ریالی اجباری می‌شود).
  const missing = useMemo(() => {
    if (fieldsOk) return ''
    if (op === 'add') {
      if (!addForm.receivedType) return 'محصول دریافتی از مشتری را انتخاب کنید.'
      if (!addForm.receivedQuantity) return receivedIsCash ? 'مبلغ دریافتی از مشتری را وارد کنید.' : 'مقدار دریافتی از مشتری را وارد کنید.'
      if (!addForm.capitalProduct) return 'نوع سرمایه را انتخاب کنید.'
      if (!addForm.amount) return 'مقدار سرمایه را وارد کنید.'
      const rial = Number(addForm.receivedRial) || (receivedIsCash ? Number(addForm.receivedQuantity) : 0)
      if (!sameGoods && !(rial > 0)) return 'ارزش ریالی سرمایه اجباری است؛ چون کالای دریافتی و سرمایه یکی نیستند، مبنای ثبتِ خرید و فروش همین عدد است.'
      if (addForm.isForward && !(Number(addForm.months) > 0)) return 'تعداد ماهِ سرمایه‌گذاری سلف را وارد کنید.'
      return 'فیلدهای این مرحله کامل نیست.'
    }
    if (op === 'convert') {
      if (!convId) return 'سرمایه‌ی مبدأ را انتخاب کنید.'
      if (!conv.productId) return 'نوع سرمایه‌ی جدید را انتخاب کنید.'
      return 'مقدار جدید را وارد کنید.'
    }
    if (op === 'withdraw') return wId ? 'مقدار برداشت را وارد کنید.' : 'سرمایه را انتخاب کنید.'
    return incId ? 'مقدار درآمد را وارد کنید.' : 'سرمایه را انتخاب کنید.'
  }, [fieldsOk, op, addForm, receivedIsCash, sameGoods, convId, conv, wId, incId])

  // آیا انتخاب‌های مرحله‌ی ۱ انجام شده؟ (add: همیشه؛ بقیه: انتخابِ سرمایه)
  const step1Ok = op === 'add' ? true : op === 'convert' ? !!convId : op === 'withdraw' ? !!wId : !!incId

  // ── ثبتِ سرمایه‌ی فعال (حالتِ ویرایشِ مستقیم) ──
  const canSubmitEdit = editMode && !!addForm.capitalProduct && Number(addForm.amount) > 0
  const submitEdit = () => {
    if (!canSubmitEdit) return
    const rial = receivedIsCash ? Number(addForm.receivedQuantity) || 0 : Number(addForm.receivedRial) || 0
    investments.update(editing.id, {
      productId: addForm.capitalProduct,
      amount: Number(addForm.amount),
      receivedQuantity: Number(addForm.receivedQuantity) || 0,
      receivedRial: rial,
      monthlyRate: addForm.isForward ? 0 : rateOrAuto(addForm.monthlyRate),
      months: addForm.isForward ? Number(addForm.months) || 0 : 0,   // معمولی مدت ندارد
      startDate: addForm.startDate || undefined,
    })
    close()
  }

  // ── ساختِ payloadِ عملیات از فرم ──
  function buildOp() {
    if (op === 'add') {
      return {
        op: 'add', investmentId: null,
        params: {
          receivedType: addForm.receivedType,
          receivedQuantity: Number(addForm.receivedQuantity) || 0,
          receivedRial: Number(addForm.receivedRial) || (receivedIsCash ? Number(addForm.receivedQuantity) || 0 : 0),
          capitalProduct: addForm.capitalProduct,
          amount: Number(addForm.amount) || 0,
          isForward: addForm.isForward,
          months: addForm.isForward ? Number(addForm.months) || 0 : 0,   // معمولی مدت ندارد
          // خالی = «خودکار» (بر اساسِ مدت و نوعِ سرمایه)؛ صفرِ صریح = بدونِ سود
          monthlyRate: addForm.isForward ? 0 : rateOrAuto(addForm.monthlyRate),
          isLegacy: addForm.isLegacy,
          // فقط برای سرمایه‌ی پیشین؛ گزارشی است و به درآمدِ سرمایه‌گذار اضافه نمی‌شود
          priorIncome: addForm.isLegacy ? Number(addForm.priorIncome) || 0 : null,
          startDate: addForm.startDate || null,
          image: addForm.image || null,
        },
      }
    }
    if (op === 'convert') {
      return {
        op,
        investmentId: convId,
        params: {
          productId: conv.productId,
          // چه‌قدر از سرمایه‌ی قبلی تبدیل می‌شود؛ خالی = همه‌ی آن
          fromAmount: String(conv.fromAmount).trim() === '' ? null : Number(conv.fromAmount) || 0,
          amount: Number(conv.amount) || 0,
          rial: Number(conv.rial) || 0,
          // درصدِ سودِ ماهانه‌ی سرمایه‌ی تبدیل‌شده؛ خالی یعنی بدون سود. سلف درصد ندارد.
          monthlyRate: convInv?.isForward ? null : rateOrAuto(conv.monthlyRate),
          date: conv.date,
          image: conv.image || null,
        },
      }
    }
    if (op === 'withdraw') {
      // برداشتِ پیشین روشِ پرداخت ندارد؛ چیزی هم به مشتری پرداخت نمی‌شود
      const legacy = !!wForm.isLegacy
      return { op, investmentId: wId, params: { quantity: Number(wForm.quantity) || 0, rial: Number(wForm.rial) || 0, paidProduct: legacy ? null : wForm.paidProduct || CASH, paidQuantity: legacy ? 0 : Number(wForm.paidQuantity) || 0, isLegacy: legacy, date: wForm.date, image: wForm.image || null } }
    }
    // «پیشین» فقط برای برداشتِ درآمد معنا دارد؛ افزودن به سپرده پرداختی ندارد
    const incLegacy = incOp === 'withdraw' && !!incForm.isLegacy
    return {
      op,
      investmentId: incId,
      params: {
        incomeOp: incOp, amount: Number(incForm.amount) || 0, rial: Number(incForm.rial) || 0,
        // با تیکِ «پیشین» هم فرستاده می‌شود: معامله‌ای نمی‌سازد (سرور جلویش را
        // می‌گیرد) ولی در سابقه می‌ماند که چه چیزی به مشتری داده شده.
        paidProduct: incForm.paidProduct || CASH,
        paidQuantity: Number(incForm.paidQuantity) || 0,
        isLegacy: incLegacy,
        // درصدِ تازه فقط وقتی معنا دارد که چیزی به سپرده اضافه شود؛ خالی یعنی خودکار
        ...(incOp !== 'withdraw' && !incInv?.isForward ? { monthlyRate: rateOrAuto(incForm.monthlyRate) } : {}),
        // تبدیلِ درآمد به سرمایه‌ی محصولِ دیگر — فقط در «اضافه به سپرده»
        ...(incOp !== 'withdraw' && incForm.intoProduct
          ? {
            intoProduct: incForm.intoProduct,
            intoAmount: Number(incForm.intoAmount) || 0,
            intoRial: Number(incForm.intoRial) || 0,
          }
          : {}),
        date: incForm.date, image: incForm.image || null,
      },
    }
  }
  /*
   | تاریخ یکی است و یک‌جا پرسیده می‌شود — نه زیرِ هر بخش.
   |
   | هر عملیات تاریخش را در کلیدِ خودش نگه می‌دارد (افزودن: startDate، بقیه:
   | date)؛ این‌جا هر چهار تا با هم ست می‌شوند تا هرکدام که در پایان فرستاده
   | شود همان تاریخ را داشته باشد. در حالتِ فاکتور اصلاً پرسیده نمی‌شود:
   | تاریخِ خودِ فاکتور روی همه‌ی اقلامش می‌نشیند.
   */
  const opDate = op === 'add' ? addForm.startDate
    : op === 'convert' ? conv.date
      : op === 'withdraw' ? wForm.date
        : incForm.date
  const setOpDate = (iso) => {
    setAddForm((s) => ({ ...s, startDate: iso }))
    setConv((c) => ({ ...c, date: iso }))
    setWForm((f) => ({ ...f, date: iso }))
    setIncForm((f) => ({ ...f, date: iso }))
  }
  // تابع است نه کامپوننت: این‌طور تقویم با هر رندر از نو ساخته نمی‌شود و بازبودنش نمی‌پرد
  const dateField = () => (
    <Field label="تاریخ" hint="خالی یعنی امروز">
      <JalaliDatePicker value={opDate} onChange={setOpDate} />
    </Field>
  )

  // عملیاتِ پیشین همان لحظه‌ی ثبت قطعی است؛ «پیش‌نویس» و «پرداخت» برایش معنا ندارد
  const legacyOp =
    (op === 'add' && !!addForm.isLegacy) ||
    (op === 'withdraw' && !!wForm.isLegacy) ||
    (op === 'income' && incOp === 'withdraw' && !!incForm.isLegacy)

  // هر ذخیره‌ای از همین‌جا رد می‌شود: اگر سرور رد کرد، پنجره باز می‌ماند و دلیلش
  // نوشته می‌شود — بستنِ بی‌صدا یعنی کاربر فکر کند تغییرش ثبت شده.
  const run = async (fn) => {
    if (!fieldsOk || saving) return false
    setSaving(true)
    setSaveError('')
    try {
      await fn(buildOp())
      return true
    } catch (e) {
      setSaveError(e?.message || 'ذخیره نشد؛ دوباره تلاش کنید.')
      return false
    } finally {
      setSaving(false)
    }
  }
  const finishDraft = async () => {
    const ok = await run((b) => (editingOp ? investmentOps.update(editingOp.id, b) : investmentOps.add({ contactId, ...b })))
    if (ok) close()
  }
  const finishAndPay = async () => {
    const ok = await run(async (b) => {
      if (editingOp) { await investmentOps.update(editingOp.id, b); await investmentOps.pay(editingOp.id) }
      else await investmentOps.add({ contactId, ...b, pay: true })
    })
    if (ok) close()
  }
  // ویرایشِ قلمِ فاکتور: ذخیره و برگشت به فاکتور
  const saveAndReturn = async () => {
    const ok = await run((b) => investmentOps.update(editingOp.id, b))
    if (!ok) return
    onSaved?.()
    close()
  }

  const opLabel = OPS.find((o) => o.id === op)?.label || ''
  const summary = summaryText({ op, addForm, receivedIsCash, capitalProduct, convInv, conv, allProducts, wInv, wForm, incInv, incOp, incForm })

  // حالتِ سبد/فاکتور: موردِ سرمایه‌گذاری را به فاکتور اضافه می‌کند
  const addToCart = () => {
    if (!fieldsOk) return
    const b = buildOp()
    // مبلغِ ریالیِ این عملیات (برای جمعِ سبد) با همان علامتی که روی حساب می‌نشیند:
    //   افزودن با پول نقد      → فروش → +
    //   برداشت / برداشتِ درآمد → خرید → −
    //   تبدیل یا پرداخت با کالا → روی حساب اثری ندارد → ۰
    const p2 = b.params || {}
    let signed = 0
    let rial = 0
    if (b.op === 'add') {
      rial = Number(p2.receivedRial) || Number(p2.receivedQuantity) || 0
      signed = receivedIsCash ? rial : 0
    } else if (b.op === 'withdraw' || (b.op === 'income' && p2.incomeOp === 'withdraw')) {
      rial = Number(p2.paidQuantity) || 0
      signed = paidIsCash(p2.paidProduct) ? -rial : 0
    }
    onAddToCart?.({ kind: 'inv', ...b, amount: rial, signedAmount: signed, label: `${opLabel} — ${summary}` })
    close()
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        editMode
          ? 'ویرایش سرمایه‌گذاری'
          // از مرحله‌ی ۲ به بعد نامِ خودِ عملیات نوشته می‌شود («برداشت»، «تبدیل» و…)
          : `${step > 1 ? opLabel : onAddToCart ? 'افزودن سرمایه‌گذاری به فاکتور' : onSaved ? 'ویرایش قلمِ فاکتور' : editingOp ? 'ویرایش سرمایه‌گذاری' : 'ثبت سرمایه‌گذاری'} — مرحله ${toFaDigits(step)} از ${onAddToCart || onSaved ? '۲' : '۳'}`
      }
      footer={
        editMode ? (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={submitEdit} disabled={!canSubmitEdit}>ذخیره تغییرات</Button>
            <Button variant="ghost" onClick={close}>انصراف</Button>
          </div>
        ) : (
          <div className="flex gap-2">
            {step > 1 && <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>قبلی</Button>}
            {step === 1 && <Button className="flex-1" onClick={() => setStep(2)} disabled={!step1Ok}>مرحله بعد</Button>}
            {step === 2 && (
              <Button
                className="flex-1"
                onClick={() => (onAddToCart ? addToCart() : onSaved && editingOp ? saveAndReturn() : setStep(3))}
                disabled={!fieldsOk || imageBusy || saving}
              >
                {onAddToCart ? 'افزودن به فاکتور' : onSaved && editingOp ? (saving ? 'در حال ذخیره…' : 'ذخیره تغییرات') : 'مرحله بعد'}
              </Button>
            )}
            {step === 3 && (onAddToCart || (onSaved && editingOp) ? null : legacyOp ? (
              <Button className="flex-1" onClick={finishAndPay} disabled={!fieldsOk || imageBusy || saving}>ثبت</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={finishDraft} disabled={!fieldsOk || imageBusy || saving}>پیش‌نویس</Button>
                <Button className="flex-1" onClick={finishAndPay} disabled={!fieldsOk || imageBusy || saving}>پرداخت</Button>
              </>
            ))}
            {step < 3 && <Button variant="ghost" onClick={close}>انصراف</Button>}
          </div>
        )
      }
    >
      <div className="space-y-4">
        {saveError && (
          <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] leading-5 text-neg">{saveError}</p>
        )}
        {/* چرا دکمه‌ی ذخیره/ادامه خاموش است */}
        {!editMode && step >= 2 && missing && (
          <p className="flex items-start gap-2 rounded-xl border border-gold-500/30 bg-gold-500/8 px-3 py-2 text-[11px] leading-5 text-gold-200">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {missing}
          </p>
        )}
        {/* ─────────── مرحله ۱: انتخاب عملیات + سرمایه/محصولِ دریافتی ─────────── */}
        {wizard && step === 1 && (
          <>
            <Field label="چه کاری می‌خواهید انجام دهید؟">
              <div className="grid grid-cols-2 gap-2">
                {OPS.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setOp(o.id)}
                    className={`rounded-xl border px-2 py-2.5 text-[12px] font-medium transition ${
                      op === o.id ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </Field>

            {op === 'add' && (
              <ProductPicker
                label="محصول دریافتی از مشتری"
                products={allProducts}
                  preferBaseType="melted_gold"
                value={addForm.receivedType}
                // پول نقد: ارزشِ ریالی همان مبلغِ دریافتی است
                onChange={(v) => setAddForm((s) => ({ ...s, receivedType: v, ...(v === CASH ? { receivedRial: s.receivedQuantity } : {}) }))}
                extra={[{ value: CASH, label: 'پول نقد (ریالی)' }]}
                // «پول نقد (ریالی)» بالا هست؛ سر‌دسته‌ی «ریالی» تکراری بود
                hideCash
              />
            )}
            {op === 'convert' && <InvestSelect value={convId} onChange={pickConvInv} active={activeInvest} legacy={legacyInvest} />}
            {op === 'withdraw' && <InvestSelect value={wId} onChange={setWId} active={activeInvest} legacy={legacyInvest} />}
            {op === 'income' && (
              <Field label="انتخاب درآمد">
                <Select value={incId} onChange={(e) => setIncId(e.target.value)}>
                  <option value="">— انتخاب —</option>
                  {myInvest.map((i) => (
                    <option key={i.id} value={i.id}>{i.productName} — درآمد: {formatIncome(i, i.income)}</option>
                  ))}
                </Select>
              </Field>
            )}
          </>
        )}

        {/* ─────────── مرحله ۲ (یا حالتِ ویرایشِ سرمایه‌ی فعال): مقدارها ─────────── */}
        {(editMode || (wizard && step === 2)) && (
          <>
            {/* اضافه کردن به سرمایه */}
            {op === 'add' && (
              <>
                {/* هر جا یک طرف ریالی است، «ارزش ریالی سرمایه» خودش با همان عدد پر
                    می‌شود — پول نقد گرفته‌ایم، یا سرمایه خودش ریالی است. فقط وقتی
                    کاربر تایپ می‌کند پر می‌شود؛ پس دستی هم قابلِ تغییر است و
                    پیش‌پرِ ویرایش را هم خراب نمی‌کند. */}
                {/* مقدارِ سرمایه با همین عدد همراه می‌شود — در ویرایشِ فاکتورِ
                    برگشته هم، نه فقط موقعِ ثبتِ اول. بعدش اگر مقدارِ سرمایه فرق
                    داشت، دستی عوضش می‌کنند. */}
                <Field label={receivedIsCash ? 'مبلغ دریافتی از مشتری (ریال)' : 'مقدار دریافتی از مشتری'}>
                  <NumberInput
                    value={addForm.receivedQuantity}
                    onChange={(v) => setAddForm((s) => ({
                      ...s,
                      receivedQuantity: v,
                      amount: v,
                      ...(receivedIsCash ? { receivedRial: v } : {}),
                    }))}
                    placeholder="۰"
                  />
                </Field>

                {/* با تغییرِ نوع سرمایه، مقدار پاک می‌شود تا مقدارِ جدید وارد شود */}
                <ProductPicker
                  label="نوع سرمایه (چه چیزی به سرمایه اضافه می‌شود)"
                  products={allProducts}
                  preferBaseType="melted_gold"
                  value={addForm.capitalProduct}
                  onChange={(v) => setAddForm((s) => ({
                    ...s,
                    capitalProduct: v,
                    amount: '',
                    // سرمایه‌ی ریالی: ارزش همان مبلغی است که الان وارد می‌شود
                    ...(!receivedIsCash && isCashProduct(v) ? { receivedRial: '' } : {}),
                  }))}
                />
                <div className="space-y-3">
                  <Field label={`مقدار سرمایه — ${unitLabel(capitalProduct?.baseType)}`}>
                    <NumberInput
                      value={addForm.amount}
                      onChange={(v) => setAddForm((s) => ({
                        ...s,
                        amount: v,
                        ...(!receivedIsCash && isCashProduct(s.capitalProduct) ? { receivedRial: v } : {}),
                      }))}
                      placeholder="۰"
                    />
                  </Field>
                  <Field
                    label={`ارزش ریالی سرمایه${sameGoods ? ' (اختیاری)' : ''}`}
                    hint={
                      sameGoods
                        ? 'کالا به کالای هم‌نوع است؛ وارد کردنش اجباری نیست'
                        : 'اجباری — مبنای ثبتِ خرید و فروشِ متناظر همین عدد است'
                    }
                  >
                    <NumberInput align="left"
                      className={RIAL_FIELD}
                      value={addForm.receivedRial}
                      onChange={(v) => setAddForm({ ...addForm, receivedRial: v })}
                      placeholder={receivedIsCash && addForm.receivedQuantity ? toFaDigits(formatNumber(addForm.receivedQuantity, { maxFrac: 0 })) : '۰'}
                    />
                    <UnitPrice rial={addForm.receivedRial} quantity={addForm.amount} item={{ baseType: capitalProduct?.baseType }} />
                  </Field>
                </div>

                <ToggleRow
                  checked={addForm.isForward}
                  onToggle={() => setAddForm((s) => ({ ...s, isForward: !s.isForward }))}
                  title="سرمایه‌گذاری سلف"
                  desc="فقط تعداد ماه می‌گیرد؛ درصد سود ندارد."
                />
                {addForm.isForward ? (
                  <Field label="تعداد ماه">
                    <NumberInput value={addForm.months} onChange={(v) => setAddForm({ ...addForm, months: v })} placeholder="۶" />
                  </Field>
                ) : (
                  <Field
                    label="درصد سود ماهانه (٪) — اختیاری"
                    hint="خالی بگذارید تا خودکار حساب شود: ریالی زیر ۱۵ روز ۰٪، تا ۳ ماه ۲٫۵٪ و بیشتر از آن ۳٫۵٪ — کالایی تا ۶ ماه ۰٪ و بیشتر از آن ۱٪. اگر عددی بزنید، هر ماه همان درصد."
                  >
                    <NumberInput value={addForm.monthlyRate} onChange={(v) => setAddForm({ ...addForm, monthlyRate: v })} placeholder="۰" />
                  </Field>
                )}

                {!editMode && (
                  <ToggleRow
                    checked={addForm.isLegacy}
                    onToggle={() => setAddForm((s) => ({ ...s, isLegacy: !s.isLegacy, priorIncome: '' }))}
                    title="این سرمایه‌گذاری قدیمی است"
                    desc="پولش از قبل داده شده، پس همین حالا ثبت می‌شود و پرداخت نمی‌خواهد. اگر سرمایه‌ی مشابهی (هم‌نوع، هم‌درصد، هم‌سلف) داشته باشد، به همان اضافه می‌شود."
                  />
                )}

                {/* فقط برای سرمایه‌ی پیشین: سودی که پیش از این سامانه گرفته شده */}
                {!editMode && addForm.isLegacy && (
                  <Field
                    // درآمد به واحدِ خودِ سرمایه وارد می‌شود: طلا گرم، سکه و ارز تعداد، ریالی مبلغ
                    label={`درآمد قبلی — ${unitLabel(capitalProduct?.baseType)}`}
                    hint={`سودی که تا امروز خارج از این سامانه گرفته است، به واحدِ خودِ همین سرمایه (${qtyParts({ productName: capitalProduct?.name, baseType: capitalProduct?.baseType }).unit || 'ریال'}). فقط برای گزارش ثبت می‌شود و به درآمد این سرمایه‌گذار اضافه نمی‌شود. بعداً قابل تغییر نیست.`}
                  >
                    <NumberInput
                      align="left"
                      value={addForm.priorIncome}
                      onChange={(v) => setAddForm({ ...addForm, priorIncome: v })}
                      placeholder="۰"
                    />
                  </Field>
                )}

                {/* تاریخ یک‌جا در پایانِ کار پرسیده می‌شود (مرحله‌ی آخر یا خودِ فاکتور)؛
                    در ویرایشِ مستقیمِ سرمایه مرحله‌ی آخری نیست، پس همین‌جا می‌آید */}
                {editMode && dateField()}

                <ImageField
                  value={addForm.image || null}
                  onChange={(v) => setAddForm((s2) => ({ ...s2, image: v }))}
                  onBusyChange={setImageBusy}
                />

                {mergeTarget && (
                  <div className="flex items-center gap-2 rounded-xl border border-info/30 bg-info/8 px-3 py-2 text-[11px] text-info">
                    <AlertTriangle size={14} /> سرمایه‌ی مشابهی از قبل هست؛ این مقدار به همان اضافه می‌شود.
                  </div>
                )}
                {!addForm.isForward && String(addForm.monthlyRate).trim() === '' && (
                  <div className="flex items-start gap-2 rounded-xl border border-info/30 bg-info/8 px-3 py-2 text-[11px] leading-5 text-info">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>
                      درصد خالی است، پس خودکار حساب می‌شود
                      {capitalProduct && (
                        <> — برای این سرمایه با تاریخِ انتخابی الان{' '}
                          <span className="nums font-bold">{toFaDigits(formatNumber(autoRatePreview, { maxFrac: 3 }))}٪</span>
                        </>
                      )}.
                    </span>
                  </div>
                )}
                {!addForm.isForward && String(addForm.monthlyRate).trim() !== '' && !(Number(addForm.monthlyRate) > 0) && (
                  <div className="flex items-center gap-2 rounded-xl border border-gold-500/30 bg-gold-500/8 px-3 py-2 text-[11px] text-gold-200">
                    <AlertTriangle size={14} /> درصد سود صفر وارد شده؛ سودی تعلق نمی‌گیرد.
                  </div>
                )}
              </>
            )}

            {/* تبدیل */}
            {op === 'convert' && convInv && (
              <>
                <p className="rounded-xl border border-gold-500/25 bg-gold-500/5 px-3 py-2 text-[12px] font-medium text-gold-200">
                  تبدیل سرمایه‌ی «{convInv.productName}»
                </p>
                <div className="space-y-3">
                  <Field label="مقدار سرمایه‌ی فعلی">
                    <input value={formatNumber(convInv.amount, { maxFrac: 3 })} disabled className="w-full rounded-xl border border-line bg-ink-900 px-3.5 py-2.5 text-sm text-gray-400 nums" />
                  </Field>
                  <Field label="ارزش ریالی فعلی">
                    {/* سرمایه‌ی ریالی: ارزش همان مقدار است (با درآمدِ به‌سپرده‌رفته هم) */}
                    <input value={formatRial(BASE_TYPES[convInv.baseType]?.isCash ? convInv.amount : convInv.receivedRial)} disabled className={`w-full rounded-xl border border-line bg-ink-900 px-3.5 text-gray-400 nums ${RIAL_FIELD}`} />
                    <UnitPrice rial={convInv.receivedRial} quantity={convInv.amount} item={convInv} />
                  </Field>
                </div>
                {/* چه‌قدر از این سرمایه تبدیل شود — خالی یعنی همه‌ی آن */}
                <Field
                  label={`چه مقدار تبدیل شود؟ — ${unitLabel(convInv.baseType)}`}
                  hint={`خالی = همه‌ی ${formatNumber(convInv.amount, { maxFrac: 3 })}؛ کمتر بزنید تا بقیه‌اش سرِ جایش بماند. ارزشِ ریالی از روی همین مقدار پر می‌شود.`}
                >
                  <MaxInput
                    value={conv.fromAmount}
                    onChange={setConvFrom}
                    max={convInv.amount}
                    title="کلِ موجودیِ این سرمایه"
                    placeholder={toFaDigits(formatNumber(convInv.amount, { maxFrac: 3 }))}
                  />
                  {Number(conv.fromAmount) > Number(convInv.amount) + 1e-9 && (
                    <span className="mt-1 block text-[11px] text-neg">بیشتر از موجودیِ این سرمایه است.</span>
                  )}
                  {convRemainder > 1e-9 && (
                    <span className="mt-1 block text-[11px] nums text-gray-500">
                      باقی‌مانده‌ی سرمایه‌ی «{convInv.productName}»:{' '}
                      <span className="text-gold-300">{formatNumber(convRemainder, { maxFrac: 3 })}</span>
                      {' — '}یک سرمایه‌ی جدید هم برای مقدارِ تبدیل‌شده ساخته می‌شود
                    </span>
                  )}
                </Field>

                <ProductPicker
                  label="نوع سرمایه‌ی جدید"
                  products={allProducts}
                  preferBaseType="melted_gold"
                  value={conv.productId}
                  onChange={setConvProduct}
                />
                <div className="space-y-3">
                  <Field label={`مقدار جدید — ${unitLabel(convNewProduct?.baseType)}`}>
                    <NumberInput value={conv.amount} onChange={setConvAmount} placeholder="۰" />
                  </Field>
                  <Field label="ارزش ریالی جدید" hint="از ارزشِ سرمایه‌ی قبلی پر می‌شود؛ دستی هم قابل تغییر است">
                    <NumberInput align="left" className={RIAL_FIELD} value={conv.rial} onChange={setConvRial} placeholder="۰" />
                    <UnitPrice rial={conv.rial} quantity={conv.amount} item={{ baseType: convNewProduct?.baseType }} />
                  </Field>
                </div>

                {/* هر محصول درصدِ سودِ خودش را دارد؛ سرمایه‌ی تبدیل‌شده با درصدِ تازه
                    ماه‌به‌ماه سود می‌گیرد. سلف درصد ندارد و سلف می‌ماند. */}
                {!convInv.isForward && (
                  <Field
                    label="درصد سود ماهانه‌ی جدید (٪)"
                    hint={`درصدِ فعلیِ این سرمایه ${toFaDigits(formatNumber(convInv.monthlyRate || 0, { maxFrac: 3 }))}٪ است. سودِ ماه‌هایی که تا امروز کامل شده با همان درصدِ قبلی حساب می‌شود و از این به بعد هر ماه با درصدِ جدید. خالی یعنی بدون سود.`}
                  >
                    <NumberInput value={conv.monthlyRate} onChange={(v) => setConv((c) => ({ ...c, monthlyRate: v }))} placeholder="۰" />
                    {convMonthly !== null && Number(conv.amount) > 0 && (
                      <span className="mt-1 block text-[11px] nums text-gray-400">
                        سودِ هر ماه از این به بعد:{' '}
                        <span className="font-bold text-pos">{subjectText({ productName: convNewProduct.name, baseType: convNewProduct.baseType }, convMonthly)}</span>
                        {convRemainder > 1e-9 && (
                          <> — باقی‌مانده‌ی «{convInv.productName}» با همان {toFaDigits(formatNumber(convInv.monthlyRate || 0, { maxFrac: 3 }))}٪ ادامه می‌دهد</>
                        )}
                      </span>
                    )}
                    {convIncomeStays !== null && (
                      <span className="mt-1 block text-[11px] nums text-gray-400">
                        درآمدِ جمع‌شده ({subjectText(convInv, convIncomeStays)}) تبدیل نمی‌شود و به واحدِ خودش
                        پیشِ سرمایه‌ی «{convInv.productName}» می‌ماند
                        {convRemainder <= 1e-9 && <> — آن ردیف با مقدارِ صفر باقی می‌ماند تا سودش برداشت شود</>}
                      </span>
                    )}
                  </Field>
                )}

                {/* پیشنهادِ ارزشِ روز از روی آخرین قیمتِ ثبت‌شده‌ی همان محصول */}
                {suggestedRial && (
                  <button
                    type="button"
                    onClick={() => setConvRial(String(Math.round(suggestedRial.value)))}
                    className="w-full rounded-xl border border-gold-500/30 bg-gold-500/8 px-3 py-2 text-right text-[11px] leading-5 text-gold-200 transition hover:bg-gold-500/15"
                  >
                    ارزشِ روز بر اساس آخرین قیمتِ «{suggestedRial.productName}»
                    {' '}({toFaDigits(formatNumber(suggestedRial.unitPrice, { maxFrac: 0 }))} × {toFaDigits(formatNumber(suggestedRial.qty, { maxFrac: 3 }))}):{' '}
                    <span className="font-bold">{formatRial(suggestedRial.value)}</span>
                    {' — '}برای استفاده بزنید
                  </button>
                )}
                <ImageField
                  value={conv.image || null}
                  onChange={(v) => setConv((f) => ({ ...f, image: v }))}
                  onBusyChange={setImageBusy}
                />
              </>
            )}

            {/* برداشت */}
            {op === 'withdraw' && wInv && (
              <>
                <p className="rounded-xl border border-gold-500/25 bg-gold-500/5 px-3 py-2 text-[12px] font-medium text-gold-200">
                  برداشت از سرمایه‌ی «{wInv.productName}»
                </p>

                {/* وضعیتِ همین سرمایه پیشِ چشمِ کاربر باشد تا برای دانستنِ اینکه
                    چه‌قدر می‌تواند بردارد، نیاز به بستنِ پنجره نداشته باشد.
                    فقط مقدار و درآمد؛ ارزشِ ریالی بعد از ثبت نشان داده نمی‌شود. */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl border border-line bg-ink-850 p-3">
                  <div>
                    <p className="text-[11px] text-gray-500">سرمایه‌ی فعلی</p>
                    <p className="mt-0.5 nums text-[13px] font-bold text-gold-300">{formatQty(wInv, wInv.amount)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-gray-500">درآمد قابل برداشت</p>
                    <p className={`mt-0.5 nums text-[13px] font-bold ${Number(wInv.income) < 0 ? 'text-neg' : 'text-pos'}`}>
                      {formatIncome(wInv, wInv.income)}
                    </p>
                  </div>
                  {/* اگر چند سرمایه دارد، جمعِ کلش به تفکیکِ محصول */}
                  {activeMine.length > 1 && (
                    <div className="col-span-2 border-t border-line pt-2">
                      <p className="mb-1 text-[11px] text-gray-500">
                        جمعِ کلِ سرمایه‌ی این مخاطب ({toFaDigits(activeMine.length)} سرمایه)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {sumByProduct(activeMine, (i) => i.amount).map((r) => (
                          <span key={r.key} className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-gray-300">
                            {qtyParts(r).name} <span className="nums text-gold-300">{formatQty(r, r.value)}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <Field label="نوع محصول برداشتی">
                  <input value={wInv.productName} disabled className="w-full rounded-xl border border-line bg-ink-900 px-3.5 py-2.5 text-sm text-gray-400" />
                </Field>
                <div className="space-y-3">
                  <Field label={`مقدار برداشت — ${unitLabel(wInv.baseType)}`}>
                    <MaxInput
                      value={wForm.quantity}
                      onChange={(v) => setWForm({ ...wForm, quantity: v })}
                      max={wInv.amount}
                      title="کلِ موجودیِ این سرمایه"
                      placeholder="۰"
                    />
                  </Field>
                  {!BASE_TYPES[wInv.baseType]?.isCash && (
                    <Field label="ارزش ریالی">
                      <MaxInput
                        align="left"
                        className={RIAL_FIELD}
                        value={wForm.rial}
                        onChange={(v) => setWForm({ ...wForm, rial: v })}
                        max={wInv.receivedRial}
                        title="کلِ ارزشِ ریالیِ این سرمایه"
                        placeholder="۰"
                      />
                      <UnitPrice rial={wForm.rial} quantity={wForm.quantity} item={wInv} />
                    </Field>
                  )}
                </div>
                <ToggleRow
                  checked={!!wForm.isLegacy}
                  onToggle={() => setWForm((f) => ({ ...f, isLegacy: !f.isLegacy }))}
                  title="سرمایه‌گذاری پیشین (این برداشت قدیمی است)"
                  desc="پیش از این سامانه انجام شده و به مشتری داده شده؛ فقط از سرمایه کم می‌شود. روشِ پرداخت و پرداختی نمی‌خواهد و روی حسابِ مشتری چیزی نمی‌نشیند."
                />
                {!wForm.isLegacy && (
                  <ProductPicker
                    label="محصول پرداخت‌شده به مشتری"
                    products={allProducts}
                  preferBaseType="melted_gold"
                    value={wForm.paidProduct}
                    onChange={(v) => setWForm({ ...wForm, paidProduct: v })}
                    extra={[{ value: CASH, label: 'پول نقد' }]}
                  />
                )}
                <div className="grid grid-cols-2 gap-3">
                  {!wForm.isLegacy && (
                    <Field label="مقدار پرداختی به مشتری">
                      <NumberInput
                        value={wForm.paidQuantity}
                        onChange={(v) => setWForm((f) => ({
                          ...f,
                          paidQuantity: v,
                          // پرداختِ نقدی از سرمایه‌ی کالایی: اگر ارزشِ ریالی هنوز خالی است،
                          // همین مبلغ می‌شود. اگر پر است دست نمی‌خورد — تا بشود مبلغِ
                          // پرداختی را دستی با ارزش فرق داد.
                          ...(linkRial(f.paidProduct, wInv) && f.rial === '' ? { rial: v } : {}),
                        }))}
                        placeholder="۰"
                      />
                    </Field>
                  )}
                </div>
                <ImageField
                  value={wForm.image || null}
                  onChange={(v) => setWForm((f) => ({ ...f, image: v }))}
                  onBusyChange={setImageBusy}
                />
                <p className="text-[11px] text-gray-500">این برداشت با جزئیات در «بایگانی سرمایه‌گذاری» ثبت می‌شود.</p>
              </>
            )}

            {/* درآمد */}
            {op === 'income' && incInv && (
              <>
                <p className="rounded-xl border border-gold-500/25 bg-gold-500/5 px-3 py-2 text-[12px] font-medium text-gold-200">
                  محاسبه درآمد سرمایه‌ی «{incInv.productName}»
                </p>
                <div className="rounded-xl border border-line bg-ink-850 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400">درآمد قابل برداشت</span>
                    <span className="nums font-bold text-gold-300">{formatIncome(incInv, incInv.income)}</span>
                  </div>
                </div>
                <Field label="عملیات درآمد">
                  <div className="grid grid-cols-2 gap-2">
                    {[{ id: 'deposit', label: 'اضافه به سپرده' }, { id: 'withdraw', label: 'برداشت درآمد' }].map((o) => (
                      <button
                        key={o.id}
                        onClick={() => setIncOp(o.id)}
                        className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                          incOp === o.id ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line bg-ink-850 text-gray-400'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </Field>
                {/* تمامِ عرضِ فرم (عددش طولانی است) ولی به ارتفاعِ فیلدهای دیگر */}
                <Field label="مقدار" hint="«همه» کلِ درآمدِ قابلِ برداشت را می‌گذارد">
                  <MaxInput
                    align="left"
                    stack
                    value={incForm.amount}
                    onChange={(v) => setIncForm({ ...incForm, amount: v })}
                    max={incomeCap(incInv, incInv.income)}
                    title="کلِ درآمدِ قابلِ برداشت"
                    placeholder="۰"
                    className={RIAL_FIELD}
                    autoFocus
                  />
                </Field>
                {/*
                  تبدیلِ درآمد به سرمایه‌ی محصولِ دیگر — ۱۰۰ گرم درآمدِ طلا به
                  سرمایه‌ی سکه. خالی گذاشتنِ محصول یعنی به سپرده‌ی خودِ همین
                  سرمایه اضافه شود (رفتارِ همیشگی).
                */}
                {incOp !== 'withdraw' && (
                  <div className="space-y-3 rounded-xl border border-gold-500/25 bg-gold-500/5 p-3">
                    <p className="text-[12px] font-medium text-gold-200">تبدیل (اختیاری)</p>
                    <p className="text-[11px] leading-5 text-gray-400">
                      خالی بگذارید تا به سپرده‌ی همین سرمایه اضافه شود. اگر می‌خواهید این درآمد
                      به سرمایه‌ی محصولِ دیگری برود، محصول را انتخاب کنید — اگر از آن محصول
                      سرمایه‌ای نداشته باشد، برایش ساخته می‌شود.
                    </p>
                    <ProductPicker
                      label="به سرمایه‌ی کدام محصول اضافه شود؟"
                      products={allProducts}
                      value={incForm.intoProduct}
                      onChange={(v) => setIncForm((f) => ({ ...f, intoProduct: v, intoAmount: '', intoRial: '' }))}
                    />
                    {incForm.intoProduct && (
                      <div className="space-y-3">
                        <Field label={`مقدار — ${unitLabel(intoProduct?.baseType)}`}>
                          <NumberInput
                            value={incForm.intoAmount}
                            onChange={(v) => setIncForm((f) => ({ ...f, intoAmount: v }))}
                            placeholder="۰"
                          />
                        </Field>
                        <Field label="ارزش ریالی" hint="مبنای قیمتِ واحد">
                          <NumberInput align="left"
                            className={RIAL_FIELD}
                            value={incForm.intoRial}
                            onChange={(v) => setIncForm((f) => ({ ...f, intoRial: v }))}
                            placeholder="۰"
                          />
                          <UnitPrice rial={incForm.intoRial} quantity={incForm.intoAmount} item={{ baseType: intoProduct?.baseType, productName: intoProduct?.name }} />
                        </Field>
                      </div>
                    )}
                  </div>
                )}

                {/* پولی که به سپرده می‌رود می‌تواند شرایطِ تازه داشته باشد — مثلِ تبدیل */}
                {incOp !== 'withdraw' && !incInv.isForward && (
                  <Field
                    label="درصد سود ماهانه‌ی جدید (٪) — اختیاری"
                    hint={`خالی یعنی با همان ${toFaDigits(formatNumber(incInv.monthlyRate || 0, { maxFrac: 3 }))}٪ِ خودِ این سرمایه ادامه بدهد. فقط اگر می‌خواهید درصد عوض شود پرش کنید.`}
                  >
                    <NumberInput
                      value={incForm.monthlyRate}
                      onChange={(v) => setIncForm((f) => ({ ...f, monthlyRate: v }))}
                      placeholder={toFaDigits(formatNumber(incInv.monthlyRate || 0, { maxFrac: 3 }))}
                    />
                  </Field>
                )}
                {incOp === 'withdraw' && (
                  <ToggleRow
                    checked={!!incForm.isLegacy}
                    onToggle={() => setIncForm((f) => ({ ...f, isLegacy: !f.isLegacy }))}
                    title="سرمایه‌گذاری پیشین (این برداشتِ درآمد قدیمی است)"
                    desc="پیش از این سامانه به مشتری داده شده؛ فقط از درآمد کم می‌شود. روشِ پرداخت و پرداختی نمی‌خواهد و روی حسابِ مشتری چیزی نمی‌نشیند."
                  />
                )}
                {incOp === 'withdraw' && (
                  <>
                    <Field label="ارزش ریالی">
                      <NumberInput
                        align="left"
                        className={RIAL_FIELD}
                        value={incForm.rial}
                        onChange={(v) => setIncForm((f) => ({
                          ...f,
                          rial: v,
                          // درآمد با پول پرداخت می‌شود: مبلغِ پرداختی همان ارزشِ ریالی است
                          ...(linkRial(f.paidProduct, incInv) && (f.paidQuantity === '' || f.paidQuantity === f.rial) ? { paidQuantity: v } : {}),
                        }))}
                        placeholder="۰"
                      />
                      <UnitPrice rial={incForm.rial} quantity={incForm.amount} item={incInv} />
                    </Field>
                    {/* با تیکِ «پیشین» هم انتخاب‌شدنی است: پولش بیرون از سیستم داده
                        شده، ولی اینکه چه چیزی داده شده باید در سابقه بماند. */}
                    {true && (
                      <>
                        <ProductPicker
                          label={incForm.isLegacy ? 'محصول پرداخت‌شده به مشتری (فقط سابقه)' : 'محصول پرداخت‌شده به مشتری'}
                          products={allProducts}
                          preferBaseType="melted_gold"
                          value={incForm.paidProduct}
                          onChange={setIncPaidProduct}
                          extra={[{ value: CASH, label: 'پول نقد' }]}
                        />
                        <Field label="مقدار پرداختی به مشتری">
                          <NumberInput
                            value={incForm.paidQuantity}
                            onChange={(v) => setIncForm((f) => ({
                              ...f,
                              paidQuantity: v,
                              // ارزشِ خالی از مبلغِ پرداختی پر می‌شود؛ ارزشِ پرشده دست نمی‌خورد
                              ...(linkRial(f.paidProduct, incInv) && f.rial === '' ? { rial: v } : {}),
                            }))}
                            placeholder="۰"
                          />
                        </Field>
                      </>
                    )}
                  </>
                )}
                <ImageField
                  value={incForm.image || null}
                  onChange={(v) => setIncForm((f) => ({ ...f, image: v }))}
                  onBusyChange={setImageBusy}
                />
              </>
            )}
          </>
        )}

        {/* ─────────── مرحله ۳: خلاصه + پرداخت/پیش‌نویس ─────────── */}
        {wizard && step === 3 && (
          <div className="space-y-3">
            <div className="rounded-xl border border-gold-500/25 bg-gold-500/5 p-3.5">
              <div className="mb-2 flex items-center gap-2">
                <Badge tone="gold">{opLabel}</Badge>
              </div>
              <p className="text-sm leading-6 text-gray-200">{summary}</p>
            </div>
            {/* تاریخ فقط همین‌جا — در حالتِ فاکتور، تاریخِ خودِ فاکتور می‌نشیند */}
            {!onAddToCart && dateField()}
            <p className="text-[11px] leading-5 text-gray-500">
              {onAddToCart
                ? 'این مورد به فاکتور اضافه می‌شود؛ می‌توانید موردِ دیگری (ریزمعامله یا سرمایه‌گذاری) هم اضافه کنید و در پایان همه را باهم پرداخت کنید.'
                : legacyOp
                  ? 'این مورد قدیمی است و پولش پیش از این رد و بدل شده؛ همین حالا ثبت می‌شود و پرداختی لازم ندارد. روی حسابِ مشتری هم چیزی نمی‌نشیند.'
                  : '«پرداخت» عملیات را اعمال می‌کند و به «سرمایه‌گذاری‌های پرداخت‌شده» می‌رود؛ «پیش‌نویس» فقط ذخیره می‌کند و بعداً قابلِ ویرایش و پرداخت است. از پرداخت‌شده‌ها هم می‌توانید با «بازگشت» همه‌چیز را به حالتِ قبل برگردانید.'}
            </p>
          </div>
        )}
      </div>
    </Modal>
  )
}

function summaryText({ op, addForm, receivedIsCash, capitalProduct, convInv, conv, allProducts, wInv, wForm, incInv, incOp, incForm }) {
  const num = (n) => toFaDigits(formatNumber(n, { maxFrac: 3 }))
  if (op === 'add') {
    const recv = receivedIsCash ? `${toFaDigits(formatRial(addForm.receivedQuantity))} نقد` : `${num(addForm.receivedQuantity)} دریافتی`
    return `افزودن ${num(addForm.amount)} ${capitalProduct?.name || ''} به سرمایه (${recv}).`
  }
  if (op === 'convert') {
    const np = allProducts.find((p) => p.id === conv.productId)?.name || ''
    const from = String(conv.fromAmount).trim() === '' ? convInv?.amount : conv.fromAmount
    const rate = convInv?.isForward ? '' : ` — سود ماهانه ${num(Number(conv.monthlyRate) || 0)}٪`
    return `تبدیل ${num(from)} ${convInv?.productName || ''} به ${num(conv.amount)} ${np}${rate}.`
  }
  const legacyNote = ' (پیشین — بدون پرداخت)'
  if (op === 'withdraw') {
    return `برداشت ${num(wForm.quantity)} از سرمایه‌ی «${wInv?.productName || ''}»${wForm.isLegacy ? legacyNote : ''}.`
  }
  if (op === 'income') {
    return incOp === 'withdraw'
      ? `برداشت درآمد «${incInv?.productName || ''}» به میزان ${num(incForm.amount)}${incForm.isLegacy ? legacyNote : ''}.`
      : `افزودن درآمد «${incInv?.productName || ''}» به سپرده به میزان ${num(incForm.amount)}.`
  }
  return ''
}

// انتخاب سرمایه — شاملِ جاری و پیشین (قدیمی).
function InvestSelect({ value, onChange, active = [], legacy = [] }) {
  return (
    <Field label="انتخاب سرمایه" hint="شامل سرمایه‌گذاری‌های پیشین (قدیمی) هم می‌شود">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— انتخاب —</option>
        {active.length > 0 && (
          <optgroup label="جاری">
            {active.map((i) => <option key={i.id} value={i.id}>{i.productName} — {formatNumber(i.amount, { maxFrac: 3 })}</option>)}
          </optgroup>
        )}
        {legacy.length > 0 && (
          <optgroup label="پیشین (قدیمی)">
            {legacy.map((i) => <option key={i.id} value={i.id}>{i.productName} — {formatNumber(i.amount, { maxFrac: 3 })} (قدیمی)</option>)}
          </optgroup>
        )}
      </Select>
    </Field>
  )
}

/** درصدِ واردشده، یا null یعنی «خودکار» (بر اساسِ مدت و نوعِ سرمایه) */
function rateOrAuto(v) {
  return String(v ?? '').trim() === '' ? null : Number(v) || 0
}

function emptyConv() {
  return { productId: '', fromAmount: '', amount: '', rial: '', monthlyRate: '', date: null }
}

// isLegacy: برداشتِ «پیشین» — پیش از سامانه انجام شده؛ روشِ پرداخت و پرداختی ندارد
function emptyWithdraw() {
  return { quantity: '', rial: '', paidProduct: '', paidQuantity: '', isLegacy: false, date: null }
}

function emptyIncome() {
  // intoProduct پر یعنی «درآمد تبدیل و به سرمایه‌ی محصولِ دیگری اضافه شود»
  return { amount: '', rial: '', paidProduct: '', paidQuantity: '', isLegacy: false, monthlyRate: '', date: null, intoProduct: '', intoAmount: '', intoRial: '' }
}

/**
 * ارزشِ ریالیِ بخشی از سرمایه که تبدیل می‌شود — از روی همان مقدار.
 *   سرمایه‌ی ریالی → خودِ مقدار، دقیقاً (ریال همان ریال است)
 *   سرمایه‌ی کالایی → سهمِ همان مقدار از ارزشِ ریالیِ ثبت‌شده‌اش
 * fromAmount خالی یعنی همه‌ی سرمایه.
 */
function convRialOf(inv, fromAmount) {
  if (!inv) return ''
  const total = Number(inv.amount) || 0
  const raw = String(fromAmount ?? '').trim()
  const from = raw === '' ? total : Math.min(Number(raw) || 0, total)
  if (BASE_TYPES[inv.baseType]?.isCash) return String(from)
  const book = Number(inv.receivedRial) || 0
  if (!(total > 0) || !(book > 0)) return ''
  return String(Math.round(book * (from / total)))
}

function emptyAdd() {
  return {
    receivedType: CASH, receivedQuantity: '', receivedRial: '',
    capitalProduct: '', amount: '',
    isForward: false, months: '', monthlyRate: '',
    isLegacy: false, priorIncome: '', startDate: null,
  }
}

function ToggleRow({ checked, onToggle, title, desc }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-right transition ${
        checked ? 'border-gold-500/50 bg-gold-500/10' : 'border-line bg-ink-850 hover:border-gold-500/30'
      }`}
    >
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${checked ? 'border-gold-400 bg-gold-400 text-ink-950' : 'border-gray-500'}`}>
        {checked && <Check size={14} />}
      </span>
      <span>
        <span className="block text-sm text-gray-200">{title}</span>
        <span className="block text-[11px] text-gray-500">{desc}</span>
      </span>
    </button>
  )
}
