// نمایشِ مقدارِ سرمایه‌گذاری — یک قاعده برای همه‌ی صفحه‌ها:
//   ریالی          → «ریالی» و خودِ مبلغ (یک بار، بدونِ «ریال»ِ اضافه)
//   طلا / وزنی     → نامِ محصول (شمش، آبشده، زعفران…) و مقدار با «گرم»
//   سکه            → نامِ سکه و تعداد با «عدد»
//   ارز            → نامِ ارز و خودِ مقدار
// ارزشِ ریالیِ کالاها عمداً نشان داده نمی‌شود؛ بعد از ثبت، فقط مقدار و درآمد مهم است.

import { BASE_TYPES, isGoldBaseType } from './products'
import { monthlyIncome } from './investmentIncome'
import { formatNumber, toFaDigits } from '../lib/format'

/** نام و واحدِ یک سرمایه (یا هر چیزی که baseType و productName دارد) */
/**
 * درآمدِ یک سرمایه برای نمایش.
 *
 * گِردکردن کارِ سرور است، نه نمایش: درآمد همان‌جا رند ذخیره می‌شود — ریالی
 * رو به بالا تا پنج رقمِ آخر (۶۶,۲۸۴,۳۳۳ → ۶۶,۳۰۰,۰۰۰) و کالایی تا سه رقمِ
 * اعشار. پس این‌جا فقط همان عدد نشان داده می‌شود و «همه» دقیقاً صفرش می‌کند.
 *
 * درآمد می‌تواند منفی باشد و منفی هم نشان داده می‌شود: یعنی بیشتر از سودِ
 * موجود برداشت شده و سودِ ماه‌های بعد همان را جبران می‌کند. «تعدیلِ روزهای
 * میانِ ماه» دیگر اینجا نمی‌آید؛ سرور آن را جدا نگه می‌دارد و سرِ ماه با سودش
 * جمع می‌کند (pending_adjust).
 */
export function incomeValue(item, value) {
  return displayIncome(value)
}

/*
 | سقفِ «همه» — همان عددِ درآمد، بی‌کم‌وکاست.
 |
 | گِردکردن دیگر کارِ نمایش نیست؛ سرور خودش درآمد را رند ذخیره می‌کند
 | (ریالی تا پنج رقمِ آخر، کالایی تا سه رقمِ اعشار). پس آنچه دیده می‌شود
 | همان است که هست و «همه» دقیقاً صفرش می‌کند.
 */
export function incomeCap(item, value) {
  return displayIncome(value)
}

/** درآمدِ خام → درآمدِ قابلِ نمایش */
export function displayIncome(value) {
  return Number(value) || 0
}

export function formatIncome(item, value) {
  return formatQty(item, incomeValue(item, value))
}

export function qtyParts(item) {
  const bt = BASE_TYPES[item?.baseType]
  if (bt?.isCash) return { name: 'ریالی', unit: '', maxFrac: 0 }
  const name = item?.productName || '—'
  if (bt?.measure === 'weight') return { name, unit: 'گرم', maxFrac: 3 }
  // اعشار لازم است: سودِ ماهانه‌ی ۱۰ سکه با ۳٪ می‌شود ۰٫۳ سکه، نه صفر
  if (bt?.measure === 'count') return { name, unit: 'عدد', maxFrac: 3 }
  return { name, unit: '', maxFrac: 3 }
}

/** فقط عدد و واحد — «۲۱ گرم»، «۵ عدد»، «۲۰۰,۰۰۰,۰۰۰» */
export function formatQty(item, value) {
  const { unit, maxFrac } = qtyParts(item)
  const v = Number(value) || 0
  // درآمد می‌تواند منفی باشد؛ علامتِ منفیِ درست (−) مثلِ بقیه‌ی برنامه، نه خط‌تیره
  const n = (v < 0 ? '−' : '') + formatNumber(Math.abs(v), { maxFrac })
  return unit ? `${n} ${unit}` : n
}

// ترتیبِ نمایش: طلاها اول، بعد سکه و ارز، بعد بقیه‌ی کالاها، و ریالی آخر
function rank(item) {
  const bt = BASE_TYPES[item?.baseType]
  if (isGoldBaseType(item?.baseType)) return 0
  if (bt?.measure === 'count') return 1
  if (item?.baseType === 'currency') return 2
  if (bt?.isCash) return 4
  return 3
}

/**
 * جمع بر اساسِ محصول.
 * هر محصول یک ردیف؛ ریالی‌ها همه یک ردیف‌اند چون یک واحد دارند.
 *
 * @param {Array} list        سرمایه‌گذاری‌ها
 * @param {Function} valueOf  چه چیزی جمع شود (مقدار، درآمد، سودِ ماهانه…)
 * @returns {Array<{key, productName, baseType, value}>}
 */
