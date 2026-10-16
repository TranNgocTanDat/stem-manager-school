import { forwardRef, type InputHTMLAttributes } from 'react'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className = '', type = 'text', ...props }, ref) {
  return <input ref={ref} type={type} className={`flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus-visible:border-red-400 focus-visible:ring-2 focus-visible:ring-red-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70 ${className}`} {...props} />
})
