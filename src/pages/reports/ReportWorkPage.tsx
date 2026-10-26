import { useMemo, useState, type FormEvent } from 'react'
import { Download, History, Plus, RefreshCw } from 'lucide-react'
import { apiErrorMessage } from '../../api/client'
import { exportReportExcel, REPORT_STATUSES, type Work } from '../../api/reportWork'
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
import { currentWorkPeriod, effectiveWorkDueDate, formatDate, isWorkInRangeAsOf, localDateISO, reportCutoffDate, reportPeriodPhase, workPeriodRange, workSnapshot, type WorkPeriodType } from '../../utils/workPeriod'

type FormState = { title: string; groupId: string; ownerId: string; startDate: string; originalDueDate: string; progress: string; status: string; impact: string }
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
  const [extending, setExtending] = useState<Work | null>(null)
  const [newDueDate, setNewDueDate] = useState('')
  const [extensionReason, setExtensionReason] = useState('')
  const [form, setForm] = useState<FormState>({ title: '', groupId: '', ownerId: '', startDate: today(), originalDueDate: today(), progress: '0', status: 'Chưa bắt đầu', impact: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const range = workPeriodRange(periodType, year, periodIndex)
  const todayDate = today()
  const phase = reportPeriodPhase(range.startDate, range.endDate, todayDate)
  const futurePeriod = phase === 'future'
  const snapshotDate = reportCutoffDate(range.endDate, todayDate)
  const rows = useMemo(() => data.work.filter(work => isWorkInRangeAsOf(work, range.startDate, range.endDate, futurePeriod ? todayDate : snapshotDate))
    .filter(work => groupFilter === 'ALL' || work.groupId === groupFilter || work.group === data.workGroups.find(group => group.id === groupFilter)?.name)
    .filter(work => (work.title + ' ' + work.group + ' ' + work.impact).toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))
    .map(work => ({ work, snapshot: futurePeriod ? null : workSnapshot(work, snapshotDate) }))
    .filter(row => futurePeriod || statusFilter === 'ALL' || row.snapshot?.status === statusFilter)
    .sort((a, b) => (a.snapshot?.effectiveDueDate ?? effectiveWorkDueDate(a.work, snapshotDate) ?? '').localeCompare(b.snapshot?.effectiveDueDate ?? effectiveWorkDueDate(b.work, snapshotDate) ?? '') || a.work.title.localeCompare(b.work.title, 'vi')),
  [data.work, data.workGroups, range.startDate, range.endDate, snapshotDate, futurePeriod, todayDate, groupFilter, query, statusFilter])
  const stats = futurePeriod
    ? { total: rows.length, completed: '—', late: '—', extensions: '—' }
    : { total: rows.length, completed: rows.filter(row => !!row.snapshot?.completedDate && row.snapshot.completedDate >= range.startDate && row.snapshot.completedDate <= snapshotDate).length, late: rows.filter(row => row.snapshot?.status === 'Trễ hạn').length, extensions: rows.reduce((count, row) => count + (row.work.extensions ?? []).filter(item => item.createdAt.slice(0, 10) >= range.startDate && item.createdAt.slice(0, 10) <= snapshotDate).length, 0) }


  const startCreate = () => {
    setEditing(null); setError('')
    setForm({ title: '', groupId: data.workGroups.find(item => item.active)?.id ?? '', ownerId: data.staff.find(item => item.status === 'Đang làm')?.id ?? '', startDate: today(), originalDueDate: today(), progress: '0', status: 'Chưa bắt đầu', impact: '' })
    setOpen(true)
  }
  const startEdit = (work: Work) => {
    setEditing(work); setError('')
    const fallbackMonth = work.period || today().slice(0, 7)
    const fallbackDue = new Date(Number(fallbackMonth.slice(0, 4)), Number(fallbackMonth.slice(5, 7)), 0)
    const fallbackDueISO = `${fallbackDue.getFullYear()}-${String(fallbackDue.getMonth() + 1).padStart(2, '0')}-${String(fallbackDue.getDate()).padStart(2, '0')}`
    setForm({ title: work.title, groupId: work.groupId ?? '', ownerId: work.ownerId, startDate: work.startDate ?? `${fallbackMonth}-01`, originalDueDate: work.originalDueDate ?? fallbackDueISO, progress: String(work.progress), status: work.status === 'Trễ hạn' ? 'Đang thực hiện' : work.status, impact: work.impact ?? '' })
    setOpen(true)
  }
  const save = async (event: FormEvent) => {
    event.preventDefault(); setError('')
    if (!form.groupId || !form.ownerId) { setError('Vui lòng chọn nhóm công việc và người phụ trách.'); return }
    if (form.originalDueDate < form.startDate) { setError('Hạn hoàn thành phải cùng ngày hoặc sau ngày bắt đầu.'); return }
    const group = data.workGroups.find(item => item.id === form.groupId)
    if (!group) { setError('Nhóm công việc không hợp lệ.'); return }
    const body: Work = {
      id: editing?.id ?? '', period: `${form.startDate.slice(0, 7)}`, group: group.name, groupId: group.id,
      title: form.title.trim(), ownerId: form.ownerId, progress: Number(form.progress), status: form.status as Work['status'], impact: form.impact.trim(),
      startDate: form.startDate, originalDueDate: editing?.originalDueDate ?? form.originalDueDate,
      currentDueDate: editing?.currentDueDate ?? form.originalDueDate, completedDate: form.status === 'Hoàn thành' ? editing?.completedDate ?? today() : null,
    }
    setSaving(true)
    try { await data.save('work', body); setOpen(false); toast(editing ? 'Đã cập nhật công việc và lưu lịch sử tiến độ.' : 'Đã tạo công việc.'); }
    catch (e) { setError(apiErrorMessage(e)); toast('Không lưu được công việc.', 'error') }
    finally { setSaving(false) }
  }
  const remove = async (work: Work) => {
    if (!await confirmDialog({ title: 'Xóa công việc?', description: `“${work.title}” và lịch sử cập nhật/gia hạn sẽ bị xóa.`, confirmLabel: 'Xóa công việc' })) return
    try { await data.remove('work', work); toast('Đã xóa công việc.') } catch (e) { toast(apiErrorMessage(e), 'error') }
  }
  const extend = async (event: FormEvent) => {
    event.preventDefault()
    if (!extending) return
    if (!newDueDate || !extensionReason.trim()) { setError('Nhập hạn mới và lý do gia hạn.'); return }
    setSaving(true); setError('')
    try { await data.extendWork(extending, newDueDate, extensionReason); setExtending(null); toast('Đã gia hạn và lưu lịch sử hạn hoàn thành.') }
    catch (e) { setError(apiErrorMessage(e)); toast(apiErrorMessage(e), 'error') }
    finally { setSaving(false) }
  }
  const downloadExcel = async () => {
    try {
      const blob = await exportReportExcel(`${year}-${String(new Date(`${range.startDate}T00:00:00`).getMonth() + 1).padStart(2, '0')}`, { startDate: range.startDate, endDate: range.endDate, cutoffDate: snapshotDate })
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `cong-viec-${range.startDate}-${range.endDate}.xlsx`; anchor.click(); URL.revokeObjectURL(url); toast('Đã xuất báo cáo công việc.')
    } catch (e) { toast(apiErrorMessage(e), 'error') }
  }
  const statusBadge = (status: string) => <Badge variant={status === 'Hoàn thành' ? 'secondary' : status === 'Trễ hạn' ? 'destructive' : 'outline'}>{status}</Badge>

  return <div className="space-y-5">
    <PageHeader title="Công việc" description="Theo dõi nhóm việc, thời gian thực hiện, tiến độ, hạn cam kết và gia hạn." actions={<><Button variant="outline" onClick={() => void downloadExcel()}><Download className="mr-2 h-4 w-4"/>Xuất kỳ này</Button><Button onClick={startCreate}><Plus className="mr-2 h-4 w-4"/>{futurePeriod ? "Thêm kế hoạch" : "Thêm công việc"}</Button></>} />
    <Card><CardContent className="space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><ReportPeriodPicker value={{ type: periodType, year, index: periodIndex }} onChange={selected => { setPeriodType(selected.type); setYear(selected.year); setPeriodIndex(selected.index) }}/></div>
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(260px,1fr)_220px_220px_auto]">
        <label className="text-sm font-medium">Tìm công việc<Input className="mt-1" aria-label="Tìm công việc" placeholder="Nhập tên hoặc nội dung…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="text-sm font-medium">Nhóm công việc<Select className="mt-1" aria-label="Lọc nhóm công việc" value={groupFilter} onChange={event => setGroupFilter(event.target.value)}><option value="ALL">Tất cả nhóm</option>{data.workGroups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</Select></label>
        {!futurePeriod && <label className="text-sm font-medium">Trạng thái<Select className="mt-1" aria-label="Lọc trạng thái" value={futurePeriod ? "ALL" : statusFilter} disabled={futurePeriod} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">{futurePeriod ? "Không áp dụng cho kế hoạch" : "Tất cả trạng thái"}</option>{REPORT_STATUSES.map(status => <option key={status}>{status}</option>)}</Select></label>}
        <Button className="w-full lg:w-auto" variant="outline" onClick={() => void data.refresh()}><RefreshCw className="mr-2 h-4 w-4"/>Tải lại</Button>
      </div>
    </CardContent></Card>
    <p className="text-xs text-slate-500">{futurePeriod ? "Kỳ chưa bắt đầu; chỉ hiển thị kế hoạch, chưa tính trạng thái hoặc tiến độ." : "Trạng thái và hạn được đối chiếu đến " + formatDate(snapshotDate) + "."}</p>
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">{(futurePeriod ? [["Công việc dự kiến", stats.total], ["Hoàn thành", "—"], ["Trễ hạn", "—"], ["Gia hạn trong kỳ", "—"]] : [["Công việc trong kỳ", stats.total], ["Hoàn thành trong kỳ", stats.completed], ["Trễ hạn tại mốc chốt", stats.late], ["Lần gia hạn trong kỳ", stats.extensions]]).map(([label, value]) => <Card key={String(label)}><CardContent className="p-4"><div className="text-2xl font-bold text-red-800">{value}</div><p className="mt-1 text-xs text-slate-500">{label}</p></CardContent></Card>)}</section>
    {data.loading ? <TableSkeleton rows={6} columns={futurePeriod ? 7 : 9}/> : <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{(futurePeriod ? ['Công việc / nhóm', 'Người phụ trách', 'Bắt đầu', 'Hạn ban đầu', 'Hạn dự kiến', 'Tình trạng kế hoạch', 'Thao tác'] : ['Công việc / nhóm', 'Người phụ trách', 'Bắt đầu', 'Hạn ban đầu', 'Hạn tại mốc chốt', 'Tiến độ tại mốc chốt', 'Trạng thái tại mốc chốt', 'Kết quả thời hạn', 'Thao tác']).map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map(({ work, snapshot }) => <tr key={work.id} className="align-top hover:bg-red-50/30"><td className="px-4 py-3"><b>{work.title}</b><p className="mt-1 text-xs text-slate-500">{futurePeriod ? work.group : work.group + " · " + work.impact}</p></td><td className="px-4 py-3">{data.staff.find(person => person.id === work.ownerId)?.name ?? 'Không rõ'}</td><td className="px-4 py-3">{formatDate(work.startDate)}</td><td className="px-4 py-3">{formatDate(work.originalDueDate)}</td><td className="px-4 py-3">{formatDate(futurePeriod ? effectiveWorkDueDate(work, todayDate) : snapshot?.effectiveDueDate)}{(work.extensions ?? []).filter(item => item.createdAt.slice(0, 10) <= (futurePeriod ? todayDate : snapshotDate)).length > 0 && <span className="mt-1 block text-xs text-amber-700">Đã gia hạn {(work.extensions ?? []).filter(item => item.createdAt.slice(0, 10) <= (futurePeriod ? todayDate : snapshotDate)).length} lần</span>}</td>{futurePeriod ? <td className="px-4 py-3"><Badge variant="outline">Kế hoạch</Badge></td> : <><td className="min-w-36 px-4 py-3">{snapshot && <><Progress value={snapshot.progress}/><span className="mt-1 block text-xs text-slate-500">{snapshot.progress}%</span></>}</td><td className="px-4 py-3">{snapshot && statusBadge(snapshot.status)}</td><td className="px-4 py-3 text-xs"><span>{snapshot?.deadlineResult}</span>{snapshot?.completedDate && <span className="mt-1 block text-slate-500">Hoàn thành {formatDate(snapshot.completedDate)}</span>}</td></>}<td className="whitespace-nowrap px-4 py-3 text-right">{!futurePeriod && <Button size="sm" variant="ghost" title="Lịch sử" onClick={() => setDetails(work)}><History className="h-4 w-4"/></Button>}<Button size="sm" variant="outline" onClick={() => startEdit(work)}>{futurePeriod ? "Sửa kế hoạch" : "Cập nhật"}</Button><Button size="sm" variant="outline" className="ml-1" onClick={() => { setExtending(work); setNewDueDate(work.currentDueDate); setExtensionReason(''); setError('') }}>{futurePeriod ? "Điều chỉnh hạn" : "Gia hạn"}</Button><Button size="sm" variant="ghost" className="ml-1 text-red-700" onClick={() => void remove(work)}>Xóa</Button></td></tr>)}{rows.length === 0 && <tr><td colSpan={futurePeriod ? 7 : 9} className="p-10 text-center text-slate-500">Không có công việc trong {range.label} phù hợp bộ lọc.</td></tr>}</tbody></table></div></Card>}

    <Dialog open={open} title={futurePeriod ? (editing ? 'Sửa kế hoạch' : 'Thêm kế hoạch') : (editing ? 'Cập nhật công việc' : 'Thêm công việc')} description={futurePeriod ? "Chỉnh nội dung và thời hạn dự kiến của công việc." : "Các thay đổi tiến độ sẽ được lưu vào lịch sử để đối chiếu từng kỳ."} onOpenChange={value => { if (!saving) setOpen(value) }}><form className="space-y-4" onSubmit={event => void save(event)}><div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">Tên công việc *<Input className="mt-1" required maxLength={500} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })}/></label>
      <label className="text-sm font-medium">Nhóm công việc *<Select className="mt-1" required value={form.groupId} onChange={event => setForm({ ...form, groupId: event.target.value })}><option value="">Chọn nhóm</option>{data.workGroups.filter(group => group.active).map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</Select></label>
      <label className="text-sm font-medium">Người phụ trách *<Select className="mt-1" required value={form.ownerId} onChange={event => setForm({ ...form, ownerId: event.target.value })}><option value="">Chọn người phụ trách</option>{data.staff.filter(person => person.status === 'Đang làm').map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</Select></label>
      <label className="text-sm font-medium">Ngày bắt đầu *<Input className="mt-1" type="date" required value={form.startDate} onChange={event => setForm({ ...form, startDate: event.target.value })}/></label>
      <label className="text-sm font-medium">Hạn hoàn thành ban đầu *<Input className="mt-1" type="date" required disabled={!!editing} value={form.originalDueDate} onChange={event => setForm({ ...form, originalDueDate: event.target.value })}/>{editing && <small className="mt-1 block text-slate-500">Hạn hiện tại: {formatDate(editing.currentDueDate)} · Dùng nút Gia hạn để đổi hạn và lưu lý do.</small>}</label>
      {!futurePeriod && <label className="text-sm font-medium">Tiến độ (%)<Input className="mt-1" type="number" min={0} max={100} value={form.progress} onChange={event => setForm({ ...form, progress: event.target.value })}/></label>}
      {!futurePeriod && <label className="text-sm font-medium">Trạng thái<Select className="mt-1" value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}>{REPORT_STATUSES.filter(status => status !== 'Trễ hạn').map(status => <option key={status}>{status}</option>)}</Select></label>}
      {!futurePeriod && <label className="text-sm font-medium sm:col-span-2">Kết quả / ghi chú cập nhật<Textarea className="mt-1" rows={3} maxLength={2000} value={form.impact} onChange={event => setForm({ ...form, impact: event.target.value })}/></label>}
    </div>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Hủy</Button><Button type="submit" loading={saving} loadingText="Đang lưu…">{futurePeriod ? (editing ? 'Lưu kế hoạch' : 'Tạo kế hoạch') : (editing ? 'Lưu cập nhật' : 'Tạo công việc')}</Button></div></form></Dialog>

    <Dialog open={!!extending} title="Gia hạn công việc" description={extending ? `Hạn hiện tại của “${extending.title}” là ${formatDate(extending.currentDueDate)}.` : ''} onOpenChange={value => { if (!value && !saving) setExtending(null) }}><form className="space-y-4" onSubmit={event => void extend(event)}><label className="block text-sm font-medium">Hạn mới *<Input className="mt-1" type="date" required min={extending?.currentDueDate} value={newDueDate} onChange={event => setNewDueDate(event.target.value)}/></label><label className="block text-sm font-medium">Lý do gia hạn *<Textarea className="mt-1" required maxLength={1000} value={extensionReason} onChange={event => setExtensionReason(event.target.value)} placeholder="Nêu lý do và tình hình hiện tại"/></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setExtending(null)}>Hủy</Button><Button type="submit" loading={saving} loadingText="Đang lưu…">Lưu gia hạn</Button></div></form></Dialog>

    <Dialog open={!!details} title="Lịch sử công việc" description={details?.title ?? ''} onOpenChange={value => { if (!value) setDetails(null) }}><div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">{details?.extensions?.length ? <section><h3 className="font-semibold">Lịch sử gia hạn</h3><div className="mt-2 space-y-2">{[...details.extensions].reverse().map(item => <div key={item.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><b>{formatDate(item.previousDueDate)} → {formatDate(item.newDueDate)}</b><p className="mt-1">{item.reason}</p><p className="mt-1 text-xs text-slate-500">{formatDate(item.createdAt)} · {item.extendedBy}</p></div>)}</div></section> : <p className="text-sm text-slate-500">Chưa có lần gia hạn.</p>}{details?.updates?.length ? <section><h3 className="font-semibold">Cập nhật tiến độ</h3><div className="mt-2 space-y-2">{[...details.updates].reverse().map(item => <div key={item.id} className="rounded-lg border p-3 text-sm"><div className="flex justify-between gap-2"><b>{item.progress}% · {item.status}</b><span className="text-xs text-slate-500">{formatDate(item.updatedAt)}</span></div>{item.note && <p className="mt-1">{item.note}</p>}<p className="mt-1 text-xs text-slate-500">{item.updatedBy}</p></div>)}</div></section> : <p className="text-sm text-slate-500">Chưa có cập nhật tiến độ.</p>}</div></Dialog>
  </div>
}
