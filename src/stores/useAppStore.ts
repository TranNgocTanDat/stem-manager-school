import { create } from 'zustand'
import { storage, DATA_VERSION } from '../storage'
import { stemCourses } from '../data/catalog'
import { seedSchools, seedRegistrations, seedRegions, seedStemPlans, seedDigitalPlans, seedAnnouncements } from '../data/seed'
import type { School, Registration, StemPlanItem, DigitalPlanItem, LessonProgress, Announcement, SchoolClosure, Region } from '../types'

export interface DB { schools: School[]; registrations: Registration[]; stemPlans: StemPlanItem[]; digitalPlans: DigitalPlanItem[]; progress: LessonProgress[]; announcements: Announcement[]; schoolClosures: SchoolClosure[]; regions: Region[] }

const seed = (): DB => migrate({ schools: seedSchools, registrations: seedRegistrations, stemPlans: seedStemPlans, digitalPlans: seedDigitalPlans, progress: [], announcements: seedAnnouncements, schoolClosures: [], regions: seedRegions })

// Bổ sung trường mới cho dữ liệu cũ: cấp học, khối lớp của đăng ký, kế hoạch Công dân số theo khối
export function migrate(db: DB): DB {
  let regions = db.regions ?? []
  const regionIds = new Set(regions.map(r => r.id))
  const needsUnassigned = db.schools.some(s => !s.regionId || !regionIds.has(s.regionId))
  if (needsUnassigned && !regionIds.has('region-unassigned')) {
    regions = [...regions, { id: 'region-unassigned', name: 'Chưa phân khu' }]
    regionIds.add('region-unassigned')
  }
  const schools = db.schools.map(s => ({ ...s, regionId: s.regionId && regionIds.has(s.regionId) ? s.regionId : 'region-unassigned' }))
  const gradesFrom = (plans: { registrationId: string; grade: number }[], id: string) =>
    [...new Set(plans.filter(p => p.registrationId === id).map(p => p.grade))].sort((a, b) => a - b)
  const registrations = db.registrations.map(r => ({
    ...r,
    stem: r.stem && { ...r.stem, grades: r.stem.grades ?? gradesFrom(db.stemPlans, r.id) },
    digital: r.digital && { ...r.digital, grades: r.digital.grades ?? gradesFrom(db.digitalPlans, r.id) },
  }))
  const digitalPlans = [...db.digitalPlans]
  for (const r of registrations)
    for (const g of r.digital?.grades ?? [])
      if (!digitalPlans.some(p => p.registrationId === r.id && p.grade === g)) digitalPlans.push({ id: `dp-${r.id}-${g}`, registrationId: r.id, grade: g })
  const valid = new Set(stemCourses.map(c => c.id))
  return { ...db, announcements: db.announcements ?? [], schoolClosures: db.schoolClosures ?? [], regions, stemPlans: db.stemPlans.filter(p => valid.has(p.courseId)), schools: schools.map(s => ({ ...s, level: s.level ?? 'PRIMARY' })), registrations, digitalPlans }
}

const load = (): DB => {
  const version = storage.get<number>('version', 0)
  if (version === 2) {
    const saved = storage.get<DB | null>('db', null)
    if (saved) {
      const current = migrate(saved)
      const addedSchools = seedSchools.filter(s => s.name === 'TH Bình Hòa' && !current.schools.some(existing => existing.name === s.name))
      const addedSchoolIds = new Set(addedSchools.map(s => s.id))
      const addedRegistrations = seedRegistrations.filter(r => addedSchoolIds.has(r.schoolId) && !current.registrations.some(existing => existing.id === r.id))
      const addedRegistrationIds = new Set(addedRegistrations.map(r => r.id))
      const next = migrate({
        ...current,
        schools: [...current.schools, ...addedSchools],
        registrations: [...current.registrations, ...addedRegistrations],
        stemPlans: [...current.stemPlans, ...seedStemPlans.filter(p => addedRegistrationIds.has(p.registrationId))],
        digitalPlans: [...current.digitalPlans, ...seedDigitalPlans.filter(p => addedRegistrationIds.has(p.registrationId))],
        announcements: [...current.announcements, ...seedAnnouncements.filter(a => addedRegistrationIds.has(a.registrationId))],
        regions: [...current.regions, ...seedRegions.filter(r => !current.regions.some(existing => existing.id === r.id))],
      })
      storage.set('db', next)
      storage.set('version', DATA_VERSION)
      return next
    }
  }
  if (version !== DATA_VERSION) { const db = seed(); storage.set('db', db); storage.set('version', DATA_VERSION); return db }
  return migrate(storage.get<DB>('db', seed()))
}
const pick = (s: DB): DB => ({ schools: s.schools, registrations: s.registrations, stemPlans: s.stemPlans, digitalPlans: s.digitalPlans, progress: s.progress, announcements: s.announcements ?? [], schoolClosures: s.schoolClosures ?? [], regions: s.regions ?? [] })

interface Store extends DB { update: (fn: (db: DB) => Partial<DB>) => void; reset: () => void }

export const useAppStore = create<Store>(set => ({
  ...load(),
  update: fn => set(s => {
    const next = { ...pick(s), ...fn(pick(s)) }
    storage.set('db', next)
    return next
  }),
  reset: () => { storage.clearAll(); set(load()) },
}))
