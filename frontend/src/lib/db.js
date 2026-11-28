// دیتابیس محلی مبتنی بر localStorage با قابلیت subscribe (تا هنگام آماده‌شدن
// بک‌اند Laravel، فقط لایه api جایگزین شود و UI دست‌نخورده بماند).

import { seedData, SCHEMA_VERSION } from './seed'

const KEY = 'goldshop_db_v1'

// حالت REST: وقتی آدرس بک‌اند ست شده باشد، داده از سرور می‌آید (نه localStorage).
export { REMOTE } from './apiBase'
import { REMOTE } from './apiBase'

let state = null
const listeners = new Set()

// ساختار خالی برای حالت REST (تا وقتی hydrate شود)
function emptyState() {
  return {
    __v: SCHEMA_VERSION,
    users: [], products: [], contacts: [], transactions: [], investments: [],
    bankAccounts: [], posDevices: [],
    investmentLogs: [], investmentOps: [], archive: [], currentPayments: [], settlements: [], expenses: [],
    inventoryDeposits: [], inventoryAdjustments: [], workshop: [], workshopNames: [], workshopPayments: [], lab: [], archivedJobs: [],
    session: null, serverInventory: {}, serverInventoryMeta: {}, serverReport: null,
  }
}

function load() {
  if (REMOTE) return emptyState()
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && parsed.__v === SCHEMA_VERSION) return parsed
    }
  } catch {
    /* ignore */
  }
  return { __v: SCHEMA_VERSION, ...seedData() }
}

function persist() {
  if (REMOTE) return
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* quota / private-mode */
  }
}

// جایگزینی کالکشن‌ها با داده‌ی تازه از سرور (حالت REST)
export function hydrate(payload) {
  const db = ensure()
  Object.assign(db, payload)
  emit()
}

// تنظیم/خواندن نشست کاربر (حالت REST)
export function setSession(user) {
  const db = ensure()
  db.session = user ? { user } : null
  emit()
}

function ensure() {
  if (!state) state = load()
  return state
}

export function getDB() {
  return ensure()
}

// خواندن یک کالکشن (کپی سطحی برای جلوگیری از mutate تصادفی)
export function getCollection(name) {
  const db = ensure()
  return Array.isArray(db[name]) ? db[name] : []
}

// نوشتن کامل state با یک تابع mutator، سپس ذخیره و اطلاع به شنونده‌ها
export function mutate(fn) {
  const db = ensure()
  fn(db)
  persist()
  emit()
}

export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function emit() {
  for (const l of listeners) l()
}

// بازنشانی کامل به داده‌ی اولیه (برای دکمه‌ی «داده نمونه»)
export function resetDB() {
  state = { __v: SCHEMA_VERSION, ...seedData() }
  persist()
  emit()
}

// پاک‌سازی کامل (خالی)
export function wipeDB() {
  localStorage.removeItem(KEY)
  state = load()
  emit()
}
