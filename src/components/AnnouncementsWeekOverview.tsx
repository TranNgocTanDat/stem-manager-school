import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PROGRAM_LABEL, SUBJECTS, levelLabel, stemCourses, stemProgramLabels } from '../data/catalog'
import type { Announcement, Registration, Region, School, ServiceKey, StemPlanItem } from '../types'
import type { WeekRow } from '../stores/schedule'
import { addDays, fmtDM, fmtDMY } from '../utils/dates'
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
  service: ServiceKey
  program: string
  subject?: string
  courseCode?: string
  title: string
  periodLabel?: string
  scheduleLabel: string
  announced: boolean
  movedFrom?: string
}
type MoveNotice = { service: ServiceKey; program: string; title: string; targetWeek: string; reason?: string }
type GradeRow = {
  grade: number
  registrations: Map<string, Registration>
  entries: Map<string, CellEntry[]>
  moved: Map<string, MoveNotice[]>
}
type SchoolGroup = { school: School; regionName: string; grades: GradeRow[] }
type StatusFilter = 'ALL' | 'PENDING' | 'ANNOUNCED'

type Props = {
  rows: ScheduleRow[]
  regions: Region[]
  stemPlans: StemPlanItem[]
}

const PAGE_SIZE = 10
const TERMS = [1, 2, 3, 4] as const
const getGrades = (reg: Registration, service: ServiceKey) => service === 'stem'
  ? reg.stem?.grades ?? []
  : reg.digital?.grades ?? []

