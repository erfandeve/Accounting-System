import { Contact } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import ContactWorkspace from '../components/ContactWorkspace'

/**
 * پرسنل — دفترِ حسابِ هر کارمند با مغازه.
 * دقیقاً مثلِ بازار کار می‌کند؛ به‌علاوه‌ی پولی که از حساب‌های بانکی و پوزهای
 * متصل به هر نفر رد شده است.
 */
export default function Personnel() {
  return (
    <div>
      <PageHeader icon={Contact} title="پرسنل" subtitle="حسابِ هر پرسنل با مغازه: چه‌قدر طلبکار یا بدهکار است" />
      <ContactWorkspace scope="market" staff />
    </div>
  )
}
