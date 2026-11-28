import { Field, Select } from './ui'
import { OutgoingFields, emptyBank } from './CurrentPaymentFields'
import LegacyToggle, { LEGACY_METHOD } from './LegacyToggle'
import AccountSelect from './AccountSelect'
import { bankAccounts, contacts as contactsApi, posDevices } from '../api'

/** روش‌های دریافتِ پول از مشتری — همان‌هایی که در کلِ سایت هست. */
export const IN_PAY_METHODS = ['کش', 'حساب به حساب', 'پوز', 'پرداختنی جاری', 'مشتری به همکار']

/** مقدارِ اولیه‌ی فرم */
export function emptyIncoming() {
  return { method: 'کش', accountId: '', partnerId: '', posDeviceId: '', bank: { ...emptyBank }, legacy: false }
}

/** آیا این حالت اطلاعاتِ لازم را دارد؟ */
export function incomingOk(v) {
  // تراکنشِ قدیمی روشِ پرداخت نمی‌خواهد؛ همین که مبلغ دارد کافی است
  if (v.legacy) return true
  if (v.method === 'حساب به حساب') return !!v.accountId
  if (v.method === 'پوز') return !!v.posDeviceId
  if (v.method === 'مشتری به همکار') return !!v.partnerId
  return true
}

/** تبدیل به فیلدهایی که سرور می‌خواهد (با پیشوندِ deposit_ یا final_) */
export function incomingPayload(v, prefix) {
  // تراکنشِ قدیمی: فقط سابقه است — نه حسابی، نه پوزی، نه همکاری
  if (v.legacy) {
    return {
      [`${prefix}Method`]: LEGACY_METHOD,
      [`${prefix}AccountId`]: null,
      [`${prefix}PosDeviceId`]: null,
      [`${prefix}PartnerId`]: null,
      [`${prefix}Bank`]: null,
    }
  }

  return {
    [`${prefix}Method`]: v.method,
    [`${prefix}AccountId`]: v.method === 'حساب به حساب' ? v.accountId || null : null,
    // حسابِ مقصدِ پوز را خودِ سرور از روی دستگاه پر می‌کند
    [`${prefix}PosDeviceId`]: v.method === 'پوز' ? v.posDeviceId || null : null,
    [`${prefix}PartnerId`]: v.method === 'مشتری به همکار' ? v.partnerId || null : null,
    [`${prefix}Bank`]: v.method === 'پرداختنی جاری' ? v.bank : null,
  }
}

/**
 * انتخابِ روشِ دریافتِ پول از مشتری (بیعانه یا تسویه‌ی نهاییِ کارگاه).
 * دقیقاً همان چهار روشِ مشتری‌های عادی.
 */
export default function IncomingPayFields({ value, onChange, label = 'روش دریافت' }) {
  const accounts = bankAccounts.payableList()
  const partners = contactsApi.list('market')
  const devices = posDevices.activeList()
  const set = (patch) => onChange({ ...value, ...patch })

  if (value.legacy) {
    return <LegacyToggle value onChange={() => set({ legacy: false })} />
  }

  return (
    <>
      <LegacyToggle value={false} onChange={() => set({ legacy: true })} />

      <Field label={label}>
        <div className="grid grid-cols-2 gap-2">
          {IN_PAY_METHODS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => set({ method: m })}
              className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                value.method === m
                  ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                  : 'border-line bg-ink-850 text-gray-400 hover:text-gray-200'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </Field>

      {value.method === 'کش' && (
        <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">
          به «صندوق نقد» اضافه می‌شود.
        </p>
      )}

      {value.method === 'حساب به حساب' && (
        <Field label="به کدام حساب واریز شد؟">
          <AccountSelect accounts={accounts} value={value.accountId} onChange={(e) => set({ accountId: e.target.value })} />
          {!value.accountId && <span className="mt-1 block text-[11px] text-neg">حساب مقصد را انتخاب کنید.</span>}
        </Field>
      )}

      {value.method === 'پوز' && (
        <Field label="کدام دستگاه پوز؟" hint="پولِ پوز بعد از نیمه‌شب روی حساب می‌نشیند">
          <Select value={value.posDeviceId} onChange={(e) => set({ posDeviceId: e.target.value })}>
            <option value="">— انتخاب دستگاه —</option>
            {devices.map((d) => {
              const owner = d.contactId ? partners.find((c) => String(c.id) === String(d.contactId)) : null
              return (
                <option key={d.id} value={d.id}>
                  {d.title}{owner ? ` — پوزِ ${owner.name}` : ''}
                </option>
              )
            })}
          </Select>
          {devices.length === 0 && (
            <span className="mt-1 block text-[11px] text-neg">دستگاهی تعریف نشده؛ از «دستگاه‌های پوز» اضافه کنید.</span>
          )}
        </Field>
      )}

      {value.method === 'پرداختنی جاری' && (
        <>
          <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[11px] text-gray-500">
            هنوز پولی نرسیده؛ یک طلبِ باز ثبت می‌شود و در «پرداخت‌های جاری» دیده خواهد شد.
          </p>
          <OutgoingFields bank={value.bank} onChange={(b) => set({ bank: b })} />
        </>
      )}

      {value.method === 'مشتری به همکار' && (
        <Field label="پول به حساب کدام همکار رفت؟">
          <Select value={value.partnerId} onChange={(e) => set({ partnerId: e.target.value })}>
            <option value="">— انتخاب همکار —</option>
            {partners.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          {!value.partnerId && <span className="mt-1 block text-[11px] text-neg">همکار را انتخاب کنید.</span>}
        </Field>
      )}
    </>
  )
}
