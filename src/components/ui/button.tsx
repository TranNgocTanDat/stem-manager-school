import type { ButtonHTMLAttributes } from 'react'
import { Spinner } from './loading'

const variants = {
  default: 'bg-red-700 text-white shadow-sm hover:bg-red-800',
  destructive: 'bg-red-700 text-white shadow-sm hover:bg-red-800',
  outline: 'border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-red-200 hover:bg-red-50 hover:text-red-700',
  secondary: 'bg-red-50 text-red-800 hover:bg-red-100',
  ghost: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
  link: 'text-red-700 underline-offset-4 hover:underline',
} as const
const sizes = {
  default: 'h-10 px-4 py-2', sm: 'h-9 rounded-md px-3', lg: 'h-11 rounded-md px-8',
  icon: 'h-10 w-10',
} as const

export type ButtonVariant = keyof typeof variants
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: keyof typeof sizes
  loading?: boolean
  loadingText?: string
}

export function buttonVariants({ variant = 'default', size = 'default', className = '' }: Pick<ButtonProps, 'variant' | 'size' | 'className'> = {}) {
  return `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`
}

export function Button({ variant, size, className = '', type = 'button', loading = false, loadingText, disabled, children, ...props }: ButtonProps) {
  return <button type={type} className={buttonVariants({ variant, size, className })} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
    {loading && <Spinner className="h-4 w-4" />}{loading ? loadingText ?? children : children}
  </button>
}
