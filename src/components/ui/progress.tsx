import type { HTMLAttributes } from 'react'

export function Progress({ value, className = '', ...props }: HTMLAttributes<HTMLDivElement> & { value: number }) {
  const safeValue = Math.max(0, Math.min(100, value))
  return <div role="progressbar" aria-valuenow={safeValue} aria-valuemin={0} aria-valuemax={100} className={`relative h-2 w-full overflow-hidden rounded-full bg-red-100 ${className}`} {...props}>
    <div className="h-full rounded-full bg-red-600 transition-all" style={{ width: `${safeValue}%` }} />
  </div>
}
