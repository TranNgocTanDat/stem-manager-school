import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, Download, History, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react'
import { api, apiErrorMessage, resultOf } from '../../api/client'
import { exportReportExcel, loadSupportRequests, REPORT_STATUSES, type Work } from '../../api/reportWork'
import { useReportWork } from '../../components/reports/ReportWorkContext'
import { ReportPeriodPicker } from '../../components/reports/ReportPeriodPicker'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent } from '../../components/ui/card'
import { Dialog } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { PageHeader } from '../../components/ui/page-header'
import { Progress } from '../../components/ui/progress'
import { Select } from '../../components/ui/select'
import { TableSkeleton } from '../../components/ui/loading'
import { Textarea } from '../../components/ui/textarea'
import { confirmDialog } from '../../components/ui/confirm-dialog'
import { toast } from '../../components/ui/toast'
import { currentWorkPeriod, effectiveWorkDueDate, formatDate, isWorkInRangeAsOf, localDateISO, reportCutoffDate, reportPeriodPhase, workPeriodRange, workSnapshot, workWeekLabel, isCarryoverWork, type WorkPeriodType } from '../../utils/workPeriod'

type FormState = { title: string; description: string; expectedOutput: string; groupId: string; ownerId: string; startDate: string; originalDueDate: string; completedDate: string; progress: string; status: string; impact: string }
const today = () => localDateISO()
const current = currentWorkPeriod()
export default function ReportWorkPage() {
  const data = useReportWork()
  const [periodType, setPeriodType] = useState<WorkPeriodType>('week')
  const [year, setYear] = useState(current.year)
  const [periodIndex, setPeriodIndex] = useState(current.week)
  const [query, setQuery] = useState('')
  const [groupFilter, setGroupFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Work | null>(null)
  const [details, setDetails] = useState<Work | null>(null)
  const [supportRequests, setSupportRequests] = useState<Work[]>([])
  const [supportRequestsLoaded, setSupportRequestsLoaded] = useState(false)
  const [extending, setExtending] = useState<Work | null>(null)
  const [newDueDate, setNewDueDate] = useState('')
  const [extensionReason, setExtensionReason] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [adjustingDeadline, setAdjustingDeadline] = useState<Work | null>(null)
  const [adjustmentDueDate, setAdjustmentDueDate] = useState('')
  const [adjustmentReason, setAdjustmentReason] = useState('')
  const [form, setForm] = useState<FormState>({ title: '', description: '', expectedOutput: '', groupId: '', ownerId: '', startDate: today(), originalDueDate: today(), completedDate: '', progress: '0', status: 'Chưa bắt đầu', impact: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let active = true
    const refreshSupportRequests = async () => {
      try {
        const requests = await loadSupportRequests()
        if (active) { setSupportRequests(requests); setSupportRequestsLoaded(true) }
      } catch {
        // The page keeps using support statuses from the main work payload if this auxiliary request fails.
      }
    }
    void refreshSupportRequests()
    const timer = window.setInterval(() => { void refreshSupportRequests() }, 60_000)
    void api.get('/users/myInfo').then(response => {
      const user = resultOf<{ roles?: string[] }>(response.data)
      const roles = (user.roles ?? []).map(role => role.replace(/^ROLE_/i, '').trim().toUpperCase())
      if (active) setIsAdmin(roles.includes('ADMIN'))
    }).catch(() => { if (active) setIsAdmin(false) })
    return () => { active = false; window.clearInterval(timer) }
  }, [])
  const range = workPeriodRange(periodType, year, periodIndex)
  const todayDate = today()
  const phase = reportPeriodPhase(range.startDate, range.endDate, todayDate)
  const futurePeriod = phase === 'future'
  const closedPeriod = phase === 'past'
  const snapshotDate = reportCutoffDate(range.endDate, todayDate)
  const rows = useMemo(() => data.work.filter(work => isWorkInRangeAsOf(work, range.startDate, range.endDate, futurePeriod ? todayDate : snapshotDate))
    .filter(work => groupFilter === 'ALL' || work.groupId === groupFilter || work.group === data.workGroups.find(group => group.id === groupFilter)?.name)
    .filter(work => (work.title + ' ' + work.description + ' ' + work.expectedOutput + ' ' + work.group + ' ' + work.impact).toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))
    .map(work => ({ work, snapshot: futurePeriod ? null : workSnapshot(work, snapshotDate, { closedPeriod }) }))
    .filter(row => futurePeriod || statusFilter === 'ALL' || row.snapshot?.status === statusFilter)
    .sort((a, b) => (a.snapshot?.effectiveDueDate ?? effectiveWorkDueDate(a.work, snapshotDate) ?? '').localeCompare(b.snapshot?.effectiveDueDate ?? effectiveWorkDueDate(b.work, snapshotDate) ?? '') || a.work.title.localeCompare(b.work.title, 'vi')),
  [data.work, data.workGroups, range.startDate, range.endDate, snapshotDate, futurePeriod, closedPeriod, todayDate, groupFilter, query, statusFilter])
  const currentSupportRequests = (supportRequestsLoaded ? supportRequests : data.work.filter(work => work.status === 'Cần hỗ trợ')).sort((a, b) => (a.currentDueDate ?? '').localeCompare(b.currentDueDate ?? '') || a.title.localeCompare(b.title, 'vi'))
  const stats = futurePeriod
    ? { total: rows.length, completed: '—', carryoverCompleted: 0, carryoverLateCompleted: 0, carryoverLateOpen: 0, late: '—', changes: '—', extensionCount: 0, shorteningCount: 0, resetCount: 0, adjustmentCount: 0 }
    : (() => {
      const deadlineChanges = rows.flatMap(row => row.work.extensions ?? [])
      const inPeriod = (item: NonNullable<Work['extensions']>[number]) => item.createdAt.slice(0, 10) >= range.startDate && item.createdAt.slice(0, 10) <= snapshotDate
      const extensionCount = deadlineChanges.filter(item => inPeriod(item) && (item.changeType === undefined || item.changeType === 'EXTENSION')).length
      const shorteningCount = deadlineChanges.filter(item => inPeriod(item) && item.changeType === 'SHORTENING').length
      const resetCount = deadlineChanges.filter(item => inPeriod(item) && item.changeType === 'RESET').length
      const adjustmentCount = deadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION').length
      const completedThisPeriod = rows.filter(row => !!row.snapshot?.completedDate && row.snapshot.completedDate >= range.startDate && row.snapshot.completedDate <= snapshotDate)
      const completedNew = completedThisPeriod.filter(row => !isCarryoverWork(row.work, range.startDate)).length
      const completedCarryover = completedThisPeriod.filter(row => isCarryoverWork(row.work, range.startDate))
      const carryoverLateOpen = rows.filter(row => isCarryoverWork(row.work, range.startDate) && row.snapshot?.status === 'Trễ hạn').length
      const lateNew = rows.filter(row => !isCarryoverWork(row.work, range.startDate) && row.snapshot?.status === 'Trễ hạn').length
      return { total: rows.length, completed: completedNew, carryoverCompleted: completedCarryover.length, carryoverLateCompleted: completedCarryover.filter(row => row.snapshot?.deadlineResult === 'Hoàn thành trễ').length, carryoverLateOpen, late: lateNew, changes: extensionCount + shorteningCount + resetCount + adjustmentCount, extensionCount, shorteningCount, resetCount, adjustmentCount }
    })()


  const startCreate = () => {
    setEditing(null); setError('')
    setForm({ title: '', description: '', expectedOutput: '', groupId: data.workGroups.find(item => item.active)?.id ?? '', ownerId: data.staff.find(item => item.status === 'Đang làm')?.id ?? '', startDate: today(), originalDueDate: today(), completedDate: '', progress: '0', status: 'Chưa bắt đầu', impact: '' })
    setOpen(true)
  }
  const startEdit = (work: Work) => {
    setEditing(work); setError('')
    const fallbackMonth = work.period || today().slice(0, 7)
    const fallbackDue = new Date(Number(fallbackMonth.slice(0, 4)), Number(fallbackMonth.slice(5, 7)), 0)
    const fallbackDueISO = `${fallbackDue.getFullYear()}-${String(fallbackDue.getMonth() + 1).padStart(2, '0')}-${String(fallbackDue.getDate()).padStart(2, '0')}`
    setForm({ title: work.title, description: work.description ?? '', expectedOutput: work.expectedOutput ?? '', groupId: work.groupId ?? '', ownerId: work.ownerId, startDate: work.startDate ?? `${fallbackMonth}-01`, originalDueDate: work.originalDueDate ?? fallbackDueISO, completedDate: work.completedDate ?? (work.status === 'Hoàn thành' ? today() : ''), progress: String(work.progress), status: work.status === 'Trễ hạn' ? 'Đang thực hiện' : work.status, impact: work.impact ?? '' })
    setOpen(true)
  }
  const save = async (event: FormEvent) => {
    event.preventDefault(); setError('')
    if (!form.groupId || !form.ownerId) { setError('Vui lòng chọn nhóm công việc và người phụ trách.'); return }
    if (form.originalDueDate < form.startDate) { setError('Hạn hoàn thành phải cùng ngày hoặc sau ngày bắt đầu.'); return }
    if (form.status === 'Hoàn thành' && !form.completedDate) { setError('Vui lòng nhập ngày hoàn thành thực tế.'); return }
    if (form.status === 'Hoàn thành' && form.completedDate < form.startDate) { setError('Ngày hoàn thành không được trước ngày bắt đầu.'); return }
    if (form.status === 'Hoàn thành' && form.completedDate > today()) { setError('Ngày hoàn thành không được ở tương lai.'); return }
    const group = data.workGroups.find(item => item.id === form.groupId)
    if (!group) { setError('Nhóm công việc không hợp lệ.'); return }
    const body: Work = {
      id: editing?.id ?? '', period: `${form.startDate.slice(0, 7)}`, group: group.name, groupId: group.id,
      title: form.title.trim(), description: form.description.trim(), expectedOutput: form.expectedOutput.trim(), ownerId: form.ownerId, progress: Number(form.progress), status: form.status as Work['status'], impact: form.impact.trim(),
      startDate: form.startDate, originalDueDate: editing?.originalDueDate ?? form.originalDueDate,
      currentDueDate: editing?.currentDueDate ?? form.originalDueDate, completedDate: form.status === 'Hoàn thành' ? form.completedDate : null,
    }
    setSaving(true)
    try {
      await data.save('work', body)
      if (editing) {
        setSupportRequests(current => body.status === 'Cần hỗ trợ'
          ? current.map(item => item.id === editing.id ? { ...item, ...body } : item)
          : current.filter(item => item.id !== editing.id))
        setSupportRequestsLoaded(true)
      } else if (body.status === 'Cần hỗ trợ') {
        void loadSupportRequests().then(requests => { setSupportRequests(requests); setSupportRequestsLoaded(true) }).catch(() => {})
      }
      setOpen(false)
      const completedOutsideSelectedPeriod = form.status === 'Hoàn thành' && (form.completedDate < range.startDate || form.completedDate > range.endDate)
      if (completedOutsideSelectedPeriod) {
        const [completedYear, completedMonth, completedDay] = form.completedDate.split('-').map(Number)
        if (periodType === 'week') {
          const completedWeek = currentWorkPeriod(new Date(completedYear, completedMonth - 1, completedDay, 12))
          setYear(completedWeek.year); setPeriodIndex(completedWeek.week)
        } else {
          setYear(completedYear)
          setPeriodIndex(periodType === 'month' ? completedMonth : periodType === 'quarter' ? Math.ceil(completedMonth / 3) : 1)
        }
        toast('Đã lưu và chuyển đến kỳ chứa ngày hoàn thành thực tế.')
      } else toast(editing ? 'Đã cập nhật công việc và lưu lịch sử tiến độ.' : 'Đã tạo công việc.')
    }
    catch (e) { setError(apiErrorMessage(e)); toast('Không lưu được công việc.', 'error') }
    finally { setSaving(false) }
  }
  const remove = async (work: Work) => {
    if (!await confirmDialog({ title: 'Xóa công việc?', description: `“${work.title}” và lịch sử cập nhật/thay đổi hạn sẽ bị xóa.`, confirmLabel: 'Xóa công việc' })) return
    try { await data.remove('work', work); toast('Đã xóa công việc.') } catch (e) { toast(apiErrorMessage(e), 'error') }
  }
  const changeDeadline = async (event: FormEvent) => {
    event.preventDefault()
    if (!extending) return
    if (!newDueDate || !extensionReason.trim()) { setError('Nhập hạn mới và lý do thay đổi hạn.'); return }
    if (extending.startDate && newDueDate < extending.startDate) { setError('Hạn mới không được trước ngày bắt đầu.'); return }
    if (newDueDate === extending.currentDueDate) { setError('Hạn mới đang giống hạn hiện tại.'); return }
    setSaving(true); setError('')
    try { const changeLabel = newDueDate < extending.originalDueDate ? 'rút ngắn hạn' : newDueDate > extending.originalDueDate ? 'gia hạn' : 'khôi phục hạn ban đầu'; await data.changeDeadline(extending, newDueDate, extensionReason); setExtending(null); toast('Đã ' + changeLabel + ' và lưu lịch sử hạn hoàn thành.') }
    catch (e) { setError(apiErrorMessage(e)); toast(apiErrorMessage(e), 'error') }
    finally { setSaving(false) }
  }
  const adjustDeadline = async (event: FormEvent) => {
    event.preventDefault()
    if (!adjustingDeadline) return
    if (!adjustmentDueDate || !adjustmentReason.trim()) { setError('Nhập hạn điều chỉnh và lý do bắt buộc.'); return }
    if (adjustingDeadline.completedDate && adjustmentDueDate < adjustingDeadline.completedDate) {
      setError('Hạn điều chỉnh phải cùng ngày hoặc sau ngày hoàn thành thực tế.'); return
    }
    setSaving(true); setError('')
    try {
      await data.adjustCompletedDeadline(adjustingDeadline, adjustmentDueDate, adjustmentReason)
      setAdjustingDeadline(null)
      toast('Đã điều chỉnh hạn và lưu lý do, người thực hiện vào lịch sử.')
    } catch (e) { setError(apiErrorMessage(e)); toast(apiErrorMessage(e), 'error') }
    finally { setSaving(false) }
  }
  const downloadExcel = async () => {
    try {
      const blob = await exportReportExcel(`${year}-${String(new Date(`${range.startDate}T00:00:00`).getMonth() + 1).padStart(2, '0')}`, { startDate: range.startDate, endDate: range.endDate, cutoffDate: snapshotDate })
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `cong-viec-${range.startDate}-${range.endDate}.xlsx`; anchor.click(); URL.revokeObjectURL(url); toast('Đã xuất báo cáo công việc.')
    } catch (e) { toast(apiErrorMessage(e), 'error') }
  }
  const statusBadge = (status: string) => <Badge variant={status === 'Hoàn thành' ? 'secondary' : status === 'Trễ hạn' ? 'destructive' : 'outline'}>{status}</Badge>

  const metrics = futurePeriod ? [
    { label: 'Công việc dự kiến', value: stats.total },
  ] : [
    { label: 'Công việc', value: stats.total },
    { label: 'Hoàn thành việc mới', value: stats.completed, hint: stats.carryoverCompleted + ' tồn kỳ trước đã xong · ' + stats.carryoverLateCompleted + ' hoàn thành trễ' },
    { label: 'Việc mới trễ hạn tại ngày chốt', value: stats.late, hint: stats.carryoverLateOpen + ' tồn kỳ trước vẫn trễ' },
    { label: 'Thay đổi hạn', value: stats.changes, hint: stats.extensionCount + ' gia hạn · ' + stats.shorteningCount + ' rút ngắn · ' + stats.resetCount + ' khôi phục · ' + stats.adjustmentCount + ' điều chỉnh ADMIN' },
  ]
  const hasFilters = !!query || groupFilter !== 'ALL' || (!futurePeriod && statusFilter !== 'ALL')
  const clearFilters = () => { setQuery(''); setGroupFilter('ALL'); setStatusFilter('ALL') }

  return <div className="space-y-4">
    <PageHeader title="Công việc" description="Theo dõi tiến độ, hạn hoàn thành và các lần đổi hạn." actions={<><Button size="sm" variant="outline" onClick={() => void downloadExcel()}><Download className="h-4 w-4"/>Xuất Excel</Button><Button size="sm" onClick={startCreate}><Plus className="h-4 w-4"/>{futurePeriod ? 'Thêm kế hoạch' : 'Thêm công việc'}</Button></>} />
    {currentSupportRequests.length > 0 && <Card className="border-amber-200 bg-amber-50/60"><CardContent className="space-y-3 p-4"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-amber-950">Yêu cầu cần hỗ trợ</h2><p className="text-sm text-amber-800">{currentSupportRequests.length} công việc đang chờ quản lý xem xét, không phụ thuộc kỳ lọc.</p></div><Badge variant="destructive">{currentSupportRequests.length}</Badge></div><div className="space-y-2">{currentSupportRequests.slice(0, 5).map(work => { const latest = [...(work.updates ?? [])].filter(item => item.status === 'Cần hỗ trợ').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).pop(); return <div key={work.id} className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"><button type="button" className="min-w-0 text-left" onClick={() => setDetails(work)}><span className="block truncate text-sm font-semibold text-slate-900">{work.title}</span><span className="block text-xs text-slate-500">{work.group} · {data.staff.find(person => person.id === work.ownerId)?.name ?? 'Chưa gán'}{latest?.note ? ` · ${latest.note}` : ''}</span></button><Button size="sm" variant="outline" className="shrink-0" onClick={() => startEdit(work)}>Xử lý yêu cầu</Button></div>})}</div>{currentSupportRequests.length > 5 && <p className="text-right text-xs text-amber-800">Còn {currentSupportRequests.length - 5} yêu cầu khác.</p>}</CardContent></Card>}
    <Card>
      <CardContent className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-3">
          <ReportPeriodPicker value={{ type: periodType, year, index: periodIndex }} onChange={selected => { setPeriodType(selected.type); setYear(selected.year); setPeriodIndex(selected.index) }}/>
          <div className="ml-auto flex items-center gap-2 pb-0.5">
            <span className={`rounded-full px-3 py-2 text-xs font-medium ${futurePeriod ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
              {futurePeriod ? `Kế hoạch · ${range.label}` : `Chốt đến ${formatDate(snapshotDate)}`}
            </span>
            <Button size="icon" className="h-9 w-9" variant="outline" title="Tải lại dữ liệu" aria-label="Tải lại dữ liệu công việc" onClick={() => { void data.refresh(); void loadSupportRequests().then(requests => { setSupportRequests(requests); setSupportRequestsLoaded(true) }).catch(() => {}) }}><RefreshCw className="h-4 w-4"/></Button>
          </div>
        </div>
        <div className={`grid items-end gap-2 sm:grid-cols-2 ${futurePeriod ? 'xl:grid-cols-[minmax(260px,1fr)_220px_auto]' : 'xl:grid-cols-[minmax(260px,1fr)_220px_220px_auto]'}`}>
          <label className="text-xs font-medium text-slate-600">Tìm công việc<Input className="mt-1" aria-label="Tìm công việc" placeholder="Tên hoặc nội dung công việc…" value={query} onChange={event => setQuery(event.target.value)}/></label>
          <label className="text-xs font-medium text-slate-600">Nhóm công việc<Select className="mt-1" aria-label="Lọc nhóm công việc" value={groupFilter} onChange={event => setGroupFilter(event.target.value)}><option value="ALL">Tất cả nhóm</option>{data.workGroups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</Select></label>
          {!futurePeriod && <label className="text-xs font-medium text-slate-600">Trạng thái<Select className="mt-1" aria-label="Lọc trạng thái" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">Tất cả trạng thái</option>{REPORT_STATUSES.map(status => <option key={status}>{status}</option>)}</Select></label>}
          {hasFilters && <Button size="sm" className="w-full xl:w-auto" variant="ghost" onClick={clearFilters}><X className="h-4 w-4"/>Xóa lọc</Button>}
        </div>
      </CardContent>
    </Card>

    <section className={futurePeriod ? 'grid grid-cols-1 gap-3 sm:max-w-xs' : 'grid grid-cols-2 gap-3 xl:grid-cols-4'}>
      {metrics.map(metric => <Card key={metric.label}><CardContent className="p-3 sm:p-3.5"><p className="text-xs text-slate-500">{metric.label}</p><p className={`mt-0.5 text-xl font-semibold ${metric.label === 'Trễ hạn tại ngày chốt' && Number(metric.value) > 0 ? 'text-red-700' : 'text-slate-900'}`}>{metric.value}</p>{'hint' in metric && <p className="mt-0.5 text-[11px] text-slate-500">{metric.hint}</p>}</CardContent></Card>)}
    </section>
    {futurePeriod && <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-900">Kỳ chưa bắt đầu; chỉ xem và chỉnh kế hoạch, chưa tính tiến độ hoặc trễ hạn.</p>}

    {data.loading ? <TableSkeleton rows={6} columns={futurePeriod ? 5 : 6}/> : <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><div><h2 className="text-sm font-semibold text-slate-900">Danh sách công việc</h2><p className="mt-0.5 text-xs text-slate-500">{futurePeriod ? 'Kế hoạch dự kiến' : `Trạng thái và hạn được tính đến ${formatDate(snapshotDate)}`}</p></div><Badge variant="outline">{rows.length} việc</Badge></div>
      {rows.length ? <>
      <div className="hidden w-full xl:block"><table className="w-full table-fixed text-left text-sm">
        <colgroup>{(futurePeriod ? ['27%', '14%', '23%', '18%', '18%'] : ['20%', '13%', '17%', '16%', '16%', '18%']).map((width, index) => <col key={index} style={{ width }}/>)}</colgroup>
        <thead className="bg-slate-50 text-xs text-slate-600"><tr>{(futurePeriod ? ['Công việc', 'Phụ trách', 'Thời gian dự kiến', 'Tình trạng', 'Thao tác'] : ['Công việc', 'Phụ trách', 'Thời gian', 'Tiến độ & trạng thái', 'Kết quả hạn', 'Thao tác']).map(label => <th key={label} className="px-2 py-2.5 font-medium sm:px-3">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map(({ work, snapshot }) => {
          const dueDate = futurePeriod ? effectiveWorkDueDate(work, todayDate) : snapshot?.effectiveDueDate
          const hasRevisedDueDate = !!dueDate && dueDate !== work.originalDueDate
          const visibleDeadlineChanges = futurePeriod ? [] : (work.extensions ?? []).filter(item => item.changeType === 'ADMIN_CORRECTION' || item.createdAt.slice(0, 10) <= snapshotDate)
          const deadlineChangeSummary = [
            visibleDeadlineChanges.filter(item => item.changeType === undefined || item.changeType === 'EXTENSION').length ? visibleDeadlineChanges.filter(item => item.changeType === undefined || item.changeType === 'EXTENSION').length + ' gia hạn' : '',
            visibleDeadlineChanges.filter(item => item.changeType === 'SHORTENING').length ? visibleDeadlineChanges.filter(item => item.changeType === 'SHORTENING').length + ' rút ngắn' : '',
            visibleDeadlineChanges.filter(item => item.changeType === 'RESET').length ? visibleDeadlineChanges.filter(item => item.changeType === 'RESET').length + ' khôi phục' : '',
            visibleDeadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION').length ? visibleDeadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION').length + ' điều chỉnh ADMIN' : '',
          ].filter(Boolean).join(' · ')
          return <tr key={work.id} className="align-middle hover:bg-red-50/30">
            <td className="min-w-0 px-2 py-3 sm:px-3"><p className="truncate font-semibold text-slate-900" title={work.title}>{work.title}</p>{!futurePeriod && isCarryoverWork(work, range.startDate) && <span className="mt-1 inline-flex max-w-full truncate rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">Tồn từ kỳ trước</span>}<p className="mt-1 truncate text-xs text-slate-500" title={`${work.group}${work.impact ? ` · ${work.impact}` : ''}`}>{work.group}{!futurePeriod && work.impact ? ` · ${work.impact}` : ''}</p></td>
            <td className="min-w-0 px-2 py-3 sm:px-3"><span className="block truncate" title={data.staff.find(person => person.id === work.ownerId)?.name ?? 'Không rõ'}>{data.staff.find(person => person.id === work.ownerId)?.name ?? 'Không rõ'}</span></td>
            <td className="min-w-0 px-2 py-3 text-xs sm:px-3"><span className="break-words">{formatDate(work.startDate)} → {formatDate(dueDate)}</span>{hasRevisedDueDate && <span className="mt-1 block break-words text-slate-500">Hạn ban đầu {formatDate(work.originalDueDate)}</span>}{deadlineChangeSummary && <span className="mt-1 block break-words text-amber-700">{deadlineChangeSummary}</span>}</td>
            {futurePeriod ? <td className="min-w-0 px-2 py-3 sm:px-3"><Badge variant="outline">Kế hoạch</Badge></td> : <><td className="min-w-0 px-2 py-3 sm:px-3"><Progress value={snapshot?.progress ?? 0}/><div className="mt-1.5 flex flex-wrap items-center justify-between gap-1"><span className="text-xs text-slate-500">{snapshot?.progress ?? 0}%</span>{snapshot && statusBadge(snapshot.status)}</div></td><td className="min-w-0 px-2 py-3 text-xs sm:px-3"><span className="break-words font-medium text-slate-700">{snapshot?.deadlineResult}</span>{(snapshot?.deadlineResult === 'Hoàn thành trễ' || snapshot?.status === 'Trễ hạn') && snapshot.effectiveDueDate && <span className="mt-1 block break-words text-amber-700">Hạn thuộc {workWeekLabel(snapshot.effectiveDueDate)}</span>}{snapshot?.completedDate && <span className="mt-1 block break-words text-slate-500">Hoàn thành {formatDate(snapshot.completedDate)}</span>}</td></>}
            <td className="min-w-0 px-2 py-3 text-right sm:px-3"><div className="ml-auto flex w-fit flex-nowrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 p-1">
              {!futurePeriod && <Button size="icon" className="h-7 w-7 rounded-md" variant="ghost" title="Chi tiết và lịch sử" aria-label={`Chi tiết và lịch sử: ${work.title}`} onClick={() => setDetails(work)}><History className="h-3.5 w-3.5"/></Button>}
              {isAdmin && !futurePeriod && snapshot?.status === 'Hoàn thành' && snapshot.deadlineResult === 'Hoàn thành trễ' && <Button size="icon" className="h-7 w-7 rounded-md text-red-700" variant="outline" title="Điều chỉnh hạn bởi ADMIN" aria-label={`Điều chỉnh hạn đã hoàn thành: ${work.title}`} onClick={() => { setAdjustingDeadline({ ...work, completedDate: snapshot.completedDate ?? work.completedDate }); setAdjustmentDueDate(snapshot.completedDate ?? work.completedDate ?? ''); setAdjustmentReason(''); setError('') }}><ShieldCheck className="h-3.5 w-3.5"/></Button>}
              <Button size="icon" className="h-7 w-7 rounded-md" variant="outline" title={futurePeriod ? 'Sửa kế hoạch' : 'Cập nhật công việc'} aria-label={futurePeriod ? `Sửa kế hoạch: ${work.title}` : `Cập nhật công việc: ${work.title}`} onClick={() => startEdit(work)}><Pencil className="h-3.5 w-3.5"/></Button>
              {(futurePeriod || snapshot?.status !== 'Hoàn thành') && <Button size="icon" className="h-7 w-7 rounded-md" variant="outline" title={futurePeriod ? 'Điều chỉnh thời hạn' : 'Đổi hạn công việc'} aria-label={futurePeriod ? `Điều chỉnh thời hạn: ${work.title}` : `Đổi hạn công việc: ${work.title}`} onClick={() => { setExtending(work); setNewDueDate(work.currentDueDate); setExtensionReason(''); setError('') }}><CalendarClock className="h-3.5 w-3.5"/></Button>}
              <Button size="icon" className="h-7 w-7 rounded-md text-red-700" variant="ghost" title="Xóa công việc" aria-label={`Xóa công việc: ${work.title}`} onClick={() => void remove(work)}><Trash2 className="h-3.5 w-3.5"/></Button>
            </div></td>
          </tr>
        })}</tbody>
      </table></div>
      <div className="space-y-3 p-3 xl:hidden">{rows.map(({ work, snapshot }) => {
        const dueDate = futurePeriod ? effectiveWorkDueDate(work, todayDate) : snapshot?.effectiveDueDate
        const hasRevisedDueDate = !!dueDate && dueDate !== work.originalDueDate
        const visibleDeadlineChanges = futurePeriod ? [] : (work.extensions ?? []).filter(item => item.changeType === 'ADMIN_CORRECTION' || item.createdAt.slice(0, 10) <= snapshotDate)
        const deadlineChangeSummary = [
          visibleDeadlineChanges.filter(item => item.changeType === undefined || item.changeType === 'EXTENSION').length ? visibleDeadlineChanges.filter(item => item.changeType === undefined || item.changeType === 'EXTENSION').length + ' gia hạn' : '',
          visibleDeadlineChanges.filter(item => item.changeType === 'SHORTENING').length ? visibleDeadlineChanges.filter(item => item.changeType === 'SHORTENING').length + ' rút ngắn' : '',
          visibleDeadlineChanges.filter(item => item.changeType === 'RESET').length ? visibleDeadlineChanges.filter(item => item.changeType === 'RESET').length + ' khôi phục' : '',
          visibleDeadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION').length ? visibleDeadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION').length + ' điều chỉnh ADMIN' : '',
        ].filter(Boolean).join(' · ')
        return <article key={work.id} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
          <div className="min-w-0">
            <p className="break-words font-semibold text-slate-900">{work.title}</p>
            {!futurePeriod && isCarryoverWork(work, range.startDate) && <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">Tồn từ kỳ trước</span>}
            <p className="mt-1 break-words text-xs text-slate-500">{work.group}{!futurePeriod && work.impact ? ` · ${work.impact}` : ''}</p>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <div className="min-w-0"><p className="text-xs text-slate-500">Phụ trách</p><p className="break-words">{data.staff.find(person => person.id === work.ownerId)?.name ?? 'Không rõ'}</p></div>
            <div className="min-w-0"><p className="text-xs text-slate-500">Thời gian{futurePeriod ? ' dự kiến' : ''}</p><p className="break-words">{formatDate(work.startDate)} → {formatDate(dueDate)}</p>
              {hasRevisedDueDate && <p className="mt-0.5 text-xs text-slate-500">Hạn ban đầu {formatDate(work.originalDueDate)}</p>}
            </div>
          </div>
          {futurePeriod ? <div><Badge variant="outline">Kế hoạch</Badge></div> : <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs"><span className="text-slate-500">Tiến độ · {snapshot?.progress ?? 0}%</span>{snapshot && statusBadge(snapshot.status)}</div>
            <Progress value={snapshot?.progress ?? 0}/>
            <p className="break-words text-xs font-medium text-slate-700">{snapshot?.deadlineResult}{(snapshot?.deadlineResult === 'Hoàn thành trễ' || snapshot?.status === 'Trễ hạn') && snapshot.effectiveDueDate ? ` · Hạn thuộc ${workWeekLabel(snapshot.effectiveDueDate)}` : ''}</p>
            {snapshot?.completedDate && <p className="text-xs text-slate-500">Hoàn thành {formatDate(snapshot.completedDate)}</p>}
          </div>}
          {deadlineChangeSummary && <p className="break-words text-xs text-amber-700">{deadlineChangeSummary}</p>}
          <div className="flex flex-wrap justify-end gap-1 border-t border-slate-100 pt-2">
            {!futurePeriod && <Button size="icon" className="h-8 w-8" variant="ghost" title="Chi tiết và lịch sử" aria-label={`Chi tiết và lịch sử: ${work.title}`} onClick={() => setDetails(work)}><History className="h-4 w-4"/></Button>}
            {isAdmin && !futurePeriod && snapshot?.status === 'Hoàn thành' && snapshot.deadlineResult === 'Hoàn thành trễ' && <Button size="icon" className="h-8 w-8 text-red-700" variant="outline" title="Điều chỉnh hạn bởi ADMIN" aria-label={`Điều chỉnh hạn đã hoàn thành: ${work.title}`} onClick={() => { setAdjustingDeadline({ ...work, completedDate: snapshot.completedDate ?? work.completedDate }); setAdjustmentDueDate(snapshot.completedDate ?? work.completedDate ?? ''); setAdjustmentReason(''); setError('') }}><ShieldCheck className="h-4 w-4"/></Button>}
            <Button size="icon" className="h-8 w-8" variant="outline" title={futurePeriod ? 'Sửa kế hoạch' : 'Cập nhật công việc'} aria-label={futurePeriod ? `Sửa kế hoạch: ${work.title}` : `Cập nhật công việc: ${work.title}`} onClick={() => startEdit(work)}><Pencil className="h-4 w-4"/></Button>
            {(futurePeriod || snapshot?.status !== 'Hoàn thành') && <Button size="icon" className="h-8 w-8" variant="outline" title={futurePeriod ? 'Điều chỉnh thời hạn' : 'Đổi hạn công việc'} aria-label={futurePeriod ? `Điều chỉnh thời hạn: ${work.title}` : `Đổi hạn công việc: ${work.title}`} onClick={() => { setExtending(work); setNewDueDate(work.currentDueDate); setExtensionReason(''); setError('') }}><CalendarClock className="h-4 w-4"/></Button>}
            <Button size="icon" className="h-8 w-8 text-red-700" variant="ghost" title="Xóa công việc" aria-label={`Xóa công việc: ${work.title}`} onClick={() => void remove(work)}><Trash2 className="h-4 w-4"/></Button>
          </div>
        </article>
      })}</div>
      </> : <div className="p-10 text-center"><p className="font-medium text-slate-900">Không có công việc phù hợp</p><p className="mt-1 text-sm text-slate-500">Thử đổi kỳ hoặc xóa bộ lọc để xem thêm kết quả.</p>{hasFilters && <Button className="mt-3" size="sm" variant="outline" onClick={clearFilters}>Xóa bộ lọc</Button>}</div>}
    </Card>}

    <Dialog open={open} title={futurePeriod ? (editing ? 'Sửa kế hoạch' : 'Thêm kế hoạch') : (editing ? 'Cập nhật công việc' : 'Thêm công việc')} description={futurePeriod ? "Chỉnh nội dung và thời hạn dự kiến của công việc." : "Các thay đổi tiến độ sẽ được lưu vào lịch sử để đối chiếu từng kỳ."} onOpenChange={value => { if (!saving) setOpen(value) }}><form className="space-y-4" onSubmit={event => void save(event)}><div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">Tên công việc *<Input className="mt-1" required maxLength={500} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })}/></label>
      <label className="text-sm font-medium">Nhóm công việc *<Select className="mt-1" required value={form.groupId} onChange={event => setForm({ ...form, groupId: event.target.value })}><option value="">Chọn nhóm</option>{data.workGroups.filter(group => group.active).map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</Select></label>
      <label className="text-sm font-medium">Người phụ trách *<Select className="mt-1" required value={form.ownerId} onChange={event => setForm({ ...form, ownerId: event.target.value })}><option value="">Chọn người phụ trách</option>{data.staff.filter(person => person.status === 'Đang làm').map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</Select></label>
      <label className="text-sm font-medium">Ngày bắt đầu *<Input className="mt-1" type="date" required value={form.startDate} onChange={event => setForm({ ...form, startDate: event.target.value })}/></label>
      <label className="text-sm font-medium">Hạn hoàn thành ban đầu *<Input className="mt-1" type="date" required disabled={!!editing} value={form.originalDueDate} onChange={event => setForm({ ...form, originalDueDate: event.target.value })}/>{editing && <small className="mt-1 block text-slate-500">Hạn hiện tại: {formatDate(editing.currentDueDate)} · Dùng nút Đổi hạn để rút ngắn hoặc gia hạn và lưu lý do.</small>}</label>
      <label className="text-sm font-medium sm:col-span-2">Mô tả công việc<Textarea className="mt-1" rows={3} maxLength={2000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="Mục đích, phạm vi hoặc hướng dẫn thực hiện…"/></label>
      <label className="text-sm font-medium sm:col-span-2">Đầu ra mong đợi<Textarea className="mt-1" rows={2} maxLength={1500} value={form.expectedOutput} onChange={event => setForm({ ...form, expectedOutput: event.target.value })} placeholder="Kết quả hoặc tiêu chí để xác định công việc hoàn tất…"/></label>
      {!futurePeriod && <label className="text-sm font-medium">Tiến độ (%)<Input className="mt-1" type="number" min={0} max={100} value={form.progress} onChange={event => setForm({ ...form, progress: event.target.value })}/></label>}
      {!futurePeriod && <label className="text-sm font-medium">Trạng thái<Select className="mt-1" value={form.status} onChange={event => setForm({ ...form, status: event.target.value, completedDate: event.target.value === 'Hoàn thành' ? form.completedDate || today() : '' })}>{REPORT_STATUSES.filter(status => status !== 'Trễ hạn').map(status => <option key={status}>{status}</option>)}</Select></label>}
      {!futurePeriod && form.status === 'Hoàn thành' && <label className="text-sm font-medium">Ngày hoàn thành thực tế *<Input className="mt-1" type="date" required min={form.startDate} max={today()} value={form.completedDate} onChange={event => setForm({ ...form, completedDate: event.target.value })}/><small className="mt-1 block font-normal text-slate-500">Nhập ngày công việc thực sự hoàn tất, không phải ngày nhập vào hệ thống.</small></label>}
      {!futurePeriod && form.status !== 'Hoàn thành' && (editing?.currentDueDate ?? form.originalDueDate) < today() && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">Ngày hạn hiện tại đã qua. Nếu bổ sung công việc cho kỳ cũ, báo cáo xác định kỳ theo ngày bắt đầu và hạn; công việc còn mở sẽ được tính trễ tại mốc chốt của kỳ. Ngày tạo/cập nhật vẫn lưu thời điểm nhập thực tế ({formatDate(today())}). Nếu đã hoàn thành, chọn “Hoàn thành” và nhập ngày hoàn thành thực tế.</p>}
      {!futurePeriod && <label className="text-sm font-medium sm:col-span-2">Kết quả / ghi chú tiến độ<Textarea className="mt-1" rows={3} maxLength={2000} value={form.impact} onChange={event => setForm({ ...form, impact: event.target.value })}/></label>}
    </div>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Hủy</Button><Button type="submit" loading={saving} loadingText="Đang lưu…">{futurePeriod ? (editing ? 'Lưu kế hoạch' : 'Tạo kế hoạch') : (editing ? 'Lưu cập nhật' : 'Tạo công việc')}</Button></div></form></Dialog>

    <Dialog open={!!extending} title="Đổi hạn công việc" description={extending ? `Hạn hiện tại của “${extending.title}” là ${formatDate(extending.currentDueDate)}.` : ''} onOpenChange={value => { if (!value && !saving) setExtending(null) }}><form className="space-y-4" onSubmit={event => void changeDeadline(event)}><label className="block text-sm font-medium">Hạn mới *<Input className="mt-1" type="date" required min={extending?.startDate} value={newDueDate} onChange={event => setNewDueDate(event.target.value)}/>{newDueDate && extending && <span className="mt-1 block text-xs font-normal text-slate-500">{newDueDate === extending.currentDueDate ? "Ngày này trùng với hạn hiện tại." : newDueDate < extending.originalDueDate ? "Ngày này rút ngắn hạn so với hạn ban đầu " + formatDate(extending.originalDueDate) : newDueDate > extending.originalDueDate ? "Ngày này gia hạn so với hạn ban đầu " + formatDate(extending.originalDueDate) : "Ngày này khôi phục hạn ban đầu."}</span>}</label><label className="block text-sm font-medium">Lý do thay đổi hạn *<Textarea className="mt-1" required maxLength={1000} value={extensionReason} onChange={event => setExtensionReason(event.target.value)} placeholder="Nêu lý do và tình hình hiện tại"/></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setExtending(null)}>Hủy</Button><Button type="submit" loading={saving} loadingText="Đang lưu…">Lưu thay đổi hạn</Button></div></form></Dialog>

    <Dialog open={!!adjustingDeadline} title="Điều chỉnh hạn công việc đã hoàn thành" description={adjustingDeadline ? `“${adjustingDeadline.title}” đã hoàn thành ngày ${formatDate(adjustingDeadline.completedDate)}. Hạn ban đầu ${formatDate(adjustingDeadline.originalDueDate)}. Việc hoàn thành và tiến độ được giữ nguyên. Điều chỉnh sẽ cập nhật các báo cáo của kỳ có công việc; lịch sử lưu người thực hiện, thời điểm và lý do.` : ''} onOpenChange={value => { if (!value && !saving) setAdjustingDeadline(null) }}><form className="space-y-4" onSubmit={event => void adjustDeadline(event)}><label className="block text-sm font-medium">Hạn điều chỉnh *<Input className="mt-1" type="date" required min={adjustingDeadline?.completedDate ?? undefined} value={adjustmentDueDate} onChange={event => setAdjustmentDueDate(event.target.value)}/><span className="mt-1 block text-xs font-normal text-slate-500">Để kết quả không bị tính trễ, hạn mới phải cùng ngày hoặc sau ngày hoàn thành thực tế.</span></label><label className="block text-sm font-medium">Lý do điều chỉnh *<Textarea className="mt-1" required maxLength={1000} value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} placeholder="Ví dụ: Công việc đã hoàn thành trước khi hệ thống được cập nhật; ngày hạn được bổ sung theo hồ sơ thực tế."/></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" disabled={saving} onClick={() => setAdjustingDeadline(null)}>Hủy</Button><Button type="submit" loading={saving} loadingText="Đang lưu…">Lưu điều chỉnh</Button></div></form></Dialog>

    <Dialog open={!!details} title="Chi tiết & lịch sử công việc" description={details?.title ?? ''} onOpenChange={value => { if (!value) setDetails(null) }}><div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1"><section className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2"><p><span className="text-slate-500">Nhóm:</span> {details?.group || '—'}</p><p><span className="text-slate-500">Người phụ trách:</span> {data.staff.find(person => person.id === details?.ownerId)?.name ?? '—'}</p><p><span className="text-slate-500">Bắt đầu:</span> {formatDate(details?.startDate)}</p><p><span className="text-slate-500">Hạn ban đầu:</span> {formatDate(details?.originalDueDate)}</p><p><span className="text-slate-500">Hạn hiện tại:</span> {formatDate(details?.currentDueDate)}</p><p><span className="text-slate-500">Hoàn thành:</span> {formatDate(details?.completedDate)}</p></section>{details?.description && <section><h3 className="font-semibold">Mô tả công việc</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{details.description}</p></section>}{details?.expectedOutput && <section><h3 className="font-semibold">Đầu ra mong đợi</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{details.expectedOutput}</p></section>}{details?.impact && <section><h3 className="font-semibold">Kết quả / ghi chú gần nhất</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{details.impact}</p></section>}{details?.extensions?.length ? <section><h3 className="font-semibold">Lịch sử thay đổi hạn</h3><div className="mt-2 space-y-2">{[...details.extensions].reverse().map(item => { const adjusted = item.changeType === 'ADMIN_CORRECTION'; const changeLabel = adjusted ? 'Điều chỉnh hạn bởi ADMIN' : item.changeType === 'SHORTENING' ? 'Rút ngắn hạn' : item.changeType === 'RESET' ? 'Khôi phục hạn ban đầu' : 'Gia hạn'; return <div key={item.id} className={`rounded-lg border p-3 text-sm ${adjusted ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}><b>{changeLabel} · {formatDate(item.previousDueDate)} → {formatDate(item.newDueDate)}</b><p className="mt-1">{item.reason}</p><p className="mt-1 text-xs text-slate-500">{formatDate(item.createdAt)} · {item.extendedBy}</p></div>})}</div></section> : <p className="text-sm text-slate-500">Chưa có thay đổi hạn.</p>}{details?.updates?.length ? <section><h3 className="font-semibold">Cập nhật tiến độ</h3><div className="mt-2 space-y-2">{[...details.updates].reverse().map(item => <div key={item.id} className="rounded-lg border p-3 text-sm"><div className="flex justify-between gap-2"><b>{item.progress}% · {item.status}</b><span className="text-xs text-slate-500">{formatDate(item.updatedAt)}</span></div>{item.note && <p className="mt-1">{item.note}</p>}<p className="mt-1 text-xs text-slate-500">{item.updatedBy}</p></div>)}</div></section> : <p className="text-sm text-slate-500">Chưa có cập nhật tiến độ.</p>}</div></Dialog>
  </div>
}
