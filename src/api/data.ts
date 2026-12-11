import { api, resultOf } from './client'
import { useAppStore, type DB } from '../stores/useAppStore'
import type { Announcement, DigitalPlanItem, Holiday, LessonProgress, Registration, Region, School, SchoolClosure, StemPlanItem, StemEventTemplate, RegistrationStemEvent } from '../types'
import { digitalLessons, lessons as stemLessons, stemCourses, stemEventAssignments, stemEventTemplates } from '../data/catalog'
import { normalizeTermWeeks } from '../utils/dates'

type Row = Record<string, any>

export async function fetchAppData(): Promise<DB> {
  const [schoolRes, regionRes, registrationRes, announcementRes, closureRes, holidayRes, stemCatalogRes, eventTemplateRes, eventAssignmentsRes, digitalCatalogRes, stemPlansRes, digitalPlansRes, progressRes] = await Promise.all([
    api.get('/schools'), api.get('/regions'), api.get('/registrations'), api.get('/announcements'), api.get('/school-closures'), api.get('/holidays'),
    api.get('/curriculum/stem'), api.get('/curriculum/stem/event-catalog'), api.get('/stem-event-assignments'), api.get('/curriculum/digital'), api.get('/stem-plans'), api.get('/digital-plans'), api.get('/lesson-progress'),
  ])
  const remoteStem = resultOf<Row[]>(stemCatalogRes.data) ?? []
  stemCourses.splice(0, stemCourses.length, ...remoteStem.map(x => ({ id: x.id, code: x.code, program: x.program, subject: x.subject, grade: x.grade ?? undefined, module: x.module ?? undefined, part: x.part ?? undefined })))
  stemLessons.splice(0, stemLessons.length, ...remoteStem.flatMap(x => (x.lessons ?? []).map((l:Row) => ({ id: l.id, courseId: x.id, order: l.order, title: l.title, note: l.note ?? undefined, driveImageUrl: l.driveImageUrl ?? undefined, driveImageUrlAig: l.driveImageUrlAig ?? undefined, driveImageUrlEtech: l.driveImageUrlEtech ?? undefined }))))
  const eventTemplates: StemEventTemplate[] = (resultOf<Row[]>(eventTemplateRes.data) ?? []).map(event => ({ id: String(event.id), name: event.name, announcementIntro: event.announcementIntro ?? undefined, announcementGreeting: event.announcementGreeting ?? undefined, gradeLessons: (event.gradeLessons ?? []).map((lesson: Row) => ({ id: String(lesson.id), eventId: String(lesson.eventId), grade: Number(lesson.grade), title: lesson.title, note: lesson.note ?? undefined, driveImageUrl: lesson.driveImageUrl ?? undefined })) }))
  stemEventTemplates.splice(0, stemEventTemplates.length, ...eventTemplates)
  const eventAssignments: RegistrationStemEvent[] = (resultOf<Row[]>(eventAssignmentsRes.data) ?? []).map(event => ({ id: String(event.id), registrationId: String(event.registrationId), eventId: String(event.eventId), eventName: event.eventName, term: Number(event.term) as RegistrationStemEvent['term'], eventDate: String(event.eventDate) }))
  stemEventAssignments.splice(0, stemEventAssignments.length, ...eventAssignments)
  digitalLessons.splice(0, digitalLessons.length, ...(resultOf<Row[]>(digitalCatalogRes.data) ?? []).map(x => ({ id: x.id, program: x.program, grade: x.grade, order: x.order, title: x.title, note: x.note ?? undefined, driveImageUrl: x.driveImageUrl ?? undefined })))
  const schools: School[] = (resultOf<Row[]>(schoolRes.data) ?? []).map(x => ({
    id: String(x.id), name: x.name, code: x.code, address: x.address ?? '', contactName: x.contactName ?? '', phone: x.phone ?? '',
    level: x.level, regionId: String(x.regionId), createdAt: x.createdAt,
    zaloGroupStem: x.zaloGroupStem ?? '', zaloGroupDigital: x.zaloGroupDigital ?? '',
  }))
  const regions: Region[] = (resultOf<Row[]>(regionRes.data) ?? []).map(x => ({ id: String(x.id), name: x.name }))
  const registrations: Registration[] = (resultOf<Row[]>(registrationRes.data) ?? []).map(x => ({
    id: String(x.id), schoolId: String(x.schoolId), academicYear: x.academicYear,
    stem: x.stem ? { program: x.stem.program, brandIdentity: x.stem.brandIdentity ?? (x.stem.program === 'ETECH' ? 'AIG' : undefined), grades: x.stem.grades ?? [], studyDay: x.stem.studyDay, termStarts: x.stem.termStarts ?? {}, termWeeks: normalizeTermWeeks(x.stem.termWeeks) } : undefined,
    digital: x.digital ? { program: x.digital.program, grades: x.digital.grades ?? [], studyDay: x.digital.studyDay, startDate: x.digital.startDate } : undefined,
  }))
  const stemPlans: StemPlanItem[] = (resultOf<Row[]>(stemPlansRes.data) ?? []).map(p => ({ id: String(p.id), registrationId: String(p.registrationId), grade: p.grade, term: p.term, courseId: p.courseId, effectiveFromWeek: Number(p.effectiveFromWeek ?? 1), changeNote: p.changeNote ?? undefined, isVersion: !!p.version, lessonOrder: Array.isArray(p.lessonOrder) ? p.lessonOrder.map(String) : [], excludedLessonIds: Array.isArray(p.excludedLessonIds) ? p.excludedLessonIds.map(String) : [] }))
  const digitalPlans: DigitalPlanItem[] = (resultOf<Row[]>(digitalPlansRes.data) ?? []).map(p => ({ id: String(p.id), registrationId: String(p.registrationId), grade: p.grade }))
  const progress: LessonProgress[] = (resultOf<Row[]>(progressRes.data) ?? []).map(p => ({ key: p.key, status: p.status, date: p.date }))
  const announcements: Announcement[] = (resultOf<Row[]>(announcementRes.data) ?? []).map(x => ({
    key: x.key, registrationId: String(x.registrationId), service: x.service, weekStart: x.weekStart, message: x.message, announcedAt: x.announcedAt,
  }))
  const schoolClosures: SchoolClosure[] = (resultOf<Row[]>(closureRes.data) ?? []).map(x => ({ id: String(x.id), schoolId: String(x.schoolId), weekStart: x.weekStart, reason: x.reason }))
  const holidays: Holiday[] = (resultOf<Row[]>(holidayRes.data) ?? []).map(x => ({ id: String(x.id), name: x.name, startDate: x.startDate, endDate: x.endDate }))
  return { schools, regions, registrations, stemPlans, digitalPlans, progress, announcements, schoolClosures, holidays, stemEventAssignments }
}

