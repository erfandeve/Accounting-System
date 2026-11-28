import { useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronDown, Landmark, CreditCard, Loader2 } from 'lucide-react'
import { bankAccounts, posDevices, getReport } from '../api'
import { formatRial, toFaDigits } from '../lib/format'
import { formatJalali } from '../lib/jalali'

/**
 * حساب‌ها و پوزهایی که به یک همکار یا پرسنل وصل شده‌اند.
 *
 * پولی که به حسابِ یک نفر ریخته شده، پولِ مغازه است که پیشِ اوست (او بدهکار
 * است)؛ پولی که از حسابش برای مغازه پرداخت شده، طلبِ اوست. جمعِ این دو با
 * مانده‌ی ریالیِ دفترِ بازارش یکی می‌شود و «خالص» را می‌سازد.
 *
 * موجودیِ هر حساب همان عددِ خزانه است؛ گردشِ خط‌به‌خطش فقط وقتی باز می‌شود از
 * سرور خوانده می‌شود.
 *
 * پوزی که حسابِ بانکی‌اش هم مالِ همین نفر است جدا حساب نمی‌شود، چون پولش
 * همان پولی است که روی آن حساب نشسته.
 *
 * @param {number} marketRial  مانده‌ی ریالیِ دفترِ بازار — مثبت یعنی مغازه به او بدهکار است
 */
export default function LinkedAccounts({ contactId, marketRial = 0 }) {
  const r = getReport()
  const accounts = bankAccounts.list().filter((a) => String(a.contactId) === String(contactId))
  const accountIds = new Set(accounts.map((a) => String(a.id)))
  const devices = posDevices.list().filter(
    (d) => String(d.contactId) === String(contactId) && !accountIds.has(String(d.bankAccountId))
  )
  if (!accounts.length && !devices.length) return null

  const boxBal = (id) => Number((r.boxes || []).find((b) => String(b.id) === String(id))?.balance) || 0
  const posBal = (id) => Number((r.posBalances || []).find((b) => String(b.id) === String(id))?.balance) || 0

  const rows = [
    ...accounts.map((a) => ({ key: `a${a.id}`, kind: 'account', id: a.id, title: a.title, balance: boxBal(a.id) })),
    ...devices.map((d) => ({ key: `p${d.id}`, kind: 'pos', id: d.id, title: d.title, balance: posBal(d.id) })),
  ]
  // پولِ مغازه که پیشِ اوست (مثبت) یا طلبِ او بابتِ پرداخت‌هایش (منفی)
  const holdings = rows.reduce((s, x) => s + x.balance, 0)
  // خالص از دیدِ دفترِ بازار: مثبت یعنی مغازه به او بدهکار است
  const net = (Number(marketRial) || 0) - holdings

  return (
    <div className="rounded-xl border border-info/25 bg-info/5 p-3">
      <p className="mb-2 text-[11px] text-info">حساب‌ها و پوزهای متصل به این شخص</p>
      <div className="space-y-1.5">
        {rows.map((x) => <Row key={x.key} row={x} />)}
      </div>

      <div className="mt-2.5 space-y-1 border-t border-line pt-2 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-gray-400">پولِ مغازه پیشِ او (از راهِ این حساب‌ها)</span>
          <span className={`nums font-medium ${holdings > 0 ? 'text-neg' : holdings < 0 ? 'text-pos' : 'text-gray-400'}`}>{formatRial(Math.abs(holdings))}{holdings < 0 ? ' (طلبِ او)' : ''}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-gray-400">مانده‌ی ریالیِ دفترش</span>
          <span className="nums text-gray-300">{formatRial(Math.abs(marketRial))}{marketRial > 0 ? ' (طلبِ او)' : marketRial < 0 ? ' (بدهیِ او)' : ''}</span>
        </div>
        <div className={`flex items-center justify-between rounded-lg px-2 py-1.5 ${net > 0 ? 'bg-pos/10' : net < 0 ? 'bg-neg/10' : 'bg-white/5'}`}>
          <span className="font-medium text-gray-200">
            {net > 0 ? 'خالص: مغازه به او بدهکار است' : net < 0 ? 'خالص: او به مغازه بدهکار است' : 'خالص: حساب صاف است'}
          </span>
          <span className={`nums font-bold ${net > 0 ? 'text-pos' : net < 0 ? 'text-neg' : 'text-gray-400'}`}>{formatRial(Math.abs(net))}</span>
        </div>
      </div>
    </div>
  )
}

/** یک حساب یا پوز؛ با کلیک، گردشِ خط‌به‌خطش باز می‌شود */
function Row({ row }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const Icon = row.kind === 'pos' ? CreditCard : Landmark

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || data || loading) return
    setLoading(true)
    setError('')
    try {
      setData(await (row.kind === 'pos' ? posDevices.movements(row.id) : bankAccounts.movements(row.id)))
    } catch (e) {
      setError(e?.message || 'گردش خوانده نشد')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-lg border border-line bg-ink-900/50">
      <button onClick={toggle} className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-right">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-gray-200">
          <motion.span animate={{ rotate: open ? 180 : 0 }} className="inline-flex text-gray-500"><ChevronDown size={13} /></motion.span>
          <Icon size={13} className="shrink-0 text-gray-500" />
          <span className="truncate">{row.title}</span>
          <span className="shrink-0 text-[10px] text-gray-500">{row.kind === 'pos' ? 'پوز' : 'حساب'}</span>
        </span>
        <span className={`nums shrink-0 text-[12px] font-medium ${row.balance > 0 ? 'text-neg' : row.balance < 0 ? 'text-pos' : 'text-gray-500'}`}>
          {row.balance > 0 ? '+' : row.balance < 0 ? '−' : ''}{formatRial(Math.abs(row.balance))}
        </span>
      </button>

      {open && (
        <div className="anim-expand border-t border-line px-2.5 py-2">
          {loading && <p className="flex items-center gap-1.5 text-[11px] text-gray-500"><Loader2 size={12} className="animate-spin" /> در حالِ خواندن…</p>}
          {error && <p className="text-[11px] text-neg">{error}</p>}
          {data && data.lines.length === 0 && <p className="text-[11px] text-gray-500">پولی از این {row.kind === 'pos' ? 'پوز' : 'حساب'} رد نشده است.</p>}
          {data && data.lines.length > 0 && (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {data.lines.map((l, i) => (
                <div key={i} className="flex items-start justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <p className="truncate text-gray-300">{l.title}</p>
                    <p className="nums text-[10px] text-gray-600">{toFaDigits(formatJalali(l.date))} · {l.source}</p>
                  </div>
                  <span className={`nums shrink-0 ${l.amount > 0 ? 'text-neg' : 'text-pos'}`}>
                    {l.amount > 0 ? '+' : '−'}{formatRial(Math.abs(l.amount))}
                  </span>
                </div>
              ))}
              {data.count > data.lines.length && (
                <p className="pt-1 text-[10px] text-gray-500">{toFaDigits(data.count - data.lines.length)} خطِ قدیمی‌تر نشان داده نشده؛ جمع شاملِ همه است.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
