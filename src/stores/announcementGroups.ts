import { digitalLessonsOf, isStemEventLesson, lessonsOfCourse, stemCourses } from '../data/catalog'
import type { DigitalPlanItem, Registration, ServiceKey, StemPlanItem } from '../types'
import type { WeekRow } from './schedule'
import { weeksForTerm } from '../utils/dates'

interface MatchableReportRow {
  reg: Registration
  service: ServiceKey
  week: WeekRow
  school: { name: string }
}

export interface AnnouncementMatchGroup<T> {
  key: string
  rows: T[]
}

const lessonSignature = (lesson: { id: string; order: number; title: string; note?: string; driveImageUrl?: string; driveImageUrlAig?: string; driveImageUrlEtech?: string }) => ({
  id: lesson.id,
  order: lesson.order,
  title: lesson.title,
  note: lesson.note?.trim() ?? '',
  driveImageUrl: lesson.driveImageUrl?.trim() ?? '',
  driveImageUrlAig: lesson.driveImageUrlAig?.trim() ?? '',
  driveImageUrlEtech: lesson.driveImageUrlEtech?.trim() ?? '',
})

function completePlanSignature(registration: Registration, service: ServiceKey, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[]) {
  if (service === 'stem' && registration.stem) {
    const grades = [...registration.stem.grades].sort((a, b) => a - b)
    const plans = stemPlans.filter(plan => plan.registrationId === registration.id)
      .map(plan => {
        const course = stemCourses.find(item => item.id === plan.courseId)
        const canonical = lessonsOfCourse(plan.courseId).filter(lesson => !isStemEventLesson(lesson))
        const canonicalIds = canonical.map(lesson => lesson.id)
        const order = plan.lessonOrder?.length ? plan.lessonOrder : canonicalIds
        const excluded = new Set(plan.excludedLessonIds ?? [])
        const scheduledOrder = order.filter(id => !excluded.has(id))
        const byId = new Map(canonical.map(lesson => [lesson.id, lesson]))
        return {
          grade: plan.grade,
          term: plan.term,
          effectiveFromWeek: plan.effectiveFromWeek ?? 1,
          courseId: plan.courseId,
          subject: course?.subject ?? '',
          module: course?.module ?? null,
          part: course?.part ?? null,
          lessonOrder: order,
          excludedLessonIds: [...excluded].sort(),
          lessons: scheduledOrder.map(id => byId.get(id)).filter((lesson): lesson is (typeof canonical)[number] => !!lesson).map(lessonSignature),
        }
      })
      .sort((a, b) => a.term - b.term || a.grade - b.grade || a.effectiveFromWeek - b.effectiveFromWeek || a.courseId.localeCompare(b.courseId))
    return {
      service,
      academicYear: registration.academicYear,
      programs: [...new Set(registration.stem.programs?.length ? registration.stem.programs : [registration.stem.program])].sort(),
      brandIdentity: registration.stem.brandIdentity ?? 'AIG',
      grades,
      termWeeks: [1, 2, 3, 4].map(term => weeksForTerm(term as 1 | 2 | 3 | 4, registration.stem?.termWeeks)),
      plans,
    }
  }

  if (service === 'digital' && registration.digital) {
    const grades = [...registration.digital.grades].sort((a, b) => a - b)
    const plans = digitalPlans.filter(plan => plan.registrationId === registration.id)
      .map(plan => ({
        grade: plan.grade,
        lessons: digitalLessonsOf(registration.digital!.program, plan.grade).map(lessonSignature),
      }))
      .sort((a, b) => a.grade - b.grade)
    return { service, academicYear: registration.academicYear, program: registration.digital.program, grades, plans }
  }
  return { service, academicYear: registration.academicYear, missingProgram: true }
}

export function groupExactAnnouncementRows<T extends MatchableReportRow>(
  rows: T[],
  stemPlans: StemPlanItem[],
  digitalPlans: DigitalPlanItem[],
): AnnouncementMatchGroup<T>[] {
  const groups = new Map<string, T[]>()
  const planSignatureCache = new Map<string, string>()
  for (const row of rows) {
    const planKey = `${row.reg.id}:${row.service}`
    let planSignature = planSignatureCache.get(planKey)
    if (!planSignature) {
      planSignature = JSON.stringify(completePlanSignature(row.reg, row.service, stemPlans, digitalPlans))
      planSignatureCache.set(planKey, planSignature)
    }
    const weekSignature = {
      weekStart: row.week.weekStart,
      weekEnd: row.week.weekEnd,
      label: row.week.label,
      movedReason: row.week.movedReason ?? '',
      items: row.week.items.map(item => ({
        grade: item.grade,
        code: item.code ?? '',
        title: item.title,
        lessonNo: item.lessonNo,
        termWeekNo: item.termWeekNo ?? null,
        term: item.term ?? null,
        originalWeekStart: item.originalWeekStart ?? '',
        note: item.note?.trim() ?? '',
        driveImageUrl: item.driveImageUrl?.trim() ?? '',
        lessonId: item.lessonId ?? '',
      })).sort((a, b) => a.grade - b.grade || a.title.localeCompare(b.title, 'vi')),
    }
    const key = JSON.stringify({ plan: planSignature, week: weekSignature })
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.entries()]
    .map(([key, groupedRows]) => ({ key, rows: groupedRows }))
    .sort((a, b) => b.rows.length - a.rows.length || a.rows[0].school.name.localeCompare(b.rows[0].school.name, 'vi'))
}
