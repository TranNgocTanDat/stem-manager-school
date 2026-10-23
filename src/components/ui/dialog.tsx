import { useEffect, useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './button'

export function Dialog({ open, title, description, onOpenChange, children, className = '' }: {
  open: boolean
  title: string
  description?: string
  onOpenChange: (open: boolean) => void
  children: ReactNode
  className?: string
}) {
  const titleId = useId()
  const descriptionId = useId()
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onOpenChange(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onOpenChange])
  if (!open) return null
  return <div className="modal-scrollbar-hidden fixed inset-0 z-[110] grid place-items-center overflow-y-auto bg-slate-950/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onOpenChange(false) }}>
    <section role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} className={`modal-scrollbar-hidden my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-2xl shadow-slate-950/20 ${className}`}>
      <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
          {description && <p id={descriptionId} className="mt-1 text-sm leading-5 text-slate-500">{description}</p>}
        </div>
        <Button type="button" size="icon" variant="ghost" aria-label="Đóng cửa sổ" onClick={() => onOpenChange(false)}><X aria-hidden="true" className="h-4 w-4" /></Button>
      </header>
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  </div>
}
