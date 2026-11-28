import { Select } from './ui'
import { bankAccounts, contacts as contactsApi } from '../api'

/**
 * انتخابِ حسابِ بانکیِ مقصد/مبدأ — «حساب به حساب».
 *
 * حساب‌ها در سه دسته‌ی جدا دیده می‌شوند: مالِ خودِ مغازه، مالِ پرسنل، مالِ
 * همکارها. پیش از این همه در یک فهرستِ تخت بودند و با چند حسابِ هم‌نام معلوم
 * نبود پول به حسابِ کدام نفر می‌رود.
 */
export default function AccountSelect({
  value,
  onChange,
  accounts = null,
  placeholder = '— انتخاب حساب —',
  ...props
}) {
  const list = accounts || bankAccounts.payableList()
  const people = contactsApi.list('market')
  const ownerOf = (id) => people.find((c) => String(c.id) === String(id))

  const shop = list.filter((a) => !a.contactId)
  const staff = list.filter((a) => a.contactId && ownerOf(a.contactId)?.isStaff)
  const partners = list.filter((a) => a.contactId && ownerOf(a.contactId) && !ownerOf(a.contactId).isStaff)
  // صاحبش پیدا نشد (مخاطبِ حذف‌شده) — گم نشود، پایینِ فهرست می‌آید
  const known = new Set([...shop, ...staff, ...partners].map((a) => String(a.id)))
  const rest = list.filter((a) => !known.has(String(a.id)))

  // نامِ صاحب فقط وقتی به عنوان اضافه می‌شود که خودش در عنوان نیامده باشد
  // (بعضی حساب‌ها را به نامِ همان شخص ثبت کرده‌اند).
  const optionLabel = (a) => {
    const owner = a.contactId ? ownerOf(a.contactId)?.name : ''
    return owner && !String(a.title || '').includes(owner) ? `${a.title} — ${owner}` : a.title
  }

  const group = (label, rows) => rows.length > 0 && (
    <optgroup key={label} label={label}>
      {rows.map((a) => <option key={a.id} value={a.id}>{optionLabel(a)}</option>)}
    </optgroup>
  )

  return (
    <Select value={value || ''} onChange={onChange} {...props}>
      <option value="">{placeholder}</option>
      {group('حساب‌های مغازه', shop)}
      {group('پرسنل', staff)}
      {group('همکارها', partners)}
      {group('سایر', rest)}
    </Select>
  )
}
