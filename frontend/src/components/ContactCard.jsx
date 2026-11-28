import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ChevronDown,
  ChevronLeft,
  Phone,
  IdCard,
  Pencil,
  Trash2,
  Receipt,
  PiggyBank,
  Wallet,
  ArrowLeftRight,
  Landmark,
  Plus,
  Undo2,
  Coins,
  Image as ImageIcon,
} from 'lucide-react'
import { Button, Badge, ConfirmBar, Modal, Field, NumberInput, Input, Select } from './ui'
import TransactionModal from './TransactionModal'
import InvoiceModal from './InvoiceModal'
import InvestmentModal from './InvestmentModal'
import SettleModal from './SettleModal'
import HawalaModal from './HawalaModal'
import ImageViewer from './ImageViewer'
import LinkedAccounts from './LinkedAccounts'
import { transactions, investments, investmentOps, getAccountBalance, getGoodsBreakdown, products as productsApi, settlements as settlementsApi, investmentLogs, contacts as contactsApi, settlement, beginBatch, endBatch, afterRefresh } from '../api'
import { contactDrafts, contactPaid, marketBreakdown, marketOwedBalance, marketSignedQuantity, outstanding, signedContribution } from '../domain/account'
import { useDB, useDBVersion } from '../hooks/useDB'
import { useAuth } from '../context/AuthContext'
import { formatRial, formatNumber, accountLabel, toFaDigits, formatAccountNumber, formatSheba, normalizeSheba, onlyDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'
import { MODE, BASE_TYPES } from '../domain/products'
import { formatQty, formatIncome, displayIncome, qtyParts, describeLog, describeOp, describeTx } from '../domain/investmentDisplay'
import { rateAt } from '../domain/investmentIncome'
import ShareAccount from './ShareAccount'

const MODE_TONE = { [MODE.RECEIVE]: 'info', [MODE.PAY]: 'neg', [MODE.BUY]: 'pos', [MODE.SELL]: 'gold' }

/*
 | عددِ ریالیِ یک معامله‌ی بازار، با همان قاعده‌ی دفترِ بازار:
 | + یعنی ما بدهکاریم. خرید + (پولش را بدهکاریم) ، فروش − (طلبکاریم).
 | کالا با marketSignedQuantity حساب می‌شود (خرید −، فروش +).
 */
function marketRialSigned(tx) {
  if (tx.mode === MODE.BUY) return Number(tx.amount) || 0
  if (tx.mode === MODE.SELL) return -(Number(tx.amount) || 0)
  return 0
}

// برچسبِ نمایشیِ تراکنش: حواله، اضافه/برداشتِ سرمایه، یا خودِ نوع معامله
function txLabel(tx) {
  if (tx.hawalaGroup) return 'حواله'
  if (tx.paymentKind === 'سرمایه‌گذاری') {
    // نامِ محصول همان شرحِ عملیات است: «برداشت درآمد»/«برداشت سرمایه»/«اضافه»
    const name = tx.productName || ''
    if (name.includes('درآمد')) return 'برداشت درآمد'
    if (name.includes('برداشت')) return 'برداشت سرمایه'
    return tx.mode === MODE.SELL ? 'اضافه' : 'برداشت'
  }
  return tx.mode
}
function txTone(tx) {
  if (tx.hawalaGroup) return 'gold'
  if (tx.paymentKind === 'سرمایه‌گذاری') return tx.mode === MODE.SELL ? 'pos' : 'neg'
  return MODE_TONE[tx.mode]
}

const EMPTY = []

function TxRow({ tx, onEdit, onDelete, onPay }) {
  const affects = tx.mode === MODE.BUY || tx.mode === MODE.SELL
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-850/60 px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={txTone(tx)}>{txLabel(tx)}</Badge>
          <span className="truncate text-sm text-gray-200">{tx.productName}</span>
        </div>
        <p className="mt-1 text-[11px] text-gray-500 nums">
          میزان: {formatNumber(tx.quantity, { maxFrac: 3 })}
          {affects && ` · مبلغ: ${formatRial(tx.amount)}`}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onPay && affects && (
          <button onClick={() => onPay(tx)} title="پرداخت" className="rounded-lg border border-gold-500/40 bg-gold-500/15 px-2 py-1 text-[11px] font-medium text-gold-200 hover:bg-gold-500/25">
            پرداخت
          </button>
        )}
        <button onClick={() => onEdit(tx)} className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
          <Pencil size={15} />
        </button>
        <button onClick={() => onDelete(tx)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  )
}

/**
 * open/onToggle: باز و بسته‌بودنِ کارت را فهرست نگه می‌دارد تا همیشه فقط یک
 * مخاطب باز باشد؛ با بازکردنِ یکی، قبلی خودش بسته می‌شود.
 */
