// تعریف انواع پایه محصولات، فیلدهای هر «نوع معامله» و فرمول محاسبه (بخش ۶ اسپک)
//
// هر baseType یک measure دارد (واحد سنجش موجودی/سرمایه):
//   weight → گرم، count → تعداد، amount → مقدار/مبلغ
//
// هر مود (دریافت/پرداخت/خرید/فروش) اگر مجاز باشد شامل:
//   fields:  آرایه‌ای از فیلدهای ورودی
//   compute: تابعی که {amount, quantity} برمی‌گرداند
//     amount   = ارزش ریالی/ریالی که روی «حساب» و «موجودی ریالی» اثر می‌گذارد (فقط خرید/فروش)
//     quantity = میزان جابه‌جایی موجودیِ خودِ محصول به واحد نیتیو (وزن/تعداد/مقدار)

export const MODE = {
  RECEIVE: 'دریافت',
  PAY: 'پرداخت',
  BUY: 'خرید',
  SELL: 'فروش',
}

export const ALL_MODES = [MODE.RECEIVE, MODE.PAY, MODE.BUY, MODE.SELL]

const n = (v) => Number(v) || 0

// ── فیلدهای پرکاربرد ─────────────────────────────────────────────
const F = {
  weight: (label = 'وزن طلا') => ({ key: 'weight', label, unit: 'گرم', type: 'number' }),
  count: (label = 'تعداد') => ({ key: 'count', label, unit: 'عدد', type: 'number' }),
  amount: (label = 'مقدار') => ({ key: 'amount', label, unit: '', type: 'number' }),
  ojrat: () => ({ key: 'ojrat', label: 'درصد اجرت', unit: '٪', type: 'number' }),
  sood: () => ({ key: 'sood', label: 'درصد سود', unit: '٪', type: 'number' }),
  buyBoard: () => ({ key: 'buyBoard', label: 'خرید تابلو', unit: 'ریال', type: 'number' }),
  sellBoard: () => ({ key: 'sellBoard', label: 'فروش تابلو', unit: 'ریال', type: 'number' }),
  buyPrice: () => ({ key: 'buyPrice', label: 'قیمت خرید', unit: 'ریال', type: 'number' }),
  sellPrice: () => ({ key: 'sellPrice', label: 'قیمت فروش', unit: 'ریال', type: 'number' }),
  buyRate: () => ({ key: 'buyRate', label: 'مظنه خرید', unit: 'ریال', type: 'number' }),
  sellRate: () => ({ key: 'sellRate', label: 'مظنه فروش', unit: 'ریال', type: 'number' }),
  tax: () => ({ key: 'tax', label: 'مالیات', unit: 'ریال', type: 'number' }),
}

// مود ساده‌ی «فقط ثبت مقدار» (دریافت/پرداخت که روی حساب اثر ندارند)
function recordOnly(qtyField, extraFields = []) {
  return {
    fields: [qtyField, ...extraFields],
    compute: (v) => ({ amount: 0, quantity: n(v[qtyField.key]) }),
  }
}

/**
 * جابه‌جاییِ طلای نو در بازار: اجرت روی خودِ وزن می‌نشیند —
 * ۵ گرمِ نو با اجرتِ ۷٪ یعنی ۵٫۳۵ گرم طلا در حسابِ همکار و در موجودی.
 * اجرتِ ریالی اینجا معنا ندارد (قیمتی در کار نیست) و اثری نمی‌گذارد.
 */
function goldMove(qtyField) {
  return {
    fields: [qtyField, WAGE_FIELD],
    compute: (v) => ({ amount: 0, quantity: withWage(n(v[qtyField.key]), v) }),
  }
}

export function withWage(weight, v) {
  const mode = v?.wageMode || AMOUNT_MODE.PERCENT
  const wage = n(v?.wage)
  if (mode !== AMOUNT_MODE.PERCENT || !wage) return weight
  return weight * (1 + wage / 100)
}

