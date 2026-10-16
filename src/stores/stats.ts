import { lessonsOfCourse, digitalLessonsOf } from '../data/catalog'
import type { Registration, StemPlanItem, DigitalPlanItem, LessonProgress } from '../types'

export interface Count { done: number; doing: number; total: number }
const empty = (): Count => ({ done: 0, doing: 0, total: 0 })

export function registrationStats(reg: Registration, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[], progress: LessonProgress[]) {
  const st = new Map(progress.map(p => [p.key, p.status]))
  const stem = empty(), digital = empty()
  const add = (c: Count, planId: string, lessonIds: string[]) => {
    for (const lid of lessonIds) {
      c.total++
      const s = st.get(`${planId}:${lid}`)
      if (s === 'DONE') c.done++
      else if (s === 'DOING') c.doing++
    }
  }
  if (reg.stem) for (const p of stemPlans.filter(p => p.registrationId === reg.id)) add(stem, p.id, lessonsOfCourse(p.courseId).map(l => l.id))
  if (reg.digital) for (const p of digitalPlans.filter(p => p.registrationId === reg.id)) add(digital, p.id, digitalLessonsOf(reg.digital.program, p.grade).map(l => l.id))
  return { stem, digital }
}
export const sum = (a: Count, b: Count): Count => ({ done: a.done + b.done, doing: a.doing + b.doing, total: a.total + b.total })
