import { api, resultOf } from './client'

export type ReportCollection = 'staff' | 'work' | 'kpis' | 'goals' | 'issues'
export type ReportStatus = 'Hoàn thành' | 'Đang thực hiện' | 'Chưa bắt đầu' | 'Trễ hạn' | 'Cần hỗ trợ'
export type Staff = { id: string; name: string; role: string; scope: string; output: string; status: 'Đang làm' | 'Tạm nghỉ' }
export type WorkUpdate = { id: string; updatedAt: string; progress: number; status: ReportStatus; note: string; updatedBy: string }
export type WorkExtension = { id: string; createdAt: string; previousDueDate: string; newDueDate: string; reason: string; extendedBy: string; changeType?: 'EXTENSION' | 'SHORTENING' | 'RESET' | 'ADMIN_CORRECTION' }
export type Work = { id: string; period: string; group: string; groupId?: string; title: string; description?: string; expectedOutput?: string; ownerId: string; progress: number; status: ReportStatus; impact: string; startDate: string; originalDueDate: string; currentDueDate: string; completedDate?: string | null; createdAt?: string; deadlineResult?: string; updates?: WorkUpdate[]; extensions?: WorkExtension[] }
export type MyWorkUpdate = { progress: number; status: 'Chưa bắt đầu' | 'Đang thực hiện' | 'Hoàn thành' | 'Cần hỗ trợ'; impact: string }
export type WorkGroup = { id: string; name: string; active: boolean }
export type Goal = { id: string; period: string; title: string; output: string; owner: string; progress: number; status: ReportStatus }
export type KpiKey = 'schools' | 'teachers' | 'programs' | 'ppct' | 'lms' | 'issues'
export type Kpi = { id: string; period: string; key: KpiKey; target: number; actual: number }
export type IssueKind = 'RISK' | 'ISSUE' | 'ACTION'
export type IssueStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'
export type Issue = { id: string; title: string; level: string; proposal: string; kind?: IssueKind; owner?: string; dueDate?: string; period?: string; status?: IssueStatus; impact?: string }
export type ReportState = { staff: Staff[]; work: Work[]; kpis: Kpi[]; goals: Goal[]; issues: Issue[]; workGroups: WorkGroup[] }
export type ReportItem = Staff | Work | Kpi | Goal | Issue

const emptyState: ReportState = { staff: [], work: [], kpis: [], goals: [], issues: [], workGroups: [] }

// Backend contract for this workspace. No local or demo data is used as fallback.
export async function loadReportWork(): Promise<ReportState> {
  // Report modules are exposed incrementally; these endpoints are live.
  const [staffResponse, workResponse, kpiResponse, goalResponse, issueResponse, groupsResponse] = await Promise.all([
    api.get('/report-work/staff'), api.get('/report-work/work'), api.get('/report-work/kpis'), api.get('/report-work/goals'), api.get('/report-work/issues'), api.get('/report-work/groups'),
  ])
  const staff = resultOf<Staff[]>(staffResponse.data) ?? []
  const work = resultOf<Work[]>(workResponse.data) ?? []
  const kpis = resultOf<Kpi[]>(kpiResponse.data) ?? []
  const goals = resultOf<Goal[]>(goalResponse.data) ?? []
  const issues = resultOf<Issue[]>(issueResponse.data) ?? []
  const workGroups = resultOf<WorkGroup[]>(groupsResponse.data) ?? []
  return {
    staff, work, kpis, goals, issues, workGroups,
  }
}

export async function loadSupportRequests(): Promise<Work[]> {
  const response = await api.get('/report-work/work/support-requests')
  return resultOf<Work[]>(response.data) ?? []
}

export async function loadMyReportWork(): Promise<Work[]> {
  const response = await api.get('/report-work/my-work')
  return resultOf<Work[]>(response.data) ?? []
}

export async function updateMyReportWork(id: string, update: MyWorkUpdate): Promise<Work> {
  const response = await api.patch('/report-work/my-work/' + encodeURIComponent(id), update)
  return resultOf<Work>(response.data)
}

export async function saveReportItem(collection: ReportCollection, item: ReportItem): Promise<ReportItem> {
  const { id, ...body } = item as ReportItem
  const response = id
    ? await api.put(`/report-work/${collection}/${encodeURIComponent(id)}`, body)
    : await api.post(`/report-work/${collection}`, body)
  return resultOf<ReportItem>(response.data)
}

