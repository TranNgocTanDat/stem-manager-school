import { stemCourses, lessonsOfCourse, digitalLessonsOf, PROGRAM_LABEL } from '../data/catalog'
import { addDays, weekStartOf, fmtDM, fmtDMY, WEEKS_PER_TERM } from '../utils/dates'
import type { Registration, ServiceKey, StemPlanItem, DigitalPlanItem, TermNo, Announcement, SchoolClosure } from '../types'

export interface WeekItem { grade: number; code?: string; title: string; lessonNo: number; term?: TermNo; originalWeekStart?: string }
export interface WeekRow { weekStart: string; weekEnd: string; label: string; items: WeekItem[] }

export const annKey = (regId: string, service: ServiceKey, weekStart: string) => `${regId}:${service}:${weekStart}`

// Dựng danh sách các tuần (thứ 2 - thứ 6) và bài học của từng khối trong tuần đó
export function buildWeeks(reg: Registration, service: ServiceKey, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[], closures: SchoolClosure[] = []): WeekRow[] {
  const map = new Map<string, WeekRow>()
  const row = (weekStart: string, label: string) => {
    let r = map.get(weekStart)
    if (!r) { r = { weekStart, weekEnd: addDays(weekStart, 4), label, items: [] }; map.set(weekStart, r) }
    else if (!r.label.includes(label)) r.label += ' + ' + label
    return r
  }
  const closedWeeks = new Set(closures.filter(c => c.schoolId === reg.schoolId).map(c => c.weekStart))
  const stem = reg.stem, digital = reg.digital
  if (service === 'stem' && stem?.termStarts) {
    let nextTermWeek: string | undefined
    for (const t of [1, 2, 3, 4] as TermNo[]) {
      const s = stem.termStarts[t]
      if (!s) continue
      const start = weekStartOf(s)
      let scheduledWeek = nextTermWeek && nextTermWeek > start ? nextTermWeek : start
      for (let i = 0; i < WEEKS_PER_TERM; i++) {
        while (closedWeeks.has(scheduledWeek)) scheduledWeek = addDays(scheduledWeek, 7)
        const originalWeekStart = addDays(start, 7 * i)
        const r = row(scheduledWeek, `Học phần ${t} · Tuần ${i + 1}`)
        for (const p of stemPlans.filter(p => p.registrationId === reg.id && p.term === t && stem.grades.includes(p.grade))) {
          const course = stemCourses.find(c => c.id === p.courseId)
          const lesson = lessonsOfCourse(p.courseId)[i]
          if (course && lesson) r.items.push({ grade: p.grade, code: course.code, title: lesson.title, lessonNo: i + 1, term: t, originalWeekStart })
        }
        scheduledWeek = addDays(scheduledWeek, 7)
      }
      nextTermWeek = scheduledWeek
    }
  }
  if (service === 'digital' && digital?.startDate) {
    const start = weekStartOf(digital.startDate)
    const plans = digitalPlans.filter(p => p.registrationId === reg.id && digital.grades.includes(p.grade))
    const max = Math.max(0, ...plans.map(p => digitalLessonsOf(digital.program, p.grade).length))
    let scheduledWeek = start
    for (let i = 0; i < max; i++) {
      while (closedWeeks.has(scheduledWeek)) scheduledWeek = addDays(scheduledWeek, 7)
      const originalWeekStart = addDays(start, 7 * i)
      const r = row(scheduledWeek, `Tuần ${i + 1}`)
      for (const p of plans) {
        const lesson = digitalLessonsOf(digital.program, p.grade)[i]
        if (lesson) r.items.push({ grade: p.grade, title: lesson.title, lessonNo: i + 1, originalWeekStart })
      }
      scheduledWeek = addDays(scheduledWeek, 7)
    }
  }
  return [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map(r => ({ ...r, items: r.items.sort((a, b) => a.grade - b.grade) }))
}

// STEM exposes the next term for reporting only after lesson 7 of the prior term has been announced.
export function reportableWeeks(reg: Registration, service: ServiceKey, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[], announcements: Announcement[], closures: SchoolClosure[] = []): WeekRow[] {
  const weeks = buildWeeks(reg, service, stemPlans, digitalPlans, closures)
  if (service !== 'stem') return weeks

  const unlocked = new Set<TermNo>([1])
  for (const term of [1, 2, 3] as const) {
    if (!unlocked.has(term)) break
    const lessonSeven = weeks.find(w => w.items.some(item => item.term === term && item.lessonNo === 7))
    if (!lessonSeven || !announcements.some(a => a.key === annKey(reg.id, 'stem', lessonSeven.weekStart))) break
    unlocked.add((term + 1) as TermNo)
  }

  return weeks.map(week => {
    const items = week.items.filter(item => !item.term || unlocked.has(item.term))
    const label = week.label.split(' + ').filter(part => {
      const match = /^Học phần (\d+)/.exec(part)
      return !match || unlocked.has(Number(match[1]) as TermNo)
    }).join(' + ')
    return { ...week, label, items }
  }).filter(week => week.items.length > 0)
}

export function buildMessage(schoolName: string, reg: Registration, service: ServiceKey, row: WeekRow): string {
  const prog = reg[service]?.program
  const movedFrom = [...new Set(row.items.map(i => i.originalWeekStart).filter((d): d is string => !!d && d !== row.weekStart))]
  const lines = row.items.map(i => `- Lớp ${i.grade}: ${i.code ? i.code + ' - ' : ''}Bài ${i.lessonNo}: ${i.title}`)
  return [
    `THÔNG BÁO BÀI HỌC ${service === 'stem' ? 'STEM' : 'CÔNG DÂN SỐ'}`,
    `Trường: ${schoolName}`,
    prog ? `Chương trình: ${PROGRAM_LABEL[prog]}` : '',
    `${row.label} (Thứ 2 ${fmtDM(row.weekStart)} - Thứ 6 ${fmtDMY(row.weekEnd)})`,
    ...(movedFrom.length ? [`Lịch đã điều chỉnh từ tuần ${movedFrom.map(fmtDMY).join(', ')} do trường nghỉ.`] : []),
    '', 'Các lớp học bài như sau:', ...lines,
  ].filter((l, i) => l !== '' || i > 3).join('\n')
}