export default function ContactCard({ contact, scope = 'dashboard', onEdit, onDelete, defaultOpen = false, open: openProp, onToggle }) {
  useDB() // reactivity
  const { isSuper } = useAuth()
  const [ownOpen, setOwnOpen] = useState(defaultOpen)
  const controlled = typeof openProp === 'boolean'
  const open = controlled ? openProp : ownOpen
  const setOpen = (v) => {
    const next = typeof v === 'function' ? v(open) : v
    if (controlled) onToggle?.(next)
    else setOwnOpen(next)
  }
  const cardRef = useRef(null)

  // مخاطبِ تازه‌ثبت‌شده: کارتش باز و صفحه روی آن می‌ایستد، تا با فهرستِ بلند
  // لازم نباشد دوباره دنبالش بگردند.
  useEffect(() => {
    if (!defaultOpen) return
    setOpen(true)
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultOpen])
  const [txModal, setTxModal] = useState(false)
  const [invoiceModal, setInvoiceModal] = useState(false)
  const [editingTx, setEditingTx] = useState(null)
  const [invModal, setInvModal] = useState(false)
  const [editingInv, setEditingInv] = useState(null)
  const [editingOp, setEditingOp] = useState(null)
  const [settleModal, setSettleModal] = useState(false)
  const [settleTx, setSettleTx] = useState(null) // تسویه‌ی تک‌موردی (تفکیک)
  const [settleGroup, setSettleGroup] = useState(null) // تسویه‌ی کلِ یک فاکتور
  const [appendInvoice, setAppendInvoice] = useState(null) // افزودنِ مورد به فاکتورِ موجود
  const [hawalaModal, setHawalaModal] = useState(false)
  const [editingHawala, setEditingHawala] = useState(null)
  const [partnerAccModal, setPartnerAccModal] = useState(false)
  const [confirmDel, setConfirmDel] = useState(null)
  // پیامِ خطای آخرین عملیات (برگشت/حذف) — وگرنه بی‌صدا رد می‌شد
  const [actionError, setActionError] = useState('')
  const [imageView, setImageView] = useState(null)   // تصویرِ در حالِ نمایش

  const isDashboard = scope === 'dashboard'
  /*
   | کارتِ بسته هیچ‌کدام از این‌ها را نشان نمی‌دهد.
   |
   | هر صفحه ده کارت دارد و همه‌شان این محاسبه‌ها را انجام می‌دادند: پیمایشِ
   | کلِ ریزمعامله‌ها، عملیات‌ها و بایگانیِ سرمایه‌گذاری، آن هم در هر رندر و با
   | هر تغییرِ کوچکِ داده. حالا فقط کارتی که باز است حساب می‌کند — بقیه فقط
   | نام و ماندهٔ حساب را نشان می‌دهند که از قبل آماده است.
   */
  const allTx = open ? transactions.list(scope) : EMPTY
  // اثرِ ریالیِ سرمایه‌گذاری روی «حساب» می‌نشیند ولی به‌عنوان یک ریزمعامله‌ی جدا در
  // «پیش‌نویس‌ها» نشان داده نمی‌شود (خودِ سرمایه‌گذاری یک مورد است، دوتا پرداخت لازم نیست).
  // فقط خطِ ریالیِ سرمایه‌گذاری پنهان می‌شود (با خودِ عملیات نشان داده می‌شود)؛
  // معامله‌های متناظر (خرید/فروش) جداگانه در فاکتور دیده می‌شوند.
  const drafts = contactDrafts(allTx, contact.id, scope).filter((t) => t.paymentKind !== 'سرمایه‌گذاری')
  // پرداخت‌شده‌ها / لیست تراکنش‌ها — بر اساس آخرین تراکنش (نزولی)
  const paid = [...contactPaid(allTx, contact.id, scope)].sort(
    (a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0)
  )
  // سرمایه‌های جاری — پیشین و عادی با هم، بی‌تفاوت. legacyList بسته‌شده‌ها را
  // هم دارد؛ سرمایه‌ی پیشینی که کامل برداشت شده دیگر «جاری» نیست.
  const invs = isDashboard && open
    ? [
        ...investments.list(contact.id),
        ...investments.legacyList().filter((i) => i.contactId === contact.id && i.status === 'active'),
      ]
    : []
  // نمایشِ یکی‌شده‌ی سرمایه‌ها: هر محصول یک باکس، با ریزِ درصدها زیرش.
  // در سامانه جدا می‌مانند؛ فقط نمایش جمع می‌شود.
  const investmentGroups = (() => {
    const map = new Map()
    for (const inv of invs) {
      const key = String(inv.productId || inv.baseType || inv.productName)
      const g = map.get(key) || { key, name: qtyParts(inv).name, rows: [], total: 0, income: 0 }
      g.rows.push(inv)
      g.total += Number(inv.amount) || 0
      g.income += displayIncome(inv.income)
      map.set(key, g)
    }
    return [...map.values()].map((g) => ({ ...g, single: g.rows.length === 1 }))
  })()

  /*
   | ریزها و عملیاتِ همین مخاطب، مستقیم از سرور و فقط وقتی کارت باز است.
   |
   | پیش از این کلِ این دو جدول (هزاران ردیفِ همه‌ی مخاطبین) موقعِ ورود و بعد
   | از هر نوشتن دانلود می‌شد تا کارت چند ردیفِ خودش را از میانشان فیلتر کند.
   | حالا هر کارت فقط سهمِ خودش را می‌گیرد. با هر نوشتنِ تازه (version) دوباره
   | خوانده می‌شود تا تغییرِ همین لحظه دیده شود.
   */
  const dataVersion = useDBVersion()
  const [ownLogs, setOwnLogs] = useState([])
  const [ownOps, setOwnOps] = useState([])
  useEffect(() => {
    if (!isDashboard || !open) return
    let alive = true
    Promise.all([
      investmentLogs.forContact(contact.id).catch(() => []),
      investmentOps.forContact(contact.id).catch(() => []),
    ]).then(([logs, ops]) => {
      if (!alive) return
      setOwnLogs(Array.isArray(logs) ? logs : [])
      setOwnOps(Array.isArray(ops) ? ops : [])
    })

    return () => { alive = false }
  }, [isDashboard, open, contact.id, dataVersion])

  // رویدادهای سرمایه‌گذاری (ثبت/افزودن/برداشت/درآمد). متن از روی داده ساخته
  // می‌شود (چه چیزی و چه‌قدر، به واحدِ خودش) و تاریخ همان تاریخِ فرم است؛ ترتیب
  // هم بر اساسِ همان تاریخ، تا سرمایه‌ی پیشینِ یک ماه پیش سرِ جای خودش بنشیند.
  const invLogs = isDashboard && open
    ? (() => {
        const allInv = investments.list()
        const prods = productsApi.list()
        const baseTypeOf = (name) => prods.find((p) => p.name === name)?.baseType
        return ownLogs
          // رویدادِ «سودِ ماه‌های گذشته» جزئیاتِ داخلیِ محاسبه است و در فهرست نمی‌آید
          .filter((l) => l.type !== 'accrual')
          .map((l) => ({
            ...l,
            ...describeLog(l, allInv.find((i) => String(i.id) === String(l.investmentId)) || null, baseTypeOf),
          }))
          .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
      })()
    : []
  // عملیاتِ سرمایه‌گذاری با جریانِ پیش‌نویس/پرداخت
  const invOps = isDashboard && open
    ? [...ownOps].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    : []
  /*
   | «معلق» هم پیش‌نویس حساب می‌شود: اثرش برگشته و منتظرِ ثبتِ دوباره‌ی فاکتورِ
   | سرمایه است، پس باید در «پیش‌نویس‌ها» دیده شود تا کاربر بداند جا نمانده.
   */
  const invOpDrafts = invOps.filter((o) => o.status === 'draft' || o.status === 'suspended')
  // نگاشتِ ریزمعامله‌ی ریالی → عملیاتِ سرمایه‌گذاری، تا در «پرداخت‌شده‌ها» یک باکسِ
  // واحدِ سرمایه‌گذاری نشان داده شود، نه یک ردیفِ خامِ «ریالی».
  const invOpByTxId = new Map(invOps.filter((o) => o.accountTxId).map((o) => [String(o.accountTxId), o]))
  // ── گروه‌بندیِ اقلام بر اساسِ فاکتور ─────────────────────────────
  // هر فاکتور یک باکسِ کشویی است؛ اقلامِ بدونِ گروه (ثبت‌های تکی/قدیمی) هرکدام
  // یک «فاکتورِ تک‌قلمی» در نظر گرفته می‌شوند تا نمایش یکدست بماند.
  const groupInvoices = (txs, ops) => {
    const map = new Map()
    /*
     | تاریخِ فاکتور = تاریخِ اولین قلمش.
     |
     | حالا یک تاریخ برای کلِ فاکتور گرفته می‌شود و روی همه‌ی اقلام می‌نشیند،
     | پس هر قلمی همان تاریخ را دارد. برای فاکتورهای قدیمی که قلم‌هایشان
     | تاریخِ جدا داشتند، زودترین تاریخ ملاک است — همان روزی که فاکتور باز شد.
     */
    const push = (key, item, when) => {
      const g = map.get(key) || { key, items: [], date: when }
      g.items.push(item)
      if (when && (!g.date || new Date(when) < new Date(g.date))) g.date = when
      map.set(key, g)
    }
    // نگاشتِ «شناسه‌ی معامله‌ی متناظر» → عملیاتِ سرمایه‌گذاریِ صاحبش
    const mirrorOwner = new Map()
    for (const o of ops) {
      for (const id of o.mirrorTxIds || []) mirrorOwner.set(String(id), o)
    }
    // معامله‌های متناظر جدا نمایش داده نمی‌شوند؛ زیرِ خودِ سرمایه‌گذاری جمع می‌شوند
    const childrenOf = new Map()
    const orphanMirrors = []
    for (const t of txs) {
      // خطِ ریالیِ سرمایه‌گذاری خودش قلم نیست؛ با خودِ عملیات نشان داده می‌شود
      if (t.paymentKind === 'سرمایه‌گذاری') continue
      const owner = mirrorOwner.get(String(t.id))
      if (owner) {
        const arr = childrenOf.get(owner.id) || []
        arr.push(t)
        childrenOf.set(owner.id, arr)
        continue
      }
      // متناظرِ بی‌صاحب (عملیاتش حذف شده یا رکوردِ قدیمی) — فقط‌خواندنی
      if (t.paymentKind === 'سرمایه‌گذاری-معامله') {
        orphanMirrors.push(t)
        push(t.invoiceGroup || `tx:${t.id}`, { kind: 'mirror', tx: t }, t.date || t.createdAt)
        continue
      }
      push(t.invoiceGroup || `tx:${t.id}`, { kind: 'tx', tx: t }, t.date || t.createdAt)
    }
    for (const o of ops) {
      const atx = o.accountTxId ? allTx.find((t) => t.id === o.accountTxId) : null
      const targetInv = o.investmentId ? invs.find((i) => String(i.id) === String(o.investmentId)) : null
      const isForward = !!(o.params?.isForward ?? targetInv?.isForward)
      push(
        o.invoiceGroup || `op:${o.id}`,
        { kind: 'op', op: o, tx: atx, isForward, mirrors: childrenOf.get(o.id) || [] },
        opDate(o)
      )
    }
    return [...map.values()].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
  }
  const paidInvoices = groupInvoices(paid, invOps.filter((o) => o.status === 'paid'))
  const draftInvoices = groupInvoices(drafts, invOpDrafts)
  // اقلامِ فاکتوری که در حالِ تسویه است، همیشه از فهرستِ تازه؛ عکسِ لحظه‌ی
  // بازشدنِ پنجره ممکن است اقلامِ تازه‌ساخته (مثلِ خطِ قیمتِ نهایی) را نداشته باشد.
  const settleItems = settleGroup
    ? (draftInvoices.find((g) => g.key === settleGroup.key)?.items ?? settleGroup.items ?? null)
    : null
  const balance = getAccountBalance(contact.id, scope)
  /*
   | بازار عددهایش را با قاعده‌ی دفترِ خودش نشان می‌دهد: + یعنی ما به این
   | همکار بدهکاریم. حسابِ داخلی (balance) برای تسویه و گزارش‌ها دست‌نخورده
   | می‌ماند؛ فقط نمایش است که با ریز معامله‌ها هم‌علامت می‌شود.
   */
  const marketRial = isDashboard ? 0 : marketOwedBalance(allTx, contact.id)
  const acc = accountLabel(balance)
  // بازار: تفکیک مانده بر اساس دسته‌ی محصول (چقدر طلا، چقدر نقد، چقدر ارز)
  // بازار: مانده‌ی هر محصولِ جنسی با علامت (فروش/پرداخت سبز، خرید/دریافت قرمز)
  const goods = isDashboard || !open ? [] : marketBreakdown(allTx, contact.id)
  // تسویه‌های ثبت‌شده‌ی این مخاطب (ریز پرداخت، پرداختنی جاری، …) — قابل حذف
  const splitPayments = (open ? [...settlementsApi.forContact(contact.id, scope)] : []).sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  )

  const openEditTx = (tx) => {
    // حواله دو طرف دارد؛ ویرایشش با مودالِ حواله انجام می‌شود، نه مودالِ معامله‌ی معمولی
    if (tx.hawalaGroup) { setEditingHawala(tx); setHawalaModal(true); return }
    setEditingTx(tx); setTxModal(true)
  }
  // داشبورد: «ثبت ریز معامله» فاکتورِ چندموردی (سبد) را باز می‌کند؛ بازار مثل قبل تک‌موردی.
  const openNewTx = () => {
    if (isDashboard) { setAppendInvoice(null); setInvoiceModal(true) }
    else { setEditingTx(null); setTxModal(true) }
  }

  return (
    <div ref={cardRef} className="card overflow-hidden">
      {/* هدر مخاطب */}
      <div className="flex items-center gap-3 p-4">
        <button
          onClick={() => setOpen((o) => !o)}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-ink-850 text-gray-300 transition hover:text-gold-300"
        >
          <motion.span animate={{ rotate: open ? 180 : 0 }}>
            <ChevronDown size={18} />
          </motion.span>
        </button>

        <button onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-right">
          {/* نام کامل دیده شود — بلندش در دو خط می‌شکند، نه اینکه بریده شود */}
          <p className="break-words font-medium leading-5 text-gray-100">{contact.name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-500">
            <span className="inline-flex items-center gap-1 nums"><Phone size={11} />{toFaDigits(contact.phone || '—')}</span>
            <span className="inline-flex items-center gap-1 nums"><IdCard size={11} />{toFaDigits(contact.nationalId || '—')}</span>
          </div>
        </button>

        {/* حساب — فقط داشبورد؛ در بازار پایین‌تر با تفکیک نمایش داده می‌شود */}
        {isDashboard && (
          <div className="shrink-0 text-left">
            <p className="text-[10px] text-gray-500">حساب</p>
            <p className={`nums text-sm font-bold ${acc.tone === 'pos' ? 'text-pos' : acc.tone === 'neg' ? 'text-neg' : 'text-gray-400'}`}>
              {acc.text}
            </p>
          </div>
        )}

        {/* اکشن‌های مخاطب — زیرِ هم، تا نامِ مخاطب جای بیشتری داشته باشد */}
        <div className="flex shrink-0 flex-col items-center gap-0.5 border-r border-line pr-1">
          <button onClick={() => onEdit?.(contact)} title="ویرایش مخاطب" className="rounded-lg p-1 text-gray-400 hover:bg-white/5 hover:text-gold-300">
            <Pencil size={14} />
          </button>
          <button onClick={() => onDelete?.(contact)} title="حذف مخاطب" className="rounded-lg p-1 text-gray-400 hover:bg-neg/10 hover:text-neg">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* بخش کشویی — رندر شرطی ساده تا هنگام بسته‌شدن واقعاً از DOM برود */}
      {open && (
        <div className="anim-expand overflow-hidden border-t border-line">
            <div className="space-y-4 p-4">
              {/* دکمه‌ها */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Button variant="outline" size="sm" onClick={openNewTx}>
                  <Receipt size={15} /> {isDashboard ? 'ثبت فاکتور' : 'ثبت ریز معامله'}
                </Button>
                {!isDashboard && (
                  <Button variant="outline" size="sm" onClick={() => setHawalaModal(true)}>
                    <ArrowLeftRight size={15} /> ثبت حواله
                  </Button>
                )}
                {/* «حساب همکار» فقط برای همکارهای بازار است؛ پرسنل حسابِ خودش را
                    از «حساب‌های بانکی» می‌گیرد و اینجا جایی ندارد. */}
                {!isDashboard && !contact.isStaff && (
                  <Button variant="outline" size="sm" onClick={() => setPartnerAccModal(true)}>
                    <Landmark size={15} /> حساب همکار
                  </Button>
                )}
              </div>

              {/* بازار: مانده‌ی محصولات + حساب ریالی — مثبت یعنی ما به او بدهکاریم */}
              {!isDashboard && (goods.length > 0 || Math.abs(marketRial) > 1e-6) && (
                <div className="rounded-xl border border-line bg-ink-850/60 p-3">
                  <p className="mb-2 text-[11px] text-gold-200/90">مانده‌ی حساب (مثبت = بدهیِ ما به او، منفی = طلبِ ما)</p>
                  <div className="space-y-1.5">
                    {goods.map((b) => (
                      <div key={b.productId} className="flex items-center justify-between text-[11px]">
                        <span className="text-gray-400">{b.productName}</span>
                        <span className={`nums font-medium ${b.quantity > 0 ? 'text-pos' : 'text-neg'}`}>
                          {b.quantity > 0 ? '+' : '−'}{formatNumber(Math.abs(b.quantity), { maxFrac: 3 })}
                        </span>
                      </div>
                    ))}
                    {/* حساب ریالی — پایینِ حساب‌های دیگر */}
                    {Math.abs(marketRial) > 1e-6 && (
                      <div className="flex items-center justify-between border-t border-line pt-1.5 text-[11px]">
                        <span className="text-gray-300">ریالی</span>
                        <span className={`nums font-medium ${marketRial > 0 ? 'text-pos' : 'text-neg'}`}>
                          {marketRial > 0 ? '+' : '−'}{formatRial(Math.abs(marketRial))}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* بازار/پرسنل: حساب‌ها و پوزهای متصل به این شخص + خالصِ حسابش با مغازه */}
              {!isDashboard && <LinkedAccounts contactId={contact.id} marketRial={marketRial} />}

              {/* سرمایه‌گذاری‌های جاری (فقط داشبورد) */}
              {isDashboard && (
                <Section title="سرمایه‌گذاری‌های جاری" count={investmentGroups.length}>
                  {invs.length === 0 ? (
                    <Empty text="سرمایه‌گذاری فعالی ثبت نشده" />
                  ) : (
                    <div className="space-y-2">
                      {investmentGroups.map((g) => (
                        <InvestmentBox
                          key={g.key}
                          group={g}
                          onDeleteOrphan={(inv) =>
                            setConfirmDel({ kind: 'inv', id: inv.id, label: `سرمایه‌ی جاماندهٔ «${inv.productName}»` })
                          }
                        />
                      ))}
                    </div>
                  )}
                </Section>
              )}

              {/* ریز تراکنش‌های سرمایه‌گذاری — بخشِ کشوییِ جداگانه */}
              {isDashboard && invLogs.length > 0 && (
                <Section title="ریز تراکنش‌های سرمایه‌گذاری" count={invLogs.length} collapsible defaultOpen={false}>
                  {/* حذف ندارد: این‌ها تاریخچه‌ی خودِ فاکتورها هستند و با
                      بازگشت یا حذفِ فاکتور خودشان می‌روند */}
                  {invLogs.map((l) => (
                    <div key={l.id} className="rounded-xl border border-info/20 bg-info/5 px-2.5 py-2 sm:px-3 sm:py-2.5">
                      <p className="text-[11px] leading-5 text-gray-300 break-words sm:text-[12px]">{l.text}</p>
                      <p className="mt-0.5 text-[10px] text-gray-500 nums sm:text-[11px]">{toFaDigits(formatJalali(l.date))}</p>
                    </div>
                  ))}
                </Section>
              )}

              {/* پیش‌نویس‌ها — ریزمعامله‌ها و سرمایه‌گذاری‌ها همه یکجا (فقط داشبورد) */}
              {/* شمارش بر اساسِ خودِ فاکتورها، نه ردیف‌های خام: معامله‌ی متناظرِ
                  سرمایه‌گذاری زیرِ همان فاکتور دیده می‌شود و نباید دوباره شمرده شود */}
              {isDashboard && (
                <Section title="پیش‌نویس‌ها" count={draftInvoices.length}>
                  {drafts.length === 0 && invOpDrafts.length === 0 ? (
                    <Empty text="پیش‌نویسی وجود ندارد" />
                  ) : (
                    <div className="space-y-2">
                      {draftInvoices.map((g) => (
                        <InvoiceBox
                          key={g.key}
                          group={g}
                          draft
                          isSuper={isSuper}
                          onViewImage={setImageView}
                          onEditInvoice={(grp) => {
                            const nm = grp.items.map((it) => (it.kind === 'tx' ? it.tx?.invoiceName : it.op?.invoiceName)).find(Boolean)
                            setAppendInvoice({ key: grp.key, name: nm || '', group: grp })
                            setInvoiceModal(true)
                          }}
                          onPayAll={(items) => {
                            // جمعِ صفر یعنی چیزی برای پرداخت نمانده (کالا به کالا، تبدیل، …)
                            // → مستقیم پرداخت‌شده می‌شود و پنجره‌ی «نوع پرداخت» باز نمی‌شود.
                            const net = items.reduce((s2, it) => s2 + (it.tx ? outstanding(it.tx) : 0), 0)
                            if (Math.abs(net) < 1) {
                              const isGroup = !String(g.key).startsWith('tx:') && !String(g.key).startsWith('op:')
                              if (isGroup) {
                                settlement.invoice({ contactId: contact.id, scope, invoiceGroup: g.key, lines: [] })
                              } else {
                                // ثبتِ تکی (بدونِ فاکتور): همان اقلام را مستقیم می‌بندیم
                                const ids = items.map((it) => it.tx?.id).filter(Boolean)
                                if (ids.length) transactions.settleZeroInvoice({ contactId: contact.id, transactionIds: ids })
                              }
                              // عملیاتی که ریزمعامله‌ی حساب ندارد (سرمایه‌ی پیشین)
                              // با تسویه قطعی نمی‌شود؛ خودش باید قطعی شود.
                              for (const it of items) {
                                if (it.kind === 'op' && !it.tx) investmentOps.pay(it.op.id)
                              }
                              return
                            }
                            setSettleGroup({ items, key: g.key }); setSettleTx(null); setSettleModal(true)
                          }}
                          onDeleteItem={(it) => setConfirmDel({ kind: 'invoice-del', items: [it], label: 'این قلم از فاکتور حذف شود؟' })}
                          onAddItem={(grp) => {
                            const nm = grp.items.map((it) => (it.kind === 'tx' ? it.tx?.invoiceName : it.op?.invoiceName)).find(Boolean)
                            setAppendInvoice({ key: grp.key, name: nm || '', group: grp })
                            setInvoiceModal(true)
                          }}
                          onDelete={(items) => setConfirmDel({ kind: 'invoice-del', items, label: 'کلِ این فاکتور حذف شود؟' })}
                        />
                      ))}
                      {false && invOpDrafts.map((o) => (
                        <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-info/25 bg-info/5 px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge tone="info"><Coins size={11} /></Badge>
                            <span className="min-w-0 truncate text-[12px] text-gray-200">{toFaDigits(o.label)}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {(() => {
                              // «پرداخت» = تسویه‌ی ریزمعامله‌ی ریالیِ همین سرمایه‌گذاری (با انتخابِ روشِ پرداخت)
                              const atx = o.accountTxId ? allTx.find((t) => t.id === o.accountTxId) : null
                              return atx ? (
                                <button onClick={() => { setSettleTx(atx); setSettleModal(true) }} title="پرداخت" className="rounded-lg border border-gold-500/40 bg-gold-500/15 px-2 py-1 text-[11px] font-medium text-gold-200 hover:bg-gold-500/25">
                                  پرداخت
                                </button>
                              ) : null
                            })()}
                            <button onClick={() => { setEditingOp(o); setInvModal(true) }} title="ویرایش" className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => setConfirmDel({ kind: 'iop', id: o.id, label: 'این پیش‌نویسِ سرمایه‌گذاری' })} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Section>
              )}

              {/* تسویه‌شده‌ها — داشبورد: «فاکتورهای ثبت شده» | بازار: «لیست ریز معاملات» */}
              {/* پیش‌نویس‌های بازار — معامله‌ای که به پیش‌نویس برگردانده شده،
                  اینجا قابلِ ویرایش و پرداختِ دوباره است */}
              {!isDashboard && (
                <Section title="پیش‌نویس‌ها" count={drafts.length} collapsible defaultOpen={drafts.length > 0}>
                  {drafts.length === 0 ? (
                    <Empty text="پیش‌نویسی وجود ندارد" />
                  ) : (
                    <div className="space-y-2">
                      {drafts.map((tx) => (
                        <div key={tx.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-850/60 px-3 py-2.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={txTone(tx)}>{txLabel(tx)}</Badge>
                              <span className="truncate text-sm text-gray-300">{tx.productName}</span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-gray-500 nums">
                              میزان: {formatNumber(tx.quantity, { maxFrac: 3 })}
                              {(tx.mode === MODE.BUY || tx.mode === MODE.SELL) && ` · ${formatRial(tx.amount)}`}
                              {' · '}{toFaDigits(formatJalali(tx.date || tx.createdAt))}
                            </p>
                            {tx.values?.image && (
                              <button
                                onClick={() => setImageView(tx.values.image)}
                                className="mt-1 flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info hover:bg-white/5"
                              >
                                <ImageIcon size={11} /> مشاهده تصویر
                              </button>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              onClick={() => transactions.toPaid(tx.id)}
                              title="ثبت نهایی — اثرش روی موجودی و حساب می‌نشیند"
                              className="rounded-lg border border-gold-500/40 bg-gold-500/15 px-2 py-1 text-[11px] font-medium text-gold-200 hover:bg-gold-500/25"
                            >
                              ثبت نهایی
                            </button>
                            <button onClick={() => openEditTx(tx)} title="ویرایش" className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => setConfirmDel({ kind: 'tx', id: tx.id })} title="حذف" className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Section>
              )}

              <Section title={isDashboard ? 'فاکتورهای ثبت شده' : 'لیست ریز معاملات'} count={isDashboard ? paidInvoices.length : paid.length} collapsible defaultOpen={false}>
                {/* داشبورد: هر فاکتور یک باکسِ کشویی با همه‌ی اقلامش */}
                {isDashboard ? (
                  paidInvoices.length === 0 ? (
                    <Empty text="فاکتوری ثبت نشده" />
                  ) : (
                    <div className="space-y-2">
                      {paidInvoices.map((g) => (
                        <InvoiceBox
                          key={g.key}
                          group={g}
                          isSuper={isSuper}
                          payments={splitPayments.filter((s) => s.invoiceGroup && String(s.invoiceGroup) === String(g.key))}
                          onViewImage={setImageView}
                          onRevert={(items) => setConfirmDel({
                            kind: 'invoice-todraft',
                            items,
                            // کلید و نامِ فاکتور، تا بعد از برگشت پنجره‌ی ویرایشش باز شود
                            key: g.key,
                            name: items.map((it) => (it.kind === 'tx' ? it.tx?.invoiceName : it.op?.invoiceName)).find(Boolean) || '',
                            label: 'کلِ این فاکتور به پیش‌نویس‌ها برگردد؟ (اثراتِ پرداختش برمی‌گردد و پنجره‌ی ویرایش باز می‌شود)',
                          })}
                          onDelete={(items) => setConfirmDel({ kind: 'invoice-del', items, label: 'کلِ این فاکتور حذف شود؟' })}
                        />
                      ))}
                    </div>
                  )
                ) : paid.length === 0 ? (
                  <Empty text="معامله‌ی پرداخت‌شده‌ای نیست" />
                ) : (
                  <>
                  {paid.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between gap-2 rounded-xl border border-pos/20 bg-pos/5 px-3 py-2.5">
                      <div className="min-w-0">
                        {/* سرمایه‌گذاری: یک باکسِ واحد با عنوانِ خودِ سرمایه‌گذاری */}
                        {invOpByTxId.has(String(tx.id)) ? (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="info"><Coins size={11} /></Badge>
                              <span className="truncate text-sm text-gray-300">{toFaDigits(invOpByTxId.get(String(tx.id)).label)}</span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-gray-500 nums">
                              {formatRial(tx.amount)}{' · '}{toFaDigits(formatJalali(tx.date || tx.createdAt))}
                            </p>
                          </>
                        ) : (<>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={txTone(tx)}>{txLabel(tx)}</Badge>
                          {/* «مشتری به همکار»: عنوان به نامِ خودِ همکار است — همین
                              مخاطبی که ردیف در کارتش نشسته — نه نامِ صاحبِ کارت.
                              رکوردهای قدیمی نامِ حساب را در productName دارند. */}
                          <span className="truncate text-sm text-gray-300">
                            {tx.paymentKind === 'مشتری به همکار' ? 'مشتری به همکار' : tx.productName}
                          </span>
                          {tx.paymentKind === 'مشتری به همکار' && tx.values?.fromCustomer && (
                            <span className="text-[11px] text-info">از {tx.values.fromCustomer}</span>
                          )}
                          {/* حواله: طرفِ مقابل — «به فلان همکار» / «از فلان همکار» */}
                          {tx.values?.counterparty && (
                            <span className="text-[11px] text-info">
                              {tx.mode === MODE.PAY ? 'به' : 'از'} {tx.values.counterparty}
                            </span>
                          )}
                        </div>
                        {tx.paymentKind === 'مشتری به همکار' && <AccountDetails account={tx.values?.account} />}
                        {tx.values?.image && (
                          <button
                            onClick={() => setImageView(tx.values.image)}
                            className="mt-1 flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info hover:bg-white/5"
                          >
                            <ImageIcon size={11} /> مشاهده تصویر
                          </button>
                        )}
                        {isDashboard ? (
                          <p className="mt-0.5 text-[11px] text-gray-500 nums">
                            میزان: {formatNumber(tx.quantity, { maxFrac: 3 })}
                            {(tx.mode === MODE.BUY || tx.mode === MODE.SELL) && ` · ${formatRial(tx.amount)}`}
                            {' · '}{toFaDigits(formatJalali(tx.date || tx.createdAt))}
                          </p>
                        ) : (() => {
                          const isCash = !!BASE_TYPES[tx.baseType]?.isCash
                          const sq = marketSignedQuantity(tx)   // کالا: فروش/دریافت + ، خرید/پرداخت −
                          const sr = marketRialSigned(tx)        // ریالی: خرید + ، فروش −
                          return (
                            <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] nums">
                              {!isCash && Math.abs(sq) > 1e-9 && (
                                <span className={sq > 0 ? 'text-pos' : 'text-neg'}>
                                  {tx.productName}: {sq > 0 ? '+' : '−'}{formatNumber(Math.abs(sq), { maxFrac: 3 })}
                                </span>
                              )}
                              {isCash && (
                                <span className={sq > 0 ? 'text-pos' : 'text-neg'}>
                                  ریالی: {sq > 0 ? '+' : '−'}{formatRial(Math.abs(sq))}
                                </span>
                              )}
                              {(tx.mode === MODE.BUY || tx.mode === MODE.SELL) && (
                                <span className={sr > 0 ? 'text-pos' : 'text-neg'}>
                                  ریالی: {sr > 0 ? '+' : '−'}{formatRial(Math.abs(sr))}
                                </span>
                              )}
                              <span className="text-gray-500">{toFaDigits(formatJalali(tx.date || tx.createdAt))}</span>
                            </p>
                          )
                        })()}
                        </>)}
                      </div>
                      {/* پرداخت‌شده: «انتقال به پیش‌نویس‌ها» (به‌جای ویرایش) + حذف — فقط سوپرادمین */}
                      {isSuper && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button onClick={() => setConfirmDel({ kind: 'todraft', id: tx.id, label: 'این معامله به پیش‌نویس‌ها منتقل شود؟ (اثرات پرداخت برمی‌گردد)' })} title="انتقال به پیش‌نویس‌ها" className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
                            <Undo2 size={15} />
                          </button>
                          <button onClick={() => setConfirmDel({ kind: 'tx', id: tx.id })} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  </>
                )}
              </Section>

              {/* ریز پرداخت‌ها — فقط داشبورد (بازار ریز پرداخت ندارد) */}
              {isDashboard && splitPayments.length > 0 && (
                <Section title="ریز پرداخت‌ها" count={splitPayments.length} collapsible defaultOpen={false}>
                  {splitPayments.map((s) => (
                    <div key={s.id} className="rounded-xl border border-gold-500/25 bg-gold-500/5 px-3 py-2.5">
                      <div className="mb-1.5 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge tone="gold">{s.method || 'تسویه'}</Badge>
                          <span className="text-[10px] text-gray-500 nums">{toFaDigits(formatJalali(s.date || s.createdAt))}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="nums text-sm font-bold text-gold-300">{formatRial(s.amount)}</span>
                          <button onClick={() => setConfirmDel({ kind: 'settlement', id: s.id })} title="حذف ریز پرداخت" className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      {(s.allocations || []).some((a) => a.method) && (
                        <div className="flex flex-wrap gap-1.5">
                          {(s.allocations || []).filter((a) => a.method).map((a, i) => (
                            <span key={i} className="rounded-md border border-line bg-ink-900 px-1.5 py-0.5 text-[10px] text-gray-400 nums">
                              {a.method}: {formatRial(a.amount)}
                              {a.to ? ` — بابتِ «${a.to}»` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </Section>
              )}

            </div>
        </div>
      )}

      {/* مودال‌ها */}
      <TransactionModal
        open={txModal}
        onClose={() => setTxModal(false)}
        contactId={contact.id}
        scope={scope}
        editing={editingTx}
        onPay={() => { setSettleTx(null); setSettleGroup(null); setSettleModal(true) }}
      />
      {isDashboard && (
        <InvoiceModal
          open={invoiceModal}
          onClose={() => { setInvoiceModal(false); setAppendInvoice(null) }}
          contactId={contact.id}
          // گروهِ تازه از همین‌جا داده می‌شود، نه عکسِ لحظه‌ی بازشدن؛ تا ویرایش و
          // حذفِ اقلام داخلِ پنجره بلافاصله در فهرست دیده شود. فقط از فهرستِ
          // پیش‌نویس‌ها خوانده می‌شود، چون ویرایشِ فاکتور هم فقط برای پیش‌نویس باز
          // می‌شود؛ اگر آخرین قلمش حذف شد، فهرست خالی می‌ماند نه اینکه اقلامِ
          // پرداخت‌شده‌ی هم‌نام را نشان بدهد.
          appendTo={appendInvoice && {
            ...appendInvoice,
            group: draftInvoices.find((g) => g.key === appendInvoice.key) || { ...appendInvoice.group, items: [] },
          }}
          onPay={(groupKey) => {
            // تسویه روی همان فاکتوری می‌نشیند که همین الان ثبت/ویرایش شد؛ اقلامش
            // در لحظه‌ی نمایش از فهرستِ تازه خوانده می‌شود (پایین)، نه از عکسِ
            // پیش از ثبت — وگرنه خطِ «قیمت نهایی» که همین حالا ساخته شده در
            // مبلغِ پیشنهادی نمی‌آمد.
            setSettleTx(null)
            setSettleGroup(groupKey ? { key: groupKey } : null)
            setSettleModal(true)
          }}
        />
      )}
      {isDashboard && (
        <InvestmentModal open={invModal} onClose={() => { setInvModal(false); setEditingInv(null); setEditingOp(null) }} contactId={contact.id} editing={editingInv} editingOp={editingOp} />
      )}
      {!isDashboard && (
        <HawalaModal
          open={hawalaModal}
          onClose={() => { setHawalaModal(false); setEditingHawala(null) }}
          defaultPayerId={contact.id}
          editTx={editingHawala}
        />
      )}
      {!isDashboard && partnerAccModal && (
        <PartnerAccountsModal contact={contact} onClose={() => setPartnerAccModal(false)} />
      )}
      <SettleModal
        open={settleModal}
        onClose={() => { setSettleModal(false); setSettleTx(null); setSettleGroup(null) }}
        contactId={contact.id}
        scope={scope}
        balance={balance}
        targetTx={settleTx}
        targetTxs={settleItems ? settleItems.map((it) => it.tx).filter(Boolean) : null}
        invoiceGroup={settleGroup && !String(settleGroup.key).startsWith('tx:') && !String(settleGroup.key).startsWith('op:') ? settleGroup.key : null}
      />
      <ImageViewer src={imageView} onClose={() => setImageView(null)} />
      <ConfirmBar
        open={!!confirmDel}
        message={
          confirmDel?.kind === 'invoice-todraft' || confirmDel?.kind === 'invoice-del' ? confirmDel?.label
          : confirmDel?.kind === 'todraft' ? confirmDel?.label
          : confirmDel?.kind === 'iop-todraft' ? confirmDel?.label
          : confirmDel?.kind === 'settlement' ? 'این ریز پرداخت حذف و اثرش روی حساب برگردانده می‌شود. مطمئنید؟'
          : confirmDel?.kind === 'inv' ? `${confirmDel?.label} حذف می‌شود. مطمئنید؟`
          : confirmDel?.kind === 'iop' ? `${confirmDel?.label} حذف می‌شود. مطمئنید؟`
          : confirmDel?.kind === 'ilog' ? 'این ریز تراکنش از بایگانی حذف می‌شود. مطمئنید؟'
          : 'این ریز معامله به بایگانی منتقل می‌شود. مطمئنید؟'
        }
        confirmText={
          confirmDel?.kind === 'invoice-todraft' ? 'بازگشت فاکتور'
          : confirmDel?.kind === 'invoice-del' ? 'حذف فاکتور'
          : confirmDel?.kind === 'todraft' ? 'انتقال به پیش‌نویس‌ها'
          : confirmDel?.kind === 'iop-todraft' ? 'بازگشت به پیش‌نویس'
          : confirmDel?.kind === 'tx' || !confirmDel?.kind ? 'حذف و بایگانی' : 'حذف'
        }
        danger={confirmDel?.kind !== 'todraft' && confirmDel?.kind !== 'iop-todraft' && confirmDel?.kind !== 'invoice-todraft'}
        onConfirm={async () => {
          const c = confirmDel
          setConfirmDel(null)
          setActionError('')
          /*
           | اقلامِ یک فاکتور باید پشتِ سرِ هم و با انتظار برگردند/حذف شوند، نه
           | همه با هم رها. هر نوشتن خودش کش را تازه می‌کند و وقتی چندتایی باهم
           | رها شوند، تازه‌سازی‌ها مسابقه می‌دهند: یکی که زودتر شروع شده دیرتر
           | می‌نشیند و نسخه‌ی قدیمی را برمی‌گرداند — آن‌وقت فاکتور روی سرور
           | برگشته ولی در صفحه هنوز سرِ جایش دیده می‌شود.
           | beginBatch/endBatch هم باعث می‌شود در پایان فقط یک تازه‌سازی بخورد.
           |
           | خطای سرور هم باید دیده شود: پیامِ «اول این‌ها را برگردانید» پیش از
           | این بی‌صدا دور ریخته می‌شد و کاربر فقط می‌دید دکمه کاری نکرد.
           */
          try {
            if (c?.kind === 'invoice-todraft') {
              beginBatch()
              try {
                for (const it of c.items) {
                  // چرخه‌ی پیش‌نویس/پرداختِ سرمایه‌گذاری معمولاً روی ریزمعامله‌ی حسابش
                  // سوار است؛ اگر آن ریزمعامله نباشد، خودِ عملیات برگردانده می‌شود.
                  if (it.kind === 'op' && !it.tx) await investmentOps.toDraft(it.op.id)
                  else if (it.tx) await transactions.toDraft(it.tx.id)
                }
              } finally {
                await endBatch()
              }
              /*
               | برگشت تقریباً همیشه برای اصلاحِ همان فاکتور است، پس در جا
               | پنجره‌ی ویرایشش باز می‌شود — نه اینکه کاربر برود در
               | «پیش‌نویس‌ها» پیدایش کند و دکمه‌ی ویرایش را بزند.
               | گروه از فهرستِ تازه خوانده می‌شود (appendTo در پایین).
               */
              if (c.key && !String(c.key).startsWith('tx:') && !String(c.key).startsWith('op:')) {
                setAppendInvoice({ key: c.key, name: c.name || '', group: { key: c.key, items: [] } })
                setInvoiceModal(true)
              }
            }
            else if (c?.kind === 'invoice-del') {
              beginBatch()
              try {
                for (const it of c.items) {
                  if (it.kind === 'op') await investmentOps.remove(it.op.id)
                  else await transactions.remove(it.tx.id)
                }
              } finally {
                await endBatch()
              }
            }
            else if (c?.kind === 'todraft') {
              await transactions.toDraft(c.id)
              /*
               | برگشت تقریباً همیشه برای اصلاحِ همان معامله است، پس در جا
               | پنجره‌ی ویرایشش باز می‌شود — همان میان‌بُری که فاکتورِ داشبورد
               | دارد. ردیف از فهرستِ تازه خوانده می‌شود، نه از عکسِ این رندر،
               | وگرنه هنوز «پرداخت‌شده» دیده می‌شد و فرمِ ویرایش فرق می‌کرد.
               */
              // این‌جا خودِ ردیفِ تازه خوانده می‌شود، پس باید تازه‌سازی نشسته باشد
              await afterRefresh()
              const fresh = transactions.list(scope).find((t) => String(t.id) === String(c.id))
              if (fresh) openEditTx(fresh)
            }
            else if (c?.kind === 'iop-todraft') await investmentOps.toDraft(c.id)
            else if (c?.kind === 'iop') await investmentOps.remove(c.id)
            else if (c?.kind === 'settlement') await settlementsApi.remove(c.id)
            else if (c?.kind === 'inv') await investments.remove(c.id)
            else if (c?.kind === 'ilog') await investmentLogs.remove(c.id)
            else await transactions.remove(c.id) // tx یا شکل قدیمی
          } catch (e) {
            setActionError(e?.message || 'انجام نشد؛ دوباره تلاش کنید.')
          }
        }}
        onCancel={() => setConfirmDel(null)}
      />
      {actionError && (
        <div className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-xl border border-neg/40 bg-ink-900 px-3.5 py-3 shadow-xl">
          <p className="text-[12px] leading-6 text-neg">{actionError}</p>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="mt-2 rounded-lg border border-line px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5"
          >
            باشه
          </button>
        </div>
      )}
    </div>
  )
}

const emptyPartnerAcc = { holderName: '', sheba: '', accountNumber: '' }

/** نامِ صاحبِ حساب — رکوردهای قدیمی name/family جدا داشتند */
export function accHolder(a) {
  return (a?.holderName || [a?.name, a?.family].filter(Boolean).join(' ') || '').trim()
}

/**
 * «حسابِ مقصد» به‌صورتِ کشویی.
 *
 * نامِ صاحبِ کارت جای نامِ همکار را نمی‌گیرد — همکار همان مخاطبی است که این ردیف
 * در کارتش نشسته. پس فقط با یک کلیک باز می‌شود که ببینند پول به کدام حساب رفت.
 */
function AccountDetails({ account, label = 'حسابِ مقصد' }) {
  const [open, setOpen] = useState(false)
  if (!account) return null
  const holder = accHolder(account)

  return (
    <div className="mt-1">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info transition hover:bg-white/5"
      >
        <motion.span animate={{ rotate: open ? 180 : 0 }} className="inline-flex"><ChevronDown size={11} /></motion.span>
        {label}
      </button>
      {open && (
        <div className="anim-expand mt-1 space-y-0.5 rounded-lg border border-line bg-ink-900/60 px-2.5 py-2 text-[10px]">
          {holder && <p className="text-gray-300">به نامِ {holder}</p>}
          {account.accountNumber && <p className="nums text-gray-400" dir="ltr">کارت/حساب: {toFaDigits(formatAccountNumber(account.accountNumber))}</p>}
          {account.sheba && <p className="nums text-gray-400" dir="ltr">شبا: {toFaDigits(formatSheba(account.sheba))}</p>}
          <div className="pt-1"><ShareAccount account={account} /></div>
        </div>
      )}
    </div>
  )
}

/**
 * خطوطِ پرداختِ یک فاکتور — از روی تسویه‌های وصل‌شده به همان فاکتور.
 * تسویه‌ی چندروشی (ریز پرداخت) هر روشش یک خط می‌شود.
 */
function paymentLines(payments, partners) {
  const lines = []
  for (const s of payments || []) {
    const allocs = s.allocations?.length ? s.allocations : [{ method: s.method, amount: s.amount }]
    for (const a of allocs) {
      const amount = Number(a.amount) || 0
      if (amount <= 0) continue
      lines.push({
        method: a.method || s.method || '—',
        amount,
        // رکوردهای قدیمی نامِ همکار را ذخیره نکرده‌اند؛ از روی شناسه پیدا می‌شود
        partnerName: a.partnerName || partners.find((c) => String(c.id) === String(a.partnerId))?.name || '',
        account: a.account || null,
      })
    }
  }
  return lines
}

/** «چطور پرداخت شد» — زیرِ اقلامِ یک فاکتورِ پرداخت‌شده. */
function InvoicePayments({ payments }) {
  const partners = contactsApi.list('market')
  const lines = paymentLines(payments, partners)
  if (!lines.length) return null

  return (
    <div className="rounded-lg border border-gold-500/20 bg-gold-500/5 px-3 py-2">
      <p className="mb-1.5 text-[10px] text-gold-200/80">چطور پرداخت شد</p>
      <div className="space-y-1.5">
        {lines.map((l, i) => (
          <div key={i}>
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[11px] text-gray-200">
                {l.method}
                {l.partnerName && <span className="text-info"> — {l.partnerName}</span>}
              </span>
              <span className="nums shrink-0 text-[11px] text-gray-400">{formatRial(l.amount)}</span>
            </div>
            {l.account && <AccountDetails account={l.account} />}
          </div>
        ))}
      </div>
    </div>
  )
}

// مدیریت حساب‌های بانکیِ یک همکار (بازاری) — ذخیره روی خودِ مخاطب
function PartnerAccountsModal({ contact, onClose }) {
  const [list, setList] = useState(contact.partnerAccounts || [])
  const [form, setForm] = useState(emptyPartnerAcc)
  const add = () => {
    if (!form.holderName.trim()) return
    const next = [...list, { ...form }]
    setList(next)
    contactsApi.update(contact.id, { partnerAccounts: next })
    setForm(emptyPartnerAcc)
  }
  const remove = (i) => {
    const next = list.filter((_, j) => j !== i)
    setList(next)
    contactsApi.update(contact.id, { partnerAccounts: next })
  }
  return (
    <Modal open onClose={onClose} title={`حساب‌های همکار «${contact.name}»`}>
      <div className="space-y-3">
        {list.length > 0 && (
          <div className="space-y-2">
            {list.map((a, i) => (
              <div key={i} className="flex items-center justify-between rounded-xl border border-line bg-ink-850 p-3 text-[11px]">
                <div className="min-w-0">
                  <p className="text-gray-200">{accHolder(a)}</p>
                  <p className="text-gray-500 nums" dir="ltr">
                    {toFaDigits(a.accountNumber ? formatAccountNumber(a.accountNumber) : formatSheba(a.sheba))}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <ShareAccount account={a} />
                  <button onClick={() => remove(i)} className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2 rounded-xl border border-line bg-ink-850/60 p-3">
          <Field label="نام و نام خانوادگی">
            <Input value={form.holderName} onChange={(e) => setForm({ ...form, holderName: e.target.value })} placeholder="مثلاً علی رضایی" />
          </Field>
          {/* هر دو یک‌شکل گروه‌بندی می‌شوند: دو رقمِ اول جدا، بعد چهارتا‌چهارتا */}
          <Field label="شماره شبا" hint="بدونِ IR">
            <Input
              dir="ltr"
              value={toFaDigits(formatAccountNumber(form.sheba))}
              onChange={(e) => setForm({ ...form, sheba: normalizeSheba(e.target.value) })}
              className="nums tracking-wider"
              placeholder="00 0000 0000 0000 0000 0000"
            />
          </Field>
          <Field label="شماره حساب">
            <Input
              dir="ltr"
              value={toFaDigits(formatAccountNumber(form.accountNumber))}
              onChange={(e) => setForm({ ...form, accountNumber: onlyDigits(e.target.value, 30) })}
              className="nums tracking-wider"
            />
          </Field>
          <Button size="sm" className="w-full" onClick={add} disabled={!form.holderName.trim()}><Plus size={14} /> افزودن حساب</Button>
        </div>
      </div>
    </Modal>
  )
}
function Section({ title, count, children, collapsible = false, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  if (collapsible) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mb-2 flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-right hover:bg-white/5"
        >
          <ChevronLeft size={14} className={`text-gray-500 transition ${open ? '-rotate-90' : ''}`} />
          <h4 className="text-xs font-semibold text-gold-200/90">{title}</h4>
          <span className="rounded-md bg-white/5 px-1.5 text-[10px] text-gray-400 nums">{toFaDigits(count)}</span>
        </button>
        {open && <div className="space-y-2">{children}</div>}
      </div>
    )
  }
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-xs font-semibold text-gold-200/90">{title}</h4>
        <span className="rounded-md bg-white/5 px-1.5 text-[10px] text-gray-400 nums">{toFaDigits(count)}</span>
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

function Empty({ text }) {
  return <p className="rounded-xl border border-dashed border-line px-3 py-3 text-center text-[11px] text-gray-600">{text}</p>
}

// باکس یک سرمایه‌گذاری: مشخصات + ویرایش/حذف (ریز تراکنش‌ها به بخشِ اصلیِ «ریز تراکنش‌ها» رفتند)
/**
 * یک فاکتورِ ثبت‌شده — باکسِ کشویی که با باز شدن، همه‌ی اقلامش را با جزئیات
 * (چه چیزی، چه مقدار، چه مبلغی، چه تاریخی) نشان می‌دهد.
 */
// مبلغِ نمایشیِ یک ریزمعامله. معامله‌های متناظرِ سرمایه‌گذاری amount = ۰ دارند تا
// روی حسابِ مشتری اثر نگذارند، پس مبلغِ واقعی‌شان در values.displayAmount نگه داشته می‌شود.
// برچسبِ معامله‌های متناظرِ سرمایه‌گذاری. اینها معامله‌ی عادی نیستند؛
// «بستانکاری» ثبت می‌شوند و اگر سرمایه‌گذاری سلف باشد «سلف».
/**
 * تاریخِ یک عملیاتِ سرمایه‌گذاری برای نمایش: همان تاریخی که کاربر در فرم زده
 * (تاریخِ سرمایه، تبدیل، برداشت یا درآمد)؛ اگر نزده بود، لحظه‌ی ثبت.
 */
function opDate(op) {
  const p = op?.params || {}
  return p.date || p.startDate || op?.createdAt
}

function mirrorLabel(mode, isForward) {
  const kind = mode === MODE.BUY ? 'خرید' : 'فروش'
  return isForward ? `${kind} سلف` : `${kind} بستانکاری`
}

function txDisplayAmount(tx) {
  const a = Number(tx?.amount) || 0
  if (a) return a
  return Number(tx?.values?.displayAmount) || 0
}

function InvoiceBox({ group, isSuper, onRevert, onDelete, draft = false, onPayAll, onDeleteItem, onAddItem, onEditInvoice, onViewImage, payments = [] }) {
  const [open, setOpen] = useState(draft) // پیش‌نویس‌ها پیش‌فرض باز
  const items = group.items
  // پرداخت با «مشتری به همکار» در سرتیترِ فاکتور هم دیده شود، نه فقط بعد از بازکردن
  const viaPartner = paymentLines(payments, contactsApi.list('market')).find((l) => l.partnerName)
  // توضیحاتِ فاکتور (روی اقلامش ذخیره می‌شود) — و برای فاکتورهای قدیمی، توضیحی
  // که آن موقع هنگامِ پرداخت نوشته شده بود
  const notes = [...new Set([
    ...items.map((it) => (it.tx?.invoiceNote || it.op?.invoiceNote || '').trim()),
    ...payments.map((p) => (p.note || '').trim()),
  ].filter(Boolean))]
  // خلاصه‌ی اقلام برای سرتیتر — پیش از بازکردن معلوم باشد فاکتور چیست:
  // خرید، فروش، افزودن به سرمایه، برداشت… (خطِ «قیمت نهایی» قلم نیست)
  const allProducts = productsApi.list()
  const allInvs = investments.list()
  const summary = items
    .filter((it) => !(it.kind === 'tx' && it.tx?.paymentKind === 'تخفیف') && it.kind !== 'mirror')
    .map((it) => ({
      kind: it.kind,
      text: it.kind === 'op' ? describeOp(it.op, allProducts, allInvs) : describeTx(it.tx),
    }))
  // نامِ دلخواهِ فاکتور (اگر موقعِ ثبت وارد شده باشد)
  const invName = items.map((i) => (i.kind === 'tx' ? i.tx?.invoiceName : i.op?.invoiceName)).find(Boolean)
  // جمعِ فاکتور دقیقاً با همان قاعده‌ی حسابِ مشتری: خرید ‎−‎ ، فروش ‎+‎ ، ریالی دریافت ‎+‎ / پرداخت ‎−
  // (معامله‌های متناظرِ سرمایه‌گذاری amount = ۰ دارند، پس خودبه‌خود در جمع نمی‌آیند)
  const total = items.reduce((sum, it) => sum + (it.tx ? signedContribution(it.tx) : 0), 0)
  const txs = items.filter((i) => i.kind === 'tx').map((i) => i.tx)
  const ops = items.filter((i) => i.kind === 'op').map((i) => i.op)

  return (
    <div className={`rounded-xl border ${draft ? 'border-line bg-ink-850/60' : 'border-pos/20 bg-pos/5'}`}>
      <div className="px-3 py-2.5">
       <div className="flex items-center gap-2">
        <button onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-2 text-right">
          <motion.span animate={{ rotate: open ? 180 : 0 }} className="shrink-0 text-gray-400">
            <ChevronDown size={16} />
          </motion.span>
          <Badge tone="gold"><Receipt size={11} /></Badge>
          <span className="min-w-0 truncate text-[12px] text-gray-200">
            {invName ? `${invName} — ` : 'فاکتور — '}{toFaDigits(items.length)} قلم
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {draft && onEditInvoice && (
            <button onClick={() => onEditInvoice(group)} title="ویرایش کلِ فاکتور" className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
              <Pencil size={15} />
            </button>
          )}
          {draft && onPayAll && (
            <button onClick={() => onPayAll(items)} title="پرداخت کلِ فاکتور" className="rounded-lg border border-gold-500/40 bg-gold-500/15 px-2 py-1 text-[11px] font-medium text-gold-200 hover:bg-gold-500/25">
              پرداخت فاکتور
            </button>
          )}
          {!draft && isSuper && (
            <button onClick={() => onRevert(items)} title="بازگشت کلِ فاکتور به پیش‌نویس" className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300">
              <Undo2 size={15} />
            </button>
          )}
          {(draft || isSuper) && (
            <button onClick={() => onDelete(items)} title="حذف فاکتور" className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg">
              <Trash2 size={15} />
            </button>
          )}
        </div>
       </div>
       {/* جمع و تاریخ — یک پله پایین‌تر تا با دکمه‌ها قاطی نشود */}
       <div className="mt-1.5 flex items-center justify-between gap-2 pr-6">
         <span className="text-[10px] text-gray-500 nums">{toFaDigits(formatJalali(group.date))}</span>
         <span className="nums text-sm font-bold text-gold-300">{formatRial(total)}</span>
       </div>
       {viaPartner && (
         <p className="mt-1 pr-6 text-[10px] text-info">
           پرداخت‌شده با «{viaPartner.method}» — {viaPartner.partnerName}
         </p>
       )}
       {/* توضیحاتی که موقعِ پرداخت نوشته شده */}
       {notes.map((t, i) => (
         <p key={i} className="mt-1 whitespace-pre-wrap pr-6 text-[11px] leading-5 text-gold-200/90">
           توضیحات: {t}
         </p>
       ))}
       {/* بسته که هست، اقلامش در یک نگاه */}
       {!open && summary.length > 0 && (
         <div className="mt-1.5 flex flex-wrap gap-1 pr-6">
           {summary.slice(0, 3).map((x, i) => (
             <span
               key={i}
               className={`max-w-full truncate rounded-md px-1.5 py-0.5 text-[10px] ${
                 x.kind === 'op' ? 'bg-info/10 text-info' : 'bg-white/5 text-gray-300'
               }`}
             >
               {toFaDigits(x.text)}
             </span>
           ))}
           {summary.length > 3 && (
             <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-gray-500">
               +{toFaDigits(summary.length - 3)} قلمِ دیگر
             </span>
           )}
         </div>
       )}
      </div>

      {/* جزئیاتِ اقلام */}
      {open && (
        <div className="anim-expand space-y-2 border-t border-line px-3 py-2.5">
          {items.map((it, i) => (
            <div key={i} className="rounded-lg border border-line bg-ink-850/60 px-3 py-2">
              {draft && it.kind !== 'mirror' && (
                <div className="mb-1.5 flex items-center justify-end gap-1">
                  <button
                    onClick={() => onDeleteItem?.(it)}
                    title="حذف این قلم"
                    className="rounded-lg p-1 text-gray-400 hover:bg-neg/10 hover:text-neg"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
              {it.kind === 'tx' || it.kind === 'mirror' ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={txTone(it.tx)}>{txLabel(it.tx)}</Badge>
                    <span className="truncate text-[12px] text-gray-200">{it.tx.productName}</span>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-gray-500 nums">
                    <span>
                      {/* تاریخ این‌جا نمی‌آید: یکی است و بالای خودِ فاکتور نوشته شده */}
                      میزان: {formatNumber(it.tx.quantity, { maxFrac: 3 })}
                      {(it.tx.mode === MODE.BUY || it.tx.mode === MODE.SELL) &&
                        ` · مبلغ: ${formatRial(txDisplayAmount(it.tx))}`}
                    </span>
                    {it.tx.values?.image && (
                      <button
                        onClick={() => onViewImage?.(it.tx.values.image)}
                        className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info hover:bg-white/5"
                      >
                        <ImageIcon size={11} /> مشاهده تصویر
                      </button>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="info"><Coins size={11} /></Badge>
                    <span className="truncate text-[12px] text-gray-200">{toFaDigits(describeOp(it.op, allProducts, allInvs))}</span>
                    {it.op?.status === 'suspended' && <Badge tone="gold">معلق</Badge>}
                  </div>
                  {it.op?.status === 'suspended' && (
                    <p className="mt-1 text-[10px] leading-5 text-gold-200/80">
                      فاکتورِ سرمایه‌ای که این روی آن نشسته بود برگشت خورده؛ با ثبتِ دوباره‌ی
                      آن فاکتور، این هم خودش دوباره اعمال می‌شود.
                    </p>
                  )}
                  {/* تاریخ و دکمه‌ی تصویر در یک خط، تا فضای باکس هدر نرود */}
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-gray-500 nums">
                    {it.tx && Number(it.tx.amount) > 0 ? `${formatRial(it.tx.amount)} · ` : ''}
                    {toFaDigits(formatJalali(opDate(it.op)))}
                    {it.op.params?.image && (
                      <button
                        onClick={() => onViewImage?.(it.op.params.image)}
                        className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info hover:bg-white/5"
                      >
                        <ImageIcon size={11} /> مشاهده تصویر
                      </button>
                    )}
                  </p>

                  {/* معامله‌های ثبت‌شده‌ی همین سرمایه‌گذاری — درخت‌وار زیرِ خودش */}
                  {(it.mirrors || []).length > 0 && (
                    <div className="mt-2 pr-2">
                      <p className="mb-1 text-[10px] text-gray-500">معامله‌های ثبت‌شده برای این سرمایه‌گذاری:</p>
                      <div className="relative space-y-1 pr-3">
                        {/* خطِ عمودیِ درخت */}
                        <span className="absolute right-0 top-0 h-full w-px bg-line" />
                        {it.mirrors.map((m) => (
                          <div key={m.id} className="relative flex items-center gap-1.5 pr-3">
                            {/* شاخهٔ افقی */}
                            <span className="absolute right-0 top-1/2 h-px w-3 bg-line" />
                            <span
                              className={`shrink-0 rounded-md border px-1.5 py-px text-[9px] ${
                                m.mode === MODE.BUY
                                  ? 'border-pos/30 bg-pos/10 text-pos'
                                  : 'border-gold-500/30 bg-gold-500/10 text-gold-300'
                              }`}
                            >
                              {mirrorLabel(m.mode, it.isForward)}
                            </span>
                            <span className="min-w-0 truncate text-[10px] text-gray-400">{m.productName}</span>
                            <span className="shrink-0 text-[9px] text-gray-500 nums">
                              {formatNumber(m.quantity, { maxFrac: 3 })}
                              {txDisplayAmount(m) > 0 && ` · ${formatRial(txDisplayAmount(m))}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
          {draft && onAddItem && (
            <Button variant="ghost" size="sm" className="w-full" onClick={() => onAddItem(group)}>
              <Plus size={14} /> افزودن مورد به این فاکتور
            </Button>
          )}
          {!draft && <InvoicePayments payments={payments} />}
          {!draft && (
            <p className="text-[10px] leading-5 text-gray-500">
              برای اصلاح، اول فاکتور را با دکمه‌ی بازگشت به «پیش‌نویس‌ها» ببرید؛ آنجا می‌توانید قلمی را حذف یا اضافه کنید.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * سرمایه‌های یک محصول در یک باکس: بالا جمعِ کل، پایین ریزِ هر سرمایه با درصدِ
 * خودش. در سامانه جدا می‌مانند (هرکدام درصد و درآمدِ خودش را دارد) و فقط
 * نمایششان یکی شده است.
 *
 * ویرایش/حذفِ مستقیم اینجا نیست: تغییر باید از راهِ فاکتورِ خودش انجام شود.
 * استثنا فقط سرمایه‌ی «جامانده» است — سرمایه‌ای که هیچ فاکتوری پشتش نیست و جز
 * از اینجا راهی برای برداشتنش نمی‌ماند.
 */
function InvestmentBox({ group, onDeleteOrphan }) {
  const { rows, name, total, income, single } = group
  return (
    <div className="rounded-xl border border-line bg-ink-850/60 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium text-gray-100">{name}</span>
            {single && (rows[0].isForward
              ? <Badge tone="info">سلف</Badge>
              : <Badge tone="gold">{toFaDigits(formatNumber(rateAt(rows[0]), { maxFrac: 3 }))}٪{rows[0].autoRate ? ' خودکار' : ''}</Badge>)}
          </div>
          <p className="mt-1 text-[11px] text-gray-500 nums">
            مقدار: <span className="text-gray-300">{formatQty(rows[0], total)}</span>
            {/* formatIncome نه formatQty: درآمدِ ریالی باید گِردشده دیده شود،
                وگرنه همان‌جا عددِ خرده‌دار (۳۴٬۵۷۶٬۶۱۲) به چشم می‌خورد */}
            {' · '}درآمد: <span className={income < 0 ? 'text-neg' : 'text-pos'}>{formatIncome(rows[0], income)}</span>
          </p>

          {/* ریزِ سرمایه‌ها — وقتی بیش از یکی باشند */}
          {!single && (
            <div className="mt-2 space-y-1 border-t border-line pt-2">
              {rows.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-2 text-[11px] nums">
                  <span className="flex items-center gap-1.5 text-gray-400">
                    {inv.isForward
                      ? <Badge tone="info">سلف</Badge>
                      : <Badge tone="gold">{toFaDigits(formatNumber(rateAt(inv), { maxFrac: 3 }))}٪{inv.autoRate ? ' خودکار' : ''}</Badge>}
                    <span className="text-gray-300">{formatQty(inv, inv.amount)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-gray-500">
                      درآمد: <span className={Number(inv.income) < 0 ? 'text-neg' : 'text-pos'}>{formatIncome(inv, inv.income)}</span>
                    </span>
                    {inv.linked === false && (
                      <button
                        onClick={() => onDeleteOrphan?.(inv)}
                        title="این سرمایه به هیچ فاکتوری وصل نیست — حذف شود"
                        className="rounded-lg p-1 text-gray-500 hover:bg-neg/10 hover:text-neg"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* سرمایه‌ی جامانده‌ی تک — دکمه‌اش کنارِ خودش */}
          {single && rows[0].linked === false && (
            <button
              onClick={() => onDeleteOrphan?.(rows[0])}
              className="mt-1.5 flex items-center gap-1 text-[11px] text-gray-500 hover:text-neg"
            >
              <Trash2 size={12} /> این سرمایه به هیچ فاکتوری وصل نیست — حذف
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

