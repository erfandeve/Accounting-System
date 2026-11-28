import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3, TrendingUp, TrendingDown, ShoppingCart, Tag, Users, Wallet, Receipt,
  FileText, CheckCircle2, UserCog, ArrowUpDown, ArrowUp, ArrowDown, Loader2,
} from 'lucide-react'
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import PageHeader from '../components/PageHeader'
import { Select } from '../components/ui'
import JalaliDatePicker from '../components/JalaliDatePicker'
import MovementsModal from '../components/MovementsModal'
import { getReport, reports, products as productsApi } from '../api'
import { useDB } from '../hooks/useDB'
import { formatRial, formatNumber, abbreviate, toFaDigits } from '../lib/format'
import { toJalali, jalaliToISO, daysInJalaliMonth, formatJalali } from '../lib/jalali'
import { BASE_TYPES, sortProducts, sortCategories, categoryLabel } from '../domain/products'
import { qtyParts, formatQty } from '../domain/investmentDisplay'

// ── بازه‌های آماده (همه بر اساسِ تقویمِ شمسی) ──
function presetRange(id) {
  const now = new Date()
  const { jy, jm, jd } = toJalali(now)
  const today = jalaliToISO(jy, jm, jd)
  if (id === 'today') return { from: today, to: today }
  if (id === 'month') return { from: jalaliToISO(jy, jm, 1), to: today }
  if (id === 'lastMonth') {
    const y = jm === 1 ? jy - 1 : jy
    const m = jm === 1 ? 12 : jm - 1
    return { from: jalaliToISO(y, m, 1), to: jalaliToISO(y, m, daysInJalaliMonth(y, m)) }
  }
  if (id === '3m') return { from: new Date(now.getTime() - 90 * 86400000).toISOString(), to: today }
  if (id === 'year') return { from: jalaliToISO(jy, 1, 1), to: today }
  return { from: null, to: null }
}
const PRESETS = [
  { id: 'today', label: 'امروز' },
  { id: 'month', label: 'این ماه' },
  { id: 'lastMonth', label: 'ماهِ قبل' },
  { id: '3m', label: '۳ ماهِ اخیر' },
  { id: 'year', label: 'امسال' },
]

// ستون‌های جدولِ محصولات — هر کدام قابلِ مرتب‌سازی
const COLUMNS = [
  { key: 'name', label: 'محصول', align: 'right' },
  { key: 'soldQty', label: 'فروش (مقدار)' },
  { key: 'soldAmount', label: 'فروش (مبلغ)' },
  { key: 'boughtQty', label: 'خرید (مقدار)' },
  { key: 'boughtAmount', label: 'خرید (مبلغ)' },
  { key: 'stock', label: 'موجودیِ فعلی' },
]

/**
 * گزارشات.
 *
 * بالای صفحه بازه‌ی تاریخ است (با چند بازه‌ی آماده) و همه‌ی ارقامِ خرید و فروش،
 * هزینه و سود و جدولِ محصولات برای همان بازه‌اند. آمارِ «وضعیتِ فعلی» (موجودی،
 * تعدادها) به بازه وابسته نیست. جدولِ محصولات را می‌شود بر اساسِ دسته یا یک
 * محصولِ خاص فیلتر و روی هر ستون مرتب کرد.
 */
