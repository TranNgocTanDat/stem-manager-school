import { useAppStore } from './useAppStore'
import type { School, Registration, LessonStatus, Schedule, ServiceKey, SchoolClosure, RegistrationStemEvent } from '../types'
import { weekStartOf, normTerms, normalizeTermWeeks, todayISO } from '../utils/dates'
import { buildWeeks, reportableWeeks } from './schedule'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { toast } from '../components/ui/toast'
import { stemEventAssignments } from '../data/catalog'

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
  const updatedPlans = (resultOf<any[]>(response.data) ?? []).map(p => ({ id: String(p.id), registrationId: String(p.registrationId), grade: p.grade, term: p.term, courseId: p.courseId, effectiveFromWeek: Number(p.effectiveFromWeek ?? 1), changeNote: p.changeNote ?? undefined, isVersion: !!p.version, lessonOrder: Array.isArray(p.lessonOrder) ? p.lessonOrder.map(String) : [], excludedLessonIds: Array.isArray(p.excludedLessonIds) ? p.excludedLessonIds.map(String) : [] }))
  upd(db => ({ stemPlans: [...db.stemPlans.filter(p => p.registrationId !== registrationId), ...updatedPlans] }))
}


const removeSchoolFromStore = (id: string) => upd(db => {
  const regIds = db.registrations.filter(r => r.schoolId === id).map(r => r.id)
  stemEventAssignments.splice(0, stemEventAssignments.length, ...stemEventAssignments.filter(item => !regIds.includes(item.registrationId)))
  const planIds = db.stemPlans.filter(p => regIds.includes(p.registrationId)).map(p => p.id)
    .concat(db.digitalPlans.filter(p => regIds.includes(p.registrationId)).map(p => p.id))
  return {
    schools: db.schools.filter(s => s.id !== id),
    schoolClosures: db.schoolClosures.filter(c => c.schoolId !== id),
    announcements: db.announcements.filter(a => !regIds.includes(a.registrationId)),
    stemEventAssignments: db.stemEventAssignments.filter(item => !regIds.includes(item.registrationId)),
    registrations: db.registrations.filter(r => r.schoolId !== id),
    stemPlans: db.stemPlans.filter(p => !regIds.includes(p.registrationId)),
    digitalPlans: db.digitalPlans.filter(p => !regIds.includes(p.registrationId)),
    progress: db.progress.filter(p => !planIds.some(pid => p.key.startsWith(`${pid}:`))),
  }
})
const removeRegistrationFromStore = (id: string) => upd(db => {
  stemEventAssignments.splice(0, stemEventAssignments.length, ...stemEventAssignments.filter(item => item.registrationId !== id))
  const planIds = db.stemPlans.filter(p => p.registrationId === id).map(p => p.id)
    .concat(db.digitalPlans.filter(p => p.registrationId === id).map(p => p.id))
  return {
    registrations: db.registrations.filter(r => r.id !== id),
    announcements: db.announcements.filter(a => a.registrationId !== id),
    stemEventAssignments: db.stemEventAssignments.filter(item => item.registrationId !== id),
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
  stem: r.stem ? { program: r.stem.program, brandIdentity: r.stem.program === 'ETECH' ? (r.stem.brandIdentity ?? 'AIG') : undefined, grades: r.stem.grades, term1Start: r.stem.termStarts?.[1], term2Start: r.stem.termStarts?.[2], term3Start: r.stem.termStarts?.[3], term4Start: r.stem.termStarts?.[4], termWeeks: normalizeTermWeeks(r.stem.termWeeks), studyDay: r.stem.studyDay } : null,
  digital: r.digital ? { program: r.digital.program, grades: r.digital.grades, startDate: r.digital.startDate, studyDay: r.digital.studyDay } : null,
})

export const schoolActions = {
  async add(d: Omit<School, 'id' | 'createdAt'>): Promise<string> {
    try {
      const response = await api.post('/schools', d)
      const school = resultOf<Partial<School>>(response.data)
      const id = String(school.id)
      upd(db => ({ schools: [...db.schools, {
        ...d, ...school, id, createdAt: school.createdAt ?? todayISO(),
        zaloGroupStem: school.zaloGroupStem ?? d.zaloGroupStem ?? '',
        zaloGroupDigital: school.zaloGroupDigital ?? d.zaloGroupDigital ?? '',
      } as School] }))
      toast('Đã tạo trường học.')
      return id
    } catch (e) { reportApiError(e); return '' }
  },
  async edit(id: string, d: Partial<School>): Promise<boolean> {
    const current = useAppStore.getState().schools.find(s => s.id === id)
    if (!current) return false
    try {
      await api.put(`/schools/${id}`, { ...current, ...d })
      upd(db => ({ schools: db.schools.map(s => s.id === id ? { ...s, ...d } : s) }))
      toast('Đã cập nhật trường học.')
      return true
    } catch (e) {
      reportApiError(e)
      return false
    }
  },
  async remove(id: string) {
    await syncMutation(() => api.delete(`/schools/${id}`), 'Đã xóa trường học.', () => removeSchoolFromStore(id))
  },
}

export const registrationActions = {
  setSchedule(regId: string, s: Schedule) {
    const current = useAppStore.getState().registrations.find(r => r.id === regId)
    if (!current) return
    const next = { ...current, stem: current.stem && { ...current.stem, termStarts: normTerms(s.termStarts), termWeeks: normalizeTermWeeks(s.termWeeks ?? current.stem.termWeeks), studyDay: s.stemStudyDay ?? current.stem.studyDay }, digital: current.digital && { ...current.digital, startDate: s.startDate ? weekStartOf(s.startDate) : undefined, studyDay: s.digitalStudyDay ?? current.digital.studyDay } }
    void syncMutation(() => api.put(`/registrations/${regId}`, registrationPayload(next)), 'Đã cập nhật lịch học.', () => upd(db => ({ registrations: db.registrations.map(r => r.id === regId ? next : r) })))
  },
  setGrades(regId: string, service: 'stem' | 'digital', grades: number[]) {
    const current = useAppStore.getState().registrations.find(r => r.id === regId)
    if (!current?.[service]) return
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
  },
  async update(r: Registration): Promise<boolean> {
    try {
      await api.put('/registrations/' + encodeURIComponent(r.id), registrationPayload(r))
      upd(db => ({ registrations: db.registrations.map(item => item.id === r.id ? r : item) }))
      const planSync = await Promise.allSettled([syncStemPlans(r.id), syncDigitalPlans(r.id)])
      if (planSync.some(result => result.status === 'rejected')) {
        toast('Đã cập nhật đăng ký; một phần kế hoạch chưa tải lại được. Hãy tải lại trang.', 'error')
      } else {
        toast('Đã cập nhật chương trình đăng ký.')
      }
      return true
    } catch (e) {
      toast(apiErrorMessage(e), 'error')
      return false
    }
  },
  async add(r: Omit<Registration, 'id'>): Promise<string> {
    try {
      const response = await api.post('/registrations', registrationPayload({ ...r, id: '' }))
      const registration = resultOf<Partial<Registration>>(response.data)
      const id = String(registration.id)
      upd(db => ({ registrations: [...db.registrations, { ...r, id }] }))
      if (r.digital) await syncDigitalPlans(id)
      toast('Đã tạo đăng ký chương trình.')
      return id
    } catch (e) { reportApiError(e); return '' }
  },
  async remove(id: string) {
    await syncMutation(() => api.delete(`/registrations/${id}`), 'Đã xóa đăng ký chương trình.', () => removeRegistrationFromStore(id))
  },
}

export const registrationStemEventActions = {
  async replace(registrationId: string, assignments: Pick<RegistrationStemEvent, 'eventId' | 'term' | 'eventDate'>[]): Promise<boolean> {
    try {
      const response = await api.put(`/registrations/${encodeURIComponent(registrationId)}/stem-event-assignments`, { assignments })
      const saved = (resultOf<any[]>(response.data) ?? []).map(item => ({ id: String(item.id), registrationId: String(item.registrationId), eventId: String(item.eventId), eventName: item.eventName, term: Number(item.term) as RegistrationStemEvent['term'], eventDate: String(item.eventDate) }))
      stemEventAssignments.splice(0, stemEventAssignments.length, ...stemEventAssignments.filter(item => item.registrationId !== registrationId), ...saved)
      upd(db => ({ stemEventAssignments: [...db.stemEventAssignments.filter(item => item.registrationId !== registrationId), ...saved] }))
      return true
    } catch (e) {
      toast(apiErrorMessage(e), 'error')
      return false
    }
  },
}

export const stemPlanActions = {
  async setCourse(registrationId: string, grade: number, term: 1 | 2 | 3 | 4, courseId: string | null, effectiveFromWeek: number, changeNote?: string): Promise<boolean> {
    try {
      await api.put('/stem-plans/assignments', { registrationId, grade, term, courseId, effectiveFromWeek, changeNote })
      await syncStemPlans(registrationId)
      toast('Đã cập nhật khóa học từ tuần chưa báo tiếp theo.')
      return true
    } catch (e) {
      if (typeof e === 'object' && e !== null && 'response' in e && (e as any).response?.status === 404) {
        toast('Backend chưa hỗ trợ đổi khóa an toàn. Hãy cập nhật backend rồi thử lại.', 'error')
      } else reportApiError(e)
      return false
    }
  },
  async setLessonOrder(registrationId: string, grade: number, term: 1 | 2 | 3 | 4, planItemId: string, lessonIds: string[], excludedLessonIds: string[] = [], successMessage = 'Đã cập nhật thứ tự bài trong kế hoạch trường.'): Promise<boolean> {
    try {
      await api.put('/stem-plans/lesson-order', { registrationId, grade, term, planItemId, lessonIds, excludedLessonIds })
      await syncStemPlans(registrationId)
      toast(successMessage)
      return true
    } catch (e) {
      reportApiError(e)
      return false
    }
  },
  setStatus(planItemId: string, lessonId: string, status: LessonStatus) {
    const plan = useAppStore.getState().stemPlans.find(p => p.id === planItemId)
    if (plan) void syncLessonProgress('STEM', planItemId, lessonId, status)
  },
}

export const digitalPlanActions = {
  toggleGrade(registrationId: string, grade: number, on: boolean) {
    const current = useAppStore.getState().registrations.find(r => r.id === registrationId)
    if (!current?.digital) return
    const grades = new Set(current.digital.grades)
    if (on) grades.add(grade); else grades.delete(grade)
    const next = { ...current, digital: { ...current.digital, grades: [...grades].sort((a, b) => a - b) } }
    void syncMutation(() => api.put(`/registrations/${registrationId}`, registrationPayload(next)), 'Đã cập nhật khối lớp đăng ký.', async () => {
      upd(db => ({ registrations: db.registrations.map(r => r.id === registrationId ? next : r) }))
      await syncDigitalPlans(registrationId)
    })
  },
  setStatus: (planItemId: string, lessonId: string, status: LessonStatus) => {
    void syncLessonProgress('DIGITAL', planItemId, lessonId, status)
  },
}

export const announcementActions = {
  async markMany(entries: Array<{ registrationId: string; service: ServiceKey; weekStart: string; message: string }>): Promise<boolean> {
    if (!entries.length || entries.length > 100) { toast('Chọn từ 1 đến 100 trường để báo bài cùng lúc.', 'error'); return false }
    const db = useAppStore.getState()
    const seen = new Set<string>()
    const payload: Array<{ schoolId: string; registrationId: string; service: ServiceKey; weekStart: string; message: string; progress: Array<{ planType: string; planItemId: string; lessonId: string }> }> = []
    let lessonCount = 0
    for (const entry of entries) {
      const reg = db.registrations.find(item => item.id === entry.registrationId)
      if (!reg) { toast('Không tìm thấy đăng ký của một trường trong nhóm.', 'error'); return false }
      const key = `${entry.registrationId}:${entry.service}:${entry.weekStart}`
      if (seen.has(key) || db.announcements.some(item => item.key === key)) {
        toast('Một trường trong nhóm đã được báo hoặc bị lặp. Tải lại danh sách rồi thử lại.', 'error')
        return false
      }
      seen.add(key)
      const week = reportableWeeks(reg, entry.service, db.stemPlans, db.digitalPlans, db.announcements, db.schoolClosures, db.holidays)
        .find(item => item.weekStart === entry.weekStart)
      if (!week) { toast('Không tìm thấy tuần báo hợp lệ của một trường trong nhóm.', 'error'); return false }
      const progress = week.items.filter(item => item.planItemId && item.lessonId)
        .map(item => ({ planType: entry.service.toUpperCase(), planItemId: item.planItemId!, lessonId: item.lessonId! }))
      lessonCount += progress.length
      payload.push({ schoolId: reg.schoolId, registrationId: reg.id, service: entry.service, weekStart: entry.weekStart, message: entry.message, progress })
    }
    try {
      const response = await api.post('/announcements/bulk', { items: payload })
      const saved = resultOf<any[]>(response.data) ?? []
      const announcementRows = payload.map((item, index) => {
        const serverRow = saved[index]
        const key = serverRow?.key ?? `${item.registrationId}:${item.service}:${item.weekStart}`
        return { key, registrationId: item.registrationId, service: item.service, weekStart: item.weekStart, message: item.message, announcedAt: serverRow?.announcedAt ?? new Date().toISOString() }
      })
      upd(current => {
        const progressByKey = new Map(current.progress.map(item => [item.key, item]))
        payload.forEach(item => item.progress.forEach(target => {
          const progressKey = `${target.planItemId}:${target.lessonId}`
          progressByKey.set(progressKey, { key: progressKey, status: 'DONE', date: todayISO() })
        }))
        const keys = new Set(announcementRows.map(item => item.key))
        return { announcements: [...current.announcements.filter(item => !keys.has(item.key)), ...announcementRows], progress: [...progressByKey.values()] }
      })
      toast(`Đã đánh dấu báo bài cho ${payload.length} trường, cập nhật ${lessonCount} bài hoàn thành.`)
      return true
    } catch (e) { reportApiError(e); return false }
  },
  async mark(registrationId: string, service: ServiceKey, weekStart: string, message: string): Promise<boolean> {
    const db = useAppStore.getState()
    const reg = db.registrations.find(r => r.id === registrationId)
    if (!reg) { toast('Không tìm thấy đăng ký của trường.', 'error'); return false }
    const weeks = reportableWeeks(reg, service, db.stemPlans, db.digitalPlans, db.announcements, db.schoolClosures, db.holidays)
    const row = weeks.find(item => item.weekStart === weekStart)
    const targets = (row?.items ?? []).filter(item => item.planItemId && item.lessonId)
      .map(item => ({ planType: service.toUpperCase(), planItemId: item.planItemId!, lessonId: item.lessonId! }))
    try {
      const response = await api.post('/announcements', { schoolId: reg.schoolId, registrationId, service, weekStart, message, progress: targets })
      const saved = resultOf<any>(response.data)
      const key = saved.key ?? `${registrationId}:${service}:${weekStart}`
      const announcedAt = saved.announcedAt ?? new Date().toISOString()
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
      return true
    } catch (e) { reportApiError(e); return false }
  },
  async unmark(key: string): Promise<boolean> {
    const db = useAppStore.getState()
    const announcement = db.announcements.find(item => item.key === key)
    if (!announcement) { toast('Không tìm thấy thông báo báo bài.', 'error'); return false }
    const { registrationId, service, weekStart } = announcement
    const reg = db.registrations.find(item => item.id === registrationId)
    const row = reg && (service === 'stem' || service === 'digital')
      ? buildWeeks(reg, service, db.stemPlans, db.digitalPlans, db.schoolClosures, db.holidays).find(item => item.weekStart === weekStart)
      : undefined
    const targets = (row?.items ?? []).filter(item => item.planItemId && item.lessonId)
      .map(item => ({ planType: service.toUpperCase(), planItemId: item.planItemId!, lessonId: item.lessonId! }))
    const targetKeys = new Set(targets.map(target => `${target.planItemId}:${target.lessonId}`))
    try {
      await api.delete(`/announcements/${encodeURIComponent(key)}`, { data: { progress: targets } })
      upd(current => ({ announcements: current.announcements.filter(a => a.key !== key), progress: current.progress.filter(item => !targetKeys.has(item.key)) }))
      toast('Đã bỏ đánh dấu báo bài và cập nhật lại tiến độ bài học.')
      return true
    } catch (e) { reportApiError(e); return false }
  },
}

export const schoolClosureActions = {
  add(schoolId: string, weekStart: string, reason: string) {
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
  },
  remove(id: string) { void syncMutation(() => api.delete(`/school-closures/${id}`), 'Đã xóa tuần nghỉ của trường.', () => upd(db => ({ schoolClosures: db.schoolClosures.filter(c => c.id !== id) }))) },
}

export const regionActions = {
  add(name: string): Promise<void> {
    return syncMutation(() => api.post('/regions', { name: name.trim() }), 'Đã tạo khu vực.', async response => {
        const value = resultOf<{ id?: string | number; name?: string }>(response.data)
        if (value.id != null) { upd(db => ({ regions: [...db.regions, { id: String(value.id), name: value.name ?? name.trim() }] })); return }
        const list = await api.get('/regions')
        upd(db => ({ regions: resultOf<any[]>(list.data).map(region => ({ id: String(region.id), name: region.name })) }))
    })
  },
  rename(id: string, name: string): Promise<void> {
    return syncMutation(() => api.put(`/regions/${id}`, { name: name.trim() }), 'Đã cập nhật khu vực.', () => upd(db => ({ regions: db.regions.map(r => r.id === id ? { ...r, name: name.trim() } : r) })))
  },
  remove(id: string): Promise<void> {
    return syncMutation(() => api.delete(`/regions/${id}`), 'Đã xóa khu vực.', () => upd(db => db.schools.some(s => s.regionId === id) ? {} : { regions: db.regions.filter(r => r.id !== id) }))
  },
}