// دریافت/پرداختِ طلای نو در بازار: اجرتش هم ثبت می‌شود (شرطِ معامله است)،
// ولی مثلِ بقیه‌ی دریافت/پرداخت‌ها روی حساب اثری ندارد.
const WAGE_FIELD = { key: 'wage', label: 'اجرت', type: 'dual', modeKey: 'wageMode', optional: true }

/* ──────────────────────────────────────────────────────────────────
   فرمول ویژه‌ی محصولات طلا (خرید/فروش)

     ارزش طلا   = قیمت پایه × وزن
     سود        = ارزش طلا × درصد سود
     مالیات     = (اجرت + سود) × ۹٪
     قیمت نهایی = ارزش طلا + مالیات

   نکته: اجرت و سود فقط مبنای محاسبه‌ی مالیات‌اند و جداگانه به قیمت
   نهایی اضافه نمی‌شوند.
   ────────────────────────────────────────────────────────────────── */
export const GOLD_BASE_TYPES = ['new_gold', 'misc_gold', 'used_gold', 'broken_gold', 'repair_gold', 'parsian', 'bullion', 'melted_gold']
export const VAT_RATE = 10 // درصد مالیات بر ارزش افزوده

export function isGoldBaseType(baseTypeId) {
  return GOLD_BASE_TYPES.includes(baseTypeId)
}

// اجرت و سود می‌توانند «درصدی» (از ارزش طلا) یا «ریالی» وارد شوند. پیش‌فرض: درصد.
export const AMOUNT_MODE = { PERCENT: 'percent', RIAL: 'rial' }

// مقدار ریالیِ یک فیلد دوحالته را برمی‌گرداند
function dualValue(raw, mode, base) {
  return (mode || AMOUNT_MODE.PERCENT) === AMOUNT_MODE.PERCENT
    ? base * (n(raw) / 100)
    : n(raw)
}

// تفکیک کامل محاسبه (فرمولِ جدیدِ طلایی) — همه‌چیز «هرگرم» است و در پایان × وزن می‌شود.
//   ۱) عددِ بعد از اجرت:  A = پایه + اجرت            (اجرت: درصدی از پایه، یا ریالی)
//   ۲) عددِ بعد از سود:   B = A + سود                (سود: درصدی از A، یا ریالی)
//   ۳) اختلاف:            diff = B − پایه
//   ۴) مالیات:            مالیات = diff × ۹٪
//   ۵) قیمتِ هرگرم:       perGram = B + مالیات
//   ۶) مبلغ نهایی:        نهایی = perGram × وزن
function goldFormula(basePerGram, v) {
  const P = basePerGram
  const wageAmt = dualValue(v.wage, v.wageMode, P) // درصد از پایه، یا ریالی (هرگرم)
  const afterWage = P + wageAmt
  const rawProfit = v.profit !== undefined && v.profit !== '' ? v.profit : v.profitPercent
  const profitAmt = dualValue(rawProfit, v.profitMode, afterWage) // درصد از عددِ جدید (A)، یا ریالی
  const afterProfit = afterWage + profitAmt
  const diff = afterProfit - P
  const tax = diff * (VAT_RATE / 100)
  const perGram = afterProfit + tax
  const weight = n(v.weight)
  return {
    basePrice: P, weight,
    wageAmt, afterWage, profitAmt, afterProfit, diff, tax, perGram,
    // برای سازگاری با نمایش‌های قبلی
    goldValue: P * weight, wage: wageAmt, profit: profitAmt, taxable: diff,
    total: perGram * weight,
  }
}

export function goldBreakdown(v) {
  return goldFormula(n(v.basePrice), v)
}