export async function refreshAppData() {
  useAppStore.getState().replaceFromServer(await fetchAppData())
}

export async function refreshStemCatalog() {
  const response = await api.get('/curriculum/stem')
  const remote = resultOf<Row[]>(response.data) ?? []
  stemCourses.splice(0, stemCourses.length, ...remote.map(x => ({ id: x.id, code: x.code, program: x.program, subject: x.subject, grade: x.grade ?? undefined, module: x.module ?? undefined, part: x.part ?? undefined })))
  stemLessons.splice(0, stemLessons.length, ...remote.flatMap(x => (x.lessons ?? []).map((l: Row) => ({ id: l.id, courseId: x.id, order: l.order, title: l.title, note: l.note ?? undefined, driveImageUrl: l.driveImageUrl ?? undefined, driveImageUrlAig: l.driveImageUrlAig ?? undefined, driveImageUrlEtech: l.driveImageUrlEtech ?? undefined }))))
  return remote
}

export async function refreshStemEventCatalog() {
  const response = await api.get('/curriculum/stem/event-catalog')
  const remote = resultOf<Row[]>(response.data) ?? []
  stemEventTemplates.splice(0, stemEventTemplates.length, ...remote.map(event => ({ id: String(event.id), name: event.name, announcementIntro: event.announcementIntro ?? undefined, announcementGreeting: event.announcementGreeting ?? undefined, gradeLessons: (event.gradeLessons ?? []).map((lesson: Row) => ({ id: String(lesson.id), eventId: String(lesson.eventId), grade: Number(lesson.grade), title: lesson.title, note: lesson.note ?? undefined, driveImageUrl: lesson.driveImageUrl ?? undefined })) })))
  return stemEventTemplates
}

export async function refreshDigitalCatalog() {
  const response = await api.get('/curriculum/digital')
  const remote = resultOf<Row[]>(response.data) ?? []
  digitalLessons.splice(0, digitalLessons.length, ...remote.map(x => ({ id: x.id, program: x.program, grade: x.grade, order: x.order, title: x.title, note: x.note ?? undefined, driveImageUrl: x.driveImageUrl ?? undefined })))
  return remote
}

export const hasAccessToken = () => !!localStorage.getItem('stem-manager.access-token')