export async function deleteReportItem(collection: ReportCollection, id: string) {
  await api.delete(`/report-work/${collection}/${encodeURIComponent(id)}`)
}

export async function exportReportExcel(period: string, range?: { startDate: string; endDate: string; cutoffDate?: string }): Promise<Blob> {
  const response = await api.get('/report-work/export.xlsx', { params: { period, ...range }, responseType: 'blob' })
  return response.data as Blob
}

export async function saveWorkGroup(group: Partial<WorkGroup> & { name: string }): Promise<WorkGroup> {
  const response = group.id
    ? await api.put(`/report-work/groups/${encodeURIComponent(group.id)}`, group)
    : await api.post('/report-work/groups', group)
  return resultOf<WorkGroup>(response.data)
}

export async function deleteWorkGroup(id: string): Promise<void> {
  await api.delete(`/report-work/groups/${encodeURIComponent(id)}`)
}

export async function changeWorkDeadline(id: string, newDueDate: string, reason: string): Promise<Work> {
  const response = await api.post('/report-work/work/' + encodeURIComponent(id) + '/deadline-changes', { newDueDate, reason })
  return resultOf<Work>(response.data)
}

export async function adjustCompletedWorkDeadline(id: string, newDueDate: string, reason: string): Promise<Work> {
  const response = await api.post(`/report-work/work/${encodeURIComponent(id)}/deadline-adjustments`, { newDueDate, reason })
  return resultOf<Work>(response.data)
}

export const reportPeriods = (state: ReportState) => {
  const year = new Date().getFullYear()
  const mondayOfWeekOne = (value: number) => { const jan4 = new Date(value, 0, 4); const weekday = jan4.getDay() || 7; return new Date(value, 0, 4 - weekday + 1) }
  const weekCount = Math.round((mondayOfWeekOne(year + 1).getTime() - mondayOfWeekOne(year).getTime()) / 604800000)
  const periods = new Set<string>([
    ...Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`),
    ...Array.from({ length: 4 }, (_, index) => `${year}-Q${index + 1}`),
    ...Array.from({ length: weekCount }, (_, index) => `${year}-W${String(index + 1).padStart(2, '0')}`),
    `${year}`,
  ])
  state.work.forEach(row => periods.add(row.period))
  state.goals.forEach(row => periods.add(row.period))
  state.kpis.forEach(row => periods.add(row.period))
  state.issues.forEach(row => { if (row.period) periods.add(row.period) })
  const order = (period: string) => Number(period.slice(0, 4)) * 10000 + (period.includes('-W') ? 5000 + Number(period.slice(-2)) : period.includes('-Q') ? 3000 + Number(period.slice(-1)) * 3 : period.length === 4 ? 0 : Number(period.slice(5)))
  return [...periods].sort((a, b) => order(b) - order(a) || b.localeCompare(a))
}

export const reportPeriodLabel = (period: string) => period.includes('-Q')
  ? `Quý ${period.slice(-1)}/${period.slice(0, 4)}`
  : period.includes('-W') ? `Tuần ${Number(period.slice(-2))}/${period.slice(0, 4)}`
    : period.length === 4 ? `Năm ${period}` : `Tháng ${Number(period.slice(5))}/${period.slice(0, 4)}`

export const REPORT_GROUPS = ['Vận hành trường', 'Hỗ trợ giáo viên', 'Chương trình/R&D', 'PPCT', 'Học liệu/LMS', 'Công cụ & cải tiến']
export const REPORT_STATUSES: ReportStatus[] = ['Hoàn thành', 'Đang thực hiện', 'Chưa bắt đầu', 'Trễ hạn', 'Cần hỗ trợ']
export const REPORT_KPIS: Record<KpiKey, { label: string; unit: string }> = {
  schools: { label: 'Số trường được hỗ trợ', unit: 'trường' },
  teachers: { label: 'Số giáo viên được hỗ trợ', unit: 'GV' },
  programs: { label: 'Số chương trình đã rà soát', unit: 'chương trình' },
  ppct: { label: 'Số PPCT hoàn thành', unit: 'bộ' },
  lms: { label: 'Số gói chương trình LMS', unit: 'gói' },
  issues: { label: 'Số vấn đề đã xử lý', unit: 'vấn đề' },
}

export const emptyReportState = emptyState