// فروش طلا: وزن + قیمت‌پایه + اجرت و سود. اجرت فقط برای طلای نو اجباری است.
// ترتیب مهم است: فیلدها دوتا‌دوتا کنار هم می‌نشینند و در صفحه‌ی راست‌به‌چپ،
// اولی سمتِ راست می‌افتد — وزن راست، قیمتِ پایه چپ.
function goldSellFields(wageRequired) {
  return [
    { key: 'weight', label: 'وزن طلا', unit: 'گرم', type: 'number' },
    { key: 'basePrice', label: 'قیمت پایه (هر گرم)', unit: 'ریال', type: 'number' },
    // دوحالته: درصد (پیش‌فرض) یا ریالی
    { key: 'wage', label: 'اجرت', type: 'dual', modeKey: 'wageMode', optional: !wageRequired },
    { key: 'profit', label: 'سود', type: 'dual', modeKey: 'profitMode', optional: true },
  ]
}

// خرید طلا: فقط وزن × قیمت‌پایه — بدون اجرت، سود و مالیات
const GOLD_BUY_FIELDS = [
  { key: 'weight', label: 'وزن طلا', unit: 'گرم', type: 'number' },
  { key: 'basePrice', label: 'قیمت پایه (هر گرم)', unit: 'ریال', type: 'number' },
]

function goldSell(wageRequired = false) {
  return {
    fields: goldSellFields(wageRequired),
    isGold: true,
    compute: (v) => {
      const { total } = goldBreakdown(v)
      return { amount: total, quantity: n(v.weight) }
    },
  }
}

function goldBuy() {
  return {
    fields: GOLD_BUY_FIELDS,
    isGold: true,
    isBuy: true,
    compute: (v) => ({ amount: n(v.basePrice) * n(v.weight), quantity: n(v.weight) }),
  }
}

/* ── شمش (طلایی) ───────────────────────────────────────────────
   «تبدیل عیاری قیمت» = قیمت واحد × ۹۹۵ ÷ ۷۵۰
   ارزش شمش = وزن × تبدیل عیاری قیمت
   مالیات = (اجرت + سود) × ۹٪ ؛ قیمت نهایی = ارزش + مالیات
   ─────────────────────────────────────────────────────────── */
export const BULLION_KARAT_NUM = 995
export const BULLION_KARAT_DEN = 750
export function bullionConverted(v) {
  return (n(v.unitPrice) * BULLION_KARAT_NUM) / BULLION_KARAT_DEN
}
// شمش «طلایی»: فرمولِ طلا روی پایه‌ی «تبدیل عیاری قیمت» (= قیمت واحد × ۹۹۵ ÷ ۷۵۰) اعمال می‌شود.
// یعنی اجرت/سود/مالیات هم دارد و در پایان × وزن می‌شود.
export function bullionBreakdown(v) {
  return { converted: bullionConverted(v), ...goldFormula(bullionConverted(v), v) }
}
function bullionTrade(isBuy) {
  return {
    fields: [
      { key: 'weight', label: 'وزن شمش', unit: 'گرم', type: 'number' },
      { key: 'unitPrice', label: 'قیمت واحد', unit: 'ریال', type: 'number' },
      // فیلدِ محاسبه‌شده — خودکار = قیمت واحد × ۹۹۵ ÷ ۷۵۰
      { key: 'converted', label: 'تبدیل عیاری قیمت', unit: 'ریال', type: 'computed', compute: (v) => bullionConverted(v) },
      { key: 'wage', label: 'اجرت', type: 'dual', modeKey: 'wageMode', optional: true },
      { key: 'profit', label: 'سود', type: 'dual', modeKey: 'profitMode', optional: true },
    ],
    isBullion: true,
    isGold: true,
    isBuy,
    compute: (v) => ({ amount: bullionBreakdown(v).total, quantity: n(v.weight) }),
  }
}

