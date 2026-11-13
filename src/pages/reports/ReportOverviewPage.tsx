import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, BellRing, CalendarClock, CheckCircle2, ClipboardList, Filter, Gauge, ShieldCheck, Target, X } from 'lucide-react'
import { loadSupportRequests, REPORT_KPIS, type Work } from '../../api/reportWork'
import { useReportWork } from '../../components/reports/ReportWorkContext'
import { ReportPeriodPicker } from '../../components/reports/ReportPeriodPicker'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { PageHeader } from '../../components/ui/page-header'
import { Progress } from '../../components/ui/progress'
import { Select } from '../../components/ui/select'
import { TableSkeleton } from '../../components/ui/loading'
import { average, filterByPeriod } from '../../utils/reportWork'
import { currentReportPeriod, createReportPeriod, containsPeriod, nextReportRange, type ReportPeriod } from '../../utils/reportPeriods'
import { currentWorkPeriod, effectiveWorkDueDate, formatDate, isWorkInRangeAsOf, localDateISO, reportCutoffDate, reportPeriodPhase, workSnapshot, workWeekLabel, isCarryoverWork } from '../../utils/workPeriod'

function previousReportRange(period: ReportPeriod): ReportPeriod {
  if (period.type === 'year') return createReportPeriod('year', period.year - 1, 1)
  const previousDate = new Date(`${period.startDate}T00:00:00`)
  previousDate.setDate(previousDate.getDate() - 1)
  if (period.type === 'week') {
    const previous = currentWorkPeriod(previousDate)
    return createReportPeriod('week', previous.year, previous.week)
  }
  if (period.type === 'month') return createReportPeriod('month', previousDate.getFullYear(), previousDate.getMonth() + 1)
  return createReportPeriod('quarter', previousDate.getFullYear(), Math.floor(previousDate.getMonth() / 3) + 1)
}