export function sumByProduct(list, valueOf) {
  const map = new Map()
  for (const inv of list || []) {
    const v = Number(valueOf(inv)) || 0
    const isCash = !!BASE_TYPES[inv.baseType]?.isCash
    const key = isCash ? 'cash' : String(inv.productId ?? inv.productName)
    const row = map.get(key) || { key, productName: inv.productName, baseType: inv.baseType, value: 0 }
    row.value += v
    map.set(key, row)
  }
  return [...map.values()]
    .filter((r) => Math.abs(r.value) > 1e-9)
    .sort((a, b) => rank(a) - rank(b) || String(a.productName).localeCompare(String(b.productName), 'fa'))
}

/**
 * درآمدی که ماهِ بعد باید بدهیم — برای هر سرمایه‌ی سوددار، درصدِ ماهانه × مقدارِ
 * فعلی‌اش، به همان واحدِ خودِ سرمایه. سلف سودِ درصدی ندارد و خودبه‌خود صفر است.
 * چون از مقدارِ فعلی حساب می‌شود، با افزودن به سرمایه خودش به‌روز می‌شود.
 */
export function nextMonthIncome(list) {
  return sumByProduct((list || []).filter((i) => i.status === 'active'), monthlyIncome)
}

// ─────────────────────── ریزتراکنش‌های سرمایه‌گذاری ───────────────────────

/** «۱۰ گرم آبشده»، «۵ عدد ربع سکه»، «ریالی ۲۰۰,۰۰۰,۰۰۰» */
export function subjectText(item, value) {
  const { name } = qtyParts(item)
  if (BASE_TYPES[item?.baseType]?.isCash) return `ریالی ${formatQty(item, value)}`
  return `${formatQty(item, value)} ${name}`
}

// رکوردهای قدیمی مقدارِ «ثبت» را فقط در متن داشتند: «اضافه کردن به سرمایه: 45 نو»
function amountFromText(text) {
  const m = /:\s*(-?[\d.]+)\s/.exec(String(text || ''))
  return m ? Number(m[1]) : null
}

/**
 * متن و تاریخِ یک ریزتراکنشِ سرمایه‌گذاری.
 *
 * چیزی که سرمایه‌گذاری/برداشت شده به واحدِ خودش نوشته می‌شود (گرم، عدد، ریالی)،
 * نه ارزشِ ریالی‌اش. تاریخ همان تاریخِ فرم است (مثلاً سرمایه‌ی پیشینِ یک ماه
 * پیش)، نه لحظه‌ی ثبت در سامانه.
 *
 * رکوردهای قدیمی که داده‌ی ساخت‌یافته ندارند از روی خودِ سرمایه و متن کامل
 * می‌شوند؛ اگر نشد، همان متنِ ذخیره‌شده نشان داده می‌شود.
 *
 * @param {object} log
 * @param {object|null} inv            سرمایه‌ی همین رویداد (برای رکوردهای قدیمی)
 * @param {(name:string)=>string|undefined} baseTypeOf  نوعِ پایه از روی نامِ محصول
 * @returns {{ text: string, date: string }}
 */
