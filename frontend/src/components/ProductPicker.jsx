import { useMemo, useState, useEffect } from 'react'
import { Field, Select } from './ui'
import { sortProducts, sortCategories, categoryLabel, preferredModel, BASE_TYPES } from '../domain/products'

const X = 'x:' // پیشوندِ گزینه‌های خارج از محصولات (مثل «پول نقد»)

/**
 * مدلِ پیش‌فرضِ یک سر‌دسته: اول آنچه این فرم خواسته (preferBaseType)، وگرنه
 * پیش‌فرضِ خودِ سر‌دسته (طلا → آبشده، ارز → دلار).
 */
function defaultModel(rows, category, preferBaseType) {
  const wanted = preferBaseType ? rows.find((p) => p.baseType === preferBaseType) : null

  return wanted ?? preferredModel(rows, category)
}

/**
 * انتخاب محصول به‌صورت آبشاری: اول سر‌دسته (سکه/طلا/ارز/…) بعد مدل.
 * سر‌دسته‌ای که فقط یک مدل دارد (مثل «ریالی») خودکار انتخاب می‌شود و فیلد دوم نمی‌آید.
 * `extra` گزینه‌های غیرمحصولی است که کنارِ سر‌دسته‌ها می‌آید: [{ value, label }]
 */
/**
 * preferBaseType: با انتخابِ سر‌دسته، مدلِ پیش‌فرض خودش انتخاب می‌شود — مثلاً در
 * سرمایه‌گذاری، «طلا» یعنی «آبشده». باز هم قابلِ تغییر است.
 */
/**
 * hideCash: سر‌دسته‌ی «ریالی» را نشان نمی‌دهد. جایی لازم است که گزینه‌ی
 * غیرمحصولیِ «پول نقد (ریالی)» هم در همان فهرست هست — وگرنه دو گزینه‌ی
 * یکسان («پول نقد (ریالی)» و «ریالی») کنارِ هم می‌نشست و دومی بی‌خود بود.
 */
export default function ProductPicker({ products, value, onChange, label = 'نوع محصول', modelLabel, extra = [], preferBaseType = null, hideCash = false }) {
  const list = useMemo(() => sortProducts(products || []), [products])
  const isExtra = (v) => extra.some((e) => String(e.value) === String(v))
  const catOf = (v) => {
    if (!v) return ''
    if (isExtra(v)) return X + v
    return list.find((p) => String(p.id) === String(v))?.category || ''
  }
  const [cat, setCat] = useState(() => catOf(value))

  // اگر محصول از بیرون عوض شد، سر‌دسته هم همراهش برود
  useEffect(() => {
    const c = catOf(value)
    if (c && c !== cat) setCat(c)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  // سر‌دسته‌های قابلِ انتخاب. با hideCash، «ریالی» کنار گذاشته می‌شود — ولی اگر
  // انتخابِ فعلی خودش ریالی است (ردیفِ قدیمی در حالِ ویرایش) حذفش نمی‌کنیم،
  // وگرنه انتخابِ کاربر بی‌صدا پاک می‌شد.
  const cats = useMemo(() => {
    const all = [...new Set(list.map((p) => p.category || 'other'))]
    if (!hideCash) return sortCategories(all)
    const current = catOf(value)
    const keep = all.filter(
      (c) => c === current || !list.some((p) => (p.category || 'other') === c && BASE_TYPES[p.baseType]?.isCash)
    )
    return sortCategories(keep)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, hideCash, value])
  /*
   | مدل‌های این سر‌دسته — مدلِ پیش‌فرض اولِ فهرست می‌آید (طلا → آبشده،
   | ارز → دلار)، چون همان است که بیشترِ وقت‌ها انتخاب می‌شود.
   */
  const catProducts = useMemo(() => {
    if (cat.startsWith(X)) return []
    const rows = list.filter((p) => (p.category || 'other') === cat)
    const first = defaultModel(rows, cat, preferBaseType)
    if (!first) return rows

    return [first, ...rows.filter((p) => p !== first)]
  }, [list, cat, preferBaseType])
  const singleModel = catProducts.length === 1

  // سر‌دسته‌ی تک‌مدلی → خودش انتخاب شود
  useEffect(() => {
    if (singleModel && String(value) !== String(catProducts[0].id)) onChange(catProducts[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, singleModel])

  // اگر لیستِ محصولات عوض شد (مثلاً با تغییر مود) و انتخابِ فعلی دیگر معتبر نیست، پاک شود
  useEffect(() => {
    if (!cat || cat.startsWith(X)) return
    if (!cats.includes(cat)) { setCat(''); if (value) onChange(''); return }
    if (value && !catProducts.some((p) => String(p.id) === String(value))) onChange('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats, catProducts])

  return (
    <>
      <Field label={label}>
        <Select
          value={cat}
          onChange={(e) => {
            const v = e.target.value
            setCat(v)
            if (v.startsWith(X)) { onChange(v.slice(X.length)); return }
            // مدلِ پیش‌فرضِ این سر‌دسته (اگر داشته باشد) خودش انتخاب می‌شود
            const rows = list.filter((p) => (p.category || 'other') === v)
            const pick = defaultModel(rows, v, preferBaseType)
            onChange(pick ? pick.id : '')
          }}
        >
          <option value="">— انتخاب نوع محصول —</option>
          {extra.map((e) => (
            <option key={e.value} value={X + e.value}>{e.label}</option>
          ))}
          {cats.map((c) => (
            <option key={c} value={c}>{categoryLabel(c)}</option>
          ))}
        </Select>
      </Field>

      {cat && !cat.startsWith(X) && !singleModel && (
        <Field label={modelLabel || `مدل ${categoryLabel(cat)}`}>
          <Select value={value || ''} onChange={(e) => onChange(e.target.value)}>
            <option value="">— انتخاب مدل —</option>
            {catProducts.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
      )}
    </>
  )
}
