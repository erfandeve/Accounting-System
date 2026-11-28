import { Select } from './ui'
import { contacts as contactsApi } from '../api'

/**
 * صاحبِ یک حسابِ بانکی یا دستگاهِ پوز — یکی از پرسنل یا همکارها.
 * خالی یعنی مالِ خودِ مغازه. پولی که از حساب/پوزِ یک نفر رد شود، در دفترِ
 * همان نفر (صفحه‌ی پرسنل یا بازار) دیده می‌شود.
 */
export default function OwnerSelect({ value, onChange }) {
  const people = contactsApi.list('market')
  const staff = people.filter((c) => c.isStaff)
  const partners = people.filter((c) => !c.isStaff)

  return (
    <Select value={value || ''} onChange={(e) => onChange(e.target.value || '')}>
      <option value="">— مالِ خودِ مغازه —</option>
      {staff.length > 0 && (
        <optgroup label="پرسنل">
          {staff.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      )}
      {partners.length > 0 && (
        <optgroup label="همکارها">
          {partners.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      )}
    </Select>
  )
}

/** نامِ صاحب برای نمایش روی کارت — «پرسنل: علی» / «همکار: رضا» */
export function ownerLabel(contactId) {
  if (!contactId) return ''
  const c = contactsApi.list('market').find((x) => String(x.id) === String(contactId))
  if (!c) return ''
  return `${c.isStaff ? 'پرسنل' : 'همکار'}: ${c.name}`
}
