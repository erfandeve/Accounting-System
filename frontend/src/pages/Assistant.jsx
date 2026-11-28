import { useState, useEffect, useRef } from 'react'
import { Bot, Send, Loader2, Trash2, Wrench, AlertTriangle } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Button, EmptyState } from '../components/ui'
import { assistant } from '../api'
import { toFaDigits } from '../lib/format'

/**
 * دستیارِ تحلیلِ حساب.
 *
 * گفت‌وگو در همین صفحه نگه داشته می‌شود و هر بار کلِ آن به سرور می‌رود؛ سرور
 * است که با OpenAI حرف می‌زند — کلید هیچ‌وقت به مرورگر نمی‌آید. دستیار فقط
 * می‌خواند: هیچ ثبت و حذفی از اینجا انجام نمی‌شود.
 */
/** نامِ فارسیِ ابزارها — زیرِ هر جواب نوشته می‌شود که از کجا خوانده شده */
const TOOL_LABELS = {
  treasury_boxes: 'موجودی صندوق‌ها',
  box_movements: 'گردش صندوق',
  method_movements: 'ریز روش پرداخت',
  current_payments: 'پرداختنی‌های جاری',
  report_range: 'گزارش بازه',
  snapshot: 'وضعیت فعلی',
  investors: 'سرمایه‌گذارها',
  investment_detail: 'جزئیات سرمایه‌گذاری',
  data_health: 'بررسی سلامت داده',
  db_schema: 'ساختار داده‌ها',
  db_query: 'جست‌وجو در داده‌ها',
}

const SAMPLES = [
  'موجودی صندوق‌ها و حساب‌ها را بگو',
  'گزارشِ این ماه را بررسی کن؛ چیزِ غیرعادی می‌بینی؟',
  'کدام فاکتورها روشِ پرداخت ندارند؟',
  'بدهی و طلبِ کارگاه‌ها الان چه‌قدر است؟',
]

export default function Assistant() {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const endRef = useRef(null)

  useEffect(() => {
    assistant.status().then(setStatus).catch(() => setStatus({ enabled: false }))
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  const send = async (text) => {
    const question = (text ?? draft).trim()
    if (!question || busy) return
    const next = [...messages, { role: 'user', content: question }]
    setMessages(next)
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const res = await assistant.chat(next.map(({ role, content }) => ({ role, content })))
      setMessages([...next, { role: 'assistant', content: res.reply, steps: res.steps || [] }])
    } catch (e) {
      setError(e?.data?.message || e?.message || 'پاسخی نرسید.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col">
      <PageHeader
        icon={Bot}
        title="دستیار"
        subtitle="سؤال‌هایت را درباره‌ی حساب‌ها بپرس — فقط می‌خواند، چیزی ثبت نمی‌کند"
        actions={
          messages.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => { setMessages([]); setError('') }}>
              <Trash2 size={15} /> گفت‌وگوی تازه
            </Button>
          )
        }
      />

      {status && !status.enabled && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/8 px-3 py-2.5 text-[12px] leading-6 text-warn">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>کلیدِ دستیار تنظیم نشده است. مقدارِ <span className="nums">OPENAI_API_KEY</span> را در فایلِ <span className="nums">.env</span> بک‌اند بگذارید و سرور را دوباره اجرا کنید.</span>
        </div>
      )}

      {/* گفت‌وگو */}
      <div className="grow space-y-3 overflow-y-auto pb-2">
        {messages.length === 0 ? (
          <div className="space-y-4">
            <EmptyState
              icon={Bot}
              title="چیزی بپرس"
              hint="به موجودی‌ها، گزارش‌ها، دفترِ مخاطبین، کارگاه و سرمایه‌گذاری‌ها دسترسی دارد"
            />
            <div className="mx-auto grid max-w-xl gap-2">
              {SAMPLES.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  disabled={status && !status.enabled}
                  className="rounded-xl border border-line bg-ink-850 px-3.5 py-2.5 text-right text-[12px] text-gray-300 transition hover:border-gold-500/40 hover:text-gold-200 disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => <Bubble key={i} message={m} />)
        )}

        {busy && (
          <div className="flex items-center gap-2 text-[12px] text-gray-400">
            <Loader2 size={14} className="animate-spin" /> در حال خواندنِ داده‌ها…
          </div>
        )}
        {!!error && (
          <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] leading-6 text-neg">{error}</p>
        )}
        <div ref={endRef} />
      </div>

      {/* نوشتن */}
      <div className="shrink-0 pt-3">
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // اینتر می‌فرستد، شیفت+اینتر خطِ تازه
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
            }}
            rows={2}
            maxLength={4000}
            placeholder="مثلاً: سودِ سرمایه‌گذاری‌های این ماه چه‌قدر شده؟"
            disabled={status && !status.enabled}
            className="w-full resize-none rounded-xl border border-line bg-ink-850 px-3.5 py-2.5 text-sm leading-6 text-gray-100 outline-none transition placeholder:text-gray-600 focus:border-gold-500/50 disabled:opacity-40"
          />
          <Button onClick={() => send()} disabled={busy || !draft.trim() || (status && !status.enabled)} className="h-[52px] shrink-0">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </Button>
        </div>
        <p className="mt-1.5 text-[10px] leading-5 text-gray-600">
          عددها را از خودِ سامانه می‌خواند، ولی باز هم جوابش را برای تصمیمِ مهم یک بار خودتان چک کنید.
          {status?.model && <span className="nums"> · {status.model}</span>}
        </p>
      </div>
    </div>
  )
}

