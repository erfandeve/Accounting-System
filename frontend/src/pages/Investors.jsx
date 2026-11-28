import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Users, Layers, CalendarClock, Search, X, ArrowUpWideNarrow, ArrowDownWideNarrow, ChevronLeft } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { EmptyState, Input, Select } from '../components/ui'
import Pager from '../components/Pager'
import { investorsSummary } from '../api'
import { useDB } from '../hooks/useDB'
import { toFaDigits, toEnDigits } from '../lib/format'
import { formatQty, formatIncome, displayIncome, qtyParts, sumByProduct, nextMonthIncome } from '../domain/investmentDisplay'
import { BASE_TYPES } from '../domain/products'

/** تعدادِ سرمایه‌گذار در هر صفحه */
const PER_PAGE = 10

/*
 | ترتیب‌های فهرست. مقدارِ سرمایه و درآمد فقط وقتی قابلِ مقایسه‌اند که محصول
 | فیلتر شده باشد (گرم و عدد و ریال با هم مقایسه نمی‌شوند)، پس وقتی محصولی
 | انتخاب نشده، مبنا ارزشِ ریالیِ ثبت‌شده‌ی سرمایه است که برای همه یک واحد دارد.
 */
const SORTS = [
  { id: 'name', label: 'نام' },
  { id: 'capital', label: 'مقدار سرمایه' },
  { id: 'income', label: 'درآمد' },
  { id: 'rate', label: 'درصد سود' },
  { id: 'product', label: 'نوع سرمایه' },
]

/** همان کلیدی که sumByProduct با آن گروه می‌کند — تا فیلترِ محصول با جدولِ بالا یکی باشد */
function invKey(inv) {
  return BASE_TYPES[inv.baseType]?.isCash ? 'cash' : String(inv.productId ?? inv.productName)
}

/**
 * سرمایه‌گذارها — همه با هم؛ پیشین و عادی جدا نمی‌شوند.
 *
 * بالای صفحه یک جدول به تفکیکِ محصول: چه‌قدر از هر محصول سرمایه‌گذاری شده و
 * ماهِ بعد از هر محصول چه‌قدر درآمد باید بدهیم. پایینش هر سرمایه‌گذار یک کارتِ
 * کوچک با مقدار و درآمدِ هر محصولش.
 *
 * ارزشِ ریالی و «درآمد پیشین» نشان داده نمی‌شوند؛ دومی در داده‌ها برای گزارش‌گیری
 * می‌ماند.
 */