export function describeLog(log, inv, baseTypeOf = () => undefined) {
  const m = log?.meta || {}
  const product = m.product || inv?.productName
  const item = { productName: product, baseType: m.baseType || inv?.baseType || baseTypeOf(product) }
  const date =
    m.date ||
    // ثبتِ قدیمی تاریخِ فرم را در meta نداشت؛ همان تاریخِ شروعِ خودِ سرمایه است
    (log?.type === 'create' ? inv?.startDate : null) ||
    log?.createdAt

  const known = !!item.baseType
  const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
  let text = null

  switch (log?.type) {
    case 'create':
    case 'add': {
      const amount = n(m.amount) ?? n(m.deltaQuantity) ?? amountFromText(log.text)
      if (known && amount !== null) text = `افزودن به سرمایه: ${subjectText(item, amount)}`
      break
    }
    case 'withdraw':
    case 'withdraw-all': {
      const amount = n(m.amount) ?? n(m.quantity)
      if (known && amount !== null) {
        text = log.type === 'withdraw-all'
          ? `برداشتِ کلِ سرمایه: ${subjectText(item, amount)} — سرمایه بسته شد`
          : `برداشت از سرمایه: ${subjectText(item, amount)}`
        // اگر به‌جای پول کالا داده شده، همان کالا هم نوشته می‌شود
        const paidBt = m.paidBaseType || baseTypeOf(m.paidProduct)
        if (m.paidProduct && m.paidProduct !== 'پول نقد' && paidBt && !BASE_TYPES[paidBt]?.isCash && n(m.paidQuantity)) {
          text += ` · پرداخت با ${subjectText({ productName: m.paidProduct, baseType: paidBt }, n(m.paidQuantity))}`
        }
        if (m.legacy) text += ' · پیشین (بدون پرداخت)'
      }
      break
    }
    case 'accrual': {
      // سودِ ماه‌هایی که پیش از ثبت گذشته بود (سرمایه‌ی تاریخ‌گذشته)
      const amount = n(m.amount)
      if (known && amount !== null) {
        text = `سودِ ${toFaDigits(n(m.months) || 0)} ماهِ گذشته به درآمد اضافه شد: ${subjectText(item, amount)}`
      }
      break
    }
    case 'income-add': {
      const amount = n(m.amount)
      if (known && amount !== null) text = `درآمد به سپرده اضافه شد: ${subjectText(item, amount)}`
      break
    }
    case 'income-withdraw': {
      const amount = n(m.amount)
      if (known && amount !== null) {
        text = `برداشتِ درآمد: ${subjectText(item, amount)}`
        if (m.legacy) text += ' · پیشین (بدون پرداخت)'
      }
      break
    }
    case 'convert': {
      const from = { productName: m.from, baseType: m.fromBaseType || baseTypeOf(m.from) }
      const to = { productName: m.to, baseType: m.toBaseType || baseTypeOf(m.to) }
      if (from.baseType && to.baseType && n(m.fromAmount) !== null && n(m.toAmount) !== null) {
        text = `تبدیل ${subjectText(from, n(m.fromAmount))} به ${subjectText(to, n(m.toAmount))}`
        // درصدِ سود با تبدیل عوض می‌شود (هر محصول درصدِ خودش را دارد)
        if (!m.forward && n(m.toRate) !== null) {
          const pct = (v) => `${toFaDigits(formatNumber(v, { maxFrac: 3 }))}٪`
          text += n(m.fromRate) !== null && n(m.fromRate) !== n(m.toRate)
            ? ` · سود ماهانه ${pct(n(m.fromRate))} ← ${pct(n(m.toRate))}`
            : ` · سود ماهانه ${pct(n(m.toRate))}`
        }
      }
      break
    }
    default:
      break
  }

  return { text: text || log?.text || '', date }
}

// ─────────────────────── خلاصه‌ی اقلامِ فاکتور ───────────────────────

/**
 * یک عملیاتِ سرمایه‌گذاری در یک خط — «افزودن به سرمایه: ۱۰ گرم آبشده».
 * تبدیل از برچسبِ ذخیره‌شده‌اش خوانده می‌شود، چون بعد از قطعی‌شدن خودِ سرمایه
 * محصولِ تازه را دارد و نامِ محصولِ قبلی دیگر از روی آن پیدا نمی‌شود.
 */
export function describeOp(op, products = [], invs = []) {
  const p = op?.params || {}
  const prod = (id) => products.find((x) => String(x.id) === String(id))
  const inv = invs.find((i) => String(i.id) === String(op?.investmentId))
  const asItem = (pr) => pr && { productName: pr.name, baseType: pr.baseType }

  if (op?.op === 'add') {
    const cap = asItem(prod(p.capitalProduct))
    if (cap) return `افزودن به سرمایه: ${subjectText(cap, p.amount)}`
  } else if (op?.op === 'withdraw') {
    if (inv) return `برداشت از سرمایه: ${subjectText(inv, p.quantity)}`
  } else if (op?.op === 'income') {
    if (inv) {
      if (p.incomeOp === 'withdraw') return `برداشتِ درآمد: ${subjectText(inv, p.amount)}`
      // تبدیلِ درآمد به سرمایه‌ی محصولِ دیگر
      const into = asItem(prod(p.intoProduct))
      if (into && Number(p.intoAmount) > 0) {
        return `تبدیلِ درآمد: ${subjectText(inv, p.amount)} به ${subjectText(into, p.intoAmount)}`
      }
      return `درآمد به سپرده: ${subjectText(inv, p.amount)}`
    }
  }
  return op?.label || 'سرمایه‌گذاری'
}

/** یک ریزمعامله در یک خط — «فروش ۲ عدد ربع سکه» */
export function describeTx(tx) {
  if (!tx) return ''
  if (BASE_TYPES[tx.baseType]?.isCash) return `${tx.mode} ${tx.productName || 'ریالی'}`
  return `${tx.mode} ${subjectText({ productName: tx.productName, baseType: tx.baseType }, tx.quantity)}`
}
