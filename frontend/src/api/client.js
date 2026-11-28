// کلاینت REST برای اتصال به بک‌اند Laravel.
// خواندن‌ها از کش محلی (lib/db) انجام می‌شود؛ این ماژول کش را از سرور پر می‌کند
// و نوشتن‌ها را به سرور می‌فرستد و سپس کش را تازه می‌کند.

import { hydrate } from '../lib/db'
import { setCategories } from '../domain/products'
import { API_BASE as BASE } from '../lib/apiBase'
const TOKEN_KEY = 'goldshop_token'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}
export function setToken(t) {
  if (t) localStorage.setItem(TOKEN_KEY, t)
  else localStorage.removeItem(TOKEN_KEY)
}

// ── تبدیل snake_case ↔ camelCase (فقط کلیدهای سطح اول رکورد) ──
const toCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
const toSnake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())

// فیلدهایی که محتوایشان نباید تغییر کند (آبجکت داخلی با کلیدهای camel)
const PASSTHROUGH = new Set(['values', 'allocations'])

// شناسه‌ها را به رشته تبدیل می‌کنیم تا با مقدار رشته‌ایِ <select> و منطق مقایسه‌ی
// یکسان با حالت localStorage سازگار شوند (id, contactId, productId, ...).
function isIdKey(camelKey) {
  return camelKey === 'id' || /Id$/.test(camelKey)
}

function camelizeRecord(rec) {
  if (!rec || typeof rec !== 'object') return rec
  const out = {}
  for (const [k, v] of Object.entries(rec)) {
    const ck = toCamel(k)
    out[ck] = isIdKey(ck) && (typeof v === 'number' || typeof v === 'string') && v !== null
      ? String(v)
      : v
  }
  return out
}
function camelizeList(list) {
  return Array.isArray(list) ? list.map(camelizeRecord) : []
}

/*
 | پاسخِ صفحه‌بندی‌شده‌ی سرور → همان شکلی که بقیه‌ی پنل انتظار دارد.
 |   { rows: [...snake_case], total, page, per_page }  →  { rows: [...camel], total }
 | آرایه‌ی ساده هم قبول است (فهرست‌های بی‌صفحه‌بندی).
 */
export function camelizePage(res) {
  if (Array.isArray(res)) return { rows: camelizeList(res), total: res.length }

  return {
    rows: camelizeList(res?.rows),
    total: Number(res?.total ?? 0) || 0,
    page: Number(res?.page ?? 1) || 1,
    perPage: Number(res?.per_page ?? 0) || 0,
  }
}
function snakeizeBody(body) {
  if (!body || typeof body !== 'object') return body
  const out = {}
  for (const [k, v] of Object.entries(body)) {
    out[PASSTHROUGH.has(k) ? k : toSnake(k)] = v
  }
  return out
}

// ── درخواست پایه ──
/*
 | فهرستی که عوض نشده، دوباره دانلود نمی‌شود.
 |
 | پنل بعد از هر نوشتن ده فهرست را تازه می‌کند، ولی یک نوشتن معمولاً دو سه تای
 | آن‌ها را عوض می‌کند. سرور برای هر پاسخ یک اثرانگشت (ETag) می‌دهد؛ دفعه‌ی بعد
 | همان را می‌فرستیم و اگر چیزی عوض نشده باشد سرور «۳۰۴» می‌دهد و بدنه‌ای روی
 | خط نمی‌رود — همان دادهٔ قبلی را خودمان برمی‌گردانیم.
 |
 | عمداً خودمان نگهش می‌داریم و به کشِ مرورگر تکیه نمی‌کنیم: درخواست‌هایی که
 | هدرِ Authorization دارند در مرورگر کش نمی‌شوند.
 |
 | دادهٔ خام نگه داشته می‌شود، نه آبجکت‌های ساخته‌شده؛ هر بار از نو camel می‌شود
 | تا هیچ‌کس نسخه‌ی مشترکی را دست‌کاری نکند.
 */
const etags = new Map()
const lastBody = new Map()

/** کشِ اثرانگشت‌ها پاک شود — موقعِ خروج از حساب */
export function clearEtagCache() {
  etags.clear()
  lastBody.clear()
}

