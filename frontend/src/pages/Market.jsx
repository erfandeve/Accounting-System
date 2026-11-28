import { Store } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import ContactWorkspace from '../components/ContactWorkspace'

export default function Market() {
  return (
    <div>
      <PageHeader icon={Store} title="بازار" subtitle="ثبت مشتری و ریزمعاملات بازار (بدون تسویه‌ی کلی)" />
      <ContactWorkspace scope="market" />
    </div>
  )
}
