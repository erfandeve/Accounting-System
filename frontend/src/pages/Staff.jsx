import { useState, useEffect } from 'react'
import { UserCog, Plus, Trash2, Pencil, ShieldCheck, User } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Input, Select, Badge, ConfirmBar } from '../components/ui'
import { users as usersApi } from '../api'
import { useAuth, ROLE } from '../context/AuthContext'
import { useDB } from '../hooks/useDB'
import { toFaDigits } from '../lib/format'

export default function Staff() {
  useDB()
  const { user: me } = useAuth()
  const list = usersApi.list()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)

  return (
    <div>
      <PageHeader
        icon={UserCog}
        title="مدیریت پرسنل"
        subtitle="ثبت، ویرایش و حذف کاربران پنل"
        actions={<Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus size={16} /> ثبت پرسنل</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((u) => (
          <div key={u.id} className="card flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className={`grid h-10 w-10 place-items-center rounded-xl ${u.role === ROLE.SUPER ? 'bg-gold-500/12 text-gold-300' : 'bg-ink-800 text-gray-400'}`}>
                {u.role === ROLE.SUPER ? <ShieldCheck size={18} /> : <User size={18} />}
              </div>
              <div>
                <p className="font-medium text-gray-100">{u.name}</p>
                <p className="text-[11px] text-gray-500 nums">{u.username}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={u.role === ROLE.SUPER ? 'gold' : 'default'}>{u.role === ROLE.SUPER ? 'سوپرادمین' : 'پرسنل'}</Badge>
              <button onClick={() => { setEditing(u); setOpen(true) }} className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-gold-300"><Pencil size={15} /></button>
              {u.id !== me?.id && (
                <button onClick={() => setConfirmDel(u)} className="rounded-lg p-2 text-gray-400 hover:bg-neg/10 hover:text-neg"><Trash2 size={15} /></button>
              )}
            </div>
          </div>
        ))}
      </div>

      <StaffFormModal open={open} editing={editing} onClose={() => { setOpen(false); setEditing(null) }} />
      <ConfirmBar
        open={!!confirmDel}
        message={`کاربر «${confirmDel?.name}» حذف شود؟`}
        onConfirm={() => { usersApi.remove(confirmDel.id); setConfirmDel(null) }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

function StaffFormModal({ open, editing, onClose }) {
  const [form, setForm] = useState({ name: '', username: '', password: '', role: ROLE.STAFF, phone: '' })
  // نامِ کاربریِ تکراری را سرور رد می‌کند؛ پیامش باید همین‌جا دیده شود
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(editing
        ? { name: editing.name, username: editing.username, password: '', role: editing.role, phone: editing.phone || '' }
        : { name: '', username: '', password: '', role: ROLE.STAFF, phone: '' })
      setError(''); setBusy(false)
    }
  }, [open, editing])

  const canSubmit = form.name.trim() && form.username.trim() && (editing || form.password)

  const submit = async () => {
    if (!canSubmit || busy) return
    setBusy(true); setError('')
    try {
      if (editing) {
        const patch = { name: form.name, username: form.username, role: form.role, phone: form.phone }
        if (form.password) patch.password = form.password
        await usersApi.update(editing.id, patch)
      } else {
        await usersApi.add(form)
      }
      onClose()
    } catch (e) {
      setError(e?.data?.errors?.username?.[0] || e?.message || 'ثبت انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'ویرایش پرسنل' : 'ثبت پرسنل جدید'}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!canSubmit || busy}>{editing ? 'ذخیره' : 'ثبت'}</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        {!!error && <p className="rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-[12px] leading-5 text-neg">{error}</p>}
        <Field label="نام و نام خانوادگی"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
        <Field label="نام کاربری"><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="nums" /></Field>
        <Field label={editing ? 'رمز عبور (خالی = بدون تغییر)' : 'رمز عبور'}><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="سطح دسترسی">
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value={ROLE.STAFF}>پرسنل معمولی</option>
            <option value={ROLE.SUPER}>سوپرادمین</option>
          </Select>
        </Field>
        <Field label="شماره تماس"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="nums" /></Field>
      </div>
    </Modal>
  )
}