export default function Investors() {
  useDB()
  const list = investorsSummary()
  const all = list.flatMap((s) => s.items)

  const capital = sumByProduct(all, (i) => i.amount)
  const nextMonth = nextMonthIncome(all)

  const [query, setQuery] = useState('')
  const [product, setProduct] = useState('')
  const [sort, setSort] = useState('name')
  const [desc, setDesc] = useState(false)
  const [page, setPage] = useState(1)

  // فهرستِ محصولاتی که واقعاً سرمایه‌ای رویشان هست — همان کلیدی که جدولِ بالا دارد
  const products = useMemo(
    () => capital.map((r) => ({ key: r.key, label: qtyParts(r).name })),
    [capital],
  )

  // فیلترِ محصول: فقط سرمایه‌گذارهایی که از آن محصول سرمایه دارند، و کارتشان هم
  // فقط همان محصول را نشان می‌دهد. جستجو روی نام، شماره و کد ملی است.
  const filtered = useMemo(() => {
    const q = query.trim()
    const qe = toEnDigits(q)
    return list
      .map((s) => (product ? { ...s, items: s.items.filter((i) => invKey(i) === product) } : s))
      .filter((s) => s.items.length > 0)
      .filter((s) => {
        if (!q) return true
        const c = s.contact || {}
        return String(c.name || '').includes(q)
          || String(c.phone || '').includes(qe)
          || String(c.nationalId || '').includes(qe)
      })
  }, [list, query, product])

  // مرتب‌سازی. با فیلترِ محصول، مقدار و درآمد به واحدِ همان محصول‌اند؛ بدونِ آن،
  // مبنای مقایسه ارزشِ ریالیِ ثبت‌شده است تا گرم و عدد با هم جمع نشوند.
  const sorted = useMemo(() => {
    const sum = (s, f) => s.items.reduce((t, i) => t + (Number(f(i)) || 0), 0)
    const key = (s) => {
      if (sort === 'name') return String(s.contact?.name || '')
      if (sort === 'product') return qtyParts(s.items[0] || {}).name
      if (sort === 'rate') return Math.max(...s.items.map((i) => Number(i.monthlyRate) || 0), 0)
      const inRial = !product
      if (sort === 'capital') return inRial ? sum(s, (i) => i.receivedRial) : sum(s, (i) => i.amount)
      return sum(s, (i) => displayIncome(i.income))   // درآمد
    }
    const rows = [...filtered].sort((a, b) => {
      const x = key(a), y = key(b)
      return typeof x === 'string' ? x.localeCompare(String(y), 'fa') : x - y
    })
    return desc ? rows.reverse() : rows
  }, [filtered, sort, desc, product])

  const pageCount = Math.max(1, Math.ceil(sorted.length / PER_PAGE))
  const current = Math.min(page, pageCount)
  useEffect(() => {
    if (page !== current) setPage(current)
  }, [page, current])
  const pageItems = sorted.slice((current - 1) * PER_PAGE, current * PER_PAGE)

  return (
    <div>
      <PageHeader
        icon={Users}
        title="سرمایه‌گذارها"
        subtitle={
          list.length
            ? `${toFaDigits(list.length)} سرمایه‌گذار · ${toFaDigits(all.length)} سرمایه`
            : 'فهرست افراد دارای سرمایه‌گذاری فعال'
        }
      />

      {list.length === 0 ? (
        <EmptyState icon={Users} title="سرمایه‌گذاری فعالی وجود ندارد" />
      ) : (
        <>
          {/* جمعِ همه‌ی سرمایه‌ها و درآمدِ ماهِ آینده — یک جدول، هر محصول یک ردیف */}
          <ProductTable capital={capital} nextMonth={nextMonth} />

          {/* جستجو و فیلترِ محصول */}
          <div className="mb-4 flex flex-col gap-2.5 sm:flex-row">
            <div className="relative grow">
              <Search size={17} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
              <Input
                className="pr-10"
                placeholder="جستجوی سرمایه‌گذار با نام، شماره یا کد ملی…"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1) }}
              />
              {query && (
                <button onClick={() => setQuery('')} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300">
                  <X size={16} />
                </button>
              )}
            </div>
            <Select
              className="sm:w-48"
              value={product}
              onChange={(e) => { setProduct(e.target.value); setPage(1) }}
            >
              <option value="">همه‌ی محصول‌ها</option>
              {products.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </Select>
            <div className="flex gap-2">
              <Select className="grow sm:w-44" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1) }}>
                {SORTS.map((o) => <option key={o.id} value={o.id}>مرتب‌سازی: {o.label}</option>)}
              </Select>
              <button
                type="button"
                onClick={() => setDesc((v) => !v)}
                title={desc ? 'نزولی' : 'صعودی'}
                className="shrink-0 rounded-xl border border-line bg-ink-850 px-3 text-gray-300 transition hover:border-gold-500/40 hover:text-gold-200"
              >
                {desc ? <ArrowDownWideNarrow size={16} /> : <ArrowUpWideNarrow size={16} />}
              </button>
            </div>
          </div>
          {!product && (sort === 'capital' || sort === 'income') && (
            <p className="mb-3 text-[10px] leading-5 text-gray-500">
              واحدها با هم مقایسه نمی‌شوند؛ مبنای این ترتیب ارزشِ ریالیِ ثبت‌شده است.
              برای مقایسه‌ی دقیق، اول یک محصول را انتخاب کنید.
            </p>
          )}

          <div className="mb-3 text-[11px] text-gray-500 nums">
            {toFaDigits(sorted.length)} سرمایه‌گذار
            {pageCount > 1 && ` — صفحه ${toFaDigits(current)} از ${toFaDigits(pageCount)}`}
          </div>

          {/* کارتِ هر سرمایه‌گذار — کوچک و خلاصه */}
          {sorted.length === 0 ? (
            <EmptyState icon={Users} title="سرمایه‌گذاری با این مشخصات نیست" hint="جستجو یا محصولِ دیگری را امتحان کنید" />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {pageItems.map((s) => (
                <InvestorCard key={s.contactId} summary={s} />
              ))}
            </div>
          )}

          {pageCount > 1 && <Pager page={current} pageCount={pageCount} onChange={setPage} />}
        </>
      )}
    </div>
  )
}

/**
 * جدولِ محصولات: برای هر محصول، جمعِ سرمایه‌ی همه‌ی سرمایه‌گذارها و درآمدی که
 * ماهِ آینده باید از همان محصول بدهیم. محصولی که سودِ ماهانه ندارد (سلف یا
 * درصدِ صفر) در ستونِ دوم «—» دارد.
 */
