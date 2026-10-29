import type { HTMLAttributes } from 'react'

type CardProps = HTMLAttributes<HTMLDivElement>

export function Card({ className = '', ...props }: CardProps) {
  return <div data-slot="card" className={`rounded-xl border border-border bg-card text-card-foreground shadow-sm ${className}`} {...props} />
}

export function CardHeader({ className = '', ...props }: CardProps) {
  return <div data-slot="card-header" className={`flex flex-col space-y-1.5 p-4 sm:p-5 ${className}`} {...props} />
}

export function CardTitle({ className = '', ...props }: CardProps) {
  return <h3 className={`font-semibold leading-none tracking-tight ${className}`} {...props} />
}

export function CardContent({ className = '', ...props }: CardProps) {
  return <div data-slot="card-content" className={`p-4 sm:p-5 ${className}`} {...props} />
}
