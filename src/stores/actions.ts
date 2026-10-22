import { useAppStore } from './useAppStore'
import type { School, Registration, LessonStatus, Schedule, ServiceKey, SchoolClosure } from '../types'
import { weekStartOf, normTerms, todayISO } from '../utils/dates'
import { buildWeeks, reportableWeeks } from './schedule'
import { api, resultOf } from '../api/client'
import { apiMode } from '../api/data'
import { toast } from '../components/ui/toast'

const uid = () => crypto.randomUUID()
const upd = useAppStore.getState().update
const reportApiError = (e: unknown) => toast(e instanceof Error ? e.message : 'Thao tác thất bại.', 'error')
const syncMutation = async (fn: () => Promise<unknown>, message = 'Cập nhật thành công.', onSuccess?: (result: any) => void | Promise<void>) => {
  try { const result = await fn(); await onSuccess?.(result); toast(message) } catch (e) { reportApiError(e) }
}
const syncDigitalPlans = async (registrationId: string) => {
  const response = await api.get('/digital-plans', { params: { registrationId } })
  const updatedPlans = (resultOf<any[]>(response.data) ?? []).map(p => ({ id: String(p.id), registrationId: String(p.registrationId), grade: p.grade }))
  upd(db => {
    const removedIds = db.digitalPlans.filter(p => p.registrationId === registrationId && !updatedPlans.some(next => next.id === p.id)).map(p => p.id)
    return { digitalPlans: [...db.digitalPlans.filter(p => p.registrationId !== registrationId), ...updatedPlans], progress: db.progress.filter(p => !removedIds.some(id => p.key.startsWith(`${id}:`))) }
  })
}
const syncStemPlans = async (registrationId: string) => {
  const response = await api.get('/stem-plans', { params: { registrationId } })
  const updatedPlans = (resultOf<any[]>(response.data) ?? []).map(p => ({ id: String(p.id), registrationId: String(p.registrationId), grade: p.grade, term: p.term, courseId: p.courseId }))
  upd(db => {
    const removedIds = db.stemPlans.filter(p => p.registrationId === registrationId && !updatedPlans.some(next => next.id === p.id)).map(p => p.id)
    return { stemPlans: [...db.stemPlans.filter(p => p.registrationId !== registrationId), ...updatedPlans], progress: db.progress.filter(p => !removedIds.some(id => p.key.startsWith(`${id}:`))) }
  })
}
const removeSchoolFromStore = (id: string) => upd(db => {
  const regIds = db.registrations.filter(r => r.schoolId === id).map(r => r.id)
  const planIds = db.stemPlans.filter(p => regIds.includes(p.registrationId)).map(p => p.id)
    .concat(db.digitalPlans.filter(p => regIds.includes(p.registrationId)).map(p => p.id))
  return {
    schools: db.schools.filter(s => s.id !== id),
    schoolClosures: db.schoolClosures.filter(c => c.schoolId !== id),
    announcements: db.announcements.filter(a => !regIds.includes(a.registrationId)),
    registrations: db.registrations.filter(r => r.schoolId !== id),
    stemPlans: db.stemPlans.filter(p => !regIds.includes(p.registrationId)),
    digitalPlans: db.digitalPlans.filter(p => !regIds.includes(p.registrationId)),
    progress: db.progress.filter(p => !planIds.some(pid => p.key.startsWith(`${pid}:`))),
  }
})
const removeRegistrationFromStore = (id: string) => upd(db => {
  const planIds = db.stemPlans.filter(p => p.registrationId === id).map(p => p.id)
    .concat(db.digitalPlans.filter(p => p.registrationId === id).map(p => p.id))
  return {
    registrations: db.registrations.filter(r => r.id !== id),
    announcements: db.announcements.filter(a => a.registrationId !== id),
    stemPlans: db.stemPlans.filter(p => p.registrationId !== id),
    digitalPlans: db.digitalPlans.filter(p => p.registrationId !== id),
    progress: db.progress.filter(p => !planIds.some(pid => p.key.startsWith(`${pid}:`))),
  }
})
const syncLessonProgress = async (planType: 'STEM' | 'DIGITAL', planItemId: string, lessonId: string, status: LessonStatus) => {
  try {
    await api.put('/lesson-progress', { planType, planItemId, lessonId, status })
    const key = `${planItemId}:${lessonId}`
    upd(db => {
      const progress = db.progress.filter(item => item.key !== key)
      if (status === 'TODO') return { progress }
      return { progress: [...progress, { key, status, date: todayISO() }] }
    })
    toast('Đã cập nhật tiến độ bài học.')
  } catch (e) { reportApiError(e) }
}
const registrationPayload = (r: Registration) => ({
  schoolId: r.schoolId, academicYear: r.academicYear,
  stem: r.stem ? { program: r.stem.program, grades: r.stem.grades, term1Start: r.stem.termStarts?.[1], term2Start: r.stem.termStarts?.[2], term3Start: r.stem.termStarts?.[3], term4Start: r.stem.termStarts?.[4], studyDay: r.stem.studyDay } : null,
  digital: r.digital ? { program: r.digital.program, grades: r.digital.grades, startDate: r.digital.startDate, studyDay: r.digital.studyDay } : null,
})

