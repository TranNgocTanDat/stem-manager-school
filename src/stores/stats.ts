import { digitalLessonsOf } from '../data/catalog'
import { buildWeeks, scheduledStemLessonsForTerm } from './schedule'
import type { Registration, StemPlanItem, DigitalPlanItem, LessonProgress, TermNo } from '../types'
import { weeksForTerm } from '../utils/dates'

export interface Count { done: number; doing: number; total: number }
const empty = (): Count => ({ done: 0, doing: 0, total: 0 })

export interface AssignedStemLesson { id: string; title: string; order: number; isEvent?: boolean; termWeekNo?: number; eventId?: string }
export function assignedLessonsForTerm(reg: Registration, plans: StemPlanItem[], term: TermNo) {
  const termLength = weeksForTerm(term, reg.stem?.termWeeks)
  const byGrade = new Map<number, StemPlanItem[]>()
  plans.filter(plan => plan.term === term).forEach(plan => byGrade.set(plan.grade, [...(byGrade.get(plan.grade) ?? []), plan]))
  const assignments = [...byGrade.entries()].flatMap(([grade, gradePlans]) => {
    const assignments = gradePlans.sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion))
    return assignments.map((plan, index) => {
      const startWeek = plan.effectiveFromWeek ?? 1
      const nextStart = assignments[index + 1]?.effectiveFromWeek ?? termLength + 1
      const endWeek = Math.min(termLength, nextStart - 1)
      const regularEnd = Math.min(8, termLength, nextStart - 1)
      const assignedCount = Math.max(0, regularEnd - startWeek + 1)
      const lessons: AssignedStemLesson[] = scheduledStemLessonsForTerm(plan, termLength).slice(0, assignedCount)
        .map(lesson => ({ id: lesson.id, title: lesson.title, order: lesson.order }))
      return { plan, lessons, startWeek, endWeek }
    })
  })
  const byPlanId = new Map(assignments.map(item => [item.plan.id, item]))
  const rows = buildWeeks(reg, 'stem', plans, [], [], [])
  for (const item of rows.flatMap(row => row.items).filter(item => item.term === term && item.isEvent && item.planItemId && item.lessonId)) {
    const assignment = byPlanId.get(item.planItemId!)
    if (assignment) assignment.lessons.push({ id: item.lessonId!, title: item.title, order: item.lessonNo, isEvent: true, termWeekNo: item.termWeekNo, eventId: item.eventId })
  }
  return assignments
}

export function registrationStats(reg: Registration, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[], progress: LessonProgress[]) {
  const st = new Map(progress.map(p => [p.key, p.status]))
  const stem = empty(), digital = empty()
  const add = (c: Count, planId: string, lessonIds: string[]) => {
    for (const lid of lessonIds) {
      c.total++
      const status = st.get(planId + ':' + lid)
      if (status === 'DONE') c.done++
      else if (status === 'DOING') c.doing++
    }
  }
  if (reg.stem) {
    for (const term of [1, 2, 3, 4] as TermNo[])
      for (const assignment of assignedLessonsForTerm(reg, stemPlans.filter(p => p.registrationId === reg.id), term))
        add(stem, assignment.plan.id, assignment.lessons.map(lesson => lesson.id))
  }
  if (reg.digital) for (const p of digitalPlans.filter(p => p.registrationId === reg.id))
    add(digital, p.id, digitalLessonsOf(reg.digital.program, p.grade).map(l => l.id))
  return { stem, digital }
}
export const sum = (a: Count, b: Count): Count => ({ done: a.done + b.done, doing: a.doing + b.doing, total: a.total + b.total })
