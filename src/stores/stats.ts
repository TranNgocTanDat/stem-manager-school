import { digitalLessonsOf } from '../data/catalog'
import { scheduledStemLessonsForTerm } from './schedule'
import type { Registration, StemPlanItem, DigitalPlanItem, LessonProgress, TermNo } from '../types'
import { weeksForTerm } from '../utils/dates'

export interface Count { done: number; doing: number; total: number }
const empty = (): Count => ({ done: 0, doing: 0, total: 0 })

export function assignedLessonsForTerm(plans: StemPlanItem[], term: TermNo, termLength = 9) {
  const assignments = plans.filter(plan => plan.term === term)
    .sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion))
  return assignments.map((plan, index) => {
    const startWeek = plan.effectiveFromWeek ?? 1
    const nextStart = assignments[index + 1]?.effectiveFromWeek ?? termLength + 1
    const assignedCount = Math.max(0, Math.min(termLength, nextStart - 1) - startWeek + 1)
    return { plan, lessons: scheduledStemLessonsForTerm(plan, termLength).slice(0, assignedCount), startWeek, endWeek: Math.min(termLength, nextStart - 1) }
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
    const registrationPlans = stemPlans.filter(p => p.registrationId === reg.id)
    for (const term of [1, 2, 3, 4] as TermNo[])
      for (const assignment of assignedLessonsForTerm(registrationPlans, term, weeksForTerm(term, reg.stem?.termWeeks)))
        add(stem, assignment.plan.id, assignment.lessons.map(lesson => lesson.id))
  }
  if (reg.digital) for (const p of digitalPlans.filter(p => p.registrationId === reg.id))
    add(digital, p.id, digitalLessonsOf(reg.digital.program, p.grade).map(l => l.id))
  return { stem, digital }
}
export const sum = (a: Count, b: Count): Count => ({ done: a.done + b.done, doing: a.doing + b.doing, total: a.total + b.total })