function ProductTable({ capital, nextMonth }) {
  const income = new Map(nextMonth.map((r) => [r.key, r.value]))
  // محصولی که فقط در یکی از دو فهرست است هم ردیف دارد
  const rows = [...capital, ...nextMonth.filter((r) => !capital.some((c) => c.key === r.key))]

  return (
    <div className="card mb-5 overflow-hidden">
      {/* موبایل: بلوکی — جدولِ سه‌ستونه با عددهای ریالی چپ‌وراست می‌شد */}
      <div className="divide-y divide-line/60 sm:hidden">
        {rows.map((r) => {
          const inc = income.get(r.key)
          const cap = capital.find((c) => c.key === r.key)
          return (
            <div key={r.key} className="px-3 py-2">
              <p className="text-[12px] text-gray-200">{qtyParts(r).name}</p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[11px] nums">
                <span className="text-gray-600">
                  جمعِ سرمایه <span className="font-bold text-gold-300">{cap ? formatQty(r, cap.value) : '—'}</span>
                </span>
                <span className="text-gray-600">
                  درآمدِ ماهِ آینده <span className={`font-bold ${inc ? 'text-pos' : 'text-gray-600'}`}>{inc ? formatIncome(r, inc) : '—'}</span>
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="hidden sm:block">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="border-b border-line bg-ink-850/60 text-[11px] text-gray-400">
              <th className="px-4 py-2.5 text-right font-medium">
                <span className="inline-flex items-center gap-1.5"><Layers size={13} className="text-gold-400" /> محصول</span>
              </th>
              <th className="px-4 py-2.5 text-left font-medium">جمعِ سرمایه</th>
              <th className="px-4 py-2.5 text-left font-medium">
                <span className="inline-flex items-center gap-1.5"><CalendarClock size={13} className="text-pos" /> درآمدِ ماهِ آینده</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/60">
            {rows.map((r) => {
              const inc = income.get(r.key)
              const cap = capital.find((c) => c.key === r.key)
              return (
                <tr key={r.key} className="transition hover:bg-white/[0.02]">
                  <td className="px-4 py-2 text-gray-200">{qtyParts(r).name}</td>
                  <td className="nums px-4 py-2 text-left font-bold text-gold-300">{cap ? formatQty(r, cap.value) : '—'}</td>
                  <td className={`nums px-4 py-2 text-left font-bold ${inc ? 'text-pos' : 'text-gray-600'}`}>
                    {inc ? formatIncome(r, inc) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-2 text-[10px] leading-5 text-gray-500">
        درآمدِ ماهِ آینده = درصدِ ماهانه‌ی هر سرمایه روی مقدارِ فعلی‌اش، به واحدِ خودِ همان محصول. سلف سودِ ماهانه ندارد.
      </p>
    </div>
  )
}

/**
 * کارتِ یک سرمایه‌گذار: برای هر محصول یک خط — مقدار و درآمدِ فعلی.
 * دو سرمایه‌ی هم‌محصول (مثلاً با درصدِ متفاوت) در یک خط جمع می‌شوند.
 */
function InvestorCard({ summary: s }) {
  const capital = sumByProduct(s.items, (i) => i.amount)
  const income = new Map(sumByProduct(s.items, (i) => displayIncome(i.income)).map((r) => [r.key, r.value]))

  return (
    <div className="card px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        {/* نام، درِ ورود به کارتِ همان مخاطب در داشبورد است — برای ثبتِ کارِ تازه */}
        <Link
          to={`/?contact=${s.contactId}`}
          title="رفتن به کارتِ این مخاطب"
          className="min-w-0 flex-1 truncate text-[13px] font-medium text-gray-100 transition hover:text-gold-200"
        >
          {s.contact?.name || '—'}
          <ChevronLeft size={13} className="mr-0.5 inline-block align-[-2px] text-gray-500" />
        </Link>
        <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-gray-400 nums">
          {toFaDigits(s.count)} سرمایه
        </span>
      </div>

      {/*
        روی موبایل هر محصول یک بلوکِ خودش است، نه ستون‌های کنارِ هم: عددهای
        ریالی بلندند و در سه ستونِ باریک، کارت را پهن و صفحه را چپ‌وراست‌شو
        می‌کردند.
      */}
      <div className="space-y-1.5">
        {capital.map((r) => {
          const inc = income.get(r.key) || 0
          return <Row key={r.key} name={qtyParts(r).name} amount={formatQty(r, r.value)} income={formatIncome(r, inc)} neg={inc < 0} />
        })}
      </div>
    </div>
  )
}

function Row({ name, amount, income, neg }) {
  return (
    <div className="rounded-lg bg-white/[0.03] px-2 py-1.5">
      <p className="truncate text-[11px] text-gray-300">{name}</p>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[11px] nums">
        <span className="text-gray-600">
          سرمایه <span className="font-bold text-gold-300">{amount}</span>
        </span>
        <span className="text-gray-600">
          درآمد <span className={`font-bold ${neg ? 'text-neg' : 'text-pos'}`}>{income}</span>
        </span>
      </div>
    </div>
  )
}