export default function ReportOverviewPage() {
  const data = useReportWork()
  const navigate = useNavigate()
  const [period, setPeriod] = useState<Pick<ReportPeriod, 'type' | 'year' | 'index'>>(currentReportPeriod)
  const [groupFilter, setGroupFilter] = useState('ALL')
  const [ownerFilter, setOwnerFilter] = useState('ALL')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [supportRequests, setSupportRequests] = useState<Work[]>([])
  const [supportRequestsLoaded, setSupportRequestsLoaded] = useState(false)
  const [supportLoadError, setSupportLoadError] = useState(false)
  const statusRef = useRef<HTMLDivElement>(null)
  const filtersRef = useRef<HTMLDivElement>(null)
  const range = useMemo(() => createReportPeriod(period.type, period.year, period.index), [period])
  const previousRange = useMemo(() => previousReportRange(range), [range])
  const nextRange = nextReportRange(range)
  const todayIso = localDateISO()
  const periodPhase = reportPeriodPhase(range.startDate, range.endDate, todayIso)
  const futurePeriod = periodPhase === 'future'
  const closedPeriod = periodPhase === 'past'
  const cutoffDate = reportCutoffDate(range.endDate, todayIso)
  const periodWork = useMemo(() => futurePeriod ? [] : data.work.filter(row => isWorkInRangeAsOf(row, range.startDate, range.endDate, cutoffDate)).map(row => ({ ...row, ...workSnapshot(row, cutoffDate, { closedPeriod }) })), [data.work, range.startDate, range.endDate, cutoffDate, futurePeriod, closedPeriod])
  const previousCutoff = previousRange.endDate < todayIso ? previousRange.endDate : todayIso
  const previousWork = previousRange.startDate > todayIso ? [] : data.work.filter(row => isWorkInRangeAsOf(row, previousRange.startDate, previousRange.endDate, previousCutoff)).map(row => ({ ...row, ...workSnapshot(row, previousCutoff, { closedPeriod: previousRange.endDate < todayIso }) }))
  const work = periodWork.filter(row => (groupFilter === 'ALL' || row.groupId === groupFilter || row.group === data.workGroups.find(group => group.id === groupFilter)?.name) && (ownerFilter === 'ALL' || row.ownerId === ownerFilter))
  const futurePlanWork = data.work.filter(row => isWorkInRangeAsOf(row, range.startDate, range.endDate, todayIso))
    .filter(row => (groupFilter === 'ALL' || row.groupId === groupFilter || row.group === data.workGroups.find(group => group.id === groupFilter)?.name) && (ownerFilter === 'ALL' || row.ownerId === ownerFilter))
  const previousScopedWork = previousWork.filter(row => (groupFilter === 'ALL' || row.groupId === groupFilter || row.group === data.workGroups.find(group => group.id === groupFilter)?.name) && (ownerFilter === 'ALL' || row.ownerId === ownerFilter))
  const plannedGoals = filterByPeriod(data.goals, range.key, range)
  const plannedKpis = filterByPeriod(data.kpis, range.key, range)
  const goals = futurePeriod ? [] : plannedGoals
  const kpis = futurePeriod ? [] : plannedKpis
  const activeIssues = data.issues.filter(issue => !['RESOLVED', 'CLOSED'].includes(issue.status ?? 'OPEN'))
  const periodIssues = futurePeriod ? [] : activeIssues.filter(issue => issue.dueDate && issue.dueDate >= range.startDate && issue.dueDate <= range.endDate || !issue.period || containsPeriod(range, issue.period))
  const nextWork = data.work.filter(row => !row.completedDate && ((effectiveWorkDueDate(row, todayIso) ?? '') >= nextRange.startDate && (effectiveWorkDueDate(row, todayIso) ?? '') <= nextRange.endDate || row.startDate >= nextRange.startDate && row.startDate <= nextRange.endDate))
  const nextActions = activeIssues.filter(issue => issue.kind === 'ACTION' && issue.dueDate && issue.dueDate >= nextRange.startDate && issue.dueDate <= nextRange.endDate)
  const overdue = work.filter(row => row.status === 'Trễ hạn')
  const periodOverdue = periodWork.filter(row => row.status === 'Trễ hạn')
  const periodOverdueNew = periodOverdue.filter(row => !isCarryoverWork(row, range.startDate))
  const periodOverdueCarryover = periodOverdue.filter(row => isCarryoverWork(row, range.startDate))
  const liveOverdue = data.work.map(row => ({ ...row, ...workSnapshot(row, todayIso) })).filter(row => row.status === 'Trễ hạn')
  const currentSupportRequests = supportRequestsLoaded ? supportRequests : data.work.filter(row => row.status === 'Cần hỗ trợ')
  const activeAlerts = [...new Map([...liveOverdue, ...currentSupportRequests].map(row => [row.id, row])).values()]
  const completedInPeriod = work.filter(row => row.status === 'Hoàn thành' && row.completedDate && row.completedDate >= range.startDate && row.completedDate <= cutoffDate)
  const completedNewInPeriod = completedInPeriod.filter(row => !isCarryoverWork(row, range.startDate))
  const completedCarryoverInPeriod = completedInPeriod.filter(row => isCarryoverWork(row, range.startDate))
  const lateCarryoverCompleted = completedCarryoverInPeriod.filter(row => row.deadlineResult === 'Hoàn thành trễ').length
  const previousCompletedNew = previousScopedWork.filter(row => row.status === 'Hoàn thành' && row.completedDate && row.completedDate >= previousRange.startDate && row.completedDate <= previousCutoff && !isCarryoverWork(row, previousRange.startDate))
  const previousOverdue = previousWork.filter(row => row.status === 'Trễ hạn')
  const previousOverdueNew = previousOverdue.filter(row => !isCarryoverWork(row, previousRange.startDate))
  const startedInPeriod = work.filter(row => row.startDate >= range.startDate && row.startDate <= cutoffDate)
  const openAtCutoff = work.filter(row => row.status !== 'Hoàn thành')
  const openCarryoverAtCutoff = openAtCutoff.filter(row => isCarryoverWork(row, range.startDate))
  const openNewAtCutoff = openAtCutoff.filter(row => !isCarryoverWork(row, range.startDate))
  const deadlineChanges = work.flatMap(row => row.extensions ?? [])
  const changesInPeriod = deadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION' || (item.createdAt.slice(0, 10) >= range.startDate && item.createdAt.slice(0, 10) <= cutoffDate))
  const deadlineAdjustments = changesInPeriod.filter(item => item.changeType === 'ADMIN_CORRECTION').length
  const deadlineExtensions = changesInPeriod.filter(item => item.changeType === undefined || item.changeType === 'EXTENSION').length
  const deadlineShortenings = changesInPeriod.filter(item => item.changeType === 'SHORTENING').length
  const deadlineResets = changesInPeriod.filter(item => item.changeType === 'RESET').length
  const onTimeRevised = completedNewInPeriod.filter(row => ['Đúng hạn ban đầu', 'Đúng hạn sau gia hạn', 'Đúng hạn theo hạn rút ngắn', 'Đúng hạn sau điều chỉnh'].includes(row.deadlineResult ?? '')).length
  const goalProgress = goals.length ? average(goals.map(row => row.progress)) : 0
  const kpisMet = kpis.filter(row => row.target > 0 && row.actual >= row.target).length
  const hasMajorRisk = periodIssues.some(row => row.level === 'Cần hỗ trợ nguồn lực')
  const health = data.loadError || supportLoadError ? { label: 'Dữ liệu cảnh báo chưa đầy đủ' } : liveOverdue.length ? { label: `Có ${liveOverdue.length} việc đang trễ hạn` } : currentSupportRequests.length ? { label: `${currentSupportRequests.length} yêu cầu cần hỗ trợ` } : hasMajorRisk ? { label: 'Có rủi ro cần theo dõi' } : { label: 'Đúng tiến độ' }
  const bellTone = data.loadError || supportLoadError || (!liveOverdue.length && (hasMajorRisk || currentSupportRequests.length)) ? 'border-amber-200 bg-amber-50 text-amber-700' : liveOverdue.length ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
  const selectedGroupName = data.workGroups.find(group => group.id === groupFilter)?.name
  const selectedOwnerName = data.staff.find(person => person.id === ownerFilter)?.name
  const activeFilterCount = Number(groupFilter !== 'ALL') + Number(ownerFilter !== 'ALL')
  useEffect(() => {
    let active = true
    const refreshSupportRequests = async () => {
      try {
        const requests = await loadSupportRequests()
        if (active) { setSupportRequests(requests); setSupportRequestsLoaded(true); setSupportLoadError(false) }
      } catch {
        if (active) setSupportLoadError(true)
      }
    }
    void refreshSupportRequests()
    const timer = window.setInterval(() => { void refreshSupportRequests() }, 60_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])
  useEffect(() => {
    if (!statusOpen) return
    const closeOnOutside = (event: MouseEvent) => { if (!statusRef.current?.contains(event.target as Node)) setStatusOpen(false) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setStatusOpen(false) }
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => { document.removeEventListener('mousedown', closeOnOutside); document.removeEventListener('keydown', closeOnEscape) }
  }, [statusOpen])
  useEffect(() => {
    if (!filtersOpen) return
    const closeOnOutside = (event: MouseEvent) => { if (!filtersRef.current?.contains(event.target as Node)) setFiltersOpen(false) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setFiltersOpen(false) }
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => { document.removeEventListener('mousedown', closeOnOutside); document.removeEventListener('keydown', closeOnEscape) }
  }, [filtersOpen])
  const metrics = [
    { label: 'Mục tiêu hoàn thành', value: goals.length ? `${goals.filter(row => row.status === 'Hoàn thành').length}/${goals.length}` : '—', hint: `Tiến độ trung bình ${goalProgress}%`, icon: Target, tone: 'bg-violet-50 text-violet-700' },
    { label: 'KPI đạt / vượt', value: kpis.length ? `${kpisMet}/${kpis.length}` : '—', hint: kpis.length ? 'Số chỉ tiêu đạt hoặc vượt mục tiêu' : 'Chưa có dữ liệu KPI trong kỳ', icon: Gauge, tone: 'bg-blue-50 text-blue-700' },
    { label: 'Đầu việc phát sinh', value: startedInPeriod.length, hint: 'Bắt đầu trong kỳ báo cáo', icon: ClipboardList, tone: 'bg-cyan-50 text-cyan-700' },
    { label: 'Hoàn thành việc phát sinh', value: completedNewInPeriod.length, hint: `${completedCarryoverInPeriod.length} tồn kỳ trước hoàn tất · ${lateCarryoverCompleted} hoàn thành trễ`, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
    { label: 'Chưa hoàn thành', value: openAtCutoff.length, hint: openNewAtCutoff.length + ' việc mới · ' + openCarryoverAtCutoff.length + ' tồn kỳ trước', icon: CalendarClock, tone: 'bg-amber-50 text-amber-700' },
    { label: 'Việc mới trễ hạn tại ngày chốt', value: periodOverdueNew.length, hint: `${periodOverdueCarryover.length} tồn kỳ trước vẫn trễ · toàn hệ thống`, icon: AlertTriangle, tone: 'bg-red-50 text-red-700' },
    { label: 'Rủi ro đang mở', value: periodIssues.length, hint: 'Vướng mắc, rủi ro và hành động cần theo dõi', icon: AlertTriangle, tone: 'bg-orange-50 text-orange-700' },
    { label: 'Thay đổi hạn', value: deadlineExtensions + deadlineShortenings + deadlineResets, hint: deadlineShortenings + ' rút ngắn · ' + deadlineExtensions + ' gia hạn · ' + deadlineResets + ' khôi phục', icon: CalendarClock, tone: 'bg-indigo-50 text-indigo-700' },
    { label: 'Điều chỉnh hạn ADMIN', value: deadlineAdjustments, hint: 'Số lần ghi nhận; có lý do, người và thời điểm', icon: ShieldCheck, tone: 'bg-slate-100 text-slate-700' },
  ]
  const groupWork = data.workGroups.map(group => ({ group, rows: work.filter(row => row.groupId === group.id || row.group === group.name) })).filter(item => item.rows.length)
  const owners = data.staff.filter(person => person.status === 'Đang làm').map(person => ({ person, rows: work.filter(row => row.ownerId === person.id) })).filter(item => item.rows.length).sort((a, b) => b.rows.length - a.rows.length).slice(0, 6)
  const maxOwnerCount = Math.max(1, ...owners.map(item => item.rows.length))
  const portfolio = [
    { label: 'Việc phát sinh', count: startedInPeriod.length, percent: startedInPeriod.length ? Math.round(completedNewInPeriod.length / startedInPeriod.length * 100) : 0, note: `${openNewAtCutoff.length} việc mới còn mở · ${openCarryoverAtCutoff.length} tồn trước còn mở · ${completedCarryoverInPeriod.length} tồn đã xử lý` },
    { label: 'Mục tiêu', count: goals.length, percent: goalProgress, note: `${goals.filter(row => row.status === 'Hoàn thành').length} mục tiêu đã hoàn tất` },
    { label: 'KPI đạt / vượt', count: kpis.length, percent: kpis.length ? Math.round(kpisMet / kpis.length * 100) : 0, note: kpis.length ? `${kpisMet}/${kpis.length} chỉ tiêu đạt hoặc vượt` : 'Chưa có chỉ tiêu trong kỳ' },
  ]
  const trendEnd = new Date(`${cutoffDate}T00:00:00`)
  const trendMonday = new Date(trendEnd)
  trendMonday.setDate(trendMonday.getDate() - ((trendMonday.getDay() || 7) - 1))
  const weeklyTrend = Array.from({ length: 8 }, (_, index) => {
    const start = new Date(trendMonday); start.setDate(start.getDate() - (7 - index) * 7)
    const end = new Date(start); end.setDate(end.getDate() + 6)
    const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    const startIso = iso(start); const endIso = iso(end)
    const visibleEnd = endIso > cutoffDate ? cutoffDate : endIso
    return { label: `${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')}`, count: data.work.filter(row => { const completedDate = workSnapshot(row, visibleEnd).completedDate; return !!completedDate && completedDate >= startIso && completedDate <= visibleEnd && (groupFilter === 'ALL' || row.groupId === groupFilter || row.group === data.workGroups.find(group => group.id === groupFilter)?.name) && (ownerFilter === 'ALL' || row.ownerId === ownerFilter) }).length }
  })
  const trendMax = Math.max(1, ...weeklyTrend.map(item => item.count))
  const hasTrendData = weeklyTrend.some(item => item.count > 0)
  const completionDelta = completedNewInPeriod.length - previousCompletedNew.length
  const overdueDelta = periodOverdueNew.length - previousOverdueNew.length

  if (data.loading) return <div className="space-y-5"><PageHeader title="Tổng quan báo cáo" description="Kết quả, tiến độ, hạn và các điểm cần quản lý xử lý."/><TableSkeleton rows={5} columns={4}/></div>

  return <div className="space-y-5">
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-4"><PageHeader className="w-full min-w-0 xl:w-auto" title="Tổng quan báo cáo" description="Kết quả, tiến độ, hạn và các điểm cần quản lý xử lý."/><div className="ml-auto flex w-full min-w-0 flex-wrap items-end justify-start gap-3 xl:w-auto xl:justify-end" ref={statusRef}><ReportPeriodPicker value={period} onChange={setPeriod}/><div className="relative" ref={filtersRef}><Button type="button" size="sm" className="h-11 px-4" variant={activeFilterCount ? 'default' : 'outline'} aria-expanded={filtersOpen} aria-haspopup="dialog" onClick={() => { setFiltersOpen(open => !open); setStatusOpen(false) }}><Filter className="mr-2 h-4 w-4"/>Lọc{activeFilterCount > 0 && <span className="ml-2 rounded-full bg-white/20 px-1.5 text-xs">{activeFilterCount}</span>}</Button>{filtersOpen && <div role="dialog" aria-label="Lọc phạm vi báo cáo" className="absolute right-0 top-12 z-30 w-[min(20rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"><div className="flex items-center justify-between"><div><p className="text-sm font-semibold text-slate-900">Lọc phạm vi phân tích</p><p className="mt-0.5 text-xs text-slate-500">Mặc định xem toàn hệ thống.</p></div><button type="button" aria-label="Đóng bộ lọc" onClick={() => setFiltersOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="h-4 w-4"/></button></div><label className="block text-xs font-medium text-slate-600">Nhóm công việc<Select className="mt-1" value={groupFilter} onChange={event => setGroupFilter(event.target.value)}><option value="ALL">Tất cả nhóm</option>{data.workGroups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</Select></label><label className="block text-xs font-medium text-slate-600">Người phụ trách<Select className="mt-1" value={ownerFilter} onChange={event => setOwnerFilter(event.target.value)}><option value="ALL">Tất cả nhân sự</option>{data.staff.filter(person => person.status === 'Đang làm').map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</Select></label><div className="flex justify-end border-t pt-3"><Button type="button" size="sm" variant="ghost" disabled={!activeFilterCount} onClick={() => { setGroupFilter('ALL'); setOwnerFilter('ALL') }}>Xóa bộ lọc</Button></div></div>}</div><div className="relative"><button type="button" aria-label={`Cảnh báo hiện tại: ${health.label}${activeAlerts.length ? `, ${activeAlerts.length} đầu việc cần chú ý` : ''}`} aria-expanded={statusOpen} aria-haspopup="dialog" onClick={() => { setStatusOpen(open => !open); setFiltersOpen(false) }} className={`relative grid h-11 w-11 place-items-center rounded-full border shadow-sm transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 ${bellTone}`}><BellRing className={`h-5 w-5 ${activeAlerts.length && !data.loadError && !supportLoadError ? 'motion-safe:animate-[bell-shake_1.8s_ease-in-out_infinite]' : ''}`} />{activeAlerts.length > 0 && <span className={`absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold text-white ${liveOverdue.length ? 'bg-red-700' : 'bg-amber-600'}`}>{activeAlerts.length > 99 ? '99+' : activeAlerts.length}</span>}</button>{statusOpen && <div role="dialog" aria-label="Chi tiết cảnh báo hiện tại" className="absolute right-0 top-12 z-30 w-[min(19rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-xl"><div className="flex items-start gap-3"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${bellTone}`}><BellRing className="h-4 w-4"/></span><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cảnh báo hiện tại</p><p className="mt-0.5 font-semibold text-slate-900">{health.label}</p></div><button type="button" aria-label="Đóng thông tin cảnh báo" onClick={() => setStatusOpen(false)} className="ml-auto rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100">×</button></div><dl className="mt-4 space-y-2 border-t pt-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-slate-500">Việc trễ hạn hiện tại</dt><dd className="text-right font-bold">{liveOverdue.length}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Yêu cầu cần hỗ trợ</dt><dd className="text-right font-bold">{currentSupportRequests.length}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Ngày kiểm tra</dt><dd className="text-right font-medium">{todayIso}</dd></div><div className="flex justify-between gap-3 border-t pt-2"><dt className="text-slate-500">Kỳ báo cáo đang xem</dt><dd className="text-right font-medium">{range.label}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Mốc chốt báo cáo</dt><dd className="text-right font-medium">{futurePeriod ? 'Chưa áp dụng' : cutoffDate}</dd></div></dl>{currentSupportRequests.length > 0 && <section className="mt-3 border-t pt-3"><p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Cần hỗ trợ</p><div className="mt-2 max-h-52 space-y-2 overflow-y-auto">{currentSupportRequests.slice(0, 6).map(row => { const latest = [...(row.updates ?? [])].filter(item => item.status === 'Cần hỗ trợ').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).pop(); return <div key={row.id} className="rounded-lg bg-amber-50 p-2 text-sm"><p className="font-semibold text-slate-900">{row.title}</p><p className="text-xs text-slate-500">{data.staff.find(person => person.id === row.ownerId)?.name ?? 'Chưa gán'} · {row.group}</p>{latest?.note && <p className="mt-1 line-clamp-2 text-xs text-amber-900">{latest.note}</p>}</div>})}</div><Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => navigate('/reports/work')}>Mở danh sách công việc</Button></section>}</div>}</div></div></div>
    {futurePeriod ? (
    <section className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>Kế hoạch công việc · {range.label}</CardTitle><p className="text-sm text-slate-500">{range.startDate} – {range.endDate}</p></CardHeader><CardContent className="space-y-3"><p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">Kỳ chưa bắt đầu. Chỉ hiển thị kế hoạch; chưa tính tiến độ, hoàn thành hoặc trễ hạn.</p>{futurePlanWork.length ? futurePlanWork.map(row => <div key={row.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 py-3 last:border-0"><div className="min-w-0"><b>{row.title}</b><p className="mt-1 text-xs text-slate-500">{row.group} · {data.staff.find(person => person.id === row.ownerId)?.name ?? 'Chưa gán'}</p></div><div className="shrink-0 text-right text-xs text-slate-500"><div>Bắt đầu {formatDate(row.startDate)}</div><div>Hạn dự kiến {formatDate(effectiveWorkDueDate(row, todayIso))}</div></div></div>) : <p className="py-5 text-center text-sm text-slate-500">Chưa có công việc được lên kế hoạch trong kỳ này.</p>}<Button size="sm" variant="outline" onClick={() => navigate('/reports/work')}>Mở công việc →</Button></CardContent></Card>
      <div className="space-y-4">
        <Card><CardHeader><CardTitle>Mục tiêu dự kiến</CardTitle></CardHeader><CardContent className="space-y-3">{plannedGoals.length ? plannedGoals.map(goal => <div key={goal.id} className="border-b border-slate-100 pb-3 last:border-0"><b>{goal.title}</b><p className="mt-1 text-xs text-slate-500">{goal.output} · {goal.owner || 'Chưa phân công'}</p></div>) : <p className="text-sm text-slate-500">Chưa có mục tiêu dự kiến.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Chỉ tiêu dự kiến</CardTitle></CardHeader><CardContent className="space-y-3">{plannedKpis.length ? Object.entries(REPORT_KPIS).map(([key, meta]) => { const rows = plannedKpis.filter(row => row.key === key); if (!rows.length) return null; const target = rows.reduce((sum, row) => sum + row.target, 0); return <div key={key} className="flex justify-between border-b border-slate-100 pb-2 text-sm last:border-0"><span>{meta.label}</span><b>{target} {meta.unit} · mục tiêu</b></div> }) : <p className="text-sm text-slate-500">Chưa có chỉ tiêu dự kiến.</p>}</CardContent></Card>
      </div>
    </section>
    ) : (
      <>
    {data.loadError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Không tải đủ dữ liệu báo cáo: {data.loadError}</p>}
    <Card className="border-slate-200 bg-white"><CardContent className="space-y-3 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tóm tắt điều hành</p><p className="mt-1 text-sm font-semibold text-slate-900">{range.label} · số liệu công việc chi tiết {groupFilter === 'ALL' && ownerFilter === 'ALL' ? 'toàn hệ thống' : 'theo bộ lọc đang chọn'}</p></div><span className="rounded-full border px-3 py-1 text-xs font-semibold text-slate-700">Mốc chốt {formatDate(cutoffDate)}</span></div><p className="text-sm leading-6 text-slate-700">Trong phạm vi công việc đang xem: <b>{startedInPeriod.length}</b> việc phát sinh, <b>{completedNewInPeriod.length}</b> việc mới hoàn thành; <b>{completedCarryoverInPeriod.length}</b> việc tồn từ kỳ trước đã xử lý (<b>{lateCarryoverCompleted}</b> hoàn thành trễ); <b>{openAtCutoff.length}</b> việc còn mở tại mốc chốt. Toàn hệ thống trong kỳ có <b>{periodOverdueNew.length}</b> việc mới trễ hạn và <b>{periodOverdueCarryover.length}</b> tồn kỳ trước vẫn trễ tại mốc chốt. {kpis.length ? <>KPI: <b>{kpisMet}/{kpis.length}</b> chỉ tiêu đạt hoặc vượt mục tiêu.</> : <b>Chưa có dữ liệu KPI trong kỳ.</b>}</p>{previousWork.length ? <p className="text-sm text-slate-700">So với {previousRange.label}: việc hoàn thành <b className={completionDelta >= 0 ? 'text-emerald-700' : 'text-red-700'}>{completionDelta > 0 ? `+${completionDelta}` : completionDelta}</b>; việc trễ hạn trong kỳ <b className={overdueDelta <= 0 ? 'text-emerald-700' : 'text-red-700'}>{overdueDelta > 0 ? `+${overdueDelta}` : overdueDelta}</b>.</p> : <p className="text-xs text-slate-500">Chưa có dữ liệu kỳ trước để so sánh.</p>}<p className="text-xs text-slate-500">Công việc chi tiết theo bộ lọc nhóm/người; thẻ việc mới trễ hạn tính toàn hệ thống trong kỳ; việc tồn kỳ trước hiển thị riêng; chuông tính trễ hạn hiện tại toàn hệ thống.</p></CardContent></Card>
    {activeFilterCount > 0 && <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-slate-500">Đang lọc:</span>{selectedGroupName && <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-800">Nhóm: {selectedGroupName}</span>}{selectedOwnerName && <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-800">Phụ trách: {selectedOwnerName}</span>}<Button type="button" size="sm" variant="ghost" onClick={() => { setGroupFilter('ALL'); setOwnerFilter('ALL') }}>Xóa lọc</Button></div>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(({ label, value, hint, icon: Icon, tone }) => <Card key={label}><CardContent className="flex min-h-24 items-center gap-3 p-4"><span className={'grid h-10 w-10 shrink-0 place-items-center rounded-xl ' + tone}><Icon className="h-5 w-5"/></span><div className="min-w-0"><div className="text-2xl font-bold tabular-nums">{data.loadError ? '—' : value}</div><div className="truncate text-xs font-medium text-slate-700">{label}</div><div className="truncate text-[11px] text-slate-500">{hint}</div></div></CardContent></Card>)}</section>
    <section className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>Kết quả theo hạng mục</CardTitle></CardHeader><CardContent className="space-y-5">{portfolio.map(item => <div key={item.label}><div className="mb-1 flex items-center justify-between gap-3 text-sm"><span className="font-semibold">{item.label} <span className="font-normal text-slate-500">· {item.count} mục</span></span><b>{item.count ? `${item.percent}%` : '—'}</b></div><Progress value={item.percent}/><p className="mt-1 text-xs text-slate-500">{item.note}</p></div>)}</CardContent></Card>
      <Card><CardHeader><CardTitle>Xu hướng hoàn thành · 8 tuần</CardTitle></CardHeader><CardContent>{hasTrendData ? <><svg className="h-48 w-full" viewBox="0 0 560 185" role="img" aria-label="Số công việc hoàn thành trong tám tuần"><line x1="30" x2="540" y1="145" y2="145" stroke="#cbd5e1"/>{[0, 1, 2, 3].map(index => { const y = 145 - index * 35; return <g key={index}><line x1="30" x2="540" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 4"/><text x="2" y={y + 4} fill="#64748b" fontSize="10">{Math.round(trendMax * index / 3)}</text></g> })}<polyline points={weeklyTrend.map((item, index) => `${35 + index * 70},${145 - item.count / trendMax * 105}`).join(' ')} fill="none" stroke="#4f46e5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{weeklyTrend.map((item, index) => { const x = 35 + index * 70; const y = 145 - item.count / trendMax * 105; return <g key={item.label}><circle cx={x} cy={y} r="4" fill="#4f46e5"/><text x={x} y="170" fill="#64748b" fontSize="10" textAnchor="middle">{item.label}</text><title>{item.label}: {item.count} việc hoàn thành</title></g> })}</svg><p className="text-xs text-slate-500">Số việc hoàn thành theo tuần, kết thúc tại {cutoffDate}.</p></> : <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">Chưa có dữ liệu hoàn thành trong tám tuần này.</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>Trạng thái công việc theo nhóm</CardTitle></CardHeader><CardContent className="space-y-4">{groupWork.length ? groupWork.map(({ group, rows }) => <div key={group.id}><div className="mb-1 flex justify-between text-sm"><b className="truncate">{group.name}</b><span className="text-xs text-slate-500">{rows.length} việc</span></div><div className="flex h-3 overflow-hidden rounded-full bg-slate-100">{[{ status: 'Hoàn thành', color: 'bg-emerald-500' }, { status: 'Đang thực hiện', color: 'bg-blue-500' }, { status: 'Chưa bắt đầu', color: 'bg-slate-300' }, { status: 'Trễ hạn', color: 'bg-red-600' }, { status: 'Cần hỗ trợ', color: 'bg-amber-500' }].map(part => { const count = rows.filter(row => row.status === part.status).length; return count ? <span key={part.status} title={`${part.status}: ${count}`} className={part.color} style={{ width: `${count / rows.length * 100}%` }} /> : null })}</div></div>) : <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">Chưa có đầu việc theo nhóm.</p>}</CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>KPI: thực tế so với mục tiêu</CardTitle><Button size="sm" variant="ghost" onClick={() => navigate('/reports/kpi')}>Chi tiết KPI →</Button></CardHeader><CardContent className="space-y-4">{Object.entries(REPORT_KPIS).map(([key, meta]) => { const rows = kpis.filter(row => row.key === key); if (!rows.length) return null; const target = rows.reduce((sum, row) => sum + row.target, 0); const actual = rows.reduce((sum, row) => sum + row.actual, 0); const percent = target ? Math.round(actual / target * 100) : 0; return <div key={key}><div className="mb-1 flex items-center justify-between gap-3 text-sm"><span className="truncate font-medium">{meta.label}</span><b className="shrink-0 tabular-nums">{actual}/{target} {meta.unit}</b></div><Progress value={Math.min(100, percent)}/>{percent > 100 && <p className="mt-1 text-right text-xs font-semibold text-emerald-700">Vượt chỉ tiêu {percent - 100}%</p>}</div> })}{!kpis.length && <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">Chưa có KPI trong kỳ.</p>}</CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Phân bổ công việc theo nhân sự</CardTitle><Button size="sm" variant="ghost" onClick={() => navigate('/reports/work')}>Xem danh sách →</Button></CardHeader><CardContent className="space-y-4">{owners.length ? owners.map(({ person, rows }) => { const done = rows.filter(row => row.status === 'Hoàn thành').length; return <div key={person.id}><div className="mb-1 flex items-center justify-between gap-3 text-sm"><span className="truncate font-medium">{person.name}</span><span className="shrink-0 text-xs text-slate-500">{done}/{rows.length} hoàn thành</span></div><div className="flex h-2 overflow-hidden rounded-full bg-slate-100"><span className="bg-emerald-500" style={{ width: `${done / maxOwnerCount * 100}%` }} /><span className="bg-blue-500" style={{ width: `${(rows.length - done) / maxOwnerCount * 100}%` }} /></div></div> }) : <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">Chưa có công việc được giao cho nhân sự trong kỳ.</p>}<div className="flex flex-wrap gap-4 border-t pt-3 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500"/>Hoàn thành</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-blue-500"/>Còn lại</span></div></CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Việc cần chú ý</CardTitle><Button size="sm" variant="ghost" onClick={() => navigate('/reports/work')}>Mở công việc →</Button></CardHeader><CardContent className="space-y-2">{[...overdue, ...work.filter(row => row.status === 'Cần hỗ trợ')].slice(0, 6).map(row => <div key={row.id} className="flex items-start justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0"><div><b>{row.title}</b><p className="text-xs text-slate-500">{row.group} · {data.staff.find(person => person.id === row.ownerId)?.name ?? 'Chưa gán'}</p></div><span className="text-xs font-semibold text-red-700">{row.status}</span></div>)}{!overdue.length && !work.some(row => row.status === 'Cần hỗ trợ') && <p className="text-sm text-slate-500">Không có việc trễ hạn hoặc cần hỗ trợ tại ngày chốt.</p>}</CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Vướng mắc & rủi ro mở</CardTitle><Button size="sm" variant="ghost" onClick={() => navigate('/reports/issues')}>Mở danh sách →</Button></CardHeader><CardContent className="space-y-2">{periodIssues.slice(0, 6).map(issue => <div key={issue.id} className="border-b border-slate-100 py-2 text-sm last:border-0"><div className="flex flex-wrap items-center justify-between gap-2"><b>{issue.title}</b><span className="text-xs font-semibold text-red-700">{issue.level}</span></div><p className="mt-1 text-xs text-slate-500">{issue.owner || 'Chưa phân công'} · Hạn {issue.dueDate || 'chưa đặt'} · {issue.proposal}</p></div>)}{!periodIssues.length && <p className="text-sm text-slate-500">Không có mục theo dõi mở trong kỳ.</p>}</CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Kế hoạch kỳ tiếp theo</CardTitle><Button size="sm" variant="ghost" onClick={() => navigate('/reports/work')}>Mở công việc →</Button></CardHeader><CardContent className="space-y-2"><p className="text-xs text-slate-500">{nextRange.startDate} – {nextRange.endDate}</p>{[...nextWork.map(row => ({ id: row.id, title: row.title, owner: data.staff.find(person => person.id === row.ownerId)?.name ?? 'Chưa gán', due: row.currentDueDate ?? row.originalDueDate })), ...nextActions.map(row => ({ id: row.id, title: row.title, owner: row.owner || 'Chưa phân công', due: row.dueDate }))].slice(0, 6).map(row => <div key={row.id} className="flex items-start justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0"><div><b>{row.title}</b><p className="text-xs text-slate-500">{row.owner}</p></div><span className="whitespace-nowrap text-xs text-slate-500">{row.due || 'Hạn chưa đặt'}</span></div>)}{!nextWork.length && !nextActions.length && <p className="text-sm text-slate-500">Chưa có công việc hoặc hành động được lên lịch cho kỳ tiếp theo.</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>Thành quả trong kỳ</CardTitle></CardHeader><CardContent className="space-y-2">{completedInPeriod.slice(0, 6).map(row => <div key={row.id} className="border-b border-slate-100 py-2 text-sm last:border-0"><b>{row.title}</b><p className="text-xs text-slate-500">{isCarryoverWork(row, range.startDate) ? 'Tồn từ kỳ trước' : 'Phát sinh trong kỳ'}{row.deadlineResult === 'Hoàn thành trễ' && row.effectiveDueDate ? ' · trễ hạn ' + workWeekLabel(row.effectiveDueDate) : ''} · {row.group} · hoàn thành {row.completedDate}</p></div>)}{!completedInPeriod.length && <p className="text-sm text-slate-500">Chưa có việc hoàn thành trong kỳ.</p>}</CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><div><CardTitle>Mục tiêu trong kỳ</CardTitle><p className="mt-1 text-xs text-slate-500">{goals.length} mục tiêu · tiến độ trung bình {goals.length ? `${goalProgress}%` : '—'}</p></div><Button size="sm" variant="ghost" onClick={() => navigate('/reports/goals')}>Mở mục tiêu →</Button></CardHeader><CardContent className="space-y-3">{goals.length ? goals.slice(0, 5).map(goal => <div key={goal.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0"><div className="mb-1 flex items-start justify-between gap-3 text-sm"><span className="font-medium">{goal.title}</span><span className="shrink-0 text-xs text-slate-500">{goal.progress}% · {goal.status}</span></div><Progress value={goal.progress}/><p className="mt-1 text-xs text-slate-500">{goal.owner || 'Chưa phân công'}</p></div>) : <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">Chưa có mục tiêu trong kỳ báo cáo.</p>}<p className="border-t pt-3 text-xs text-slate-500">KPI và mục tiêu chỉ tính theo kỳ dữ liệu tương ứng để tránh cộng lặp giữa tuần, tháng và quý.</p></CardContent></Card>
    </section>
      </>
    )}
  </div>
}