export const schoolActions = {
  async add(d: Omit<School, 'id' | 'createdAt'>): Promise<string> {
    if (apiMode()) {
      try {
        const response = await api.post('/schools', d)
        const school = resultOf<Partial<School>>(response.data)
        const id = String(school.id)
        upd(db => ({ schools: [...db.schools, { ...d, ...school, id, createdAt: school.createdAt ?? todayISO() } as School] }))
        toast('Đã tạo trường học.')
        return id
      }
      catch (e) { reportApiError(e); return '' }
    }
    const id = uid()
    upd(db => ({ schools: [...db.schools, { ...d, id, createdAt: new Date().toISOString().slice(0, 10) }] }))
    toast('Đã tạo trường học.')
    return id
  },
  async edit(id: string, d: Partial<School>) {
    if (apiMode()) {
      const current = useAppStore.getState().schools.find(s => s.id === id)
      if (current) await syncMutation(() => api.put(`/schools/${id}`, { ...current, ...d }), 'Đã cập nhật trường học.', () => upd(db => ({ schools: db.schools.map(s => s.id === id ? { ...s, ...d } : s) })))
      return
    }
    upd(db => ({ schools: db.schools.map(s => (s.id === id ? { ...s, ...d } : s)) }))
    toast('Đã cập nhật trường học.')
  },
  async remove(id: string) {
    if (apiMode()) { await syncMutation(() => api.delete(`/schools/${id}`), 'Đã xóa trường học.', () => removeSchoolFromStore(id)); return }
    removeSchoolFromStore(id)
    toast('Đã xóa trường học.')
  },
}

