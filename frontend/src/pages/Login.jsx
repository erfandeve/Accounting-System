import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Gem, Lock, User, AlertCircle } from 'lucide-react'
import { Button, Input, Field } from '../components/ui'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const u = await login(username.trim(), password)
      if (u) navigate('/')
      else setError('نام کاربری یا رمز عبور اشتباه است.')
    } catch (err) {
      setError(err?.message || 'نام کاربری یا رمز عبور اشتباه است.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 glow-gold">
            <Gem size={30} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gold-gradient">پنل مدیریت طلافروشی</h1>
            <p className="mt-1 text-xs text-gray-500">برای ورود، اطلاعات حساب خود را وارد کنید</p>
          </div>
        </div>

        <form onSubmit={submit} className="card space-y-4 p-6">
          <Field label="نام کاربری">
            <div className="relative">
              <User size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <Input
                className="pr-9"
                placeholder="admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoFocus
              />
            </div>
          </Field>

          <Field label="رمز عبور">
            <div className="relative">
              <Lock size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <Input
                type="password"
                className="pr-9"
                placeholder="••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </Field>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-neg/30 bg-neg/10 px-3 py-2 text-xs text-neg">
              <AlertCircle size={15} />
              {error}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? 'در حال ورود…' : 'ورود به پنل'}
          </Button>
        </form>

        <div className="mt-4 rounded-xl border border-line bg-white/[0.02] p-3 text-center text-[11px] text-gray-500">
          حساب‌های نمونه — سوپرادمین: <span className="text-gold-300">admin / admin</span> · پرسنل:{' '}
          <span className="text-gold-300">staff / staff</span>
        </div>
      </motion.div>
    </div>
  )
}
