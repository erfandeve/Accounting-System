import { useMemo, useState } from 'react'
import { ArrowLeftRight, CreditCard, Clock, ListChecks, Wallet, Image as ImageIcon, ChevronDown } from 'lucide-react'
import { motion } from 'framer-motion'
import PageHeader from '../components/PageHeader'
import { Badge, Button, EmptyState, StatCard, Select } from '../components/ui'
import CurrentPayments from './CurrentPayments'
import SettleModal from '../components/SettleModal'
import ImageViewer from '../components/ImageViewer'
import { contacts as contactsApi, transactions as txApi, getAccountBalance } from '../api'
import { accountTransactions, signedContribution } from '../domain/account'
import { useDB } from '../hooks/useDB'
import { MODE, BASE_TYPES } from '../domain/products'
import { formatRial, formatNumber, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'

const TABS = [
  { id: 'current', label: 'پرداختنی‌های جاری', icon: CreditCard },
  { id: 'overdue', label: 'پرداختنی‌های معوق', icon: Clock },
  { id: 'ledger', label: 'لیست پرداختی‌ها', icon: ListChecks },
]

/** آیا این معامله یک سرِ ریالی دارد؟ (خرید/فروش با مبلغ، یا دریافت/پرداختِ ریالی) */
function hasRialSide(t) {
  if (t.mode === MODE.BUY || t.mode === MODE.SELL) return (Number(t.amount) || 0) !== 0
  if (BASE_TYPES[t.baseType]?.isCash) return (Number(t.quantity) || 0) !== 0
  return false
}

/** مبلغِ ریالیِ یک معامله (بی‌علامت) */
function rialOf(t) {
  if (t.mode === MODE.BUY || t.mode === MODE.SELL) return Number(t.amount) || 0
  return Number(t.quantity) || 0
}

export default function MoneyDesk() {
  useDB()
  const [tab, setTab] = useState('current')

  return (
    <div>
      <PageHeader
        icon={ArrowLeftRight}
        title="دریافت و پرداخت"
        subtitle="پرداختنی‌های جاری، حساب‌های تسویه‌نشده و همه‌ی گردش‌های ریالی"
      />

      {/* انتخابِ اینکه کدام لیست دیده شود */}
      <div className="mb-5 grid grid-cols-3 gap-2">
        {TABS.map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center transition sm:flex-row sm:justify-center ${
                active
                  ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                  : 'border-line bg-ink-850/60 text-gray-400 hover:text-gray-200'
              }`}
            >
              <Icon size={15} className="shrink-0" />
              <span className="text-[11px] font-medium leading-4 sm:text-xs">{t.label}</span>
            </button>
          )
        })}
      </div>

      {tab === 'current' && <CurrentPayments embedded />}
      {tab === 'overdue' && <Overdue />}
      {tab === 'ledger' && <Ledger />}
    </div>
  )
}

/* ─────────────── دریافتی‌های معوق ───────────────
   هر مخاطبی که حسابش صفر نشده — چه مثبت (طلبِ ما) چه منفی (بدهیِ ما).
   با جزئیاتِ ریزمعامله‌های تسویه‌نشده و امکانِ پرداخت از همین‌جا. */
function Overdue() {
  const allTx = txApi.list('dashboard')
  const marketTx = txApi.list('market')
  const [open, setOpen] = useState({})
  const [settleFor, setSettleFor] = useState(null)
  const [image, setImage] = useState(null)

  const rows = useMemo(() => {
    const out = []
    for (const scope of ['dashboard', 'market']) {
      const list = contactsApi.list(scope)
      const txs = scope === 'dashboard' ? allTx : marketTx
      for (const c of list) {
        const balance = getAccountBalance(c.id, scope)
        if (Math.abs(balance) <= 1) continue
        // داشبورد: پیش‌نویس‌ها | بازار: معامله‌های قطعی — همان‌هایی که ماندهٔ حساب را می‌سازند
        const items = accountTransactions(txs, c.id, scope).filter((t) => Math.abs(signedContribution(t)) > 1e-6)
        out.push({ contact: c, scope, balance, items })
      }
    }
    return out.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
  }, [allTx, marketTx])

  const totalOwedToUs = rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0)
  const totalWeOwe = rows.filter((r) => r.balance < 0).reduce((s, r) => s - r.balance, 0)

  if (rows.length === 0) {
    return <EmptyState icon={Clock} title="حساب معوقی نیست" hint="همه‌ی حساب‌ها تسویه شده‌اند" />
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard label="جمع طلبِ ما" tone="pos" value={formatRial(totalOwedToUs)} />
        <StatCard label="جمع بدهیِ ما" tone="neg" value={formatRial(totalWeOwe)} />
      </div>

      <div className="space-y-2">
        {rows.map((r) => {
          const key = `${r.scope}:${r.contact.id}`
          const isOpen = !!open[key]
          return (
            <div key={key} className="card overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2.5">
                <button
                  onClick={() => setOpen((o) => ({ ...o, [key]: !isOpen }))}
                  className="flex min-w-0 flex-1 items-center gap-2 text-right"
                >
                  <motion.span animate={{ rotate: isOpen ? 180 : 0 }} className="shrink-0 text-gray-400">
                    <ChevronDown size={15} />
                  </motion.span>
                  <span className="min-w-0 truncate text-[13px] text-gray-100">{r.contact.name}</span>
                  <Badge tone={r.scope === 'market' ? 'info' : 'default'}>
                    {r.scope === 'market' ? 'بازار' : 'مشتری'}
                  </Badge>
                  <Badge tone="default">{toFaDigits(r.items.length)} قلم</Badge>
                </button>
                <span className={`shrink-0 nums text-sm font-bold ${r.balance > 0 ? 'text-pos' : 'text-neg'}`}>
                  {r.balance > 0 ? '+' : '−'}{formatRial(Math.abs(r.balance))}
                </span>
                <Button size="sm" variant="outline" onClick={() => setSettleFor(r)}>
                  <Wallet size={14} /> پرداخت
                </Button>
              </div>

              {isOpen && (
                <div className="anim-expand space-y-2 border-t border-line px-3 py-2.5">
                  {r.items.length === 0 ? (
                    <p className="text-[11px] text-gray-500">ریزمعامله‌ی تسویه‌نشده‌ای ثبت نشده.</p>
                  ) : (
                    r.items.map((t) => (
                      <div key={t.id} className="rounded-lg border border-line bg-ink-850/60 px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={t.mode === MODE.BUY ? 'pos' : t.mode === MODE.SELL ? 'gold' : 'info'}>{t.mode}</Badge>
                          <span className="truncate text-[12px] text-gray-200">{t.productName}</span>
                          {t.values?.image && (
                            <button
                              onClick={() => setImage(t.values.image)}
                              className="flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info hover:bg-white/5"
                            >
                              <ImageIcon size={11} /> مشاهده تصویر
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-gray-500 nums">
                          میزان: {formatNumber(t.quantity, { maxFrac: 3 })}
                          {' · '}سهمِ حساب:{' '}
                          <span className={signedContribution(t) > 0 ? 'text-pos' : 'text-neg'}>
                            {formatRial(signedContribution(t))}
                          </span>
                          {' · '}{toFaDigits(formatJalali(t.date || t.createdAt))}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {settleFor && (
        <SettleModal
          open
          onClose={() => setSettleFor(null)}
          contactId={settleFor.contact.id}
          scope={settleFor.scope}
          balance={settleFor.balance}
        />
      )}
      <ImageViewer src={image} onClose={() => setImage(null)} />
    </div>
  )
}

/* ─────────────── لیست پرداختی‌ها ───────────────
   هر معامله‌ای که یک سرش ریالی بوده — خرید، فروش، دریافت و پرداختِ ریالی. */
function Ledger() {
  const [scope, setScope] = useState('all')
  const [kind, setKind] = useState('all')
  const [image, setImage] = useState(null)

  const rows = useMemo(() => {
    const all = [...txApi.list('dashboard'), ...txApi.list('market')]
    const nameOf = (t) => {
      const list = contactsApi.list(t.scope)
      return list.find((c) => String(c.id) === String(t.contactId))?.name || '—'
    }
    return all
      .filter(hasRialSide)
      .filter((t) => scope === 'all' || t.scope === scope)
      .filter((t) => kind === 'all' || t.mode === kind)
      .map((t) => ({ ...t, contactName: nameOf(t) }))
      .sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0))
  }, [scope, kind])

  const totalIn = rows.filter((t) => t.mode === MODE.SELL || t.mode === MODE.RECEIVE).reduce((s, t) => s + rialOf(t), 0)
  const totalOut = rows.filter((t) => t.mode === MODE.BUY || t.mode === MODE.PAY).reduce((s, t) => s + rialOf(t), 0)

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard label="جمع ورودی (فروش/دریافت)" tone="pos" value={formatRial(totalIn)} />
        <StatCard label="جمع خروجی (خرید/پرداخت)" tone="neg" value={formatRial(totalOut)} />
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[8rem] flex-1">
          <label className="mb-1 block text-[11px] text-gray-500">بخش</label>
          <Select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="all">همه</option>
            <option value="dashboard">مشتری‌های عادی</option>
            <option value="market">بازار</option>
          </Select>
        </div>
        <div className="min-w-[8rem] flex-1">
          <label className="mb-1 block text-[11px] text-gray-500">نوع</label>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">همه</option>
            {[MODE.BUY, MODE.SELL, MODE.RECEIVE, MODE.PAY].map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title="گردش ریالی‌ای مطابق فیلتر نیست" />
      ) : (
        <div className="space-y-2">
          {rows.map((t) => (
            <div key={`${t.scope}-${t.id}`} className="flex items-start justify-between gap-2 rounded-xl border border-line bg-ink-850/60 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={t.mode === MODE.BUY ? 'pos' : t.mode === MODE.SELL ? 'gold' : t.mode === MODE.RECEIVE ? 'info' : 'neg'}>
                    {t.mode}
                  </Badge>
                  <span className="truncate text-[12px] text-gray-200">{t.contactName}</span>
                  <span className="truncate text-[11px] text-gray-500">· {t.productName}</span>
                  {t.scope === 'market' && <Badge tone="info">بازار</Badge>}
                  {t.status !== 'paid' && <Badge tone="gold">پیش‌نویس</Badge>}
                </div>
                <p className="mt-1 text-[11px] text-gray-500 nums">
                  {t.paymentKind ? `${t.paymentKind} · ` : ''}
                  میزان: {formatNumber(t.quantity, { maxFrac: 3 })}
                  {' · '}{toFaDigits(formatJalali(t.date || t.createdAt))}
                </p>
                {t.values?.image && (
                  <button
                    onClick={() => setImage(t.values.image)}
                    className="mt-1 flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-info hover:bg-white/5"
                  >
                    <ImageIcon size={11} /> مشاهده تصویر
                  </button>
                )}
              </div>
              <span className="shrink-0 nums text-sm font-bold text-gold-300">{formatRial(rialOf(t))}</span>
            </div>
          ))}
        </div>
      )}

      <ImageViewer src={image} onClose={() => setImage(null)} />
    </div>
  )
}
