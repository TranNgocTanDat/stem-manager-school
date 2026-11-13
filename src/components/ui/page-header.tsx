import type { ReactNode } from 'react'

export function PageHeader({ title, description, actions, className = '' }: { title: string; description?: string; actions?: ReactNode; className?: string }) {
  return <header className={`flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${className}`}>
    <div className="min-w-0">
      <h1 className="text-[clamp(1.375rem,1.8vw,1.7rem)] font-semibold tracking-tight text-foreground">{title}</h1>
      {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>}
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </header>
}
