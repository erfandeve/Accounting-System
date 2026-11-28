import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Market from './pages/Market'
import CurrentPayments from './pages/CurrentPayments'
import MoneyDesk from './pages/MoneyDesk'
import Investors from './pages/Investors'
import Workshop from './pages/Workshop'
import WorkshopNames from './pages/WorkshopNames'
import Lab from './pages/Lab'
import LabNames from './pages/LabNames'
import ArchivePage from './pages/ArchivePage'
import Archives from './pages/Archives'
import AuditLogs from './pages/AuditLogs'
import InvestmentArchive from './pages/InvestmentArchive'
import JobsArchive from './pages/JobsArchive'
import Expenses from './pages/Expenses'
import Inventory from './pages/Inventory'
import Products from './pages/Products'
import BankAccounts from './pages/BankAccounts'
import PosDevices from './pages/PosDevices'
import Reports from './pages/Reports'
import Assistant from './pages/Assistant'
import Staff from './pages/Staff'
import Personnel from './pages/Personnel'

function RequireAuth({ children }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  return children
}

function RequireSuper({ children }) {
  const { isSuper } = useAuth()
  if (!isSuper) return <Navigate to="/" replace />
  return children
}

function BootLoader() {
  return (
    <div className="grid min-h-screen place-items-center">
      <div className="flex flex-col items-center gap-3 text-gold-300">
        <span className="h-8 w-8 animate-[spin_0.8s_linear_infinite] rounded-full border-2 border-gold-500/30 border-t-gold-400" />
        <span className="text-xs text-gray-500">در حال بارگذاری…</span>
      </div>
    </div>
  )
}

function AppRoutes() {
  const { user, booting } = useAuth()
  if (booting) return <BootLoader />
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="market" element={<Market />} />
        <Route path="money" element={<MoneyDesk />} />
        {/* مسیرِ قدیمی — همچنان کار می‌کند */}
        <Route path="current-payments" element={<CurrentPayments />} />
        <Route path="investors" element={<Investors />} />
        <Route path="workshop" element={<Workshop />} />
        <Route path="workshop-names" element={<WorkshopNames />} />
        <Route path="lab" element={<Lab />} />
        <Route path="lab-names" element={<LabNames />} />
        <Route path="archives" element={<Archives />} />
        {/* مسیرهای قدیمی — همچنان کار می‌کنند */}
        <Route path="archive" element={<ArchivePage />} />
        <Route path="investment-archive" element={<InvestmentArchive />} />
        <Route path="jobs-archive" element={<JobsArchive />} />
        {/* مسیرهای فقط سوپرادمین */}
        <Route path="expenses" element={<RequireSuper><Expenses /></RequireSuper>} />
        <Route path="inventory" element={<RequireSuper><Inventory /></RequireSuper>} />
        <Route path="products" element={<RequireSuper><Products /></RequireSuper>} />
        <Route path="bank-accounts" element={<RequireSuper><BankAccounts /></RequireSuper>} />
        <Route path="pos-devices" element={<RequireSuper><PosDevices /></RequireSuper>} />
        <Route path="reports" element={<RequireSuper><Reports /></RequireSuper>} />
        <Route path="assistant" element={<RequireSuper><Assistant /></RequireSuper>} />
        <Route path="staff" element={<RequireSuper><Staff /></RequireSuper>} />
        <Route path="personnel" element={<RequireSuper><Personnel /></RequireSuper>} />
        <Route path="audit-logs" element={<RequireSuper><AuditLogs /></RequireSuper>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