// ── تعریف انواع پایه ─────────────────────────────────────────────
export const BASE_TYPES = {
  new_gold: {
    id: 'new_gold',
    label: 'طلای نو',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: goldMove(F.weight()),
      [MODE.PAY]: goldMove(F.weight()),
      [MODE.SELL]: goldSell(true), // طلای نو: اجرت اجباری
    },
  },

  misc_gold: {
    id: 'misc_gold',
    label: 'طلای متفرقه',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight()),
      [MODE.PAY]: recordOnly(F.weight()),
      [MODE.BUY]: goldBuy(),
      [MODE.SELL]: goldSell(),
    },
  },

  used_gold: {
    id: 'used_gold',
    label: 'طلای مستعمل',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight()),
      [MODE.PAY]: recordOnly(F.weight()),
      [MODE.SELL]: goldSell(),
    },
  },

  // طلای شکسته و تعمیرات — مثلِ «مستعمل» محاسبه می‌شوند
  broken_gold: {
    id: 'broken_gold',
    label: 'طلای شکسته',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight()),
      [MODE.PAY]: recordOnly(F.weight()),
      [MODE.SELL]: goldSell(),
    },
  },

  repair_gold: {
    id: 'repair_gold',
    label: 'تعمیرات',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight()),
      [MODE.PAY]: recordOnly(F.weight()),
      [MODE.SELL]: goldSell(),
    },
  },

  parsian: {
    id: 'parsian',
    label: 'پارسیان',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight('وزن پارسیان')),
      [MODE.PAY]: recordOnly(F.weight('وزن پارسیان')),
      [MODE.BUY]: goldBuy(),
      [MODE.SELL]: goldSell(),
    },
  },

  bullion: {
    id: 'bullion',
    label: 'شمش',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight('وزن شمش')),
      [MODE.PAY]: recordOnly(F.weight('وزن شمش')),
      [MODE.BUY]: bullionTrade(true),
      [MODE.SELL]: bullionTrade(false),
    },
  },

  melted_gold: {
    id: 'melted_gold',
    label: 'طلای آبشده',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight()),
      [MODE.PAY]: recordOnly(F.weight()),
      [MODE.BUY]: goldBuy(),
      [MODE.SELL]: goldSell(),
    },
  },

  coin: {
    id: 'coin',
    label: 'سکه',
    measure: 'count',
    qtyKey: 'count',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.count()),
      [MODE.PAY]: recordOnly(F.count()),
      [MODE.BUY]: {
        fields: [F.count(), F.buyPrice()],
        compute: (v) => ({ amount: n(v.buyPrice) * n(v.count), quantity: n(v.count) }),
      },
      [MODE.SELL]: {
        fields: [F.count(), F.sellPrice()],
        compute: (v) => ({ amount: n(v.sellPrice) * n(v.count), quantity: n(v.count) }),
      },
    },
  },

  currency: {
    id: 'currency',
    label: 'ارز',
    measure: 'amount',
    qtyKey: 'amount',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.amount('تعداد')),
      [MODE.PAY]: recordOnly(F.amount('تعداد')),
      [MODE.BUY]: {
        fields: [F.amount('تعداد'), F.buyPrice()],
        compute: (v) => ({ amount: n(v.buyPrice) * n(v.amount), quantity: n(v.amount) }),
      },
      [MODE.SELL]: {
        fields: [F.amount('تعداد'), F.sellPrice()],
        compute: (v) => ({ amount: n(v.sellPrice) * n(v.amount), quantity: n(v.amount) }),
      },
    },
  },

  new_silver: {
    id: 'new_silver',
    label: 'نقره نو',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight('وزن نقره')),
      [MODE.SELL]: {
        // (قیمت فروش + درصد اجرت) × وزن
        fields: [F.weight('وزن نقره'), F.sellPrice(), F.ojrat()],
        compute: (v) => {
          const perGram = n(v.sellPrice) * (1 + n(v.ojrat) / 100)
          return { amount: perGram * n(v.weight), quantity: n(v.weight) }
        },
      },
    },
  },

  used_silver: {
    id: 'used_silver',
    label: 'نقره مستعمل',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight('وزن')),
      [MODE.PAY]: recordOnly(F.weight('وزن')),
      [MODE.BUY]: {
        fields: [F.weight('وزن'), F.buyPrice()],
        compute: (v) => ({ amount: n(v.buyPrice) * n(v.weight), quantity: n(v.weight) }),
      },
      [MODE.SELL]: {
        fields: [F.weight('وزن'), F.sellPrice()],
        compute: (v) => ({ amount: n(v.sellPrice) * n(v.weight), quantity: n(v.weight) }),
      },
    },
  },

  silver_shot: {
    id: 'silver_shot',
    label: 'ساچمه نقره',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight('وزن')),
      [MODE.PAY]: recordOnly(F.weight('وزن')),
      [MODE.BUY]: {
        fields: [F.weight('وزن'), F.buyPrice()],
        compute: (v) => ({ amount: n(v.buyPrice) * n(v.weight), quantity: n(v.weight) }),
      },
      [MODE.SELL]: {
        fields: [F.weight('وزن'), F.sellPrice()],
        compute: (v) => ({ amount: n(v.sellPrice) * n(v.weight), quantity: n(v.weight) }),
      },
    },
  },

  saffron: {
    id: 'saffron',
    label: 'زعفران',
    measure: 'weight',
    qtyKey: 'weight',
    modes: {
      [MODE.RECEIVE]: recordOnly(F.weight('وزن')),
      [MODE.PAY]: recordOnly(F.weight('وزن')),
      [MODE.BUY]: {
        fields: [F.weight('وزن'), F.buyPrice()],
        compute: (v) => ({ amount: n(v.weight) * n(v.buyPrice), quantity: n(v.weight) }),
      },
      [MODE.SELL]: {
        fields: [F.weight('وزن'), F.sellPrice()],
        compute: (v) => ({ amount: n(v.weight) * n(v.sellPrice), quantity: n(v.weight) }),
      },
    },
  },

  // محصول ویژه: پول نقد / ریال (برای سرمایه‌گذاری و موجودی ریالی)
  // در بازار به‌عنوان «ریالی» برای دریافت/پرداخت پول استفاده می‌شود.
  cash: {
    id: 'cash',
    label: 'ریالی',
    measure: 'amount',
    qtyKey: 'amount',
    isCash: true,
    modes: {
      [MODE.RECEIVE]: recordOnly({ key: 'amount', label: 'مبلغ', unit: 'ریال', type: 'number' }),
      [MODE.PAY]: recordOnly({ key: 'amount', label: 'مبلغ', unit: 'ریال', type: 'number' }),
    },
  },
}