async function request(method, path, body) {
  const headers = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const opts = { method, headers }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(snakeizeBody(body))
  }
  const revalidate = method === 'GET' && etags.has(path) && lastBody.has(path)
  if (revalidate) headers['If-None-Match'] = etags.get(path)

  const res = await fetch(`${BASE}${path}`, opts)
  if (res.status === 304 && revalidate) return lastBody.get(path)
  if (res.status === 204) return null

  let data = null
  try {
    data = await res.json()
  } catch {
    /* بدون بدنه */
  }

  if (method === 'GET') {
    const tag = res.ok ? res.headers.get('ETag') : null
    if (tag && data !== null) {
      etags.set(path, tag)
      lastBody.set(path, data)
    } else {
      etags.delete(path)
      lastBody.delete(path)
    }
  }

  if (!res.ok) {
    if (res.status === 401) setToken(null)
    const message = data?.message || 'خطا در ارتباط با سرور'
    const err = new Error(message)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

// آپلود فایل: بدنه FormData است، پس نه JSON می‌شود و نه snake_case.
// Content-Type را دستی نمی‌گذاریم تا مرورگر خودش boundary را بسازد.
async function upload(path, file, { signal } = {}) {
  const headers = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  const form = new FormData()
  form.append('file', file)

  const res = await fetch(`${BASE}${path}`, { method: 'POST', headers, body: form, signal })
  let data = null
  try {
    data = await res.json()
  } catch {
    /* بدون بدنه */
  }
  if (!res.ok) {
    if (res.status === 401) setToken(null)
    const err = new Error(data?.message || 'آپلود انجام نشد')
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const http = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  put: (p, b) => request('PUT', p, b),
  delete: (p) => request('DELETE', p),
  upload,
}

// ── دریافت داده و پر کردن کش ──
// هر کلید یک مجموعه است. `only` اگر داده شود، فقط همان‌ها از سرور گرفته می‌شوند
// (بقیه دست‌نخورده در کش می‌مانند) — تا هر نوشتنِ کوچک ده‌ها درخواست نزند.
const ENDPOINTS = {
  contacts: '/contacts',
  products: '/products',
  productCategories: '/product-categories',
  transactions: '/transactions',
  investments: '/investments?all=1',
  bankAccounts: '/bank-accounts',
  posDevices: '/pos-devices',
  currentPayments: '/current-payments',
  settlements: '/settlements',
  workshop: '/workshop',
  workshopNames: '/workshop-names',
  workshopPayments: '/workshop-payments',
  lab: '/lab',
  labNames: '/lab-names',
  labPayments: '/lab-payments',
}

/*
 | فهرست‌های تاریخی که فقط صفحه‌ی «بایگانی‌ها» به آن‌ها نیاز دارد.
 |
 | این‌ها موقعِ ورود گرفته نمی‌شوند: با ۳۰۰ فیش در روز سالی صد هزار ردیف می‌شوند و
 | هیچ دلیلی ندارد هر بار که کاربر وارد پنل می‌شود منتظرشان بماند. هر صفحه‌ای که
 | لازمشان دارد، موقعِ باز شدن با loadCollections صدایشان می‌زند.
 */
/*
 | فهرست‌هایی که اصلاً در کشِ محلی نمی‌نشینند.
 |
 | بایگانی‌ها و ریزهای سرمایه‌گذاری سالی ده‌ها هزار ردیف می‌شوند و هیچ
 | محاسبه‌ای به آن‌ها بسته نیست؛ هر صفحه‌ای که لازمشان دارد، همان صفحه را
 | مستقیم از سرور می‌گیرد (useServerPage / forContact).
 |
 | عملیاتِ سرمایه‌گذاری هم همین‌طور: کارتِ هر مخاطب فقط عملیاتِ خودش را
 | می‌گیرد، نه کلِ جدول را.
 */
const LAZY_ENDPOINTS = {}

// فقط سوپرادمین این‌ها را می‌بیند
const SUPER_ENDPOINTS = {
  expenses: '/expenses',
  users: '/users',
  inventory: '/inventory',
  serverReport: '/reports',
}

export const ALL_KEYS = [...Object.keys(ENDPOINTS), ...Object.keys(LAZY_ENDPOINTS), ...Object.keys(SUPER_ENDPOINTS)]

export async function hydrateAll(isSuper, only = null) {
  const wanted = only && only.length ? new Set(only) : null
  const jobs = {}
  for (const [k, url] of Object.entries(ENDPOINTS)) {
    if (!wanted || wanted.has(k)) jobs[k] = http.get(url)
  }
  // فهرست‌های تنبل فقط وقتی گرفته می‌شوند که صریحاً خواسته شده باشند
  for (const [k, url] of Object.entries(LAZY_ENDPOINTS)) {
    if (wanted?.has(k)) jobs[k] = http.get(url)
  }
  if (isSuper) {
    for (const [k, url] of Object.entries(SUPER_ENDPOINTS)) {
      if (!wanted || wanted.has(k)) jobs[k] = http.get(url)
    }
  }

  const keys = Object.keys(jobs)
  if (!keys.length) return
  const results = await Promise.all(keys.map((k) => jobs[k].catch(() => null)))
  const map = Object.fromEntries(keys.map((k, i) => [k, results[i]]))

  const payload = {}
  for (const k of [...Object.keys(ENDPOINTS), ...Object.keys(LAZY_ENDPOINTS)]) {
    if (k in map) payload[k] = camelizeList(map[k])
  }
  if (isSuper) {
    if ('expenses' in map) payload.expenses = camelizeList(map.expenses)
    if ('users' in map) payload.users = camelizeList(map.users)
    if ('inventory' in map) {
      payload.serverInventory = map.inventory?.inventory || {}
      payload.serverInventoryMeta = {
        cashProductId: map.inventory?.cashProductId != null ? String(map.inventory.cashProductId) : null,
        depositsThisMonth: map.inventory?.depositsThisMonth ?? 0,
      }
    }
    if ('serverReport' in map) payload.serverReport = map.serverReport || null
  }

  // دسته‌های محصول در دامنه ثبت می‌شوند تا categoryLabel/sortCategories به‌روز باشند
  if (payload.productCategories) setCategories(payload.productCategories)

  hydrate(payload)
}
