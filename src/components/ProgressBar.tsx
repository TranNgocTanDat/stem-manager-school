import type { Count } from '../stores/stats'
import { Progress } from './ui/progress'
export default function ProgressBar({ c }: { c: Count }) {
  if (c.total === 0) return <span className="text-slate-400 text-xs">Chưa có kế hoạch</span>
  const pct = Math.round((c.done / c.total) * 100)
  return (
    <div className="min-w-32">
      <Progress value={pct} className="bg-slate-200" />
      <div className="text-xs text-slate-600 mt-1">{c.done}/{c.total} bài ({pct}%)</div>
    </div>
  )
}
