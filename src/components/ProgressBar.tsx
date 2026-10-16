import type { Count } from '../stores/stats'
export default function ProgressBar({ c }: { c: Count }) {
  if (c.total === 0) return <span className="text-slate-400 text-xs">Chưa có kế hoạch</span>
  const pct = Math.round((c.done / c.total) * 100)
  return (
    <div className="min-w-32">
      <div className="h-2 bg-slate-200 rounded overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
      <div className="text-xs text-slate-600 mt-1">{c.done}/{c.total} bài ({pct}%)</div>
    </div>
  )
}
