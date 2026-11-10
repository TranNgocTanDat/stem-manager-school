import { digitalLessonsOf, stemEvents } from '../data/catalog'
import { scheduledStemLessonsForTerm } from './schedule'
import type { Registration, StemPlanItem, DigitalPlanItem, LessonProgress, StemEventLesson, TermNo } from '../types'
import { weeksForTerm } from '../utils/dates'

export interface Count { done: number; doing: number; total: number }
const empty = (): Count => ({ done: 0, doing: 0, total: 0 })

export function assignedLessonsForTerm(plans: StemPlanItem[], term: TermNo, termLength = 9, events: StemEventLesson[] = stemEvents) {
  const byGrade = new Map<number, StemPlanItem[]>()
  plans.filter(plan => plan.term === term).forEach(plan => byGrade.set(plan.grade, [...(byGrade.get(plan.grade) ?? []), plan]))
  return [...byGrade.entries()].flatMap(([grade, gradePlans]) => {
    const assignments = gradePlans.sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion))
    return assignments.map((plan, index) => {
      const startWeek = plan.effectiveFromWeek ?? 1
      const nextStart = assignments[index + 1]?.effectiveFromWeek ?? termLength + 1
      const endWeek = Math.min(termLength, nextStart - 1)
      const regularEnd = Math.min(8, termLength, nextStart - 1)
      const assignedCount = Math.max(0, regularEnd - startWeek + 1)
      const lessons = scheduledStemLessonsForTerm(plan, termLength).slice(0, assignedCount)
      const event = events.find(item => item.grade === grade)
      if (termLength === 9 && endWeek === 9 && event) lessons.push({ ...event, courseId: '', order: 9 })
      return { plan, lessons, startWeek, endWeek }
    })
  })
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
      for (const assignment of assignedLessonsForTerm(stemPlans.filter(p => p.registrationId === reg.id), term, weeksForTerm(term, reg.stem?.termWeeks), stemEvents))
        add(stem, assignment.plan.id, assignment.lessons.map(lesson => lesson.id))
  }
  if (reg.digital) for (const p of digitalPlans.filter(p => p.registrationId === reg.id))
    add(digital, p.id, digitalLessonsOf(reg.digital.program, p.grade).map(l => l.id))
  return { stem, digital }
}
export const sum = (a: Count, b: Count): Count => ({ done: a.done + b.done, doing: a.doing + b.doing, total: a.total + b.total })
