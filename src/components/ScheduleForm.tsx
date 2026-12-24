import type { Registration, Schedule, TermNo } from '../types'
import { useAppStore } from '../stores/useAppStore'
import { buildWeeks } from '../stores/schedule'
import { addDays, fmtDM, fmtDMY, normalizeTermWeeks, weekStartOf, weeksForTerm } from '../utils/dates'
import { Input } from './ui/input'
import { Select } from './ui/select'

const TERMS: TermNo[] = [1, 2, 3, 4]
const DAYS = [['MONDAY','Thứ 2'],['TUESDAY','Thứ 3'],['WEDNESDAY','Thứ 4'],['THURSDAY','Thứ 5'],['FRIDAY','Thứ 6']] as const
const range = (start: string, weeks: number) => {
  const monday = weekStartOf(start)
  return `Thứ 2 ${fmtDM(monday)} đến thứ 6 ${fmtDMY(addDays(monday, 7 * (weeks - 1) + 4))}`
}

export default function ScheduleForm({ stem, digital, value, onChange, registration }: { stem: boolean; digital: boolean; value: Schedule; onChange: (v: Schedule) => void; registration?: Registration }) {
  const { stemPlans, digitalPlans, schoolClosures, holidays } = useAppStore()
  const effectiveWeeks = registration?.stem ? buildWeeks({ ...registration, stem: { ...registration.stem, termStarts: value.termStarts, termWeeks: value.termWeeks, studyDay: value.stemStudyDay ?? registration.stem.studyDay } }, 'stem', stemPlans, digitalPlans, schoolClosures, holidays) : []
  const effectiveRange = (term: TermNo) => {
    const dates = effectiveWeeks.filter(w => w.label.split(' + ').some(label => label.startsWith(`Học phần ${term} ·`))).map(w => w.weekStart).sort()
    return dates.length ? `Theo lịch thực tế: ${fmtDMY(dates[0])} – ${fmtDMY(addDays(dates[dates.length - 1], 4))}` : undefined
  }
  const effectiveStart = (term: TermNo) => effectiveWeeks.find(w => w.label.split(' + ').some(label => label.startsWith(`Học phần ${term} ·`)))?.weekStart
  const termWeeks = normalizeTermWeeks(value.termWeeks)
  const updateFollowingStarts = (starts: Schedule['termStarts'], counts: Schedule['termWeeks'], after: TermNo) => {
    const next = { ...starts }
    let priorStart = next[after]
    for (const term of TERMS.filter(item => item > after)) {
      if (!priorStart) {
        delete next[term]
        continue
      }
      const priorTerm = (term - 1) as TermNo
      next[term] = addDays(weekStartOf(priorStart), 7 * weeksForTerm(priorTerm, counts))
      priorStart = next[term]
    }
    return next
  }
  const setTerm = (term: TermNo, date: string) => {
    const starts = { ...value.termStarts }
    if (date) starts[term] = date
    else delete starts[term]
    onChange({ ...value, termStarts: date ? updateFollowingStarts(starts, termWeeks, term) : starts })
  }
  const setTermLength = (term: TermNo, count: 8 | 9) => {
    const nextWeeks = { ...termWeeks, [term]: count }
    const starts = value.termStarts[term]
      ? updateFollowingStarts(value.termStarts, nextWeeks, term)
      : value.termStarts
    onChange({ ...value, termWeeks: nextWeeks, termStarts: starts })
  }
  return (
    <div className="space-y-5">
      {stem && (
        <div>
          <div className="mb-1 font-medium">STEM: lịch bắt đầu và độ dài từng học phần</div>
          <p className="mb-3 text-xs text-slate-500">Chọn 8 tuần nếu trường không học bài Event, hoặc 9 tuần nếu có học Event. Các học phần sau sẽ tự nối tiếp theo số tuần đã chọn.</p>
          <label className="mb-3 block max-w-xs text-sm">Ngày học STEM<Select className="mt-1" value={value.stemStudyDay ?? 'MONDAY'} onChange={e => onChange({ ...value, stemStudyDay: e.target.value })}>{DAYS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
          <div className="grid gap-3 sm:grid-cols-2">
            {TERMS.map(term => {
              const count = weeksForTerm(term, termWeeks)
              return <div key={term} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <label className="block text-sm">Học phần {term} (Học kỳ {term <= 2 ? 1 : 2})
                  <Input type="date" className="mt-1 w-full" value={effectiveStart(term) ?? value.termStarts[term] ?? ''} onChange={e => setTerm(term, e.target.value)} />
                  {effectiveRange(term) ? <span className="mt-1 block text-xs text-slate-500">{effectiveRange(term)}</span> : value.termStarts[term] && <span className="mt-1 block text-xs text-slate-500">{range(value.termStarts[term]!, count)}</span>}
                </label>
                <label className="block text-sm">Số tuần / bài
                  <Select className="mt-1" value={String(count)} onChange={e => setTermLength(term, Number(e.target.value) === 8 ? 8 : 9)}>
                    <option value="8">8 tuần · Không học Event</option>
                    <option value="9">9 tuần · Có học Event</option>
                  </Select>
                </label>
              </div>
            })}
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
