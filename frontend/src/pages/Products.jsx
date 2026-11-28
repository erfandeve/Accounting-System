import { useMemo, useState } from 'react'
import { Boxes, Plus, Trash2, Pencil, Tags, ChevronDown } from 'lucide-react'
import { motion } from 'framer-motion'
import PageHeader from '../components/PageHeader'
import { Modal, Button, Field, Input, Select, Badge, EmptyState, ConfirmBar } from '../components/ui'
import { products as productsApi, productCategories as categoriesApi } from '../api'
import { BASE_TYPE_LIST, BASE_TYPES, categoryList, categoryLabel, suggestedCategory, sortCategories } from '../domain/products'
import { useDB } from '../hooks/useDB'
import { formatJalali } from '../lib/jalali'
import { toFaDigits } from '../lib/format'

const EMPTY_PRODUCT = { name: '', baseType: 'new_gold', category: 'gold' }

export default function Products() {
  useDB()
  const list = productsApi.list()
  const cats = categoryList()

  const [prodModal, setProdModal] = useState(false)
  const [editingProd, setEditingProd] = useState(null)
  const [catModal, setCatModal] = useState(false)
  const [editingCat, setEditingCat] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [openCats, setOpenCats] = useState({})   // کدام سر‌دسته باز است
  const [catError, setCatError] = useState('')

  // محصولات زیرِ سر‌دسته‌ی خودشان گروه می‌شوند
  const grouped = useMemo(() => {
    const byCat = {}
    for (const p of list) {
      const c = p.category || 'other'
      ;(byCat[c] = byCat[c] || []).push(p)
    }
    // سر‌دسته‌های تعریف‌شده + هر دسته‌ی یتیمی که هنوز محصول دارد
    const ids = sortCategories([...new Set([...cats.map((c) => c.id), ...Object.keys(byCat)])])
    return ids.map((id) => ({ id, label: categoryLabel(id), items: byCat[id] || [] }))
  }, [list, cats])

  const toggle = (id) => setOpenCats((o) => ({ ...o, [id]: !o[id] }))

  const removeCategory = async (cat) => {
    setCatError('')
    try {
      await categoriesApi.remove(cat.dbId ?? cat.id)
    } catch (e) {
      setCatError(e?.data?.errors?.category?.[0] || e?.message || 'حذف انجام نشد.')
    }
  }

  return (
    <div>
      <PageHeader
        icon={Boxes}
        title="مدیریت محصولات"
        subtitle="سر‌دسته‌ها و محصولاتِ هر سر‌دسته — در فرم‌های ریزمعامله، سرمایه‌گذاری و موجودی نمایش داده می‌شوند"
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => { setEditingCat(null); setCatModal(true) }}>
              <Tags size={16} /> دسته جدید
            </Button>
            <Button size="sm" onClick={() => { setEditingProd(null); setProdModal(true) }}>
              <Plus size={16} /> محصول جدید
            </Button>
          </div>
        }
      />

      {catError && (
        <p className="mb-3 rounded-xl border border-neg/40 bg-neg/8 px-3 py-2 text-[12px] text-neg">{catError}</p>
      )}

      {list.length === 0 && cats.length === 0 ? (
        <EmptyState icon={Boxes} title="محصولی تعریف نشده" hint="اولین سر‌دسته و محصول را اضافه کنید" />
      ) : (
        <div className="space-y-3">
          {grouped.map((g) => {
            const open = openCats[g.id] ?? true
            const cat = cats.find((c) => c.id === g.id)
            return (
              <div key={g.id} className="card overflow-hidden">
                {/* سرِ دسته */}
                <div className="flex items-center gap-2 px-4 py-3">
                  <button onClick={() => toggle(g.id)} className="flex min-w-0 flex-1 items-center gap-2 text-right">
                    <motion.span animate={{ rotate: open ? 180 : 0 }} className="shrink-0 text-gray-400">
                      <ChevronDown size={16} />
                    </motion.span>
                    <span className="truncate font-medium text-gray-100">{g.label}</span>
                    <Badge tone="default">{toFaDigits(g.items.length)} محصول</Badge>
                  </button>
                  {cat && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => { setEditingCat(cat); setCatModal(true) }}
                        title="ویرایش نام دسته"
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => setConfirmDel({ kind: 'cat', cat, label: `دسته‌ی «${g.label}»` })}
                        title="حذف دسته"
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>

                {/* محصولاتِ این دسته */}
                {open && (
                  <div className="anim-expand space-y-2 border-t border-line px-3 py-3">
                    {g.items.length === 0 ? (
                      <p className="px-1 py-2 text-[11px] text-gray-500">محصولی در این دسته نیست.</p>
                    ) : (
                      g.items.map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-850 px-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-gray-100">{p.name}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <Badge tone="gold">{BASE_TYPES[p.baseType]?.label || p.baseType}</Badge>
                              <span className="text-[10px] text-gray-500 nums">{formatJalali(p.createdAt)}</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              onClick={() => { setEditingProd(p); setProdModal(true) }}
                              title="ویرایش محصول"
                              className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-gold-300"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              onClick={() => setConfirmDel({ kind: 'prod', prod: p, label: `محصول «${p.name}»` })}
                              className="rounded-lg p-1.5 text-gray-400 hover:bg-neg/10 hover:text-neg"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full"
                      onClick={() => { setEditingProd({ category: g.id }); setProdModal(true) }}
                    >
                      <Plus size={14} /> افزودن محصول به «{g.label}»
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {prodModal && (
        <ProductModal
          editing={editingProd?.id ? editingProd : null}
          presetCategory={editingProd?.id ? null : editingProd?.category}
          cats={cats}
          onClose={() => { setProdModal(false); setEditingProd(null) }}
        />
      )}
      {catModal && (
        <CategoryModal editing={editingCat} onClose={() => { setCatModal(false); setEditingCat(null) }} />
      )}

      <ConfirmBar
        open={!!confirmDel}
        message={`${confirmDel?.label} حذف شود؟`}
        onConfirm={() => {
          if (confirmDel.kind === 'prod') productsApi.remove(confirmDel.prod.id)
          else removeCategory(confirmDel.cat)
          setConfirmDel(null)
        }}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

/** ثبت/ویرایشِ یک محصول */
function ProductModal({ editing, presetCategory, cats, onClose }) {
  const [form, setForm] = useState(
    editing
      ? { name: editing.name, baseType: editing.baseType, category: editing.category || 'other' }
      : { ...EMPTY_PRODUCT, category: presetCategory || EMPTY_PRODUCT.category }
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // با تغییر نوع پایه، دسته‌بندی پیشنهادی خودکار ست می‌شود (فقط در ثبتِ جدید)
  const onBaseTypeChange = (baseType) =>
    setForm((f) => ({ ...f, baseType, category: editing ? f.category : suggestedCategory(baseType) }))

  const submit = async () => {
    if (!form.name.trim() || busy) return
    setBusy(true); setError('')
    try {
      if (editing) await productsApi.update(editing.id, form)
      else await productsApi.add(form)
      onClose()
    } catch (e) {
      setError(e?.message || 'ثبت انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? `ویرایش «${editing.name}»` : 'تعریف محصول جدید'}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!form.name.trim() || busy}>
            {editing ? 'ذخیره' : 'ثبت محصول'}
          </Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="نام محصول">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثلاً ربع ۴۰۳" autoFocus />
        </Field>
        <Field label="نوع پایه (فرمول محاسبه)" hint="فرمول‌های خرید/فروش بر اساس این نوع اعمال می‌شوند">
          <Select value={form.baseType} onChange={(e) => onBaseTypeChange(e.target.value)}>
            {BASE_TYPE_LIST.map((bt) => (
              <option key={bt.id} value={bt.id}>{bt.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="سر‌دسته" hint="محصول زیرِ همین سر‌دسته در فرم‌ها انتخاب می‌شود">
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </Select>
        </Field>
        {error && <p className="text-[11px] text-neg">{error}</p>}
      </div>
    </Modal>
  )
}

/** ثبت/ویرایشِ یک سر‌دسته */
function CategoryModal({ editing, onClose }) {
  const [label, setLabel] = useState(editing?.label || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!label.trim() || busy) return
    setBusy(true); setError('')
    try {
      if (editing) await categoriesApi.update(editing.dbId ?? editing.id, { label: label.trim() })
      else await categoriesApi.add({ label: label.trim() })
      onClose()
    } catch (e) {
      setError(e?.message || 'ثبت انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'ویرایش سر‌دسته' : 'سر‌دسته‌ی جدید'}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={!label.trim() || busy}>{editing ? 'ذخیره' : 'ثبت دسته'}</Button>
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="نام سر‌دسته" hint="مثلاً «زعفران» یا «پسته»">
          <Input value={label} onChange={(e) => { setLabel(e.target.value); setError('') }} placeholder="نام دسته…" autoFocus />
        </Field>
        {error && <p className="text-[11px] text-neg">{error}</p>}
      </div>
    </Modal>
  )
}
