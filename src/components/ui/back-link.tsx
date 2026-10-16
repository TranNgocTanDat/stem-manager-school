import { Link } from 'react-router-dom'
import { buttonVariants } from './button'

export function BackLink({ to, label = 'Quay lại', className = '' }: { to: string; label?: string; className?: string }) {
  return <Link to={to} className={buttonVariants({ variant: 'ghost', size: 'sm', className: `-ml-3 text-slate-600 ${className}` })}><span aria-hidden="true">←</span>{label}</Link>
}
