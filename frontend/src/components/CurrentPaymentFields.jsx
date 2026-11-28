// فرم «پرداختنی جاری» — مشترک بین تسویه‌ی مشتری‌های معمولی و ریزمعامله‌ی بازار،
// تا منطق هر دو دقیقاً یکی باشد.
//   OutgoingFields → ما پرداخت می‌کنیم: اطلاعات بانکی + موعد واریز
//   IncomingAlloc  → ما دریافت می‌کنیم: تخصیص مبلغ به بدهی‌های جاریِ باز

import { Plus, X, ImagePlus, Loader2 } from 'lucide-react'
import { Field, Input, NumberInput, MaxInput, Badge } from './ui'
import ShareAccount from './ShareAccount'
import JalaliDayMonthInput from './JalaliDayMonthInput'
import { formatRial, formatNumber, formatSheba, normalizeSheba, toFaDigits, toEnDigits } from '../lib/format'
import { useImageUpload } from '../lib/useImageUpload'

export const emptyCard = { cardNumber: '', sheba: '', holderName: '' }

export const emptyBank = {
  cards: [{ ...emptyCard }], // یک تا سه کارت/شبا
  phone: '',
  dueDate: null,
  dueTime: '14:00',   // پیش‌فرض: شیفتِ بعدازظهر (۱۴)
  productLabel: '',
}

// شماره‌ی کارت: فقط رقم، و چهارتا‌چهارتا برای خواناییِ چشمی
function normalizeDigits(v) {
  return toEnDigits(String(v || '')).replace(/\D/g, '').slice(0, 16)
}
function formatCard(v) {
  return (normalizeDigits(v).match(/.{1,4}/g) || []).join(' ')
}

// سازگاری با رکوردهای قدیمی که تک‌کارت بودند
function normalizeCards(bank) {
  if (Array.isArray(bank.cards) && bank.cards.length) return bank.cards
  return [{ cardNumber: bank.cardNumber || '', sheba: bank.sheba || '', holderName: bank.holderName || '' }]
}

