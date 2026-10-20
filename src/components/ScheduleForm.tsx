import type { Schedule, TermNo } from '../types'
import { addDays, fmtDM, fmtDMY, weekStartOf, WEEKS_PER_TERM } from '../utils/dates'
import { Input } from './ui/input'
import { Select } from './ui/select'

const TERMS: TermNo[] = [1, 2, 3, 4]
const DAYS = [['MONDAY','Thứ 2'],['TUESDAY','Thứ 3'],['WEDNESDAY','Thứ 4'],['THURSDAY','Thứ 5'],['FRIDAY','Thứ 6']] as const
const range = (start: string) => {
  const m = weekStartOf(start)
  return `Thứ 2 ${fmtDM(m)} đến thứ 6 ${fmtDMY(addDays(m, 7 * (WEEKS_PER_TERM - 1) + 4))}`
}

export default function ScheduleForm({ stem, digital, value, onChange }: { stem: boolean; digital: boolean; value: Schedule; onChange: (v: Schedule) => void }) {
  const setTerm = (t: TermNo, v: string) => {
    const next: Partial<Record<TermNo, string>> = { ...value.termStarts }
    if (v) next[t] = v; else delete next[t]
    // Đổi ngày một học phần thì các học phần sau tự nối tiếp đủ 9 tuần.
    if (v) for (const n of TERMS.filter(x => x > t)) next[n] = addDays(weekStartOf(next[(n - 1) as TermNo]!), 7 * WEEKS_PER_TERM)
    onChange({ ...value, termStarts: next })
  }
  return (
    <div className="space-y-5">
      {stem && (
        <div>
          <div className="font-medium mb-1">STEM: ngày bắt đầu từng học phần</div>
          <p className="text-xs text-slate-500 mb-2">Mỗi học phần có 9 bài. Chọn ngày trường học STEM để hệ thống tự dời tuần nếu ngày đó trùng ngày nghỉ lễ.</p>
          <label className="mb-3 block max-w-xs text-sm">Ngày học STEM<Select className="mt-1" value={value.stemStudyDay ?? 'MONDAY'} onChange={e => onChange({ ...value, stemStudyDay: e.target.value })}>{DAYS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
          <div className="grid sm:grid-cols-2 gap-3">
            {TERMS.map(t => (
              <label key={t} className="block text-sm">Học phần {t} (Học kỳ {t <= 2 ? 1 : 2})
                <Input type="date" className="mt-1 w-full" value={value.termStarts[t] ?? ''} onChange={e => setTerm(t, e.target.value)} />
                {value.termStarts[t] && <span className="text-xs text-slate-500">{range(value.termStarts[t]!)}</span>}
              </label>
            ))}
          </div>
        </div>
      )}
      {digital && (
        <div className="space-y-2"><label className="block text-sm"><span className="font-medium">Công dân số: ngày bắt đầu</span>
          <Input type="date" className="mt-1 block w-auto" value={value.startDate} onChange={e => onChange({ ...value, startDate: e.target.value })} />
        </label><label className="block max-w-xs text-sm">Ngày học Công dân số<Select className="mt-1" value={value.digitalStudyDay ?? 'MONDAY'} onChange={e => onChange({ ...value, digitalStudyDay: e.target.value })}>{DAYS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label><span className="text-xs text-slate-500">Lịch bài sẽ dời sang tuần kế tiếp khi ngày học trùng ngày nghỉ lễ.</span></div>
      )}
    </div>
  )
}
