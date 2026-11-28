import { useState, useEffect } from 'react'
import { Plus, Trash2, ShoppingCart, Coins, Receipt, Pencil } from 'lucide-react'
import { Modal, Button, Badge, Field, NumberInput, MaxInput, ConfirmBar } from './ui'
import TransactionModal from './TransactionModal'
import InvestmentModal from './InvestmentModal'
import JalaliDatePicker from './JalaliDatePicker'
import { transactions, investmentOps, investments, products as productsApi, settlement, beginBatch, endBatch } from '../api'
import { LEGACY_METHOD } from './LegacyToggle'
import { describeOp, describeTx } from '../domain/investmentDisplay'
import { signedContribution } from '../domain/account'
import { toFaDigits, uid, formatRial, formatNumber } from '../lib/format'

/**
 * فاکتور (سبد): چند مورد (ریزمعامله و/یا سرمایه‌گذاری) پشت‌سرِهم اضافه می‌شوند و در
 * پایان یکجا «پرداخت» (تسویه‌ی همه باهم) یا «پیش‌نویس» می‌شوند. بعد از پرداخت هر مورد
 * به لیستِ خودش می‌رود و جداگانه قابلِ بازگشت است.
 */
export default function InvoiceModal({ open, onClose, contactId, onPay, appendTo = null }) {
  // ویرایشِ فاکتورِ موجود: اقلامِ ثبت‌شده‌اش را هم نشان می‌دهیم.
  // خطِ «تخفیف» کنار گذاشته می‌شود؛ جمعِ مبنا باید قیمتِ قبل از تخفیف باشد،
  // چون سرور هم موقعِ محاسبه‌ی دوباره اول خطِ تخفیفِ قبلی را حذف می‌کند.
  const allExisting = appendTo?.group?.items || []
  const existing = allExisting.filter((it) => it.tx?.paymentKind !== 'تخفیف')
  const existingTotal = existing.reduce((s2, it) => s2 + (it.tx ? signedContribution(it.tx) : 0), 0)
  const [cart, setCart] = useState([])
  // نامِ فاکتور دیگر گرفته نمی‌شود؛ فقط فاکتورهای قدیمیِ نام‌دار موقعِ افزودنِ
  // قلم، نامِ خودشان را روی قلمِ تازه هم نگه می‌دارند.
  const [name, setName] = useState('')
  const [finalPrice, setFinalPrice] = useState('')  // قیمتِ نهایی کلِ فاکتور (اختیاری)
  const [note, setNote] = useState('')              // توضیحاتِ فاکتور (اختیاری)
  /*
   | تاریخِ فاکتور — یکی برای همه‌ی اقلام.
   |
   | پیش از این هر قلم تاریخِ خودش را داشت و کاربر باید چند بار تکرارش می‌کرد.
   | حالا همین‌جا یک بار پرسیده می‌شود و روی ریزمعامله‌ها و عملیاتِ
   | سرمایه‌گذاریِ فاکتور می‌نشیند. خالی یعنی امروز.
   */
  const [date, setDate] = useState(null)
  const [sub, setSub] = useState(null) // 'tx' | 'inv' | null
  const [busy, setBusy] = useState(false)
  const [commitError, setCommitError] = useState('')
  // ویرایش/حذفِ اقلامی که قبلاً در این فاکتور ثبت شده‌اند
  const [editItem, setEditItem] = useState(null)   // {kind:'tx'|'op', tx?, op?}
  // شماره‌ی قلمی از سبد که در حالِ ویرایش است (هنوز ثبت نشده)
  const [editCartIdx, setEditCartIdx] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  // قیمتِ نهاییِ قبلی بعد از عوض‌شدنِ اقلام برداشته شد (عددش برای یادآوری)
  const [staleFinal, setStaleFinal] = useState(null)
  // خطِ «قیمت نهایی»ِ ثبت‌شده‌ی همین فاکتور، اگر باشد
  const discountLine = allExisting.find((it) => it.tx?.paymentKind === 'تخفیف')

  useEffect(() => {
    if (open) {
      setCart([]); setName(appendTo?.name || ''); setSub(null); setBusy(false); setCommitError('')
      setEditItem(null); setEditCartIdx(null); setConfirmDel(null); setStaleFinal(null)
      // اگر این فاکتور قبلاً «قیمت نهایی» خورده، همان عدد پیش‌پر می‌شود
      const disc = allExisting.find((it) => it.tx?.paymentKind === 'تخفیف')
      setFinalPrice(disc ? String(Math.abs(Number(disc.tx?.values?.finalAmount) || 0)) : '')
      // توضیحاتِ همین فاکتور (روی اقلامش ذخیره شده) پیش‌پر می‌شود
      setNote(allExisting.map((it) => it.tx?.invoiceNote || it.op?.invoiceNote).find(Boolean) || '')
      // ویرایشِ فاکتورِ موجود: تاریخِ خودش پیش‌پر می‌شود
      setDate(appendTo?.group?.date || null)
    }
    // فقط به کلیدِ فاکتور وابسته است؛ خودِ appendTo هر رندر آبجکتِ تازه است و
    // اگر در وابستگی‌ها بیاید، سبد وسطِ کار پاک می‌شود.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, appendTo?.key])

  const addToCart = (item) => { setCart((c) => [...c, item]); setSub(null) }
  const removeItem = (idx) => setCart((c) => c.filter((_, i) => i !== idx))
  // ویرایشِ قلمی که هنوز فقط در سبد است: همان پنجره با مقدارهای خودش باز می‌شود
  // و نتیجه جای همان قلم می‌نشیند (نه اینکه قلمِ تازه‌ای اضافه شود).
  const replaceItem = (idx, item) => {
    setCart((c) => c.map((x, i) => (i === idx ? item : x)))
    setEditCartIdx(null)
    setSub(null)
  }
  const editCartItem = (idx) => {
    setEditItem(null)
    setEditCartIdx(idx)
    setSub(cart[idx].kind === 'inv' ? 'inv' : 'tx')
  }
  const cartSeed = editCartIdx !== null ? { ...cart[editCartIdx], key: `cart-${editCartIdx}` } : null
  const close = () => { setCart([]); setName(''); setFinalPrice(''); setNote(''); setDate(null); setSub(null); setEditItem(null); setEditCartIdx(null); setStaleFinal(null); onClose() }

  /**
   * بعد از ویرایش یا حذفِ یک قلم، «قیمت نهایی»ِ قبلی دیگر معنا ندارد: برای جمعِ
   * قبلی توافق شده بود. اگر بماند، موقعِ ذخیره جمعِ تازه را بی‌صدا به همان عددِ
   * قدیمی برمی‌گرداند و تغییرِ قلم عملاً دیده نمی‌شود. پس برداشته می‌شود و
   * کاربر اگر خواست دوباره واردش می‌کند؛ عددِ قبلی برای یادآوری نشان داده می‌شود.
   */
  const itemsChanged = async () => {
    if (String(finalPrice).trim() !== '') setStaleFinal(finalPrice)
    setFinalPrice('')
    // همان لحظه از سرور هم برداشته می‌شود؛ اگر فقط موقعِ «ذخیره» برمی‌داشتیم، بستنِ
    // پنجره با «انصراف» عددِ قدیمی را روی فاکتور جا می‌گذاشت.
    if (discountLine && appendTo?.key) {
      await transactions.clearFinalPrice({ contactId, scope: 'dashboard', invoiceGroup: appendTo.key })
    }
  }
  const onItemSaved = () => { setEditItem(null); itemsChanged() }

  /**
   * حذفِ یک قلمِ ثبت‌شده از فاکتور.
   * ریزمعامله و عملیاتِ سرمایه‌گذاری هرکدام حذفِ خودشان را دارند؛ سرور اثرِ
   * پول و موجودی را برمی‌گرداند.
   */
  const deleteExisting = async (it) => {
    setConfirmDel(null)
    setBusy(true)
    try {
      if (it.kind === 'op') await investmentOps.remove(it.op.id)
      else await transactions.remove(it.tx.id)
      itemsChanged()
    } finally {
      setBusy(false)
    }
  }

  /**
   * کدام قلم ویرایش و حذف می‌شود؟
   *
   * فقط پیش‌نویس‌ها — سرور ویرایشِ قلمِ پرداخت‌شده را رد می‌کند و دکمه‌ی بی‌اثر
   * بدتر از نبودنِ دکمه است. معامله‌های متناظرِ سرمایه‌گذاری (kind = mirror) هم
   * قلمِ مستقل نیستند و از راهِ خودِ سرمایه‌گذاری ویرایش و حذف می‌شوند.
   */
  const canEditItem = (it) =>
    (it.kind === 'tx' && it.tx?.status === 'draft') ||
    (it.kind === 'op' && it.op?.status === 'draft')

  const commit = async (pay) => {
    // در ویرایشِ فاکتورِ موجود، حتی بدونِ قلمِ جدید هم می‌شود قیمت نهایی را عوض کرد یا پرداخت کرد
    if ((cart.length === 0 && !appendTo) || busy) return
    setBusy(true)
    // شناسه‌ی مشترکِ فاکتور — یا فاکتورِ موجود (افزودن) یا یک فاکتورِ تازه
    const invoiceGroup = appendTo?.key || uid('inv')
    // یک قلمِ «قدیمی» کلِ فاکتور را قدیمی می‌کند: پولش بیرون از سیستم رد و بدل
    // شده، پس همین‌جا با روشِ «قدیمی» تسویه می‌شود و پنجره‌ی پرداخت باز نمی‌شود.
    const legacyInvoice = cart.some((it) => it.legacy)
    let remaining = 0
    setCommitError('')
    // همه‌ی نوشتن‌های این فاکتور یک تازه‌سازی دارند، نه یکی به‌ازای هر قلم
    beginBatch()
    try {
      for (const it of cart) {
        if (it.kind === 'tx') {
          await transactions.add({ contactId, scope: 'dashboard', mode: it.mode, productId: it.productId, values: it.values, date, invoiceGroup, invoiceName: name.trim() || null, invoiceNote: note.trim() || null })
        } else {
          /*
           | سرمایه‌گذاری از همان لحظه اعمال می‌شود و اثرِ ریالی‌اش روی حساب
           | می‌نشیند؛ «پرداخت فاکتور» آن را همراهِ بقیه پرداخت می‌کند.
           |
           | تاریخِ فاکتور روی همین قلم هم می‌نشیند: «افزودن به سرمایه» آن را
           | به‌عنوانِ تاریخِ شروع (مبنای سود) می‌گیرد و بقیه به‌عنوانِ تاریخِ
           | خودِ عملیات.
           */
          const dateKey = it.op === 'add' ? 'startDate' : 'date'
          const params = date ? { ...it.params, [dateKey]: date } : it.params
          await investmentOps.add({ contactId, op: it.op, investmentId: it.investmentId, params, invoiceGroup, invoiceName: name.trim() || null, invoiceNote: note.trim() || null })
        }
      }
      // «قیمت نهایی» کلِ فاکتور: عددِ مطلق را می‌گیرد و علامت را از جمعِ خودِ فاکتور برمی‌دارد
      if (String(finalPrice).trim() !== '' && Number(finalPrice) >= 0) {
        await transactions.finalize({ contactId, scope: 'dashboard', invoiceGroup, finalAmount: Number(finalPrice) })
      } else if (discountLine) {
        // فیلد خالی شده (دستی یا چون قلمی عوض شد) ولی خطِ تخفیفِ قبلی هنوز هست
        // → برداشته می‌شود تا جمعِ فاکتور همان جمعِ اقلامش باشد
        await transactions.clearFinalPrice({ contactId, scope: 'dashboard', invoiceGroup })
      }
      // توضیحات روی همه‌ی اقلامِ فاکتور می‌نشیند — هم اقلامِ تازه، هم قبلی‌ها
      // (ویرایشِ فاکتورِ موجود هم باید توضیحش را عوض کند)
      await transactions.setInvoiceNote({ invoiceGroup, note: note.trim() || null })
      /*
       | تاریخ روی همه‌ی اقلامِ فاکتور می‌نشیند — اقلامِ تازه آن را موقعِ ساخت
       | گرفتند، این‌جا برای اقلامِ قبلیِ همین فاکتور است (ویرایشِ تاریخ).
       | عملیاتِ سرمایه‌گذاریِ قطعی‌شده دست نمی‌خورد؛ تاریخش روی خودِ سرمایه
       | نشسته و سودِ حساب‌شده به آن بسته است.
       */
      if (date) await transactions.setInvoiceDate({ invoiceGroup, date })
      // اقلامی که اثرِ ریالی ندارند همان‌جا پرداخت‌شده می‌شوند؛
      // remaining می‌گوید چه‌قدر از فاکتور هنوز واقعاً پول می‌خواهد.
      const res = await transactions.settleZeroInvoice({ contactId, invoiceGroup })
      remaining = Number(res?.remaining) || 0
      // فاکتورِ قدیمی: همین‌جا با روشِ «قدیمی» بسته می‌شود — روی صندوق و
      // حساب‌های امروز اثری ندارد و فقط حسابِ مخاطب تسویه می‌شود.
      // با «پیش‌نویس فاکتور» پیش‌نویس می‌ماند؛ تسویه‌ی قدیمی فقط با «پرداخت فاکتور»
      if (pay && legacyInvoice && Math.abs(remaining) > 1) {
        await settlement.invoice({
          contactId,
          scope: 'dashboard',
          invoiceGroup,
          lines: [{ method: LEGACY_METHOD, amount: Math.abs(remaining) }],
          note: note.trim() || null,
        })
        remaining = 0
      }
    } catch (e) {
      // تسویه‌ی «قدیمی» رد شد: اقلام ثبت شده‌اند ولی فاکتور بسته نشده؛ پنجره
      // باز می‌ماند و دلیلش نوشته می‌شود — بستنِ بی‌صدا یعنی کاربر فکر کند تمام شد.
      setCommitError(e?.message || 'فاکتور بسته نشد؛ از حسابِ مخاطب پرداختش را بزنید.')
      return
    } finally {
      await endBatch()
      setBusy(false)
    }
    setCart([])
    setName('')
    setFinalPrice('')
    setNote('')
    setDate(null)
    onClose()
    // فقط وقتی چیزی برای پرداخت مانده، پنجره‌ی «نوع پرداخت» باز می‌شود.
    // فاکتورِ کاملاً صفر (مثلِ کالا به کالا) همین‌جا تمام‌شده است.
    //
    // شناسه‌ی خودِ فاکتور فرستاده می‌شود، نه عکسِ اقلامش: تسویه باید روی همین
    // فاکتور بنشیند تا در پایان همه‌ی اقلامش بسته شوند. اگر مثلِ قبل بی‌شناسه
    // برود، تسویه روی کلِ حساب پخش می‌شد و فاکتوری که «قیمت نهایی» خورده
    // (خطِ تخفیفش علامتِ مخالفِ بقیه دارد) نیمه‌باز می‌ماند و باید دوباره
    // «پرداخت فاکتور» می‌زدند تا واقعاً ثبت شود.
    if (pay && Math.abs(remaining) > 1) onPay?.(invoiceGroup)
  }

  const txCount = cart.filter((i) => i.kind === 'tx').length
  const invCount = cart.filter((i) => i.kind === 'inv').length
  // جمعِ ریالیِ سبد (برای دیدنِ کلِ فاکتور قبل از ثبت)
  // جمعِ سبد علامت‌دار: خرید ‎−‎ ، فروش ‎+‎ — همان قاعده‌ی حسابِ مشتری
  const cartTotal =
    existingTotal + cart.reduce((s2, it) => s2 + (Number(it.signedAmount ?? it.amount) || 0), 0)
  // کاربر عددِ مطلق می‌زند؛ علامت از جمعِ خودِ فاکتور می‌آید (‎−۲۰۰۰ و ورودی ۱۹۰۰ → ‎−۱۹۰۰)
  const finalSigned = (cartTotal < 0 ? -1 : 1) * Math.abs(Number(finalPrice) || 0)

  return (
    <>
      <Modal
        open={open && !sub}
        onClose={close}
        title={appendTo ? `ویرایش فاکتور${appendTo.name ? ` — ${appendTo.name}` : ''}` : 'فاکتور جدید'}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => commit(false)} disabled={(cart.length === 0 && !appendTo) || busy}>
              {appendTo ? 'ذخیره' : 'پیش‌نویس فاکتور'}
            </Button>
            <Button className="flex-1" onClick={() => commit(true)} disabled={(cart.length === 0 && !appendTo) || busy}>
              پرداخت فاکتور{cart.length > 0 ? ` (${toFaDigits(cart.length)})` : ''}
            </Button>
            <Button variant="ghost" onClick={close}>انصراف</Button>
          </div>
        }
      >
        <div className="space-y-4">
          {commitError && (
            <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] leading-5 text-neg">{commitError}</p>
          )}
          {/* فاکتورِ قدیمی: روشِ پرداخت نمی‌خواهد */}
          {cart.some((it) => it.legacy) && (
            <p className="rounded-xl border border-gold-500/25 bg-gold-500/5 px-3 py-2 text-[11px] leading-5 text-gold-200/90">
              این فاکتور «قدیمی» علامت خورده: با زدنِ «پرداخت فاکتور» همان‌جا تسویه‌شده ثبت
              می‌شود — نه روشِ پرداخت می‌خواهد، نه روی صندوق و حساب‌های امروز اثری دارد.
            </p>
          )}
          {/* دکمه‌های افزودن */}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setSub('tx')}>
              <Plus size={15} /> افزودن ریزمعامله
            </Button>
            <Button variant="outline" onClick={() => setSub('inv')}>
              <Plus size={15} /> افزودن سرمایه‌گذاری
            </Button>
          </div>

          {/* اقلامِ ثبت‌شده‌ی این فاکتور — قابلِ حذف */}
          {existing.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] text-gray-500">اقلام ثبت‌شده‌ی این فاکتور:</p>
              {existing.map((it, i) => (
                <div key={it.tx?.id || it.op?.id || i} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-900 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge tone={it.kind === 'op' ? 'info' : 'gold'}>
                      {it.kind === 'op' ? <Coins size={11} /> : <Receipt size={11} />}
                    </Badge>
                    <span className="min-w-0 truncate text-[12px] text-gray-300">
                      {toFaDigits(it.kind === 'op' ? describeOp(it.op, productsApi.list(), investments.list()) : describeTx(it.tx))}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="nums text-[11px] text-gray-400">
                      {it.tx ? formatRial(signedContribution(it.tx)) : ''}
                    </span>
                    {/* فقط ویرایش؛ حذفِ همین قلم داخلِ پنجره‌ی خودش است */}
                    {canEditItem(it) && (
                      <button
                        onClick={() => { setEditItem(it); setSub(it.kind === 'op' ? 'inv' : 'tx') }}
                        disabled={busy}
                        title="ویرایش این قلم"
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300 disabled:opacity-40"
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <p className="text-[10px] leading-5 text-gray-500">
                ویرایش یا حذفِ هر قلم، اثرِ آن روی حساب و موجودی را هم به‌روز می‌کند؛ بعد
                «پرداخت فاکتور» جمعِ تازه را پرداخت می‌کند.
              </p>
            </div>
          )}

          {/* فهرستِ اقلامِ فاکتور */}
          {cart.length === 0 ? (
            existing.length > 0 ? null : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-ink-850 px-4 py-8 text-center">
              <ShoppingCart size={22} className="text-gray-500" />
              <p className="text-sm text-gray-400">فاکتور خالی است</p>
              <p className="text-[11px] text-gray-500">یک ریزمعامله یا سرمایه‌گذاری اضافه کنید؛ می‌توانید چندتا باهم باشد.</p>
            </div>
            )
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-gold-500/25 bg-gold-500/5 px-3 py-2">
                <span className="flex items-center gap-1.5 text-[11px] text-gray-400">
                  <Receipt size={13} /> {toFaDigits(cart.length)} مورد
                  {txCount > 0 && <span>· {toFaDigits(txCount)} ریزمعامله</span>}
                  {invCount > 0 && <span>· {toFaDigits(invCount)} سرمایه‌گذاری</span>}
                </span>
                <span className="nums text-sm font-bold text-gold-300">{formatRial(cartTotal)}</span>
              </div>
              {cart.map((it, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-850 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge tone={it.kind === 'inv' ? 'info' : 'gold'}>
                      {it.kind === 'inv' ? <Coins size={11} /> : <Receipt size={11} />}
                    </Badge>
                    <span className="min-w-0 truncate text-[12px] text-gray-200">{toFaDigits(it.label || '')}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => editCartItem(idx)}
                      title="ویرایش این قلم"
                      className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"
                    >
                      <Pencil size={14} />
                    </button>
                    <button onClick={() => removeItem(idx)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* قیمت نهایی کلِ فاکتور — یکجا برای همه‌ی اقلام */}
          {(cart.length > 0 || existing.length > 0) && (
            <div className="space-y-2 rounded-xl border border-gold-500/25 bg-gold-500/5 p-3">
              {/* جمعِ فعلیِ فاکتور همیشه پیداست — بعد از ویرایشِ یک قلم همین عددِ تازه است */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-gray-400">جمعِ فاکتور</span>
                <span className="nums text-sm font-bold text-gold-300">{formatRial(cartTotal)}</span>
              </div>
              {staleFinal !== null && (
                <p className="rounded-lg border border-info/30 bg-info/8 px-2.5 py-1.5 text-[11px] leading-5 text-info">
                  اقلام عوض شد، پس قیمتِ نهاییِ قبلی ({toFaDigits(formatNumber(Number(staleFinal) || 0, { maxFrac: 0 }))}) برداشته شد.
                  اگر هنوز لازم است، دوباره واردش کنید.
                </p>
              )}
              {/* تاریخِ فاکتور — یک بار، برای همه‌ی اقلام */}
              <Field label="تاریخ فاکتور" hint="خالی یعنی امروز؛ روی همه‌ی اقلامِ این فاکتور می‌نشیند">
                <JalaliDatePicker value={date} onChange={setDate} />
              </Field>
              <Field
                label="قیمت نهایی کل فاکتور (اختیاری)"
                hint="عددِ توافق‌شده را وارد کنید؛ علامتش خودکار از جمعِ فاکتور گرفته می‌شود"
              >
                <MaxInput align="left"
                  value={finalPrice}
                  onChange={setFinalPrice}
                  max={Math.abs(cartTotal)}
                  title="همان جمعِ فاکتور"
                  placeholder={toFaDigits(formatNumber(Math.abs(cartTotal), { maxFrac: 0 }))}
                />
              </Field>
              {/* توضیحاتِ فاکتور — همین‌جا نوشته می‌شود و روی خودِ فاکتور می‌ماند */}
              <Field label="توضیحات فاکتور (اختیاری)" hint="روی همین فاکتور نوشته می‌شود و بعداً در کارتِ مخاطب دیده می‌شود">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder="مثلاً: باقیِ پول هفته‌ی بعد نقدی تسویه می‌شود"
                  className="w-full resize-y rounded-xl border border-line bg-ink-850 px-3.5 py-2.5 text-sm text-gray-100 outline-none transition placeholder:text-gray-600 focus:border-gold-500/50"
                />
              </Field>
              {String(finalPrice).trim() !== '' && Number(finalPrice) >= 0 && (
                <p className="text-[11px] nums leading-5 text-gray-400">
                  جمعِ فاکتور: <span className="text-gray-200">{formatRial(cartTotal)}</span>
                  {' · '}نهایی: <span className="text-gold-300">{formatRial(finalSigned)}</span>
                  {Math.abs(cartTotal - finalSigned) > 1e-6 && (
                    <> · تخفیف: <span className="text-gold-300">{formatRial(Math.abs(cartTotal - finalSigned))}</span></>
                  )}
                </p>
              )}
            </div>
          )}

          <p className="text-[11px] leading-5 text-gray-500">
            «پرداخت فاکتور» ریزمعامله‌ها را ثبت و پنجره‌ی تسویه را برای پرداختِ همه باهم باز می‌کند و سرمایه‌گذاری‌ها را اعمال می‌کند؛ «پیش‌نویس فاکتور» همه را به‌صورت پیش‌نویس ذخیره می‌کند.
          </p>
        </div>
      </Modal>

      {/*
        زیرپنجره‌ها دو کار می‌کنند:
          بدونِ editItem → قلمِ تازه به سبد اضافه می‌کنند (onAddToCart)
          با editItem    → همان قلمِ ثبت‌شده را ویرایش و مستقیم ذخیره می‌کنند (onSaved)
        key برای این است که با عوض‌شدنِ قلم، فرم از صفر ساخته شود و چیزی از قلمِ
        قبلی در آن نماند.
      */}
      <TransactionModal
        key={editItem?.tx?.id ? `tx-${editItem.tx.id}` : cartSeed ? `tx-${cartSeed.key}` : 'new-tx'}
        open={sub === 'tx'}
        onClose={() => { setSub(null); setEditItem(null); setEditCartIdx(null) }}
        contactId={contactId}
        scope="dashboard"
        editing={editItem?.kind === 'tx' ? editItem.tx : undefined}
        initial={cartSeed?.kind === 'tx' ? cartSeed : undefined}
        onAddToCart={editItem ? undefined : cartSeed ? (item) => replaceItem(editCartIdx, item) : addToCart}
        onSaved={editItem ? onItemSaved : undefined}
      />
      <InvestmentModal
        key={editItem?.op?.id ? `op-${editItem.op.id}` : cartSeed ? `op-${cartSeed.key}` : 'new-inv'}
        open={sub === 'inv'}
        onClose={() => { setSub(null); setEditItem(null); setEditCartIdx(null) }}
        contactId={contactId}
        editingOp={editItem?.kind === 'op' ? editItem.op : null}
        initialOp={cartSeed?.kind === 'inv' ? cartSeed : null}
        onAddToCart={editItem ? null : cartSeed ? (item) => replaceItem(editCartIdx, item) : addToCart}
        onSaved={editItem ? onItemSaved : null}
      />

      <ConfirmBar
        open={!!confirmDel}
        message={
          confirmDel
            ? `«${confirmDel.kind === 'op' ? toFaDigits(confirmDel.op?.label || '') : `${confirmDel.tx?.mode} ${confirmDel.tx?.productName}`}» از فاکتور حذف شود؟ اثرِ آن روی حساب و موجودی برمی‌گردد.`
            : ''
        }
        onConfirm={() => deleteExisting(confirmDel)}
        onCancel={() => setConfirmDel(null)}
      />
    </>
  )
}
