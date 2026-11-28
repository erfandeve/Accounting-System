// داده‌ی اولیه‌ی دمو. (در نسخه‌ی واقعی، بک‌اند Laravel این‌ها را تأمین می‌کند.)
import { uid } from './format'

export const SCHEMA_VERSION = 1

export const ROLE = { SUPER: 'super', STAFF: 'staff' }

export function seedData() {
  const now = Date.now()
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString()

  // ── کاربران ──
  const users = [
    {
      id: 'u_admin',
      name: 'مدیر کل',
      username: 'admin',
      password: 'admin',
      role: ROLE.SUPER,
      phone: '09120000000',
    },
    {
      id: 'u_staff',
      name: 'حسین کاظمی',
      username: 'staff',
      password: 'staff',
      role: ROLE.STAFF,
      phone: '09121111111',
    },
  ]

  // ── محصولات تعریف‌شده توسط ادمین (هرکدام روی یک نوع پایه) ──
  const products = [
    { id: 'p_newgold', name: 'طلای نو ۱۸ عیار', baseType: 'new_gold', category: 'gold', createdAt: daysAgo(30) },
    { id: 'p_misc', name: 'طلای متفرقه', baseType: 'misc_gold', category: 'gold', createdAt: daysAgo(30) },
    { id: 'p_used', name: 'طلای مستعمل', baseType: 'used_gold', category: 'gold', createdAt: daysAgo(30) },
    { id: 'p_parsian', name: 'پارسیان', baseType: 'parsian', category: 'gold', createdAt: daysAgo(30) },
    { id: 'p_bullion', name: 'شمش طلا', baseType: 'bullion', category: 'gold', createdAt: daysAgo(30) },
    { id: 'p_melted', name: 'طلای آبشده', baseType: 'melted_gold', category: 'gold', createdAt: daysAgo(30) },
    { id: 'p_coin_emami', name: 'سکه امامی', baseType: 'coin', category: 'coin', createdAt: daysAgo(30) },
    { id: 'p_coin_half', name: 'نیم‌سکه', baseType: 'coin', category: 'coin', createdAt: daysAgo(30) },
    { id: 'p_usd', name: 'دلار', baseType: 'currency', category: 'currency', createdAt: daysAgo(30) },
    { id: 'p_eur', name: 'یورو', baseType: 'currency', category: 'currency', createdAt: daysAgo(30) },
    { id: 'p_newsilver', name: 'نقره نو', baseType: 'new_silver', category: 'silver', createdAt: daysAgo(30) },
    { id: 'p_usedsilver', name: 'نقره مستعمل', baseType: 'used_silver', category: 'silver', createdAt: daysAgo(30) },
    { id: 'p_shot', name: 'ساچمه نقره', baseType: 'silver_shot', category: 'silver', createdAt: daysAgo(30) },
    { id: 'p_saffron', name: 'زعفران', baseType: 'saffron', category: 'other', createdAt: daysAgo(30) },
    { id: 'p_cash', name: 'پول نقد (ریال)', baseType: 'cash', category: 'cash', createdAt: daysAgo(30) },
  ]

  // ── مخاطبین (مشترک بین همه پرسنل) ──
  const contacts = [
    { id: 'c_1', name: 'علی رضایی', phone: '09123334455', nationalId: '0012345678', createdAt: daysAgo(20) },
    { id: 'c_2', name: 'مریم احمدی', phone: '09127778899', nationalId: '0087654321', createdAt: daysAgo(15) },
    { id: 'c_3', name: 'رضا موسوی', phone: '09351112233', nationalId: '0055512345', createdAt: daysAgo(8) },
  ]

  // ── موجودی اولیه (ثبت سپرده) ──
  const inventoryDeposits = [
    { id: uid('dep'), productId: 'p_cash', quantity: 500000000, createdAt: daysAgo(29) },
    { id: uid('dep'), productId: 'p_newgold', quantity: 250, createdAt: daysAgo(29) },
    { id: uid('dep'), productId: 'p_coin_emami', quantity: 12, createdAt: daysAgo(29) },
    { id: uid('dep'), productId: 'p_saffron', quantity: 400, createdAt: daysAgo(29) },
  ]

  // ── حساب‌های بانکی ──
  const bankAccounts = [
    { id: 'ba_cash', title: 'صندوق فروشگاه', bankName: 'نقدی', holderName: 'فروشگاه', isActive: true, createdAt: daysAgo(30) },
    { id: 'ba_mellat', title: 'ملت - جاری', bankName: 'ملت', accountNumber: '1234567890', holderName: 'فروشگاه', isActive: true, createdAt: daysAgo(30) },
  ]

  // ── دستگاه‌های پوز ──
  const posDevices = [
    { id: 'pos_1', title: 'پوز ملت - صندوق ۱', terminalNumber: '12345678', bankName: 'ملت', bankAccountId: 'ba_mellat', isActive: true, createdAt: daysAgo(30) },
  ]

  return {
    users,
    products,
    contacts,
    bankAccounts,
    posDevices,
    transactions: [],
    investments: [],
    investmentLogs: [],
    archive: [],
    currentPayments: [],
    expenses: [
      { id: uid('exp'), type: 'حقوق پرسنل', amount: 45000000, createdAt: daysAgo(5) },
    ],
    inventoryDeposits,
    workshop: [],
    lab: [],
    session: null,
  }
}
