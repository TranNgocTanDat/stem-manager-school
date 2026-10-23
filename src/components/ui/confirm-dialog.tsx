import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from './button'

type ConfirmOptions = {
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
}
type ConfirmRequest = ConfirmOptions & { id: string; resolve: (confirmed: boolean) => void }
const EVENT_NAME = 'stem-manager-confirm'

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  return new Promise(resolve => {
    const request: ConfirmRequest = { ...options, id: `${Date.now()}-${Math.random()}`, resolve }
    window.dispatchEvent(new CustomEvent<ConfirmRequest>(EVENT_NAME, { detail: request }))
  })
}

export function ConfirmDialogHost() {
  const [queue, setQueue] = useState<ConfirmRequest[]>([])
  const current = queue[0]

  useEffect(() => {
    const onConfirm = (event: Event) => setQueue(items => [...items, (event as CustomEvent<ConfirmRequest>).detail])
    window.addEventListener(EVENT_NAME, onConfirm)
    return () => window.removeEventListener(EVENT_NAME, onConfirm)
  }, [])

  useEffect(() => {
    if (!current) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [current])

  const finish = (confirmed: boolean) => {
    if (!current) return
    current.resolve(confirmed)
    setQueue(items => items.slice(1))
  }

  if (!current) return null
  return <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) finish(false) }}>
    <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-description" className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl shadow-slate-950/20">
      <div className="flex gap-4 p-5 sm:p-6">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${current.tone === 'primary' ? 'bg-red-50 text-red-700' : 'bg-red-100 text-red-700'}`}><AlertTriangle aria-hidden="true" className="h-5 w-5" /></div>
        <div className="min-w-0 pt-0.5">
          <h2 id="confirm-dialog-title" className="text-base font-semibold tracking-tight text-slate-900">{current.title}</h2>
          <p id="confirm-dialog-description" className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{current.description}</p>
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
        <Button variant="outline" autoFocus onClick={() => finish(false)}>{current.cancelLabel ?? 'Hủy'}</Button>
        <Button variant={current.tone === 'primary' ? 'default' : 'destructive'} onClick={() => finish(true)}>{current.confirmLabel ?? 'Xác nhận'}</Button>
      </div>
    </section>
  </div>
}