export const BASE_TYPE_LIST = Object.values(BASE_TYPES)

// ترتیبِ نمایشِ محصولات از ترتیبِ خودِ دسته‌ها می‌آید (سکه، طلا، ریالی، …)
export function sortProducts(list) {
  const order = categoryOrderMap()
  return [...list].sort((a, b) => {
    const d = (order[a.category] ?? 999) - (order[b.category] ?? 999)
    return d !== 0 ? d : 0
  })
}

/*
 | مدلِ پیش‌فرضِ هر سر‌دسته.
 |
 | با انتخابِ سر‌دسته، این مدل خودش انتخاب می‌شود و اولِ فهرستِ مدل‌ها هم
 | می‌نشیند — کارِ روزمره‌ی مغازه با همین‌هاست: «طلا» یعنی آبشده و «ارز» یعنی
 | دلار. باز هم قابلِ تغییر است؛ فقط یک ضربه کم می‌کند.
 */
const DEFAULT_MODEL = {
  gold: (p) => p.baseType === 'melted_gold',
  currency: (p) => (p.name || '').trim() === 'دلار',
}

/** مدلِ پیش‌فرضِ یک سر‌دسته از میانِ محصولاتِ همان سر‌دسته (یا null) */
export function preferredModel(list, category) {
  const test = DEFAULT_MODEL[category]

  return test ? (list.find(test) ?? null) : null
}

