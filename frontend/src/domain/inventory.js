// محاسبه‌ی موجودی هر محصول از روی: سپرده‌ها + ریزمعاملات فعال + تعدیل‌های تبدیل سرمایه
// (بخش ۱۵ اسپک). موجودی به‌صورت مشتق‌شده محاسبه می‌شود تا با ویرایش/حذف دچار drift نشود.

import { MODE, BASE_TYPES } from './products'

const CASH_BASE = 'cash'

// آیا این محصول، محصول نقدی/ریالی است؟
export function isCashProduct(product) {
  return product && BASE_TYPES[product.baseType]?.isCash
}

// شناسه‌ی محصول نقدی (اولین محصول با baseType cash)
export function cashProductId(products) {
  const p = products.find((x) => BASE_TYPES[x.baseType]?.isCash)
  return p ? p.id : null
}

// محاسبه‌ی موجودی: خروجی { [productId]: quantity }
export function computeInventory(db) {
  const inv = {}
  const add = (pid, q) => {
    if (!pid) return
    inv[pid] = (inv[pid] || 0) + q
  }

  const cashId = cashProductId(db.products || [])

  // سپرده‌ها
  for (const d of db.inventoryDeposits || []) add(d.productId, Number(d.quantity) || 0)

  // ریزمعاملات فعال (نه بایگانی‌شده). معاملات بازار روی موجودی اثری ندارند.
  const now = Date.now()
  for (const t of db.transactions || []) {
    // بازار: فقط دریافت/پرداخت روی موجودی اثر می‌گذارند (خرید/فروش هیچ اثری ندارند)
    // و فقط وقتی معامله قطعی (پرداخت‌شده) باشد؛ بازگشت به پیش‌نویس اثر کالا را برمی‌دارد
    if (t.scope === 'market') {
      if (t.status !== 'paid') continue
      const q = Number(t.quantity) || 0
      if (t.mode === MODE.RECEIVE) add(t.productId, q)
      else if (t.mode === MODE.PAY) add(t.productId, -q)
      continue
    }
    // سرمایه‌گذاری روی موجودیِ مغازه اثر ندارد (نه اثرِ ریالی‌اش، نه معامله‌ی متناظرش)
    if (t.paymentKind === 'سرمایه‌گذاری' || t.paymentKind === 'سرمایه‌گذاری-معامله') continue
    // فقط معامله‌ی پرداخت‌شده روی موجودی می‌نشیند؛ پیش‌نویس هنوز قطعی نیست،
    // پس «بازگشت به پیش‌نویس» اثرِ آن را از موجودی هم برمی‌گرداند.
    if (t.status !== 'paid') continue
    const q = Number(t.quantity) || 0
    const amt = Number(t.amount) || 0
    // پول دستگاه پوز فقط بعد از نیمه‌شب روی موجودی ریالی می‌نشیند
    const posPending = t.posDeviceId && t.posSettlesAt && now < new Date(t.posSettlesAt).getTime()
    switch (t.mode) {
      case MODE.RECEIVE:
        add(t.productId, q)
        break
      case MODE.PAY:
        add(t.productId, -q)
        break
      case MODE.BUY: // فروشگاه می‌خرد: محصول +، ریال −
        add(t.productId, q)
        if (!posPending) add(cashId, -amt)
        break
      case MODE.SELL: // فروشگاه می‌فروشد: محصول −، ریال +
        add(t.productId, -q)
        if (!posPending) add(cashId, amt)
        break
      default:
        break
    }
  }

  // «پرداخت طلایی» به کارگاه/آزمایشگاه: طلا از مغازه بیرون می‌رود، پس از موجودیِ همان نوع کم می‌شود
  for (const wp of [...(db.workshopPayments || []), ...(db.labPayments || [])]) {
    if (wp.productId) add(wp.productId, -(Number(wp.goldWeight) || 0))
  }

  // تعدیل‌های تبدیل سرمایه و سایر تعدیل‌های دستی
  for (const a of db.inventoryAdjustments || []) add(a.productId, Number(a.delta) || 0)

  return inv
}

// موجودی یک محصول خاص
export function productInventory(db, productId) {
  return computeInventory(db)[productId] || 0
}

// موجودی ریالی
export function tomanBalance(db) {
  const cashId = cashProductId(db.products || [])
  return cashId ? computeInventory(db)[cashId] || 0 : 0
}

// مجموع سپرده‌های افزوده‌شده در این ماه شمسی (برای گزارش)
export function depositsThisMonth(db, monthStartISO) {
  const start = new Date(monthStartISO).getTime()
  return (db.inventoryDeposits || [])
    .filter((d) => new Date(d.createdAt).getTime() >= start)
    .reduce((s, d) => s + (Number(d.quantity) || 0), 0)
}

export { CASH_BASE }
