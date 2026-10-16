import type { InputHTMLAttributes } from 'react'

export function Checkbox({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="checkbox" className={`h-4 w-4 shrink-0 rounded border border-slate-300 accent-red-700 focus-visible:ring-2 focus-visible:ring-red-500 ${className}`} {...props} />
}

export function Radio({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="radio" className={`h-4 w-4 shrink-0 border border-slate-300 accent-red-700 focus-visible:ring-2 focus-visible:ring-red-500 ${className}`} {...props} />
}
