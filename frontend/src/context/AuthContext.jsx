import { createContext, useContext, useCallback, useEffect, useState } from 'react'
import { auth } from '../api'
import { useDB } from '../hooks/useDB'
import { REMOTE, setSession } from '../lib/db'
import { http, getToken, setToken, hydrateAll } from '../api/client'
import { ROLE } from '../lib/seed'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  useDB((db) => db.session) // با تغییر نشست، دوباره خوانده می‌شود
  const user = auth.current()
  const [booting, setBooting] = useState(REMOTE && !!getToken())

  // بوت حالت REST: اگر توکن هست، کاربر و داده را از سرور بازیابی کن
  useEffect(() => {
    if (!REMOTE) return
    if (!getToken() || auth.current()) {
      setBooting(false)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const me = await http.get('/me')
        if (cancelled) return
        setSession(me)
        await hydrateAll(me.role === ROLE.SUPER)
      } catch {
        setToken(null)
        setSession(null)
      } finally {
        if (!cancelled) setBooting(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback((username, password) => auth.login(username, password), [])
  const logout = useCallback(() => auth.logout(), [])
  const isSuper = user?.role === ROLE.SUPER

  return (
    <AuthContext.Provider value={{ user, login, logout, isSuper, booting }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export { ROLE }