/** یک پیام — سؤالِ کاربر یا جوابِ دستیار (با فهرستِ ابزارهایی که زده) */
function Bubble({ message }) {
  const mine = message.role === 'user'

  return (
    <div className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-7 ${
          mine ? 'border border-line bg-ink-850 text-gray-200' : 'border border-gold-500/25 bg-gold-500/[0.07] text-gray-100'
        }`}
      >
        {mine ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <>
            <Markdownish text={message.content} />
            {message.steps?.length > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line pt-2 text-[10px] text-gray-500">
                <Wrench size={11} />
                <span>خوانده شد از:</span>
                {[...new Set(message.steps.map((s) => s.tool))].map((t) => (
                  <span key={t} className="rounded bg-white/5 px-1.5 py-0.5">{TOOL_LABELS[t] || t}</span>
                ))}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/**
 * نمایشِ سبکِ مارک‌داون: جدول، تیتر، فهرست و **پررنگ**.
 * کتابخانه‌ی کامل اضافه نمی‌کنیم؛ جوابِ دستیار همین چهار چیز را دارد.
 */
function Markdownish({ text }) {
  const lines = String(text || '').split('\n')
  const blocks = []
  let table = null

  const flush = () => {
    if (table) { blocks.push({ type: 'table', rows: table }); table = null }
  }

  for (const line of lines) {
    const isRow = /^\s*\|.*\|\s*$/.test(line)
    // خطِ جداکننده‌ی سرستون‌ها (|---|---|) نمایش ندارد
    if (isRow && /^\s*\|[\s|:-]+\|\s*$/.test(line)) continue
    if (isRow) {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      table = table ? [...table, cells] : [cells]

      continue
    }
    flush()
    if (line.trim() !== '') blocks.push({ type: 'text', line })
  }
  flush()

  return (
    <div className="space-y-1.5">
      {blocks.map((b, i) =>
        b.type === 'table' ? (
          <div key={i} className="my-1.5 overflow-x-auto">
            <table className="w-full text-right text-[11px]">
              <tbody className="nums">
                {b.rows.map((row, r) => (
                  <tr key={r} className={r === 0 ? 'border-b border-line text-gray-400' : 'border-b border-line/40 last:border-0'}>
                    {row.map((cell, c) => (
                      <td key={c} className="px-2 py-1.5">{toFaDigits(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Line key={i} text={b.line} />
        )
      )}
    </div>
  )
}

function Line({ text }) {
  const heading = /^#{1,6}\s/.test(text)
  const bullet = /^\s*[-*]\s/.test(text)
  const body = text.replace(/^#{1,6}\s/, '').replace(/^\s*[-*]\s/, '')
  // **پررنگ** به <strong>
  const parts = body.split(/(\*\*[^*]+\*\*)/g).filter(Boolean)

  const content = parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**')
      ? <strong key={i} className="font-bold text-gold-200">{toFaDigits(p.slice(2, -2))}</strong>
      : <span key={i}>{toFaDigits(p)}</span>
  )

  if (heading) return <p className="pt-1 text-[13px] font-bold text-gold-200">{content}</p>
  if (bullet) return <p className="pr-3">• {content}</p>

  return <p>{content}</p>
}
