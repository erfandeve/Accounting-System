import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import { LogOut, Gem, ShieldCheck, User } from 'lucide-react'
import { NAV_ITEMS } from '../config/nav'
import { useAuth } from '../context/AuthContext'

export default function Sidebar({ onNavigate }) {
  const { user, logout, isSuper } = useAuth()
  const items = NAV_ITEMS.filter((it) => !it.superOnly || isSuper)

  return (
    <div className="flex h-full flex-col bg-ink-900/95 backdrop-blur-xl">
      {/* برند */}
      <div className="flex items-center gap-3 px-5 pt-6 pb-4">
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 glow-gold">
          <Gem size={22} />
        </div>
        <div>
          <p className="font-bold leading-tight text-gold-gradient">طلاجات یاران</p>
          <p className="text-[11px] text-gray-500">پنل مدیریت داخلی</p>
        </div>
      </div>

      {/* کارت کاربر */}
      <div className="mx-3 mb-3 flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] px-3 py-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-ink-800 text-gold-300">
          {isSuper ? <ShieldCheck size={18} /> : <User size={18} />}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-100">{user?.name}</p>
          <p className="text-[11px] text-gray-500">{isSuper ? 'سوپر ادمین' : 'پرسنل'}</p>
        </div>
      </div>

      {/* ناوبری */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                isActive
                  ? 'bg-gold-500/12 text-gold-200'
                  : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-y-1.5 right-0 w-[3px] rounded-full bg-gold-400"
                  />
                )}
                <it.icon size={18} className="shrink-0" />
                <span className="truncate">{it.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* خروج */}
      <div className="border-t border-line p-3">
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-gray-400 transition hover:bg-neg/10 hover:text-neg"
        >
          <LogOut size={18} />
          خروج از حساب
        </button>
      </div>
    </div>
  )
}
