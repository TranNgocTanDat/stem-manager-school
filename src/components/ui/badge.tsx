import type { HTMLAttributes } from 'react'

const variants = {
  default: 'border-transparent bg-red-700 text-white',
  secondary: 'border-transparent bg-red-50 text-red-800',
  outline: 'border-slate-200 bg-white text-slate-700',
  destructive: 'border-transparent bg-red-100 text-red-800',
} as const

export function Badge({ variant = 'default', className = '', ...props }: HTMLAttributes<HTMLSpanElement> & { variant?: keyof typeof variants }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${variants[variant]} ${className}`} {...props} />
}
