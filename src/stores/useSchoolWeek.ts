import { useMemo } from 'react'
import { stemCourses, SUBJECTS } from '../data/catalog'
import type { StemSubject } from '../types'
import { mondayOf } from '../utils/dates'
import { buildWeeks } from './schedule'
import { useAppStore } from './useAppStore'

export type SchoolWeekModule = { subject?: StemSubject; title?: string; term?: number; event?: boolean; module?: number; part?: number }

export function useSchoolWeek(schoolId: string, year: string, date: string) {
  const { registrations, stemPlans, digitalPlans, schoolClosures, holidays } = useAppStore()
  return useMemo(() => {
    const registration = registrations.find(r => r.schoolId === schoolId && r.academicYear === year)
    const weekStart = mondayOf(date)
    const modules = new Map<number, SchoolWeekModule>()
    if (!registration?.stem) return { registration, weekStart, modules }
    const week = buildWeeks(registration, 'stem', stemPlans, digitalPlans, schoolClosures, holidays)
      .find(w => w.weekStart === weekStart)
    for (const item of week?.items ?? []) {
      const plan = stemPlans.find(p => p.id === item.planItemId)
      const course = plan ? stemCourses.find(c => c.id === plan.courseId) : undefined
      modules.set(item.grade, { subject: course?.subject, module: course?.module, part: course?.part, title: item.title, term: item.term, event: item.isEvent })
    }
    return { registration, weekStart, modules }
  }, [schoolId, year, date, registrations, stemPlans, digitalPlans, schoolClosures, holidays])
}

export function schoolWeekModuleLabel(module?: SchoolWeekModule) {
  if (module?.event) return 'Event'
  if (module?.subject === 'RIO' && module.module === 1 && module.part === 1) return 'Rio M1.1'
  return SUBJECTS.find(s => s.key === module?.subject)?.label ?? 'Chưa có học phần trong tuần'
}
