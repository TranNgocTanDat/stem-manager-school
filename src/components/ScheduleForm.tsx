import type { Schedule, TermNo } from '../types'
import { addDays, fmtDM, fmtDMY, weekStartOf, WEEKS_PER_TERM } from '../utils/dates'

const TERMS: TermNo[] = [1, 2, 3, 4]
const range = (start: string) => {
  const m = weekStartOf(start)
  return `Thứ 2 ${fmtDM(m)} đến thứ 6 ${fmtDMY(addDays(m, 7 * (WEEKS_PER_TERM - 1) + 4))}`
}
const inp = 'mt-1 border border-slate-300 rounded px-2 py-1.5 bg-white'

export default function ScheduleForm({ stem, digital, value, onChange }: { stem: boolean; digital: boolean; value: Schedule; onChange: (v: Schedule) => void }) {
  const setTerm = (t: TermNo, v: string) => {
    const next: Partial<Record<TermNo, string>> = { ...value.termStarts }
    if (v) next[t] = v; else delete next[t]
    // đổi ngày một học phần thì các học phần sau tự nối tiếp (cách nhau 8 tuần), có thể chỉnh lại từng cái
    if (v) for (const n of TERMS.filter(x => x > t)) next[n] = addDays(weekStartOf(next[(n - 1) as TermNo]!), 7 * WEEKS_PER_TERM)
    onChange({ ...value, termStarts: next })
  }
  return (
    <div className="space-y-5">
      {stem && (
        <div>
          <div className="font-medium mb-1">STEM: ngày bắt đầu từng học phần</div>
          <p className="text-xs text-slate-500 mb-2">Mỗi học phần học 8 tuần, mỗi tuần một bài, từ thứ 2 đến thứ 6. Các học phần sau tự tính nối tiếp, chỉnh lại nếu có nghỉ lễ hoặc nghỉ giữa kỳ.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {TERMS.map(t => (
              <label key={t} className="block text-sm">Học phần {t} (Học kỳ {t <= 2 ? 1 : 2})
                <input type="date" className={`${inp} w-full`} value={value.termStarts[t] ?? ''} onChange={e => setTerm(t, e.target.value)} />
                {value.termStarts[t] && <span className="text-xs text-slate-500">{range(value.termStarts[t]!)}</span>}
              </label>
            ))}
          </div>
        </div>
      )}
      {digital && (
        <label className="block text-sm"><span className="font-medium">Công dân số: ngày bắt đầu</span>
          <input type="date" className={`${inp} block`} value={value.startDate} onChange={e => onChange({ ...value, startDate: e.target.value })} />
          <span className="text-xs text-slate-500">Mỗi tuần một bài, từ thứ 2 đến thứ 6.</span>
        </label>
      )}
    </div>
  )
}
