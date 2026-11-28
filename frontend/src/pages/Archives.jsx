import { useState } from 'react'
import { Archive, Receipt, PiggyBank, Hammer, Users, Trash2 } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import ArchivePage from './ArchivePage'
import InvestmentArchive from './InvestmentArchive'
import JobsArchive from './JobsArchive'
import DeletedArchive from './DeletedArchive'

const TABS = [
  { id: 'tx', label: 'ریزمعاملات', icon: Receipt },
  { id: 'investment', label: 'سرمایه‌گذاری', icon: PiggyBank },
  { id: 'jobs', label: 'کارگاه و آزمایشگاه', icon: Hammer },
  { id: 'contacts', label: 'مخاطبینِ حذف‌شده', icon: Users },
  { id: 'investments-del', label: 'سرمایه‌های حذف‌شده', icon: Trash2 },
]

/** همه‌ی بایگانی‌ها یکجا — با انتخابِ اینکه کدام‌یک دیده شود. */
export default function Archives() {
  const [tab, setTab] = useState('tx')

  return (
    <div>
      <PageHeader
        icon={Archive}
        title="بایگانی‌ها"
        subtitle="موارد حذف‌شده و رویدادهای ثبت‌شده — انتخاب کنید کدام بایگانی را می‌بینید"
      />

      <div className="mb-5 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {TABS.map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center transition sm:flex-row sm:justify-center ${
                active
                  ? 'border-gold-500/50 bg-gold-500/15 text-gold-200'
                  : 'border-line bg-ink-850/60 text-gray-400 hover:text-gray-200'
              }`}
            >
              <Icon size={15} className="shrink-0" />
              <span className="text-[11px] font-medium leading-4 sm:text-xs">{t.label}</span>
            </button>
          )
        })}
      </div>

      {tab === 'tx' && <ArchivePage embedded />}
      {tab === 'investment' && <InvestmentArchive embedded />}
      {tab === 'jobs' && <JobsArchive embedded />}
      {tab === 'contacts' && <DeletedArchive type="contacts" embedded />}
      {tab === 'investments-del' && <DeletedArchive type="investments" embedded />}
    </div>
  )
}