export function OutgoingFields({ bank, onChange }) {
  const set = (patch) => onChange({ ...bank, ...patch })
  const cards = normalizeCards(bank)
  const setCard = (i, patch) => set({ cards: cards.map((c, j) => (j === i ? { ...c, ...patch } : c)) })
  const addCard = () => cards.length < 3 && set({ cards: [...cards, { ...emptyCard }] })
  const removeCard = (i) => set({ cards: cards.filter((_, j) => j !== i) })

  return (
    <div className="space-y-3 rounded-xl border border-line bg-ink-850 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gold-200/90">اطلاعات پرداختنی جاری</p>
        {cards.length < 3 && (
          <button type="button" onClick={addCard} className="flex items-center gap-1 text-[11px] text-gold-300 hover:text-gold-200">
            <Plus size={13} /> کارت/شبا
          </button>
        )}
      </div>

      {cards.map((card, i) => (
        <div key={i} className="space-y-2.5 rounded-lg border border-line bg-ink-900/50 p-2.5">
          {/* سرتیترِ هر کارت: شماره‌اش، دکمه‌ی اشتراک و دکمه‌ی حذف */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-gray-500">{cards.length > 1 ? `کارت ${toFaDigits(i + 1)}` : 'مشخصاتِ حساب'}</span>
            <div className="flex items-center gap-1">
              <ShareAccount account={card} />
              {cards.length > 1 && (
                <button type="button" onClick={() => removeCard(i)} className="rounded p-0.5 text-gray-500 hover:text-neg">
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
          {/* شماره‌ی کارت تمام‌عرض و درشت: هر ۱۶ رقم باید یک‌جا دیده شود تا
              اشتباه وارد نشود */}
          <Field label="شماره کارت" hint="۱۶ رقم">
            <input
              value={formatCard(card.cardNumber)}
              onChange={(e) => setCard(i, { cardNumber: normalizeDigits(e.target.value) })}
              inputMode="numeric"
              dir="ltr"
              placeholder="0000 0000 0000 0000"
              className="nums w-full rounded-xl border border-line bg-ink-850 px-3.5 py-3 text-base tracking-wider text-gray-100 placeholder:text-gray-600 outline-none transition focus:border-gold-500/60 focus:ring-2 focus:ring-gold-500/15"
            />
          </Field>
          <Field label="نام و نام خانوادگی">
            <Input value={card.holderName} onChange={(e) => setCard(i, { holderName: e.target.value })} />
          </Field>
          <Field label="شماره شبا" hint="۲۴ رقم بعد از IR">
            <div className="flex items-stretch gap-0" dir="ltr">
              <span className="grid shrink-0 place-items-center rounded-r-xl border border-l-0 border-line bg-ink-800 px-3 text-sm font-bold text-gold-300">IR</span>
              <input
                value={formatSheba(card.sheba).replace(/^IR /, '')}
                onChange={(e) => setCard(i, { sheba: normalizeSheba(e.target.value) })}
                inputMode="numeric"
                placeholder="1234 5678 9012 3456 7890 1234"
                className="nums w-full min-w-0 rounded-l-xl border border-line bg-ink-850 px-2.5 py-3 text-[13px] tracking-normal text-gray-100 placeholder:text-gray-600 outline-none transition focus:border-gold-500/60 focus:ring-2 focus:ring-gold-500/15"
              />
            </div>
          </Field>
        </div>
      ))}

      <Field label="شماره تماس">
        <Input value={bank.phone} onChange={(e) => set({ phone: e.target.value })} className="nums" />
      </Field>

      {/* موعد واریز: روز و ماه (بدون سال) + ساعت (بدون شیفت) */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="موعد واریز" hint="روز و ماه">
          <JalaliDayMonthInput value={bank.dueDate} onChange={(iso) => set({ dueDate: iso })} />
        </Field>
        <Field label="ساعت">
          <Input
            value={bank.dueTime}
            onChange={(e) => set({ dueTime: e.target.value })}
            className="nums text-center"
            placeholder="12:30"
            dir="ltr"
          />
        </Field>
      </div>
    </div>
  )
}

export function IncomingAlloc({ payments, alloc, onChange, cap, receipts = {}, onReceipts }) {
  const total = Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0)

  // عکس اول کوچک و بعد ارسال می‌شود؛ آنچه ذخیره می‌شود نشانیِ آن است نه خودش
  const upload = useImageUpload()
  const setReceipt = (id, e) => {
    if (!onReceipts) return
    upload.pick(e, (url) => onReceipts({ ...receipts, [id]: url }))
  }

  return (
    <div className="space-y-2 rounded-xl border border-line bg-ink-850 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gold-200/90">تخصیص به پرداخت‌های جاری</p>
        <Badge tone={total > cap ? 'neg' : 'gold'}>
          جمع تخصیص: {formatNumber(total, { maxFrac: 0 })}
        </Badge>
      </div>

      {payments.length === 0 ? (
        <p className="py-3 text-center text-[11px] text-gray-600">پرداختنی جاری بازی وجود ندارد.</p>
      ) : (
        payments.map((p) => {
          const amt = Number(alloc[p.id]) || 0
          return (
            <div key={p.id} className="space-y-2 rounded-lg border border-line bg-ink-900 p-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-gray-200">{p.contactName}</p>
                  <p className="text-[10px] text-gray-500 nums">مانده: {formatRial(p.remaining)}</p>
                </div>
                {/* سقفِ هر ردیف: ماندهٔ همان بدهی — و اگر طلبِ ما از این مشتری
                    کمتر است، همان کمتر. «همه» همین سقف را می‌گذارد. */}
                <div className="w-40">
                  <MaxInput
                    align="left"
                    value={alloc[p.id] || ''}
                    onChange={(v) => onChange({ ...alloc, [p.id]: v })}
                    max={Math.min(Number(p.remaining) || 0, Math.max(0, (Number(cap) || 0) - (total - amt)))}
                    title="ماندهٔ این بدهی"
                    placeholder="مبلغ تخصیص"
                  />
                </div>
              </div>
              {/* عکس فیشِ جداگانه برای همین بدهی — فقط وقتی مبلغی تخصیص داده شده */}
              {onReceipts && amt > 0 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line bg-ink-850 px-2.5 py-2 text-[11px] text-gray-400 hover:border-gold-500/40">
                  {upload.busy ? <Loader2 size={15} className="animate-spin text-gold-300" /> : <ImagePlus size={15} />}
                  {upload.busy
                    ? 'در حال ارسال عکس…'
                    : receipts[p.id] ? 'فیش این بدهی انتخاب شد ✓' : 'عکس فیشِ این بدهی (اختیاری — بعداً هم می‌شود)'}
                  <input type="file" accept="image/*" className="hidden" disabled={upload.busy} onChange={(e) => setReceipt(p.id, e)} />
                </label>
              )}
            </div>
          )
        })
      )}
      {upload.error && <p className="text-[11px] text-neg">{upload.error}</p>}
      <p className="text-[11px] text-gray-500">
        برای هر بدهی که مبلغ تخصیص می‌دهید، باید عکس فیشِ همان را جدا آپلود کنید.
      </p>
    </div>
  )
}
