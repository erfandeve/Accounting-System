import { useState, useMemo, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, UserPlus, Users, X, Check, ArrowDownWideNarrow, ArrowUpWideNarrow } from 'lucide-react'
import { Modal, Button, Field, Input, Select, EmptyState, ConfirmBar } from './ui'
import ContactCard from './ContactCard'
import Pager from './Pager'
import { contacts as contactsApi, users as usersApi } from '../api'
import { ROLE } from '../lib/seed'
import { useDB } from '../hooks/useDB'
import { toEnDigits, toFaDigits } from '../lib/format'

/** تعدادِ مخاطب در هر صفحه */
const PER_PAGE = 10

/**
 * staff: صفحه‌ی «پرسنل». پرسنل همان مخاطبِ بازار است با نشانه‌ی isStaff —
 * دفترش دقیقاً مثلِ همکار کار می‌کند — فقط این صفحه فقط آن‌ها را نشان می‌دهد و
 * صفحه‌ی بازار آن‌ها را نشان نمی‌دهد.
 */
export default function ContactWorkspace({ scope = 'dashboard', staff = false }) {
  useDB()
  // در بازار طرفِ حساب «همکار» است، نه مشتری
  const isMarket = scope === 'market'
  const personWord = staff ? 'پرسنل' : isMarket ? 'همکار' : 'مخاطب'
  // مخاطبین هر اسکوپ کاملاً جدا هستند (بازار ≠ مشتری‌های معمولی)
  const list = contactsApi.list(scope).filter((c) => (isMarket ? !!c.isStaff === staff : true))
  const [query, setQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [newestFirst, setNewestFirst] = useState(true)
  // مخاطبی که همین الان ثبت شده — کارتش باز و به آن اسکرول می‌شود
  const [focusId, setFocusId] = useState(null)
  // صفحه‌بندی: ۱۰ مخاطب در هر صفحه
  const [page, setPage] = useState(1)
  // کارتِ بازِ فعلی — هم‌زمان فقط یکی باز می‌ماند
  const [openId, setOpenId] = useState(null)
  const [params, setParams] = useSearchParams()

  const filtered = useMemo(() => {
    const q = toEnDigits(query.trim())
    if (!q) return list
    return list.filter(
      (c) => (c.nationalId || '').includes(q) || (c.phone || '').includes(q) || c.name.includes(query.trim())
    )
  }, [list, query])

  // «آخرین خبر از این نفر»: تازه‌ترین میان تاریخِ ثبت و آخرین تراکنشی که برایش
  // خورده (lastActivity را سرور می‌دهد) — وگرنه مخاطبی که هر روز با او کار
  // می‌کنیم ته فهرست می‌ماند چون پارسال ثبت شده است.
  const ordered = useMemo(() => {
    const time = (v) => (v ? new Date(v).getTime() : 0)
    const key = (c) => Math.max(time(c.lastActivity), time(c.createdAt))
    const sorted = [...filtered].sort((a, b) => (key(b) - key(a)) || String(b.id).localeCompare(String(a.id), 'en', { numeric: true }))
    return newestFirst ? sorted : sorted.reverse()
  }, [filtered, newestFirst])

  const pageCount = Math.max(1, Math.ceil(ordered.length / PER_PAGE))
  // با عوض‌شدنِ جستجو/ترتیب یا حذفِ مخاطب، صفحه نباید بیرونِ محدوده بماند
  const current = Math.min(page, pageCount)
  useEffect(() => {
    if (page !== current) setPage(current)
  }, [page, current])
  const pageItems = ordered.slice((current - 1) * PER_PAGE, current * PER_PAGE)

  /*
   | «?contact=۱۲» — از صفحه‌ی سرمایه‌گذارها (یا هر جای دیگر) می‌شود یک مخاطبِ
   | مشخص را باز کرد. چون فهرست صفحه‌بندی است، اول صفحه‌ای که این نفر در آن
   | است انتخاب می‌شود، بعد کارتش باز و به آن اسکرول می‌شود. پارامتر
   | یک‌بارمصرف است و بعدش از نشانی برداشته می‌شود تا با رفرش دوباره باز نشود.
   */
  const wanted = params.get('contact')
  useEffect(() => {
    if (!wanted) return
    const idx = ordered.findIndex((c) => String(c.id) === String(wanted))
    if (idx < 0) return
    setPage(Math.floor(idx / PER_PAGE) + 1)
    setOpenId(String(wanted))
    const next = new URLSearchParams(params)
    next.delete('contact')
    setParams(next, { replace: true })
    // بعد از رندرِ صفحه‌ی درست، کارت در دید قرار می‌گیرد
    const timer = setTimeout(() => {
      document.getElementById(`contact-${wanted}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 220)
    return () => clearTimeout(timer)
  }, [wanted, ordered.length])
  // مخاطبِ تازه‌ثبت‌شده در صفحه‌ی اول است؛ با ثبت، به همان صفحه برمی‌گردیم

  return (
    <div>
      {/* دکمه‌ی اصلی ثبت مخاطب */}
      <div className="mb-5 flex flex-col items-center gap-3 rounded-2xl border border-gold-500/20 bg-gradient-to-b from-gold-500/[0.06] to-transparent p-6 text-center">
        <p className="text-sm text-gray-400">
          {staff
            ? 'حسابِ هر پرسنل با مغازه — دریافت و پرداخت، و پولی که از حساب یا پوزِ متصل به او رد شده'
            : isMarket ? 'ثبت همکار و ریزمعاملات بازار' : 'مدیریت مخاطبین و معاملات'}
        </p>
        <Button size="lg" onClick={() => { setEditing(null); setAddOpen(true) }} className="glow-gold">
          <UserPlus size={18} /> ثبت {personWord}
        </Button>
      </div>

      {/* جستجو */}
      <div className="relative mb-4">
        <Search size={17} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
        <Input
          className="pr-10 nums"
          placeholder="جستجو با کد ملی یا شماره تلفن…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button onClick={() => setQuery('')} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300">
            <X size={16} />
          </button>
        )}
      </div>

      {/* ترتیبِ فهرست + شمارنده */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="text-[11px] text-gray-500 nums">
          {toFaDigits(ordered.length)} {personWord}
          {pageCount > 1 && ` — صفحه ${toFaDigits(current)} از ${toFaDigits(pageCount)}`}
        </span>
        <button
          onClick={() => setNewestFirst((v) => !v)}
          title="تغییر ترتیب فهرست"
          className="flex items-center gap-1.5 rounded-xl border border-line bg-ink-850/60 px-3 py-1.5 text-[11px] text-gray-300 transition hover:border-gold-500/40 hover:text-gold-200"
        >
          {newestFirst ? <ArrowDownWideNarrow size={14} /> : <ArrowUpWideNarrow size={14} />}
          {newestFirst ? 'جدیدترین' : 'قدیمی‌ترین'}
        </button>
      </div>

      {/* لیست مخاطبین */}
      {ordered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={query ? 'مخاطبی یافت نشد' : 'هنوز مخاطبی ثبت نشده'}
          hint={query ? 'کد ملی یا شماره‌ی دیگری را امتحان کنید' : `با دکمه‌ی «ثبت ${personWord}» شروع کنید`}
        />
      ) : (
        <div className="space-y-3">
          {pageItems.map((c) => (
            <div key={c.id} id={`contact-${c.id}`} className="scroll-mt-4">
            <ContactCard
              contact={c}
              scope={scope}
              // همیشه فقط یک مخاطب باز است؛ بازکردنِ یکی، قبلی را می‌بندد
              open={String(c.id) === String(openId)}
              onToggle={(v) => setOpenId(v ? String(c.id) : null)}
              defaultOpen={String(c.id) === String(focusId)}
              onEdit={(ct) => { setEditing(ct); setAddOpen(true) }}
              onDelete={(ct) => setConfirmDel(ct)}
            />
            </div>
          ))}
        </div>
      )}

      {/* صفحه‌بندی — هر صفحه ۱۰ مخاطب */}
      {pageCount > 1 && (
        <Pager page={current} pageCount={pageCount} onChange={setPage} />
      )}

      <ContactFormModal
        open={addOpen}
        editing={editing}
        scope={scope}
        staff={staff}
        onClose={() => { setAddOpen(false); setEditing(null) }}
        onCreated={(c) => {
          // مستقیم برو سرِ همان مخاطب: جستجو پاک، ترتیب روی جدیدترین، صفحه‌ی اول، کارت باز
          if (!c?.id) return
          setQuery('')
          setNewestFirst(true)
          setPage(1)
          setFocusId(String(c.id))
        }}
      />
      <ConfirmBar
        open={!!confirmDel}
        message={`مخاطب «${confirmDel?.name}» حذف شود؟`}
        onConfirm={() => { contactsApi.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

/** شکلِ یکسان‌شده‌ی نام، تا «علی  رضایی» و «علي رضائی» یک نام شمرده شوند */
function nameKey(name) {
  return String(name || '')
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا')
    .replace(/[\u200c\u200e\u200f]/g, ' ')
    .trim().replace(/\s+/g, ' ')
}

/** حسابِ پنلِ یک پرسنل، از روی شماره‌ی تلفنش پیدا می‌شود */
function panelUserOf(phone) {
  const p = toEnDigits(String(phone || '')).replace(/[\s-]/g, '')
  if (!p) return null
  return usersApi.list().find((u) => toEnDigits(String(u.phone || '')).replace(/[\s-]/g, '') === p) || null
}

function ContactFormModal({ open, editing, scope = 'dashboard', staff = false, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', phone: '', nationalId: '' })
  // فقط برای پرسنل: همین‌جا حسابِ ورود به پنل هم ساخته/ویرایش می‌شود
  const [login, setLogin] = useState({ enabled: false, username: '', password: '', role: ROLE.STAFF })
  // مخاطبی که در همین باز‌شدنِ فرم ثبت شده — تا با خطای مرحله‌ی بعد دوباره ثبت نشود
  const savedRef = useRef(null)
  // خطای هر فیلد جدا: شماره، کد ملی و نامِ تکراری هرکدام زیرِ خودشان نوشته می‌شوند
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  // در بازار طرفِ حساب «همکار» است، نه مشتری
  const personWord = staff ? 'پرسنل' : scope === 'market' ? 'همکار' : 'مخاطب'

  // مقداردهی اولیه هنگام باز شدن
  useEffect(() => {
    if (open) {
      setForm(editing ? { name: editing.name, phone: editing.phone || '', nationalId: editing.nationalId || '' } : { name: '', phone: '', nationalId: '' })
      // پرسنلی که از قبل حسابِ پنل دارد، همان حساب برای ویرایش باز می‌شود
      const existing = staff && editing ? panelUserOf(editing.phone) : null
      setLogin(existing
        ? { enabled: true, username: existing.username, password: '', role: existing.role, id: existing.id }
        : { enabled: false, username: '', password: '', role: ROLE.STAFF })
      setErrors({}); setBusy(false); savedRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, staff])

  const canSubmit = form.name.trim() && form.phone.trim()

  // هم‌نامی و شماره‌ی مشترک واقعاً پیش می‌آید و نباید جلوی ثبت را بگیرد؛ فقط
  // تذکر داده می‌شود. کد ملی فرق دارد: آن را سرور رد می‌کند.
  const others = contactsApi.list(scope).filter((c) => String(c.id) !== String(editing?.id || ''))
  const nameTwin = form.name.trim() && others.find((c) => nameKey(c.name) === nameKey(form.name))
  const phoneTwin = toEnDigits(form.phone).replace(/[\s-]/g, '')
    && others.find((c) => toEnDigits(c.phone || '').replace(/[\s-]/g, '') === toEnDigits(form.phone).replace(/[\s-]/g, ''))

  // شماره/کد ملی/نامِ تکراری را سرور رد می‌کند؛ پیامش همین‌جا زیرِ همان فیلد می‌آید
  const submit = async () => {
    if (!canSubmit || busy) return
    setBusy(true); setErrors({})
    try {
      // اگر بارِ قبل مخاطب ثبت شد و فقط ساختنِ حسابِ پنل خطا داد، دوباره ثبتش نکن
      if (editing) {
        await contactsApi.update(editing.id, form)
      } else if (!savedRef.current) {
        // مخاطب در همان اسکوپ ثبت می‌شود؛ رکوردِ ساخته‌شده برای رفتن سرِ کارتش لازم است
        const created = await contactsApi.add({ ...form, scope, ...(staff ? { isStaff: true } : {}) })
        savedRef.current = created
        onCreated?.(created)
      }
      // حسابِ ورود به پنل — فقط برای پرسنل و فقط وقتی خواسته شده باشد.
      // مخاطب قبلاً ثبت شده؛ اگر این مرحله خطا بدهد فقط همین بخش پیام می‌گیرد.
      if (staff && login.enabled) {
        const payload = { name: form.name, username: login.username.trim(), role: login.role, phone: form.phone }
        if (login.id) {
          if (login.password) payload.password = login.password
          await usersApi.update(login.id, payload)
        } else {
          await usersApi.add({ ...payload, password: login.password })
        }
      }
      onClose()
    } catch (e) {
      const errs = e?.data?.errors || {}
      setErrors({
        name: errs.name?.[0] || '',
        phone: errs.phone?.[0] || '',
        nationalId: errs.national_id?.[0] || '',
        username: errs.username?.[0] || '',
        password: errs.password?.[0] || '',
        // خطایی که به هیچ فیلدی نچسبیده، بالای فرم نوشته می‌شود
        form: Object.keys(errs).length ? '' : e?.message || 'ثبت انجام نشد.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `ویرایش ${personWord}` : `ثبت ${personWord} جدید`}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit || busy}>{editing ? 'ذخیره' : `ثبت ${personWord}`}</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        {errors.form && (
          <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] leading-5 text-neg">{errors.form}</p>
        )}
        <Field label="نام و نام خانوادگی">
          <Input
            value={form.name}
            onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors((s) => ({ ...s, name: '' })) }}
            className={errors.name ? 'border-neg/60' : nameTwin ? 'border-warn/60' : ''}
            placeholder="مثلاً علی رضایی"
            autoFocus
          />
          {errors.name && <span className="mt-1 block text-[11px] leading-5 text-neg">{errors.name}</span>}
          {!errors.name && nameTwin && (
            <span className="mt-1 block text-[11px] leading-5 text-warn">
              «{nameTwin.name}» با همین نام ثبت شده{nameTwin.phone ? ` — ${toFaDigits(nameTwin.phone)}` : ''}. اگر نفرِ دیگری است، می‌توانید ثبت کنید.
            </span>
          )}
        </Field>
        <Field label="شماره تلفن">
          <Input
            value={form.phone}
            onChange={(e) => { setForm({ ...form, phone: e.target.value }); setErrors((s) => ({ ...s, phone: '' })) }}
            className={`nums ${errors.phone ? 'border-neg/60' : phoneTwin ? 'border-warn/60' : ''}`}
            placeholder="09..."
            inputMode="numeric"
          />
          {errors.phone && <span className="mt-1 block text-[11px] leading-5 text-neg">{errors.phone}</span>}
          {!errors.phone && phoneTwin && (
            <span className="mt-1 block text-[11px] leading-5 text-warn">
              این شماره قبلاً برای «{phoneTwin.name}» ثبت شده. اگر واقعاً همین است، می‌توانید ثبت کنید.
            </span>
          )}
        </Field>
        <Field label="کد ملی">
          <Input
            value={form.nationalId}
            onChange={(e) => { setForm({ ...form, nationalId: e.target.value }); setErrors((s) => ({ ...s, nationalId: '' })) }}
            className={`nums ${errors.nationalId ? 'border-neg/60' : ''}`}
            placeholder="۰۰۱۲۳۴۵۶۷۸"
            inputMode="numeric"
          />
          {/* کد ملی تنها چیزی است که واقعاً یکتاست و ثبتِ تکراری‌اش رد می‌شود */}
          {errors.nationalId && <span className="mt-1 block text-[11px] leading-5 text-neg">{errors.nationalId}</span>}
        </Field>

        {/* حسابِ ورود به پنل — همین‌جا، تا برای ثبتِ پرسنل لازم نباشد به صفحه‌ی دیگری رفت */}
        {staff && (
          <div className="rounded-xl border border-line bg-ink-850 p-3">
            <button
              type="button"
              onClick={() => setLogin((s) => ({ ...s, enabled: !s.enabled }))}
              className="flex w-full items-center gap-3 text-right"
            >
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${login.enabled ? 'border-gold-400 bg-gold-400 text-ink-950' : 'border-gray-500'}`}>
                {login.enabled && <Check size={14} />}
              </span>
              <span className="text-sm text-gray-200">
                {login.id ? 'حسابِ ورود به پنل دارد' : 'برای ورود به پنل، نام کاربری و رمز بساز'}
              </span>
            </button>

            {login.enabled && (
              <div className="mt-3 space-y-3">
                <Field label="نام کاربری">
                  <Input
                    value={login.username}
                    onChange={(e) => { setLogin({ ...login, username: e.target.value }); setErrors((s) => ({ ...s, username: '' })) }}
                    className={`nums ${errors.username ? 'border-neg/60' : ''}`}
                    placeholder="مثلاً ali"
                  />
                  {errors.username && <span className="mt-1 block text-[11px] leading-5 text-neg">{errors.username}</span>}
                </Field>
                <Field label={login.id ? 'رمز عبور (خالی = بدون تغییر)' : 'رمز عبور'}>
                  <Input
                    type="password"
                    value={login.password}
                    onChange={(e) => { setLogin({ ...login, password: e.target.value }); setErrors((s) => ({ ...s, password: '' })) }}
                    className={errors.password ? 'border-neg/60' : ''}
                  />
                  {errors.password && <span className="mt-1 block text-[11px] leading-5 text-neg">{errors.password}</span>}
                </Field>
                <Field label="سطح دسترسی">
                  <Select value={login.role} onChange={(e) => setLogin({ ...login, role: e.target.value })}>
                    <option value={ROLE.STAFF}>پرسنل معمولی</option>
                    <option value={ROLE.SUPER}>سوپرادمین</option>
                  </Select>
                </Field>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
