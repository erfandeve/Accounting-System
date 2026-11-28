import { useState, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Menu, Gem } from 'lucide-react'
import Sidebar from './Sidebar'
import { investments } from '../api'

export default function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  // بستن منوی موبایل هنگام تغییر مسیر
  useEffect(() => setMobileOpen(false), [location.pathname])

  // انباشت روزانه‌ی سود سرمایه‌گذاری‌ها هنگام ورود و هر ۵ دقیقه
  useEffect(() => {
    investments.tick()
    const id = setInterval(() => investments.tick(), 5 * 60 * 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="flex h-full">
      {/* سایدبار دسکتاپ — سمت راست */}
      <aside className="hidden w-64 shrink-0 border-l border-line lg:block">
        <div className="sticky top-0 h-screen">
          <Sidebar />
        </div>
      </aside>

      {/* سایدبار موبایل — رندر شرطی ساده (بدون AnimatePresence).
          حیاتی: وقتی بسته است باید کاملاً از DOM حذف شود، وگرنه backdropِ
          fixed inset-0 نامرئی می‌ماند و تمام کلیک‌های صفحه را می‌بلعد. */}
      {mobileOpen && (
        <>
          <div
            className="anim-fade fixed inset-0 z-40 bg-black/60 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="anim-slide-in-right fixed inset-y-0 right-0 z-50 w-72 border-l border-line lg:hidden">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </>
      )}

      {/* محتوای اصلی */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* نوار بالای موبایل */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink-950/85 px-4 py-3 backdrop-blur-xl lg:hidden">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-xl border border-line bg-white/5 p-2 text-gray-200"
            aria-label="منو"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2 text-gold-gradient font-bold">
            <Gem size={18} className="text-gold-400" />
            طلاجات یاران
          </div>
          <div className="w-9" />
        </header>

        <main className="flex-1 overflow-x-hidden px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
