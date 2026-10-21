import { useEffect, useState } from 'react'

export type ToastKind = 'success' | 'error' | 'info'
type ToastItem = { id: string; message: string; kind: ToastKind }
const EVENT_NAME = 'stem-manager-toast'

export function toast(message: string, kind: ToastKind = 'success') {
  if (typeof window === 'undefined') return
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  window.dispatchEvent(new CustomEvent<ToastItem>(EVENT_NAME, { detail: { id, message, kind } }))
}

export function ToastViewport() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    const onToast = (event: Event) => {
      const item = (event as CustomEvent<ToastItem>).detail
      setItems(current => [...current.slice(-3), item])
      window.setTimeout(() => setItems(current => current.filter(entry => entry.id !== item.id)), 4200)
    }
    window.addEventListener(EVENT_NAME, onToast)
    return () => window.removeEventListener(EVENT_NAME, onToast)
  }, [])

  return <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2" aria-live="polite" aria-relevant="additions">
    {items.map(item => {
      const style = item.kind === 'error'
        ? 'border-red-200 bg-white text-red-900'
        : item.kind === 'info'
          ? 'border-sky-200 bg-white text-sky-900'
          : 'border-emerald-200 bg-white text-slate-900'
      const iconStyle = item.kind === 'error' ? 'bg-red-100 text-red-700' : item.kind === 'info' ? 'bg-sky-100 text-sky-700' : 'bg-emerald-100 text-emerald-700'
      return <div key={item.id} role={item.kind === 'error' ? 'alert' : 'status'} className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg shadow-slate-900/10 animate-in slide-in-from-top-2 ${style}`}>
        <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${iconStyle}`}>{item.kind === 'error' ? '!' : item.kind === 'info' ? 'i' : '✓'}</span>
        <p className="min-w-0 flex-1 text-sm font-medium leading-5">{item.message}</p>
        <button type="button" aria-label="Đóng thông báo" onClick={() => setItems(current => current.filter(entry => entry.id !== item.id))} className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700">×</button>
      </div>
    })}
  </div>
}