export default function Reports() {
  useDB()
  const r = getReport()
  const prods = productsApi.list()

  const [preset, setPreset] = useState('month')
  const [range, setRange] = useState(() => presetRange('month'))
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [cat, setCat] = useState('')
  const [productId, setProductId] = useState('')
  const [sort, setSort] = useState({ key: 'soldAmount', dir: 'desc' })

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    reports.range(range)
      .then((d) => { if (alive) setData(d) })
      .catch((e) => { if (alive) setError(e?.message || 'گزارش خوانده نشد') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [range.from, range.to]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickPreset = (id) => { setPreset(id); setRange(presetRange(id)) }
  const pickDate = (side, iso) => { setPreset(''); setRange((x) => ({ ...x, [side]: iso })) }

  // محصولاتِ کالایی (ریالی جدا در کارتِ «موجودی ریالی» آمده)
  const goods = useMemo(() => sortProducts(prods.filter((p) => !BASE_TYPES[p.baseType]?.isCash)), [prods])
  const cats = useMemo(() => sortCategories([...new Set(goods.map((p) => p.category || 'other'))]), [goods])
  const catProducts = cat ? goods.filter((p) => (p.category || 'other') === cat) : goods

  const rows = useMemo(() => {
    const byId = new Map((data?.products || []).map((x) => [String(x.productId), x]))
    const list = (productId ? goods.filter((p) => String(p.id) === String(productId)) : catProducts).map((p) => {
      const x = byId.get(String(p.id)) || {}
      return {
        id: p.id,
        name: p.name,
        item: { productName: p.name, baseType: p.baseType },
        soldQty: x.soldQty || 0,
        soldAmount: x.soldAmount || 0,
        soldCount: x.soldCount || 0,
        boughtQty: x.boughtQty || 0,
        boughtAmount: x.boughtAmount || 0,
        boughtCount: x.boughtCount || 0,
        stock: Number(r.inventory?.[p.id]) || 0,
      }
    })
    const dir = sort.dir === 'asc' ? 1 : -1
    return list.sort((a, b) =>
      sort.key === 'name'
        ? dir * String(a.name).localeCompare(String(b.name), 'fa')
        : dir * ((a[sort.key] || 0) - (b[sort.key] || 0))
    )
  }, [data, goods, catProducts, productId, sort, r.inventory])

  const selected = productId ? rows[0] : null
  const cashId = prods.find((p) => BASE_TYPES[p.baseType]?.isCash)?.id

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))

  return (
    <div className="space-y-3">
      <PageHeader
        icon={BarChart3}
        title="گزارشات"
        subtitle={range.from ? `از ${toFaDigits(formatJalali(range.from))} تا ${toFaDigits(formatJalali(range.to || new Date()))}` : 'همه‌ی زمان‌ها'}
      />

      {/* ── بازه‌ی تاریخ ── */}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="flex flex-wrap gap-1">
          {PRESETS.map((x) => (
            <button
              key={x.id}
              onClick={() => pickPreset(x.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] transition ${
                preset === x.id ? 'border-gold-500/50 bg-gold-500/15 text-gold-200' : 'border-line text-gray-400 hover:text-gray-200'
              }`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 text-[11px] text-gray-500">
          <span>از</span>
          <div className="w-40"><JalaliDatePicker value={range.from} onChange={(iso) => pickDate('from', iso)} /></div>
          <span>تا</span>
          <div className="w-40"><JalaliDatePicker value={range.to} onChange={(iso) => pickDate('to', iso)} /></div>
          {loading && <Loader2 size={14} className="animate-spin text-gold-400" />}
        </div>
      </div>
      {error && <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] text-neg">{error}</p>}

      {/* ── ارقامِ همین بازه ── */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi icon={Tag} label="فروش" tone="text-gold-300" value={formatRial(data?.salesAmount || 0)} sub={`${toFaDigits(data?.salesCount || 0)} فروش`} />
        <Kpi icon={ShoppingCart} label="خرید" tone="text-pos" value={formatRial(data?.buysAmount || 0)} sub={`${toFaDigits(data?.buysCount || 0)} خرید`} />
        <Kpi icon={Receipt} label="هزینه‌ها" tone="text-neg" value={formatRial(data?.expenses || 0)} />
        <Kpi
          icon={(data?.profit || 0) >= 0 ? TrendingUp : TrendingDown}
          label="سود"
          tone={(data?.profit || 0) >= 0 ? 'text-pos' : 'text-neg'}
          value={formatRial(data?.profit || 0)}
          sub="فروش − خرید − هزینه"
        />
      </div>

      {/* ── وضعیتِ فعلی (به بازه بستگی ندارد) ── */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Mini icon={Wallet} label="موجودی ریالی" value={abbreviate(Number(r.inventory?.[cashId]) || 0)} />
        <Mini icon={Users} label="سرمایه‌گذارها" value={toFaDigits(r.investorCount || 0)} />
        <Mini icon={Users} label="مخاطبین" value={toFaDigits(r.contactsCount || 0)} />
        <Mini icon={UserCog} label="کاربران" value={toFaDigits(r.staffCount || 0)} />
        <Mini icon={CheckCircle2} label="پرداخت‌شده‌ها" value={toFaDigits(r.paidCount || 0)} />
        <Mini icon={FileText} label="پیش‌نویس‌ها" value={toFaDigits(r.draftCount || 0)} />
      </div>

      {/* ── محصولات ── */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <h3 className="text-[13px] font-semibold text-gold-200">معاملات و موجودی به تفکیکِ محصول</h3>
          <div className="flex gap-2">
            <Select value={cat} onChange={(e) => { setCat(e.target.value); setProductId('') }} className="!py-1.5 !text-[12px]">
              <option value="">همه‌ی دسته‌ها</option>
              {cats.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
            </Select>
            <Select value={productId} onChange={(e) => setProductId(e.target.value)} className="!py-1.5 !text-[12px]">
              <option value="">همه‌ی محصولات{cat ? `ِ ${categoryLabel(cat)}` : ''}</option>
              {catProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
        </div>

        {/* یک محصولِ خاص: خلاصه‌ی کاملش */}
        {selected && (
          <div className="grid grid-cols-2 gap-2 border-b border-line bg-ink-850/40 p-3 sm:grid-cols-4">
            <Mini label="فروش" value={formatQty(selected.item, selected.soldQty)} sub={`${formatRial(selected.soldAmount)} · ${toFaDigits(selected.soldCount)} معامله`} />
            <Mini label="خرید" value={formatQty(selected.item, selected.boughtQty)} sub={`${formatRial(selected.boughtAmount)} · ${toFaDigits(selected.boughtCount)} معامله`} />
            <Mini label="فروش منهای خرید" value={formatQty(selected.item, selected.soldQty - selected.boughtQty)} />
            <Mini label="موجودیِ فعلی" value={formatQty(selected.item, selected.stock)} tone={selected.stock < 0 ? 'text-neg' : 'text-gold-300'} />
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-line bg-ink-850/60 text-[11px] text-gray-400">
                {COLUMNS.map((c) => {
                  const active = sort.key === c.key
                  const Icon = active ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
                  return (
                    <th key={c.key} className={`whitespace-nowrap px-3 py-2 font-medium ${c.align === 'right' ? 'text-right' : 'text-left'}`}>
                      <button onClick={() => toggleSort(c.key)} className={`inline-flex items-center gap-1 ${active ? 'text-gold-200' : 'hover:text-gray-200'}`}>
                        {c.label} <Icon size={11} />
                      </button>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="nums divide-y divide-line/50">
              {rows.map((x) => (
                <tr key={x.id} className="transition hover:bg-white/[0.02]">
                  <td className="whitespace-nowrap px-3 py-1.5 text-gray-200">{qtyParts(x.item).name}</td>
                  <Num v={x.soldQty} text={formatQty(x.item, x.soldQty)} tone="text-gold-300" />
                  <Num v={x.soldAmount} text={formatRial(x.soldAmount)} />
                  <Num v={x.boughtQty} text={formatQty(x.item, x.boughtQty)} tone="text-pos" />
                  <Num v={x.boughtAmount} text={formatRial(x.boughtAmount)} />
                  <td className={`whitespace-nowrap px-3 py-1.5 text-left font-medium ${x.stock < 0 ? 'text-neg' : 'text-gray-100'}`}>
                    {formatQty(x.item, x.stock)}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={COLUMNS.length} className="px-3 py-6 text-center text-gray-500">محصولی نیست</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── ریزِ هر روشِ پرداخت ── */}
      <PaymentMethodBreakdown />

      {/* ── روندِ شش ماه ── */}
      <div className="card p-3">
        <h3 className="mb-2 text-[13px] font-semibold text-gold-200">روند ۶ ماه اخیر</h3>
        <div className="h-56 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={r.monthlySeries} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#26262f" />
              <XAxis dataKey="month" tick={{ fill: '#8a8a99', fontSize: 11, fontFamily: 'Vazirmatn' }} />
              <YAxis tickFormatter={(v) => abbreviate(v)} tick={{ fill: '#8a8a99', fontSize: 10 }} width={52} />
              <Tooltip
                contentStyle={{ background: '#0c0c0f', border: '1px solid #26262f', borderRadius: 12, fontFamily: 'Vazirmatn', direction: 'rtl' }}
                formatter={(v, name) => [formatNumber(v, { maxFrac: 0 }), name]}
              />
              <Legend wrapperStyle={{ fontFamily: 'Vazirmatn', fontSize: 11 }} />
              <Bar dataKey="خرید" fill="#34d399" radius={[3, 3, 0, 0]} />
              <Bar dataKey="فروش" fill="#e8b923" radius={[3, 3, 0, 0]} />
              <Line type="monotone" dataKey="سود" stroke="#60a5fa" strokeWidth={2} dot={{ r: 2.5 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

/**
 * ریزِ هر روشِ پرداخت — روی «کش» (یا پوز، حساب‌به‌حساب…) بزنید تا هر چیزی که با
 * آن روش جابه‌جا شده، کامل دیده شود: تسویه، معامله، کارگاه و آزمایشگاه.
 */
const METHODS = ['کش', 'پوز', 'حساب به حساب', 'پرداختنی جاری', 'مشتری به همکار', 'طلا']

function PaymentMethodBreakdown() {
  const [method, setMethod] = useState(null)

  return (
    <div className="card p-3">
      <h3 className="mb-1 text-[13px] font-semibold text-gold-200">ریزِ روش‌های پرداخت</h3>
      <p className="mb-3 text-[11px] text-gray-500">روی هر روش بزنید تا تمامِ تراکنش‌هایی که با آن انجام شده دیده شود</p>
      <div className="flex flex-wrap gap-2">
        {METHODS.map((m) => (
          <button
            key={m}
            onClick={() => setMethod(m)}
            className="rounded-xl border border-line bg-ink-850 px-3 py-2 text-[12px] text-gray-200 transition hover:border-gold-500/50 hover:text-gold-200"
          >
            {m}
          </button>
        ))}
      </div>

      <MovementsModal
        open={!!method}
        title={`تراکنش‌های «${method || ''}»`}
        subtitle="جمعِ ورودی منهای خروجی"
        load={() => reports.byMethod(method)}
        onClose={() => setMethod(null)}
      />
    </div>
  )
}

/** کارتِ عددیِ جمع‌وجور برای ارقامِ بازه */
function Kpi({ icon: Icon, label, value, sub, tone = 'text-gray-100' }) {
  return (
    <div className="card px-3 py-2.5">
      <div className="flex items-center justify-between text-[11px] text-gray-400">
        <span>{label}</span>
        {Icon && <Icon size={14} className="text-gray-500" />}
      </div>
      <p className={`mt-1 nums text-[15px] font-bold leading-6 ${tone}`}>{value}</p>
      {sub && <p className="nums text-[10px] text-gray-500">{sub}</p>}
    </div>
  )
}

/** کارتِ خیلی کوچک برای وضعیتِ فعلی و خلاصه‌ی یک محصول */
function Mini({ icon: Icon, label, value, sub, tone = 'text-gray-100' }) {
  return (
    <div className="rounded-xl border border-line bg-ink-850/60 px-2.5 py-2">
      <p className="flex items-center gap-1 text-[10px] text-gray-500">
        {Icon && <Icon size={11} />} {label}
      </p>
      <p className={`nums text-[13px] font-bold ${tone}`}>{value}</p>
      {sub && <p className="nums text-[10px] leading-4 text-gray-500">{sub}</p>}
    </div>
  )
}

/** سلولِ عددی؛ صفر کم‌رنگ تا ردیف‌های پرکار به چشم بیایند */
function Num({ v, text, tone = 'text-gray-200' }) {
  return (
    <td className={`whitespace-nowrap px-3 py-1.5 text-left ${Math.abs(v) > 1e-9 ? tone : 'text-gray-600'}`}>{text}</td>
  )
}
