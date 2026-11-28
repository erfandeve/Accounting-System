export default function PageHeader({ title, subtitle, icon: Icon, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="grid h-11 w-11 place-items-center rounded-2xl border border-gold-500/25 bg-gold-500/10 text-gold-300">
            <Icon size={22} />
          </div>
        )}
        <div>
          <h1 className="text-lg font-bold text-gray-100 sm:text-xl">{title}</h1>
          {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
