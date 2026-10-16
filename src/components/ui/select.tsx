import type { SelectHTMLAttributes } from 'react'

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`flex h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus-visible:border-red-400 focus-visible:ring-2 focus-visible:ring-red-100 disabled:cursor-not-allowed disabled:bg-slate-100 ${className}`} {...props}>{children}</select>
}