// ── دسته‌بندی محصولات ──
// دسته‌ها از سرور می‌آیند (ادمین می‌تواند اضافه/ویرایش/حذف کند). این‌ها فقط تا
// وقتی داده‌ی سرور نرسیده به‌عنوان پیش‌فرض استفاده می‌شوند.
const BUILTIN_CATEGORIES = [
  { id: 'coin', label: 'سکه', order: 0 },
  { id: 'gold', label: 'طلا', order: 1 },
  { id: 'cash', label: 'ریالی', order: 2 },
  { id: 'currency', label: 'ارز', order: 3 },
  { id: 'silver', label: 'نقره', order: 4 },
  { id: 'saffron', label: 'زعفران', order: 5 },
  { id: 'other', label: 'سایر', order: 99 },
]

let REGISTRY = [...BUILTIN_CATEGORIES]

/** دسته‌های سرور را جایگزین می‌کند — از لایه‌ی api بعد از هر hydrate صدا زده می‌شود. */
export function setCategories(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return
  REGISTRY = rows.map((c) => ({
    id: c.key ?? c.id,          // شناسه‌ی متنی — همانی که products.category نگه می‌دارد
    dbId: c.id ?? null,         // شناسه‌ی رکورد — برای ویرایش/حذف از طریق API
    label: c.label,
    order: Number(c.sortOrder ?? c.sort_order ?? 100),
  }))
}

/** فهرست دسته‌ها به ترتیبِ نمایش. */
export function categoryList() {
  return [...REGISTRY].sort((a, b) => a.order - b.order)
}

/** نگاشتِ شناسه‌ی دسته → جایگاهش در ترتیبِ نمایش. */
export function categoryOrderMap() {
  return Object.fromEntries(categoryList().map((c, i) => [c.id, i]))
}

export function sortCategories(ids) {
  const order = categoryOrderMap()
  return [...ids].sort((a, b) => (order[a] ?? 999) - (order[b] ?? 999))
}

export function categoryLabel(id) {
  return REGISTRY.find((c) => c.id === id)?.label || id || 'سایر'
}

// دسته‌ی پیشنهادی بر اساس نوع پایه (برای پیش‌پرکردن فرم)
export function suggestedCategory(baseTypeId) {
  const map = {
    new_gold: 'gold', misc_gold: 'gold', used_gold: 'gold', broken_gold: 'gold', repair_gold: 'gold', parsian: 'gold',
    bullion: 'gold', melted_gold: 'gold', coin: 'coin', currency: 'currency',
    new_silver: 'silver', used_silver: 'silver', silver_shot: 'silver',
    saffron: 'saffron', cash: 'cash',
  }
  return map[baseTypeId] || 'other'
}

export function measureUnit(measure) {
  return measure === 'weight' ? 'گرم' : measure === 'count' ? 'عدد' : 'واحد'
}

// فیلدهای یک نوع محصول در یک مود خاص
export function getModeSchema(baseTypeId, mode) {
  const bt = BASE_TYPES[baseTypeId]
  if (!bt) return null
  return bt.modes[mode] || null
}

// مودهای مجاز برای یک نوع محصول
export function allowedModes(baseTypeId) {
  const bt = BASE_TYPES[baseTypeId]
  if (!bt) return []
  return ALL_MODES.filter((m) => bt.modes[m])
}

// محاسبه‌ی {amount, quantity} برای یک ریزمعامله
export function computeTransaction(baseTypeId, mode, values) {
  const schema = getModeSchema(baseTypeId, mode)
  if (!schema) return { amount: 0, quantity: 0 }
  const res = schema.compute(values || {})
  // «قیمت نهایی» (تخفیف): اگر مبلغ نهایی وارد شده باشد، جایگزینِ مبلغِ محاسبه‌شده می‌شود
  const fv = Number(values?.finalAmount)
  if (values?.finalAmount !== undefined && values?.finalAmount !== '' && fv > 0) {
    return { ...res, amount: fv }
  }
  return res
}