export const registrationActions = {
  setSchedule(regId: string, s: Schedule) {
    if (apiMode()) {
      const current = useAppStore.getState().registrations.find(r => r.id === regId)
      if (current) {
        const next = { ...current, stem: current.stem && { ...current.stem, termStarts: normTerms(s.termStarts), studyDay: s.stemStudyDay ?? current.stem.studyDay }, digital: current.digital && { ...current.digital, startDate: s.startDate ? weekStartOf(s.startDate) : undefined, studyDay: s.digitalStudyDay ?? current.digital.studyDay } }
        void syncMutation(() => api.put(`/registrations/${regId}`, registrationPayload(next)), 'Đã cập nhật lịch học.', () => upd(db => ({ registrations: db.registrations.map(r => r.id === regId ? next : r) })))
      }
      return
    }
    upd(db => ({
      registrations: db.registrations.map(r => r.id !== regId ? r : {
        ...r,
        stem: r.stem && { ...r.stem, termStarts: normTerms(s.termStarts), studyDay: s.stemStudyDay ?? r.stem.studyDay },
        digital: r.digital && { ...r.digital, startDate: s.startDate ? weekStartOf(s.startDate) : undefined, studyDay: s.digitalStudyDay ?? r.digital.studyDay },
      }),
    }))
  },
  setGrades(regId: string, service: 'stem' | 'digital', grades: number[]) {
    if (apiMode()) {
      const current = useAppStore.getState().registrations.find(r => r.id === regId)
      if (current?.[service]) {
        const sorted = [...grades].sort((a, b) => a - b)
        const next = { ...current, [service]: { ...current[service]!, grades: sorted } } as Registration
        void syncMutation(() => api.put(`/registrations/${regId}`, registrationPayload(next)), 'Đã cập nhật khối lớp đăng ký.', async () => {
          upd(db => {
            const registrations = db.registrations.map(r => r.id === regId ? next : r)
            if (service === 'stem') {
              const removed = db.stemPlans.filter(p => p.registrationId === regId && !sorted.includes(p.grade))
              return { registrations, stemPlans: db.stemPlans.filter(p => !removed.includes(p)), progress: db.progress.filter(p => !removed.some(plan => p.key.startsWith(`${plan.id}:`))) }
            }
            return { registrations }
          })
          if (service === 'digital') await syncDigitalPlans(regId)
        })
      }
      return
    }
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
  async add(r: Omit<Registration, 'id'>): Promise<string> {
    if (apiMode()) {
      try {
        const response = await api.post('/registrations', registrationPayload({ ...r, id: '' }))
        const registration = resultOf<Partial<Registration>>(response.data)
        const id = String(registration.id)
        upd(db => ({ registrations: [...db.registrations, { ...r, id }] }))
        if (r.digital) await syncDigitalPlans(id)
        toast('Đã tạo đăng ký chương trình.')
        return id
      }
      catch (e) { reportApiError(e); return '' }
    }
    const id = uid()
    upd(db => ({
      registrations: [...db.registrations, { ...r, id }],
      digitalPlans: [...db.digitalPlans, ...(r.digital?.grades ?? []).map(g => ({ id: uid(), registrationId: id, grade: g }))],
    }))
    toast('Đã tạo đăng ký chương trình.')
    return id
  },
  async remove(id: string) {
    if (apiMode()) { await syncMutation(() => api.delete(`/registrations/${id}`), 'Đã xóa đăng ký chương trình.', () => removeRegistrationFromStore(id)); return }
    removeRegistrationFromStore(id)
    toast('Đã xóa đăng ký chương trình.')
  },
}

export const stemPlanActions = {
  setCourse(registrationId: string, grade: number, term: 1 | 2 | 3 | 4, courseId: string | null) {
    if (apiMode()) { void syncMutation(() => api.put('/stem-plans', { registrationId, grade, term, courseId }), 'Đã cập nhật khóa học.', () => syncStemPlans(registrationId)); return }
    upd(db => {
      const old = db.stemPlans.find(p => p.registrationId === registrationId && p.grade === grade && p.term === term)
      const rest = db.stemPlans.filter(p => p !== old)
      const progress = old ? db.progress.filter(p => !p.key.startsWith(old.id + ':')) : db.progress
      if (!courseId) return { stemPlans: rest, progress }
      return { stemPlans: [...rest, { id: uid(), registrationId, grade, term, courseId }], progress }
    })
  },
  setStatus(planItemId: string, lessonId: string, status: LessonStatus) {
    if (apiMode()) { const plan = useAppStore.getState().stemPlans.find(p => p.id === planItemId); if (plan) void syncLessonProgress('STEM', planItemId, lessonId, status); return }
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
    if (apiMode()) {
      const current = useAppStore.getState().registrations.find(r => r.id === registrationId)
      if (!current?.digital) return
      const grades = new Set(current.digital.grades)
      if (on) grades.add(grade); else grades.delete(grade)
      const next = { ...current, digital: { ...current.digital, grades: [...grades].sort((a, b) => a - b) } }
      void syncMutation(() => api.put(`/registrations/${registrationId}`, registrationPayload(next)), 'Đã cập nhật khối lớp đăng ký.', async () => {
        upd(db => ({ registrations: db.registrations.map(r => r.id === registrationId ? next : r) }))
        await syncDigitalPlans(registrationId)
      })
      return
    }
    upd(db => {
      const old = db.digitalPlans.find(p => p.registrationId === registrationId && p.grade === grade)
      if (on && !old) return { digitalPlans: [...db.digitalPlans, { id: uid(), registrationId, grade }] }
      if (!on && old) return { digitalPlans: db.digitalPlans.filter(p => p !== old), progress: db.progress.filter(p => !p.key.startsWith(old.id + ':')) }
      return {}
    })
  },
  setStatus: (planItemId: string, lessonId: string, status: LessonStatus) => {
    if (apiMode()) { void syncLessonProgress('DIGITAL', planItemId, lessonId, status); return }
    stemPlanActions.setStatus(planItemId, lessonId, status)
  },
}

export const announcementActions = {
  mark(registrationId: string, service: ServiceKey, weekStart: string, message: string) {
    const db = useAppStore.getState()
    const reg = db.registrations.find(r => r.id === registrationId)
    if (!reg) { toast('Không tìm thấy đăng ký của trường.', 'error'); return }
    const weeks = reportableWeeks(reg, service, db.stemPlans, db.digitalPlans, db.announcements, db.schoolClosures, db.holidays)
    const row = weeks.find(item => item.weekStart === weekStart)
    const targets = (row?.items ?? []).filter(item => item.planItemId && item.lessonId)
      .map(item => ({ planType: service.toUpperCase(), planItemId: item.planItemId!, lessonId: item.lessonId! }))
    if (apiMode()) {
      void (async () => {
        try {
          await api.post('/announcements', { schoolId: reg.schoolId, registrationId, service, weekStart, message })
          await Promise.all(targets.map(target => api.put('/lesson-progress', { ...target, status: 'DONE' })))
          const key = `${registrationId}:${service}:${weekStart}`
          const announcedAt = new Date().toISOString()
          upd(current => {
            const progressByKey = new Map(current.progress.map(item => [item.key, item]))
            targets.forEach(target => {
              const progressKey = `${target.planItemId}:${target.lessonId}`
              progressByKey.set(progressKey, { key: progressKey, status: 'DONE', date: todayISO() })
            })
            return {
              announcements: [...current.announcements.filter(a => a.key !== key), { key, registrationId, service, weekStart, message, announcedAt }],
              progress: [...progressByKey.values()],
            }
          })
          toast(`Đã báo bài và cập nhật ${targets.length} bài sang hoàn thành.`)
        } catch (e) { reportApiError(e) }
      })()
      return
    }
    const key = `${registrationId}:${service}:${weekStart}`
    upd(current => {
      const progressByKey = new Map(current.progress.map(item => [item.key, item]))
      targets.forEach(target => progressByKey.set(`${target.planItemId}:${target.lessonId}`, { key: `${target.planItemId}:${target.lessonId}`, status: 'DONE', date: todayISO() }))
      return {
        announcements: [...current.announcements.filter(a => a.key !== key), { key, registrationId, service, weekStart, message, announcedAt: new Date().toISOString() }],
        progress: [...progressByKey.values()],
      }
    })
    toast(`Đã báo bài và cập nhật ${targets.length} bài sang hoàn thành.`)
  },
  unmark(key: string) {
    const [registrationId, service, weekStart] = key.split(':')
    const db = useAppStore.getState()
    const reg = db.registrations.find(item => item.id === registrationId)
    const row = reg && (service === 'stem' || service === 'digital')
      ? buildWeeks(reg, service, db.stemPlans, db.digitalPlans, db.schoolClosures, db.holidays).find(item => item.weekStart === weekStart)
      : undefined
    const targets = (row?.items ?? []).filter(item => item.planItemId && item.lessonId)
      .map(item => ({ planType: service.toUpperCase(), planItemId: item.planItemId!, lessonId: item.lessonId! }))
    if (apiMode()) {
      void (async () => {
        try {
          await api.delete(`/announcements/${encodeURIComponent(key)}`)
          await Promise.all(targets.map(target => api.put('/lesson-progress', { ...target, status: 'TODO' })))
          const targetKeys = new Set(targets.map(target => `${target.planItemId}:${target.lessonId}`))
          upd(current => ({ announcements: current.announcements.filter(a => a.key !== key), progress: current.progress.filter(item => !targetKeys.has(item.key)) }))
          toast('Đã bỏ đánh dấu báo bài và cập nhật lại tiến độ bài học.')
        } catch (e) { reportApiError(e) }
      })()
      return
    }
    const targetKeys = new Set(targets.map(target => `${target.planItemId}:${target.lessonId}`))
    upd(current => ({ announcements: current.announcements.filter(a => a.key !== key), progress: current.progress.filter(item => !targetKeys.has(item.key)) }))
    toast('Đã bỏ đánh dấu báo bài và cập nhật lại tiến độ bài học.')
  },
}

export const schoolClosureActions = {
  add(schoolId: string, weekStart: string, reason: string) {
    if (apiMode()) {
      void syncMutation(() => api.post('/school-closures', { schoolId, weekStart, reason: reason.trim() }), 'Đã thêm tuần nghỉ của trường.', async response => {
        const value = resultOf<Partial<SchoolClosure>>(response.data)
        if (value.id) {
          upd(db => ({ schoolClosures: [...db.schoolClosures.filter(c => !(c.schoolId === schoolId && c.weekStart === weekStart)), { ...value, id: String(value.id), schoolId, weekStart, reason: reason.trim() } as SchoolClosure] }))
          return
        }
        const list = await api.get('/school-closures')
        upd(db => ({ schoolClosures: resultOf<any[]>(list.data).map(c => ({ id: String(c.id), schoolId: String(c.schoolId), weekStart: c.weekStart, reason: c.reason })) }))
      })
      return ''
    }
    const id = uid()
    upd(db => ({
      schoolClosures: [
        ...(db.schoolClosures ?? []).filter(c => !(c.schoolId === schoolId && c.weekStart === weekStart)),
        { id, schoolId, weekStart, reason: reason.trim() },
      ],
    }))
    toast('Đã thêm tuần nghỉ của trường.')
    return id
  },
  remove(id: string) { if (apiMode()) { void syncMutation(() => api.delete(`/school-closures/${id}`), 'Đã xóa tuần nghỉ của trường.', () => upd(db => ({ schoolClosures: db.schoolClosures.filter(c => c.id !== id) }))); return } upd(db => ({ schoolClosures: (db.schoolClosures ?? []).filter(c => c.id !== id) })); toast('Đã xóa tuần nghỉ của trường.') },
}

export const regionActions = {
  add(name: string): string {
    if (apiMode()) {
      void syncMutation(() => api.post('/regions', { name: name.trim() }), 'Đã tạo khu vực.', async response => {
        const value = resultOf<{ id?: string | number; name?: string }>(response.data)
        if (value.id != null) { upd(db => ({ regions: [...db.regions, { id: String(value.id), name: value.name ?? name.trim() }] })); return }
        const list = await api.get('/regions')
        upd(db => ({ regions: resultOf<any[]>(list.data).map(region => ({ id: String(region.id), name: region.name })) }))
      })
      return ''
    }
    const id = uid()
    upd(db => ({ regions: [...(db.regions ?? []), { id, name: name.trim() }] }))
    toast('Đã tạo khu vực.')
    return id
  },
  rename(id: string, name: string) {
    if (apiMode()) { void syncMutation(() => api.put(`/regions/${id}`, { name: name.trim() }), 'Đã cập nhật khu vực.', () => upd(db => ({ regions: db.regions.map(r => r.id === id ? { ...r, name: name.trim() } : r) }))); return }
    upd(db => ({ regions: (db.regions ?? []).map(r => r.id === id ? { ...r, name: name.trim() } : r) }))
    toast('Đã cập nhật khu vực.')
  },
  remove(id: string) {
    if (apiMode()) { void syncMutation(() => api.delete(`/regions/${id}`), 'Đã xóa khu vực.', () => upd(db => db.schools.some(s => s.regionId === id) ? {} : { regions: db.regions.filter(r => r.id !== id) })); return }
    if (id === 'region-unassigned') return
    upd(db => db.schools.some(s => s.regionId === id) ? {} : { regions: (db.regions ?? []).filter(r => r.id !== id) })
    toast('Đã xóa khu vực.')
  },
}
