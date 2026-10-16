import { useAppStore } from './useAppStore'
import type { School, Registration, LessonStatus, Schedule, ServiceKey } from '../types'
import { weekStartOf, normTerms } from '../utils/dates'

const uid = () => crypto.randomUUID()
const upd = useAppStore.getState().update

export const schoolActions = {
  add(d: Omit<School, 'id' | 'createdAt'>): string {
    const id = uid()
    upd(db => ({ schools: [...db.schools, { ...d, id, createdAt: new Date().toISOString().slice(0, 10) }] }))
    return id
  },
  edit(id: string, d: Partial<School>) { upd(db => ({ schools: db.schools.map(s => (s.id === id ? { ...s, ...d } : s)) })) },
  remove(id: string) {
    upd(db => {
      const regIds = db.registrations.filter(r => r.schoolId === id).map(r => r.id)
      const planIds = db.stemPlans.filter(p => regIds.includes(p.registrationId)).map(p => p.id)
        .concat(db.digitalPlans.filter(p => regIds.includes(p.registrationId)).map(p => p.id))
      return {
        schools: db.schools.filter(s => s.id !== id),
        schoolClosures: (db.schoolClosures ?? []).filter(c => c.schoolId !== id),
        announcements: db.announcements.filter(a => !regIds.includes(a.registrationId)),
        registrations: db.registrations.filter(r => r.schoolId !== id),
        stemPlans: db.stemPlans.filter(p => !regIds.includes(p.registrationId)),
        digitalPlans: db.digitalPlans.filter(p => !regIds.includes(p.registrationId)),
        progress: db.progress.filter(p => !planIds.some(pid => p.key.startsWith(pid + ':'))),
      }
    })
  },
}

export const registrationActions = {
  setSchedule(regId: string, s: Schedule) {
    upd(db => ({
      registrations: db.registrations.map(r => r.id !== regId ? r : {
        ...r,
        stem: r.stem && { ...r.stem, termStarts: normTerms(s.termStarts) },
        digital: r.digital && { ...r.digital, startDate: s.startDate ? weekStartOf(s.startDate) : undefined },
      }),
    }))
  },
  setGrades(regId: string, service: 'stem' | 'digital', grades: number[]) {
    upd(db => {
      const reg = db.registrations.find(r => r.id === regId)
      if (!reg || !reg[service]) return {}
      const sorted = [...grades].sort((a, b) => a - b)
      const registrations = db.registrations.map(r => (r.id === regId ? ({ ...r, [service]: { ...r[service]!, grades: sorted } } as Registration) : r))
      const plans = service === 'stem' ? db.stemPlans : db.digitalPlans
      const removed = plans.filter(p => p.registrationId === regId && !sorted.includes(p.grade))
      const progress = db.progress.filter(p => !removed.some(x => p.key.startsWith(x.id + ':')))
      if (service === 'stem') return { registrations, progress, stemPlans: db.stemPlans.filter(p => !removed.includes(p)) }
      const have = new Set(plans.filter(p => p.registrationId === regId).map(p => p.grade))
      const added = sorted.filter(g => !have.has(g)).map(g => ({ id: uid(), registrationId: regId, grade: g }))
      return { registrations, progress, digitalPlans: [...db.digitalPlans.filter(p => !removed.includes(p)), ...added] }
    })
  },
  add(r: Omit<Registration, 'id'>): string {
    const id = uid()
    upd(db => ({
      registrations: [...db.registrations, { ...r, id }],
      digitalPlans: [...db.digitalPlans, ...(r.digital?.grades ?? []).map(g => ({ id: uid(), registrationId: id, grade: g }))],
    }))
    return id
  },
  remove(id: string) {
    upd(db => {
      const planIds = db.stemPlans.filter(p => p.registrationId === id).map(p => p.id)
        .concat(db.digitalPlans.filter(p => p.registrationId === id).map(p => p.id))
      return {
        registrations: db.registrations.filter(r => r.id !== id),
        announcements: db.announcements.filter(a => a.registrationId !== id),
        stemPlans: db.stemPlans.filter(p => p.registrationId !== id),
        digitalPlans: db.digitalPlans.filter(p => p.registrationId !== id),
        progress: db.progress.filter(p => !planIds.some(pid => p.key.startsWith(pid + ':'))),
      }
    })
  },
}

export const stemPlanActions = {
  setCourse(registrationId: string, grade: number, term: 1 | 2 | 3 | 4, courseId: string | null) {
    upd(db => {
      const old = db.stemPlans.find(p => p.registrationId === registrationId && p.grade === grade && p.term === term)
      const rest = db.stemPlans.filter(p => p !== old)
      const progress = old ? db.progress.filter(p => !p.key.startsWith(old.id + ':')) : db.progress
      if (!courseId) return { stemPlans: rest, progress }
      return { stemPlans: [...rest, { id: uid(), registrationId, grade, term, courseId }], progress }
    })
  },
  setStatus(planItemId: string, lessonId: string, status: LessonStatus) {
    const key = `${planItemId}:${lessonId}`
    upd(db => {
      const rest = db.progress.filter(p => p.key !== key)
      if (status === 'TODO') return { progress: rest }
      return { progress: [...rest, { key, status, date: new Date().toISOString().slice(0, 10) }] }
    })
  },
}

export const digitalPlanActions = {
  toggleGrade(registrationId: string, grade: number, on: boolean) {
    upd(db => {
      const old = db.digitalPlans.find(p => p.registrationId === registrationId && p.grade === grade)
      if (on && !old) return { digitalPlans: [...db.digitalPlans, { id: uid(), registrationId, grade }] }
      if (!on && old) return { digitalPlans: db.digitalPlans.filter(p => p !== old), progress: db.progress.filter(p => !p.key.startsWith(old.id + ':')) }
      return {}
    })
  },
  setStatus: (planItemId: string, lessonId: string, status: LessonStatus) => stemPlanActions.setStatus(planItemId, lessonId, status),
}

export const announcementActions = {
  mark(registrationId: string, service: ServiceKey, weekStart: string, message: string) {
    const key = `${registrationId}:${service}:${weekStart}`
    upd(db => ({ announcements: [...db.announcements.filter(a => a.key !== key), { key, registrationId, service, weekStart, message, announcedAt: new Date().toISOString() }] }))
  },
  unmark(key: string) { upd(db => ({ announcements: db.announcements.filter(a => a.key !== key) })) },
}

export const schoolClosureActions = {
  add(schoolId: string, weekStart: string, reason: string) {
    const id = uid()
    upd(db => ({
      schoolClosures: [
        ...(db.schoolClosures ?? []).filter(c => !(c.schoolId === schoolId && c.weekStart === weekStart)),
        { id, schoolId, weekStart, reason: reason.trim() },
      ],
    }))
    return id
  },
  remove(id: string) { upd(db => ({ schoolClosures: (db.schoolClosures ?? []).filter(c => c.id !== id) })) },
}

export const regionActions = {
  add(name: string): string {
    const id = uid()
    upd(db => ({ regions: [...(db.regions ?? []), { id, name: name.trim() }] }))
    return id
  },
  rename(id: string, name: string) {
    upd(db => ({ regions: (db.regions ?? []).map(r => r.id === id ? { ...r, name: name.trim() } : r) }))
  },
  remove(id: string) {
    if (id === 'region-unassigned') return
    upd(db => db.schools.some(s => s.regionId === id) ? {} : { regions: (db.regions ?? []).filter(r => r.id !== id) })
  },
}
