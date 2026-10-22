import { useAppStore } from './useAppStore'
import type { School, Registration, LessonStatus, Schedule, ServiceKey } from '../types'
import { weekStartOf, normTerms, todayISO } from '../utils/dates'
import { buildWeeks, reportableWeeks } from './schedule'
import { api } from '../api/client'
import { apiMode, refreshAppData } from '../api/data'
import { toast } from '../components/ui/toast'

const uid = () => crypto.randomUUID()
const upd = useAppStore.getState().update
const reportApiError = (e: unknown) => toast(e instanceof Error ? e.message : 'Thao tác thất bại.', 'error')
const syncMutation = async (fn: () => Promise<unknown>, message = 'Cập nhật thành công.') => {
  try { await fn(); await refreshAppData(); toast(message) } catch (e) { reportApiError(e) }
}
const registrationPayload = (r: Registration) => ({
  schoolId: r.schoolId, academicYear: r.academicYear,
  stem: r.stem ? { program: r.stem.program, grades: r.stem.grades, term1Start: r.stem.termStarts?.[1], term2Start: r.stem.termStarts?.[2], term3Start: r.stem.termStarts?.[3], term4Start: r.stem.termStarts?.[4], studyDay: r.stem.studyDay } : null,
  digital: r.digital ? { program: r.digital.program, grades: r.digital.grades, startDate: r.digital.startDate, studyDay: r.digital.studyDay } : null,
})

export const schoolActions = {
  async add(d: Omit<School, 'id' | 'createdAt'>): Promise<string> {
    if (apiMode()) {
      try { const response = await api.post('/schools', d); const school = response.data?.result ?? response.data; await refreshAppData(); toast('Đã tạo trường học.'); return String(school.id) }
      catch (e) { reportApiError(e); return '' }
    }
    const id = uid()
    upd(db => ({ schools: [...db.schools, { ...d, id, createdAt: new Date().toISOString().slice(0, 10) }] }))
    toast('Đã tạo trường học.')
    return id
  },
  async edit(id: string, d: Partial<School>) {
    if (apiMode()) { const current = useAppStore.getState().schools.find(s => s.id === id); if (current) await syncMutation(() => api.put(`/schools/${id}`, { ...current, ...d }), 'Đã cập nhật trường học.'); return }
    upd(db => ({ schools: db.schools.map(s => (s.id === id ? { ...s, ...d } : s)) }))
    toast('Đã cập nhật trường học.')
  },
  async remove(id: string) {
    if (apiMode()) { await syncMutation(() => api.delete(`/schools/${id}`), 'Đã xóa trường học.'); return }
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
    toast('Đã xóa trường học.')
  },
}

export const registrationActions = {
  setSchedule(regId: string, s: Schedule) {
    if (apiMode()) {
      const current = useAppStore.getState().registrations.find(r => r.id === regId)
      if (current) {
        const next = { ...current, stem: current.stem && { ...current.stem, termStarts: normTerms(s.termStarts), studyDay: s.stemStudyDay ?? current.stem.studyDay }, digital: current.digital && { ...current.digital, startDate: s.startDate ? weekStartOf(s.startDate) : undefined, studyDay: s.digitalStudyDay ?? current.digital.studyDay } }
        void syncMutation(() => api.put(`/registrations/${regId}`, registrationPayload(next)), 'Đã cập nhật lịch học.')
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
        const next = { ...current, [service]: { ...current[service]!, grades: [...grades].sort((a,b)=>a-b) } } as Registration
        void syncMutation(() => api.put(`/registrations/${regId}`, registrationPayload(next)), 'Đã cập nhật khối lớp đăng ký.')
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
      try { const response = await api.post('/registrations', registrationPayload({ ...r, id: '' })); const registration = response.data?.result ?? response.data; await refreshAppData(); toast('Đã tạo đăng ký chương trình.'); return String(registration.id) }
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
    if (apiMode()) { await syncMutation(() => api.delete(`/registrations/${id}`), 'Đã xóa đăng ký chương trình.'); return }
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
    toast('Đã xóa đăng ký chương trình.')
  },
}

export const stemPlanActions = {
  setCourse(registrationId: string, grade: number, term: 1 | 2 | 3 | 4, courseId: string | null) {
    if (apiMode()) { void syncMutation(() => api.put('/stem-plans', { registrationId, grade, term, courseId })); return }
    upd(db => {
      const old = db.stemPlans.find(p => p.registrationId === registrationId && p.grade === grade && p.term === term)
      const rest = db.stemPlans.filter(p => p !== old)
      const progress = old ? db.progress.filter(p => !p.key.startsWith(old.id + ':')) : db.progress
      if (!courseId) return { stemPlans: rest, progress }
      return { stemPlans: [...rest, { id: uid(), registrationId, grade, term, courseId }], progress }
    })
  },
  setStatus(planItemId: string, lessonId: string, status: LessonStatus) {
    if (apiMode()) { const plan = useAppStore.getState().stemPlans.find(p => p.id === planItemId); if (plan) void syncMutation(() => api.put('/lesson-progress', { planType: 'STEM', planItemId, lessonId, status })); return }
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
      void syncMutation(() => api.put(`/registrations/${registrationId}`, registrationPayload(next)))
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
    if (apiMode()) { void syncMutation(() => api.put('/lesson-progress', { planType: 'DIGITAL', planItemId, lessonId, status })); return }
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
          await refreshAppData()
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
          await refreshAppData()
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
    if (apiMode()) { void syncMutation(() => api.post('/school-closures', { schoolId, weekStart, reason: reason.trim() }), 'Đã thêm tuần nghỉ của trường.'); return '' }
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
  remove(id: string) { if (apiMode()) { void syncMutation(() => api.delete(`/school-closures/${id}`), 'Đã xóa tuần nghỉ của trường.'); return } upd(db => ({ schoolClosures: (db.schoolClosures ?? []).filter(c => c.id !== id) })); toast('Đã xóa tuần nghỉ của trường.') },
}

export const regionActions = {
  add(name: string): string {
    if (apiMode()) { void syncMutation(() => api.post('/regions', { name: name.trim() }), 'Đã tạo khu vực.'); return '' }
    const id = uid()
    upd(db => ({ regions: [...(db.regions ?? []), { id, name: name.trim() }] }))
    toast('Đã tạo khu vực.')
    return id
  },
  rename(id: string, name: string) {
    if (apiMode()) { void syncMutation(() => api.put(`/regions/${id}`, { name: name.trim() }), 'Đã cập nhật khu vực.'); return }
    upd(db => ({ regions: (db.regions ?? []).map(r => r.id === id ? { ...r, name: name.trim() } : r) }))
    toast('Đã cập nhật khu vực.')
  },
  remove(id: string) {
    if (apiMode()) { void syncMutation(() => api.delete(`/regions/${id}`), 'Đã xóa khu vực.'); return }
    if (id === 'region-unassigned') return
    upd(db => db.schools.some(s => s.regionId === id) ? {} : { regions: (db.regions ?? []).filter(r => r.id !== id) })
    toast('Đã xóa khu vực.')
  },
}