export function AnnouncementsWeekOverview({ rows, regions, stemPlans }: Props) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [page, setPage] = useState(1)
  const weekColumns = useMemo(() => {
    const scheduledDates = rows.flatMap(row => [
      row.week.weekStart,
      ...row.week.items.flatMap(item => item.originalWeekStart ? [item.originalWeekStart] : []),
    ]).sort()
    if (!scheduledDates.length) return []

    const firstWeek = scheduledDates[0]
    const lastWeek = scheduledDates[scheduledDates.length - 1]
    const columns: string[] = []
    for (let date = firstWeek; date <= lastWeek; date = addDays(date, 7)) columns.push(date)
    return columns
  }, [rows])
  const columnSet = useMemo(() => new Set(weekColumns), [weekColumns])
  const activeRows = rows

  const schoolGroups = useMemo(() => {
    const schools = new Map<string, { school: School; grades: Map<number, GradeRow> }>()
    const ensureSchool = (row: ScheduleRow) => {
      let group = schools.get(row.school.id)
      if (!group) {
        group = { school: row.school, grades: new Map() }
        schools.set(row.school.id, group)
      }

      return group
    }
    const ensureGrade = (group: { grades: Map<number, GradeRow> }, grade: number) => {
      let gradeRow = group.grades.get(grade)
      if (!gradeRow) {
        gradeRow = { grade, registrations: new Map(), entries: new Map(), moved: new Map() }
        group.grades.set(grade, gradeRow)
      }
      return gradeRow
    }
    const addEntry = (gradeRow: GradeRow, date: string, entry: CellEntry) => {
      const cell = gradeRow.entries.get(date) ?? []
      cell.push(entry)
      gradeRow.entries.set(date, cell)
    }
    const addMove = (gradeRow: GradeRow, date: string, notice: MoveNotice) => {
      const cell = gradeRow.moved.get(date) ?? []
      if (!cell.some(item => item.service === notice.service && item.title === notice.title && item.targetWeek === notice.targetWeek))
        cell.push(notice)
      gradeRow.moved.set(date, cell)
    }

    activeRows.forEach(row => {
      const group = ensureSchool(row)
      const grades = getGrades(row.reg, row.service)
      grades.forEach(grade => {
        const gradeRow = ensureGrade(group, grade)
        gradeRow.registrations.set(row.reg.id, row.reg)
      })
      const program = row.service === 'stem' && row.reg.stem
        ? stemProgramLabels(row.reg.stem)
        : row.reg.digital ? PROGRAM_LABEL[row.reg.digital.program] : ''

      if (columnSet.has(row.week.weekStart)) {
        row.week.items.forEach(item => {
          const gradeRow = ensureGrade(group, item.grade)
          gradeRow.registrations.set(row.reg.id, row.reg)
          const course = item.code ? stemCourses.find(candidate =>
            candidate.code === item.code &&
            (row.reg.stem?.program === candidate.program || row.reg.stem?.programs?.includes(candidate.program))
          ) : undefined
          const subject = course ? SUBJECTS.find(option => option.key === course.subject)?.label : undefined
          addEntry(gradeRow, row.week.weekStart, {
            service: row.service,
            program,
            subject,
            courseCode: item.code,
            title: item.title,
            periodLabel: item.periodLabel,
            scheduleLabel: row.week.label,
            announced: !!row.announcement,
            movedFrom: item.originalWeekStart && item.originalWeekStart !== row.week.weekStart ? item.originalWeekStart : undefined,
          })
        })
      }

      row.week.items.forEach(item => {
        if (!item.originalWeekStart || item.originalWeekStart === row.week.weekStart || !columnSet.has(item.originalWeekStart)) return
        const gradeRow = ensureGrade(group, item.grade)
        gradeRow.registrations.set(row.reg.id, row.reg)
        addMove(gradeRow, item.originalWeekStart, {
          service: row.service,
          program,
          title: item.title,
          targetWeek: row.week.weekStart,
          reason: row.week.movedReason,
        })
      })
    })

    return [...schools.values()].map(group => ({
      school: group.school,
      regionName: regions.find(region => region.id === group.school.regionId)?.name ?? 'Chưa phân khu vực',
      grades: [...group.grades.values()].sort((a, b) => a.grade - b.grade),
    })).sort((a, b) => a.regionName.localeCompare(b.regionName, 'vi') || a.school.name.localeCompare(b.school.name, 'vi'))
  }, [activeRows, columnSet, regions])

  const filteredGroups = useMemo(() => schoolGroups.map(group => ({
    ...group,
    grades: group.grades.filter(grade => {
      const entries = weekColumns.flatMap(date => grade.entries.get(date) ?? [])
      const hasPending = entries.some(entry => !entry.announced) || weekColumns.some(date => (grade.moved.get(date)?.length ?? 0) > 0)
      const hasAnnounced = entries.some(entry => entry.announced)
      return statusFilter === 'ALL' || (statusFilter === 'PENDING' ? hasPending : hasAnnounced)
    }),
  })).filter(group => group.grades.length > 0), [schoolGroups, statusFilter, weekColumns])

  const counts = useMemo(() => {
    let announced = 0
    let pending = 0
    let moved = 0
    filteredGroups.forEach(group => group.grades.forEach(grade => weekColumns.forEach(date => {
      const entries = grade.entries.get(date) ?? []
      announced += entries.filter(entry => entry.announced).length
      pending += entries.filter(entry => !entry.announced).length
      moved += grade.moved.get(date)?.length ?? 0
    })))
    return { schools: filteredGroups.length, announced, pending, moved }
  }, [filteredGroups, weekColumns])

  const pageCount = Math.max(1, Math.ceil(filteredGroups.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visibleGroups = filteredGroups.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const startWeek = weekColumns[0]
  const endWeek = weekColumns[weekColumns.length - 1]
  const startLabel = startWeek ? fmtDM(startWeek) : '—'
  const endLabel = endWeek ? fmtDMY(addDays(endWeek, 4)) : '—'

  const termCoursesFor = (grade: GradeRow, term: number) => {
    const plans = stemPlans
      .filter(plan => grade.registrations.has(plan.registrationId) && plan.grade === grade.grade && plan.term === term)
      .sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1))
    const codes = [...new Set(plans.map(plan => stemCourses.find(course => course.id === plan.courseId)?.code ?? 'Đã chọn khóa'))]
    return codes
  }

  return <section aria-label="Tổng quan báo bài theo tuần" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div>
        <h3 className="font-semibold text-slate-900">Tổng quan theo trường và khối</h3>
        <p className="mt-0.5 text-xs text-slate-500">Toàn bộ lịch từ tuần đầu đến tuần cuối ({startLabel} – {endLabel}) · bài đã báo được đánh dấu xanh.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{counts.schools} trường</span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">{counts.announced} bài đã báo</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{counts.pending} bài chưa báo</span>
        {counts.moved > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">{counts.moved} bài dời lịch</span>}
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">Trạng thái
          <Select className="h-9 min-w-36" value={statusFilter} onChange={event => { setStatusFilter(event.target.value as StatusFilter); setPage(1) }}>
            <option value="ALL">Tất cả</option>
            <option value="PENDING">Còn bài chưa báo</option>
            <option value="ANNOUNCED">Có bài đã báo</option>
          </Select>
        </label>
      </div>
    </div>

    {filteredGroups.length === 0 ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
      Không có lịch bài học phù hợp trong toàn bộ kế hoạch hiện tại.
    </div> : <>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-[1900px] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-20 text-xs">
            <tr>
              <th rowSpan={2} className="sticky left-0 z-30 w-36 border-b border-r border-white/20 bg-brand px-3 py-3 text-white">KHU VỰC</th>
              <th rowSpan={2} className="sticky left-36 z-30 w-48 border-b border-r border-white/20 bg-brand px-3 py-3 text-white">TRƯỜNG</th>
              <th rowSpan={2} className="sticky left-[21rem] z-30 w-24 border-b border-r border-white/20 bg-brand px-3 py-3 text-white">CẤP</th>
              <th rowSpan={2} className="sticky left-[27rem] z-30 w-16 border-b border-r border-white/20 bg-brand px-3 py-3 text-white">KHỐI</th>
              <th colSpan={4} className="border-b border-r border-white/20 bg-red-700 px-3 py-2 text-center text-white">KHÓA STEM THEO HỌC PHẦN</th>
              <th colSpan={weekColumns.length} className="border-b border-emerald-200 bg-emerald-700 px-3 py-2 text-center text-white">BÀI THEO TUẦN · {startLabel} – {endLabel}</th>
            </tr>
            <tr>
              {TERMS.map(term => <th key={'term-' + term} className="w-36 border-b border-r border-red-200 bg-red-50 px-3 py-2 text-center font-semibold text-red-900">Học phần {term}</th>)}
              {weekColumns.map((date, index) => <th key={date} className="w-72 border-b border-r border-emerald-200 bg-emerald-50 px-3 py-2 text-center font-semibold text-emerald-900">Tuần {index + 1}<span className="mt-0.5 block text-[10px] font-normal">{fmtDM(date)} – {fmtDMY(addDays(date, 4))}</span></th>)}
            </tr>
          </thead>
          {visibleGroups.map(group => <tbody key={group.school.id} className="border-b-2 border-slate-200">
            {group.grades.map((grade, index) => <tr key={grade.grade} className="align-middle hover:bg-slate-50">
              {index === 0 && <>
                <td rowSpan={group.grades.length} className="sticky left-0 z-10 w-36 border-r border-slate-200 bg-slate-50 px-3 py-3 text-xs font-medium text-slate-600">{group.regionName}</td>
                <td rowSpan={group.grades.length} className="sticky left-36 z-10 w-48 border-r border-slate-200 bg-white px-3 py-3">
                  <Link to={'/schools/' + group.school.id} className="font-semibold text-brand hover:underline">{group.school.name}</Link>
                  <span className="mt-0.5 block text-xs text-slate-500">{group.school.code}</span>
                </td>
                <td rowSpan={group.grades.length} className="sticky left-[21rem] z-10 w-24 border-r border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-600">{levelLabel(group.school.level)}</td>
              </>}
              <td className="sticky left-[27rem] z-10 w-16 border-r border-slate-200 bg-white px-3 py-3 text-center font-semibold text-slate-700">K{grade.grade}</td>
              {TERMS.map(term => {
                const courses = termCoursesFor(grade, term)
                return <td key={'term-' + term} className="border-r border-slate-100 px-3 py-2 align-top">
                  {courses.length ? <div className="space-y-1">{courses.map(code => <div key={code} className="rounded-md bg-red-50 px-2 py-1.5 text-center text-xs font-medium text-red-800">{code}</div>)}</div> : <span className="text-xs text-slate-300">—</span>}
                </td>
              })}
              {weekColumns.map(date => {
                const entries = grade.entries.get(date) ?? []
                const moved = grade.moved.get(date) ?? []
                return <td key={date} className="min-w-72 border-r border-slate-100 p-2 align-top">
                  <div className="space-y-2">
                    {entries.map((entry, entryIndex) => <div key={entry.service + '-' + entry.title + '-' + entryIndex} className={'rounded-lg border p-2 ' + (entry.announced ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white')}>
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{entry.service === 'stem' ? 'STEM' : 'Công dân số'} · {entry.program}</span>
                        <span className={'rounded-full px-1.5 py-0.5 text-[10px] font-semibold ' + (entry.announced ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600')}>{entry.announced ? 'Đã báo' : 'Chưa báo'}</span>
                      </div>
                      <p className="text-xs font-semibold leading-5 text-slate-800">{entry.title}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500">{[entry.subject, entry.courseCode, entry.periodLabel, entry.scheduleLabel].filter(Boolean).join(' · ')}</p>
                      {entry.movedFrom && <p className="mt-1 text-[10px] text-amber-800">Dời từ tuần {fmtDM(entry.movedFrom)}</p>}
                    </div>)}
                    {moved.map((item, moveIndex) => <div key={'moved-' + item.service + '-' + item.title + '-' + moveIndex} className="rounded-lg border border-amber-200 bg-amber-50 p-2">
                      <p className="text-[10px] font-semibold text-amber-800">{item.service === 'stem' ? 'STEM' : 'Công dân số'} · {item.program} · Đã dời</p>
                      <p className="mt-0.5 text-xs font-medium text-amber-950">{item.title}</p>
                      <p className="mt-0.5 text-[10px] text-amber-800">Chuyển sang tuần {fmtDM(item.targetWeek)}{item.reason ? ' · ' + item.reason : ''}</p>
                    </div>)}
                    {!entries.length && !moved.length && <span className="text-xs text-slate-300">—</span>}
                  </div>
                </td>
              })}
            </tr>)}
          </tbody>)}
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <p>Hiển thị {visibleGroups.length} / {filteredGroups.length} trường · mỗi trường gồm các khối có đăng ký chương trình.</p>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Trước</Button>
          <span>Trang {currentPage}/{pageCount}</span>
          <Button size="sm" variant="outline" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Tiếp</Button>
        </div>
      </div>
    </>}
  </section>
}
