import { LayoutDashboard } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import ContactWorkspace from '../components/ContactWorkspace'

export default function Dashboard() {
  return (
    <div>
      <PageHeader icon={LayoutDashboard} title="داشبورد — مدیریت مخاطبین" subtitle="ثبت مخاطب، ریزمعامله، سرمایه‌گذاری و تسویه" />
      <ContactWorkspace scope="dashboard" />
    </div>
  )
}
