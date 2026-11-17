import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PROGRAM_LABEL, stemCourses, stemProgramLabels } from '../data/catalog'
import type { Announcement, DigitalPlanItem, Holiday, Registration, School, SchoolClosure, ServiceKey, StemPlanItem } from '../types'
import type { WeekRow } from '../stores/schedule'
import { annKey, buildWeeks } from '../stores/schedule'
import { fmtDM, fmtDMY, mondayOf, todayISO } from '../utils/dates'
import { Button } from './ui/button'
import { Select } from './ui/select'

type ScheduleRow = {
  reg: Registration
  school: School
  service: ServiceKey
  week: WeekRow
  announcement?: Announcement
}
type CellEntry = {
  title: string
  weekStart: string
  weekEnd: string
  announced: boolean
  movedFrom?: string
  isEvent?: boolean
}
type ScheduleRange = { term: number; start: string; end: string }
type OverviewLine = {
  key: string
  reg: Registration
  school: School
  service: ServiceKey
  program: string
  grade: number
  startDate?: string
  currentTerm?: number
  nextTerm?: number
  currentCourse?: string
  nextCourse?: string
  cells: Map<number, CellEntry[]>
}
type SchoolGroup = { school: School; lines: OverviewLine[] }
type StatusFilter = 'ALL' | 'PENDING' | 'ANNOUNCED'
type TermFilter = 'CURRENT' | '1' | '2' | '3' | '4'

type Props = {
  rows: ScheduleRow[]
  stemPlans: StemPlanItem[]
  digitalPlans: DigitalPlanItem[]
  announcements: Announcement[]
  schoolClosures: SchoolClosure[]
  holidays: Holiday[]
  weekStart: string
}

const PAGE_SIZE = 10
const getGrades = (reg: Registration, service: ServiceKey) => service === 'stem'
  ? reg.stem?.grades ?? []
  : reg.digital?.grades ?? []

function rangesFromSchedule(weeks: WeekRow[]): ScheduleRange[] {
  const ranges = new Map<number, { start: string; end: string }>()
  weeks.forEach(week => week.label.split(' + ').forEach(label => {
    const match = /^Học phần (\d+) · Tuần \d+$/i.exec(label)
    if (!match) return
    const term = Number(match[1])
    const range = ranges.get(term)
    if (!range) ranges.set(term, { start: week.weekStart, end: week.weekStart })
    else {
      if (week.weekStart < range.start) range.start = week.weekStart
      if (week.weekStart > range.end) range.end = week.weekStart
    }
  }))
  return [...ranges].map(([term, range]) => ({ term, ...range })).sort((a, b) => a.start.localeCompare(b.start) || a.term - b.term)
}

function courseForTerm(registrationId: string, grade: number, term: number, lessonWeekNo: number, plans: StemPlanItem[]) {
  const candidates = plans.filter(plan => plan.registrationId === registrationId && plan.grade === grade && plan.term === term)
    .sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion))
  const active = candidates.filter(plan => (plan.effectiveFromWeek ?? 1) <= lessonWeekNo)
  const plan = active[active.length - 1] ?? candidates[0]
  return plan ? stemCourses.find(course => course.id === plan.courseId)?.code ?? 'Đã chọn khóa' : undefined
}

