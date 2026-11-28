// فاساد لایه‌ی api: بسته به وجود VITE_API_BASE، از بک‌اند REST (Laravel) یا از
// دیتابیس محلی (localStorage) استفاده می‌شود. کل UI بدون تغییر با هر دو کار می‌کند.

import * as local from './local'
import * as rest from './rest'
import { REMOTE } from '../lib/db'

const impl = REMOTE ? rest : local

export const auth = impl.auth
export const deletedRecords = impl.deletedRecords
export const contacts = impl.contacts
export const products = impl.products
export const productCategories = impl.productCategories
export const bankAccounts = impl.bankAccounts
export const posDevices = impl.posDevices
export const transactions = impl.transactions
export const archive = impl.archive
export const settlement = impl.settlement
export const currentPayments = impl.currentPayments
export const settlements = impl.settlements
export const investments = impl.investments
export const investmentLogs = impl.investmentLogs
export const investmentOps = impl.investmentOps
export const expenses = impl.expenses
export const inventory = impl.inventory
export const workshop = impl.workshop
export const workshopNames = impl.workshopNames
export const workshopPayments = impl.workshopPayments
export const lab = impl.lab
export const labNames = impl.labNames
export const labPayments = impl.labPayments
export const archivedJobs = impl.archivedJobs
export const users = impl.users

export const getAccountBalance = impl.getAccountBalance
export const getGoodsBalance = impl.getGoodsBalance
export const getGoodsBreakdown = impl.getGoodsBreakdown
export const investorsSummary = impl.investorsSummary
export const getReport = impl.getReport
// گزارشِ فعالیت‌ها فقط در حالتِ REST معنا دارد
export const auditLogs = rest.auditLogs
// گزارشِ بازه فقط از سرور می‌آید
export const reports = rest.reports
// دستیار فقط در حالتِ سرور معنا دارد
export const assistant = rest.assistant
export const jalaliMonthStartISO = impl.jalaliMonthStartISO
export const subscribe = impl.subscribe
export const resetDB = impl.resetDB
export const wipeDB = impl.wipeDB
export const BASE_TYPES = impl.BASE_TYPES

// در حالت REST: تازه‌سازی کش از سرور (برای بوت اولیه)
export const refresh = REMOTE ? rest.refresh : async () => {}
// چند نوشتنِ پشت‌سرِهم (مثلِ اقلامِ یک فاکتور) را در یک تازه‌سازی جمع می‌کند
export const beginBatch = REMOTE ? rest.beginBatch : () => {}
export const endBatch = REMOTE ? rest.endBatch : async () => {}
/*
 | صبر تا نشستنِ تازه‌سازیِ پس از نوشتن.
 |
 | نوشتن‌ها دیگر منتظرِ تازه‌سازی نمی‌مانند (فرم بی‌درنگ آزاد می‌شود)؛ فقط جایی
 | که قدمِ بعدی خودش داده‌ی تازه را می‌خواند، با این صبر می‌کند.
 */
export const afterRefresh = REMOTE ? rest.afterRefresh : async () => {}
export { REMOTE }