export function AnnouncementsWeekOverview({ rows, stemPlans, digitalPlans, announcements, schoolClosures, holidays, weekStart }: Props) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [termFilter, setTermFilter] = useState<TermFilter>('CURRENT')
  const [page, setPage] = useState(1)
  const [tableZoom, setTableZoom] = useState(1)
  const referenceWeek = weekStart || mondayOf(todayISO())
  const announcedKeys = useMemo(() => new Set(announcements.map(announcement => announcement.key)), [announcements])

  const scheduleLines = useMemo(() => {
    const registrations = new Map<string, ScheduleRow>()
    rows.forEach(row => registrations.set(`${row.reg.id}:${row.service}`, row))
    const result: OverviewLine[] = []

    registrations.forEach(({ reg, school, service }) => {
      if (termFilter !== 'CURRENT' && service !== 'stem') return
      const weeks = buildWeeks(reg, service, stemPlans, digitalPlans, schoolClosures, holidays)
      const termRanges = service === 'stem' ? rangesFromSchedule(weeks) : []
      const activeRange = termRanges.find(range => range.start <= referenceWeek && range.end >= referenceWeek)
        ?? termRanges.find(range => range.start > referenceWeek)
        ?? termRanges[termRanges.length - 1]
      const selectedTerm = termFilter === 'CURRENT' ? activeRange?.term : Number(termFilter)
      const selectedRange = termRanges.find(range => range.term === selectedTerm)
      const nextTerm = selectedTerm == null ? undefined : termRanges.find(range => range.term > selectedTerm)?.term
      const startDate = service === 'stem'
        ? selectedRange?.start
        : weeks.map(week => week.weekStart).sort()[0]
      const grades = getGrades(reg, service)
      const program = service === 'stem'
        ? `STEM · ${reg.stem ? stemProgramLabels(reg.stem) : '—'}`
        : `Công dân số · ${reg.digital ? PROGRAM_LABEL[reg.digital.program] : '—'}`

      grades.forEach(grade => {
        const termItems = service === 'stem'
          ? weeks.flatMap(week => week.items.filter(item => item.grade === grade && item.term === selectedTerm))
          : []
        if (service === 'stem' && (selectedTerm == null || (termFilter !== 'CURRENT' && termItems.length === 0))) return
        const cells = new Map<number, CellEntry[]>()
        const currentLessonWeek = weeks.filter(week => week.weekStart <= referenceWeek)
          .flatMap(week => week.items.filter(item => item.grade === grade && item.term === selectedTerm && item.lessonWeekNo != null)
            .map(item => ({ date: week.weekStart, weekNo: item.lessonWeekNo! })))
          .sort((a, b) => a.date.localeCompare(b.date))
          .map(item => item.weekNo)
          .pop() ?? 1
        const currentCourse = service === 'stem' && selectedTerm != null
          ? courseForTerm(reg.id, grade, selectedTerm, currentLessonWeek, stemPlans)
          : undefined
        const nextCourse = service === 'stem' && nextTerm != null
          ? courseForTerm(reg.id, grade, nextTerm, 1, stemPlans)
          : undefined

        weeks.forEach(week => {
          const weekNumber = service === 'stem'
            ? undefined
            : Number(/^Tuần (\d+)/i.exec(week.label)?.[1] ?? 0)
          week.items.filter(item => item.grade === grade && (service !== 'stem' || item.term === selectedTerm)).forEach(item => {
            const number = service === 'stem' ? item.termWeekNo ?? 0 : weekNumber ?? 0
            if (!number) return
            const key = annKey(reg.id, service, week.weekStart)
            const entry: CellEntry = {
              title: item.title,
              weekStart: week.weekStart,
              weekEnd: week.weekEnd,
              announced: announcedKeys.has(key),
              movedFrom: item.originalWeekStart && item.originalWeekStart !== week.weekStart ? item.originalWeekStart : undefined,
              isEvent: item.isEvent,
            }
            cells.set(number, [...(cells.get(number) ?? []), entry])
          })
        })

        result.push({
          key: `${reg.id}:${service}:${grade}`,
          reg, school, service, program, grade, startDate, currentTerm: selectedTerm, nextTerm,
          currentCourse, nextCourse, cells,
        })
      })
    })

    return result.sort((a, b) => a.school.name.localeCompare(b.school.name, 'vi')
      || a.program.localeCompare(b.program, 'vi') || a.grade - b.grade)
  }, [rows, stemPlans, digitalPlans, schoolClosures, holidays, referenceWeek, announcedKeys, termFilter])

  const filteredLines = useMemo(() => scheduleLines.filter(line => {
    const entries = [...line.cells.values()].flat()
    const hasPending = entries.some(entry => !entry.announced)
    const hasAnnounced = entries.some(entry => entry.announced)
    return statusFilter === 'ALL' || (statusFilter === 'PENDING' ? hasPending : hasAnnounced)
  }), [scheduleLines, statusFilter])

  const schoolGroups = useMemo(() => {
    const grouped = new Map<string, SchoolGroup>()
    filteredLines.forEach(line => {
      let group = grouped.get(line.school.id)
      if (!group) {
        group = { school: line.school, lines: [] }
        grouped.set(line.school.id, group)
      }
      group.lines.push(line)
    })
    return [...grouped.values()]
  }, [filteredLines])

  const counts = useMemo(() => {
    let announced = 0
    let pending = 0
    let moved = 0
    filteredLines.forEach(line => [...line.cells.values()].flat().forEach(entry => {
      if (entry.announced) announced++
      else pending++
      if (entry.movedFrom) moved++
    }))
    return { schools: schoolGroups.length, announced, pending, moved }
  }, [filteredLines, schoolGroups.length])

  const pageCount = Math.max(1, Math.ceil(schoolGroups.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visibleGroups = schoolGroups.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const weekColumnCount = scheduleLines.reduce((maximum, line) => [...line.cells.keys()].reduce((max, number) => Math.max(max, number), maximum), 8)
  const weekColumns = Array.from({ length: weekColumnCount }, (_, index) => index + 1)
  const startLabel = weekStart ? fmtDMY(weekStart) : 'tuần hiện tại'
  const changeTableZoom = (amount: number) => setTableZoom(current => Math.min(1.2, Math.max(0.6, Number((current + amount).toFixed(2)))))

  return <section aria-label="Tổng quan báo bài theo tuần" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div>
        <h3 className="font-semibold text-slate-900">Tổng quan theo trường, chương trình và khối</h3>
        <p className="mt-0.5 text-xs text-slate-500">{termFilter === 'CURRENT'
          ? `Tuần tham chiếu ${startLabel}; tuần 1–8 tính từ lịch bắt đầu riêng của từng trường. Học phần tiếp theo được hiển thị để theo dõi trước.`
          : `Đang xem toàn bộ lịch Học phần ${termFilter}, gồm cả bài đã báo và chưa báo. Công dân số không chia học phần nên không hiện trong lựa chọn này.`}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{counts.schools} trường</span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">{counts.announced} bài đã báo</span>
        <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700">{counts.pending} bài chưa báo</span>
        {counts.moved > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">{counts.moved} bài dời lịch</span>}
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">Học phần
          <Select className="h-9 min-w-40" value={termFilter} onChange={event => { setTermFilter(event.target.value as TermFilter); setStatusFilter('ALL'); setPage(1) }}>
            <option value="CURRENT">Hiện tại</option>
            {[1, 2, 3, 4].map(term => <option key={term} value={term}>Học phần {term}</option>)}
          </Select>
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">Trạng thái
          <Select className="h-9 min-w-36" value={statusFilter} onChange={event => { setStatusFilter(event.target.value as StatusFilter); setPage(1) }}>
            <option value="ALL">Tất cả</option>
            <option value="PENDING">Còn bài chưa báo</option>
            <option value="ANNOUNCED">Có bài đã báo</option>
          </Select>
        </label>
      </div>
    </div>

    {schoolGroups.length === 0 ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
      Không có lịch bài học phù hợp trong phạm vi chương trình đã chọn.
    </div> : <>
      <div className="flex justify-end">
        <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 shadow-sm" role="group" aria-label="Điều chỉnh cỡ bảng tổng quan tuần">
          <span className="mr-1 text-xs font-medium text-slate-600">Cỡ bảng</span>
          <Button size="sm" variant="outline" aria-label="Thu nhỏ bảng" title="Thu nhỏ bảng" disabled={tableZoom <= 0.6} onClick={() => changeTableZoom(-0.1)}>−</Button>
          <span className="min-w-10 text-center text-xs font-semibold tabular-nums text-slate-700" aria-live="polite">{Math.round(tableZoom * 100)}%</span>
          <Button size="sm" variant="outline" aria-label="Phóng to bảng" title="Phóng to bảng" disabled={tableZoom >= 1.2} onClick={() => changeTableZoom(0.1)}>+</Button>
          <Button size="sm" variant="ghost" aria-label="Đặt lại cỡ bảng 100 phần trăm" disabled={tableZoom === 1} onClick={() => setTableZoom(1)}>100%</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table style={{ zoom: tableZoom }} className="min-w-[1760px] border-separate border-spacing-0 text-left text-sm">
          <thead className="sticky top-0 z-20 text-xs">
            <tr>
              <th className="sticky left-0 z-40 w-44 min-w-[176px] border-b border-r border-white/20 bg-brand px-3 py-3 text-white">TRƯỜNG</th>
              <th className="w-32 border-b border-r border-white/20 bg-brand px-3 py-3 text-white">CHƯƠNG TRÌNH</th>
              <th className="w-28 border-b border-r border-white/20 bg-brand px-3 py-3 text-white">BẮT ĐẦU</th>
              <th className="w-16 border-b border-r border-white/20 bg-brand px-3 py-3 text-center text-white">KHỐI</th>
              <th className="sticky left-44 z-30 w-32 min-w-[128px] border-b border-r border-red-200 bg-red-700 px-3 py-3 text-center text-white shadow-[4px_0_8px_-4px_rgba(15,23,42,0.45)]">HỌC PHẦN ĐANG XEM</th>
              <th className="w-32 border-b border-r border-red-200 bg-red-700 px-3 py-3 text-center text-white">HỌC PHẦN KẾ TIẾP</th>
              {weekColumns.map(week => <th key={week} className="w-32 border-b border-r border-emerald-200 bg-emerald-700 px-3 py-3 text-center text-white">TUẦN {week}</th>)}
            </tr>
          </thead>
          {visibleGroups.map(group => <tbody key={group.school.id} className="border-b-2 border-slate-300">
            {group.lines.map((line, index) => <tr key={line.key} className="align-top hover:bg-slate-50/70 [&>td]:border-b [&>td]:border-slate-300">
              {index === 0 && <td rowSpan={group.lines.length} className="sticky left-0 z-20 w-44 min-w-[176px] border-r border-slate-200 bg-white px-3 py-3 align-top">
                <Link to={'/schools/' + group.school.id} className="break-words font-semibold text-brand hover:underline">{group.school.name}</Link>
                <span className="mt-0.5 block text-xs text-slate-500">{group.school.code}</span>
              </td>}
              <td className="break-words border-r border-slate-100 px-3 py-3 align-top text-xs font-medium text-slate-700">{line.program}<span className="mt-1 block text-[10px] font-normal text-slate-500">{line.reg.academicYear}</span></td>
              <td className="whitespace-nowrap border-r border-slate-100 px-3 py-3 align-top text-xs text-slate-600">{line.startDate ? fmtDMY(line.startDate) : '—'}</td>
              <td className="border-r border-slate-100 px-3 py-3 text-center align-top font-semibold text-slate-700">K{line.grade}</td>
              <td className="sticky left-44 z-10 w-32 min-w-[128px] border-r border-slate-200 bg-red-50 px-3 py-3 text-center align-top shadow-[4px_0_8px_-4px_rgba(15,23,42,0.28)]">
                {line.currentCourse ? <><span className="block text-xs font-semibold text-red-900">{line.currentCourse}</span><span className="mt-0.5 block text-[10px] text-red-700">HP {line.currentTerm}</span></> : <span className="text-slate-300">—</span>}
              </td>
              <td className="border-r border-slate-100 bg-red-50/40 px-3 py-3 text-center align-top">
                {line.nextCourse ? <><span className="block text-xs font-semibold text-red-900">{line.nextCourse}</span><span className="mt-0.5 block text-[10px] text-red-700">HP {line.nextTerm}</span></> : <span className="text-slate-300">—</span>}
              </td>
              {weekColumns.map(weekNumber => {
                const entries = line.cells.get(weekNumber) ?? []
                const previousDates = new Set(group.lines.slice(0, index).flatMap(previousLine =>
                  (previousLine.cells.get(weekNumber) ?? []).map(entry => `${entry.weekStart}|${entry.weekEnd}`)))
                const datesToShow = [...new Map(entries.map(entry => [`${entry.weekStart}|${entry.weekEnd}`, { start: entry.weekStart, end: entry.weekEnd }]))]
                  .filter(([dateKey]) => !previousDates.has(dateKey))
                  .map(([, date]) => date)
                const announced = entries.length > 0 && entries.every(entry => entry.announced)
                const isDue = entries.some(entry => !entry.announced && entry.weekStart <= referenceWeek)
                const cellClass = !entries.length ? 'bg-white' : announced
                  ? 'bg-emerald-100/90'
                  : isDue ? 'bg-red-100/90' : 'bg-white'
                const statusLabel = !entries.length ? 'Không có bài' : announced ? 'Đã báo' : isDue ? 'Chưa báo, đến hạn' : 'Chưa báo, tuần sau'
                return <td key={weekNumber} aria-label={`Tuần ${weekNumber}: ${statusLabel}`} title={statusLabel} className={`w-32 border-r border-slate-100 p-2 align-top ${cellClass}`}>
                  {entries.length ? <div className="space-y-2">
                    {datesToShow.map(date => <p key={date.start + '|' + date.end} className="text-[10px] font-medium text-slate-500">{fmtDM(date.start)} – {fmtDMY(date.end)}</p>)}
                    {entries.map((entry, entryIndex) => <div key={entry.title + '-' + entryIndex} className="min-w-0">
                    <p className="break-words text-xs font-semibold leading-5 text-slate-800">{entry.title}</p>
                    {entry.isEvent && <span className="mt-1 inline-flex rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Event</span>}
                    {entry.movedFrom && <p className="mt-1 text-[10px] text-amber-800">Dời từ {fmtDMY(entry.movedFrom)}</p>}
                  </div>)}</div> : <span className="text-xs text-slate-300">—</span>}
                </td>
              })}
            </tr>)}
          </tbody>)}
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-3">
          <span>Hiển thị {visibleGroups.length} / {schoolGroups.length} trường · {visibleGroups.reduce((count, group) => count + group.lines.length, 0)} dòng trường/chương trình/khối.</span>
          <span className="inline-flex items-center gap-1"><i className="h-3 w-3 rounded-sm border border-emerald-200 bg-emerald-100"/>Đã báo</span>
          <span className="inline-flex items-center gap-1"><i className="h-3 w-3 rounded-sm border border-red-200 bg-red-100"/>Đến hạn, chưa báo</span>
          <span className="inline-flex items-center gap-1"><i className="h-3 w-3 rounded-sm border border-slate-200 bg-white"/>Tuần sau</span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Trước</Button>
          <span>Trang {currentPage}/{pageCount}</span>
          <Button size="sm" variant="outline" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Tiếp</Button>
        </div>
      </div>
    </>}
  </section>
}
