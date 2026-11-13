import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertCircle, CalendarDays, CheckCircle2, ClipboardList, Clock3, Eye, RefreshCw, Search } from 'lucide-react'
import { loadMyReportWork, reportPeriodLabel, updateMyReportWork, type MyWorkUpdate, type Work } from '../api/reportWork'
import { apiErrorMessage } from '../api/client'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { Dialog } from '../components/ui/dialog'
import { Input } from '../components/ui/input'
import { PageHeader } from '../components/ui/page-header'
import { Progress } from '../components/ui/progress'
import { Select } from '../components/ui/select'
import { Textarea } from '../components/ui/textarea'
import { SectionLoading } from '../components/ui/loading'
import { toast } from '../components/ui/toast'
import { formatDate, localDateISO, workSnapshot } from '../utils/workPeriod'

type Draft = { status: MyWorkUpdate['status']; progress: string; impact: string }
const emptyDraft: Draft = { status: 'Đang thực hiện', progress: '0', impact: '' }
const memberStatuses: MyWorkUpdate['status'][] = ['Chưa bắt đầu', 'Đang thực hiện', 'Cần hỗ trợ', 'Hoàn thành']

export default function MyReportWorkPage() {
  const [work, setWork] = useState<Work[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('ALL')
  const [selected, setSelected] = useState<Work | null>(null)
  const [details, setDetails] = useState<Work | null>(null)
  const [draft, setDraft] = useState<Draft>(emptyDraft)

  const load = async (quiet = false) => {
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      setWork(await loadMyReportWork())
    } catch (e) {
      setError(apiErrorMessage(e))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { void load() }, [])

  const rows = useMemo(() => work.map(item => ({ item, snapshot: workSnapshot(item, localDateISO()) }))
    .filter(({ item, snapshot }) => {
      const text = (item.title + ' ' + item.description + ' ' + item.expectedOutput + ' ' + item.group + ' ' + item.impact).toLocaleLowerCase('vi')
      const matchesQuery = text.includes(query.toLocaleLowerCase('vi'))
      const matchesFilter = filter === 'ALL'
        || (filter === 'OPEN' && snapshot.status !== 'Hoàn thành')
        || (filter === 'DONE' && snapshot.status === 'Hoàn thành')
        || (filter === 'LATE' && snapshot.status === 'Trễ hạn')
        || (filter === 'HELP' && snapshot.status === 'Cần hỗ trợ')
      return matchesQuery && matchesFilter
    })
    .sort((a, b) => (a.snapshot.effectiveDueDate ?? '').localeCompare(b.snapshot.effectiveDueDate ?? '') || a.item.title.localeCompare(b.item.title, 'vi')),
  [work, query, filter])

  const stats = useMemo(() => {
    const snapshots = work.map(item => workSnapshot(item, localDateISO()))
    return {
      total: work.length,
      open: snapshots.filter(snapshot => snapshot.status !== 'Hoàn thành').length,
      late: snapshots.filter(snapshot => snapshot.status === 'Trễ hạn').length,
      done: snapshots.filter(snapshot => snapshot.status === 'Hoàn thành').length,
    }
  }, [work])

  const openUpdate = (item: Work) => {
    const snapshot = workSnapshot(item, localDateISO())
    const status = snapshot.status === 'Trễ hạn' ? 'Đang thực hiện' : snapshot.status
    setSelected(item)
    setDraft({
      status: memberStatuses.includes(status as MyWorkUpdate['status']) ? status as MyWorkUpdate['status'] : 'Đang thực hiện',
      progress: String(Math.min(item.progress ?? 0, 99)),
      impact: '',
    })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    const progress = draft.status === 'Hoàn thành' ? 100 : Number(draft.progress)
    if (!Number.isInteger(progress) || progress < 0 || progress > 100 || (draft.status !== 'Hoàn thành' && progress === 100)) {
      toast('Tiến độ phải từ 0% đến 99%; chọn Hoàn thành khi công việc xong.', 'error')
      return
    }
    if (draft.status === 'Chưa bắt đầu' && progress !== 0) {
      toast('Công việc chưa bắt đầu cần để tiến độ 0%.', 'error')
      return
    }
    if ((draft.status === 'Hoàn thành' || draft.status === 'Cần hỗ trợ') && !draft.impact.trim()) {
      toast(draft.status === 'Hoàn thành' ? 'Vui lòng ghi kết quả trước khi báo hoàn thành.' : 'Vui lòng nêu rõ nội dung cần hỗ trợ.', 'error')
      return
    }
    setSaving(true)
    try {
      const updated = await updateMyReportWork(selected.id, {
        status: draft.status,
        progress,
        impact: draft.impact.trim(),
      })
      setWork(current => current.map(item => item.id === updated.id ? updated : item))
      setSelected(null)
      toast(draft.status === 'Hoàn thành' ? 'Đã báo hoàn thành công việc.' : 'Đã cập nhật tiến độ công việc.')
    } catch (e) {
      toast(apiErrorMessage(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <SectionLoading label="Đang tải công việc được giao…" />

  return <div className="space-y-5">
    <PageHeader title="Việc được giao" description="Cập nhật tiến độ và kết quả cho các công việc do quản lý giao." actions={<Button variant="outline" onClick={() => void load(true)} loading={refreshing} loadingText="Đang tải…"><RefreshCw className="h-4 w-4" />Tải lại</Button>} />
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}<Button size="sm" variant="outline" className="ml-auto" onClick={() => void load()}>Thử lại</Button></div>}

    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { label: 'Tổng công việc', value: stats.total, icon: ClipboardList },
        { label: 'Đang mở', value: stats.open, icon: Clock3 },
        { label: 'Đang trễ hạn', value: stats.late, icon: AlertCircle },
        { label: 'Đã hoàn thành', value: stats.done, icon: CheckCircle2 },
      ].map(({ label, value, icon: Icon }) => <Card key={label}><CardContent className="flex items-center gap-3 p-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-red-50 text-red-700"><Icon className="h-5 w-5" /></span>
        <div><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-semibold text-slate-900">{value}</p></div>
      </CardContent></Card>)}
    </section>

    <Card><CardContent className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_220px] sm:p-4">
      <label className="relative block text-xs font-medium text-slate-600">Tìm công việc
        <Search className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-slate-400" />
        <Input className="mt-1 pl-9" placeholder="Tên, nhóm hoặc nội dung…" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <label className="block text-xs font-medium text-slate-600">Trạng thái
        <Select className="mt-1" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="ALL">Tất cả trạng thái</option><option value="OPEN">Chưa hoàn thành</option><option value="HELP">Cần hỗ trợ</option><option value="LATE">Trễ hạn</option><option value="DONE">Đã hoàn thành</option>
        </Select>
      </label>
    </CardContent></Card>

    {rows.length === 0 ? <Card><CardContent className="py-12 text-center">
      <ClipboardList className="mx-auto h-9 w-9 text-slate-300" />
      <h2 className="mt-3 font-semibold text-slate-900">{work.length ? 'Không có công việc phù hợp' : 'Chưa có công việc được giao'}</h2>
      <p className="mt-1 text-sm text-slate-500">{work.length ? 'Thử đổi từ khóa hoặc trạng thái lọc.' : 'Công việc sẽ xuất hiện tại đây khi quản lý giao cho bạn.'}</p>
    </CardContent></Card> : <div className="space-y-3">
      {rows.map(({ item, snapshot }) => {
        const status = snapshot.status
        const completed = status === 'Hoàn thành'
        const badgeVariant = completed ? 'secondary' : status === 'Trễ hạn' || status === 'Cần hỗ trợ' ? 'destructive' : 'outline'
        return <Card key={item.id} className={status === 'Trễ hạn' ? 'border-red-200' : ''}>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{item.group}</Badge>
                  <Badge variant={badgeVariant}>{status}</Badge>
                  {item.deadlineResult && <span className="text-xs text-slate-500">{item.deadlineResult}</span>}
                </div>
                <h2 className="mt-2 text-base font-semibold text-slate-900">{item.title}</h2>
                <p className="mt-1 text-xs text-slate-500">{reportPeriodLabel(item.period)}</p>
              </div>
              <div className="flex shrink-0 gap-2"><Button size="sm" variant="outline" onClick={() => setDetails(item)}><Eye className="h-4 w-4"/>Chi tiết</Button>{!completed && <Button size="sm" onClick={() => openUpdate(item)}>Cập nhật công việc</Button>}</div>
            </div>
            <div className="grid gap-3 rounded-lg bg-slate-50 p-3 text-sm lg:grid-cols-3">
              <div className="flex items-center gap-2 text-slate-600"><CalendarDays className="h-4 w-4 text-slate-400" /><span>Hạn: <strong className={status === 'Trễ hạn' ? 'text-red-700' : 'text-slate-800'}>{formatDate(snapshot.effectiveDueDate)}</strong></span></div>
              <div><span className="text-slate-500">Tiến độ</span><div className="mt-1 flex items-center gap-2"><Progress value={snapshot.progress} className="max-w-40" /><strong>{snapshot.progress}%</strong></div></div>
              {snapshot.completedDate ? <div className="text-emerald-700">Hoàn thành ngày {formatDate(snapshot.completedDate)}</div> : <div className="text-slate-500">Đang chờ cập nhật kết quả</div>}
            </div>
            {item.impact && <p className="text-sm leading-6 text-slate-600">{item.impact}</p>}
          </CardContent>
        </Card>
      })}
    </div>}

    <Dialog open={!!details} title="Chi tiết công việc" description={details?.title} onOpenChange={open => { if (!open) setDetails(null) }}>
      <div className="max-h-[68vh] space-y-4 overflow-y-auto pr-1">
        <div className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
          <p><span className="text-slate-500">Nhóm:</span> {details?.group || '—'}</p>
          <p><span className="text-slate-500">Kỳ:</span> {details ? reportPeriodLabel(details.period) : '—'}</p>
          <p><span className="text-slate-500">Ngày bắt đầu:</span> {formatDate(details?.startDate)}</p>
          <p><span className="text-slate-500">Hạn ban đầu:</span> {formatDate(details?.originalDueDate)}</p>
          <p><span className="text-slate-500">Hạn hiện tại:</span> {formatDate(details?.currentDueDate)}</p>
          <p><span className="text-slate-500">Ngày hoàn thành:</span> {formatDate(details?.completedDate)}</p>
        </div>
        {details?.description ? <section><h3 className="font-semibold text-slate-900">Mô tả công việc</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{details.description}</p></section> : <p className="text-sm text-slate-500">Công việc chưa có mô tả riêng.</p>}
        {details?.expectedOutput ? <section><h3 className="font-semibold text-slate-900">Đầu ra mong đợi</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{details.expectedOutput}</p></section> : <p className="text-sm text-slate-500">Chưa thiết lập đầu ra mong đợi.</p>}
        <section><h3 className="font-semibold text-slate-900">Lịch sử cập nhật</h3>
          {details?.updates?.length ? <ol className="mt-2 space-y-3">{[...details.updates].reverse().map(update => <li key={update.id} className="relative border-l-2 border-red-100 pb-1 pl-4"><span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-red-500"/><div className="flex flex-wrap items-start justify-between gap-2"><b className="text-sm">{update.progress}% · {update.status}</b><time className="text-xs text-slate-500">{formatDate(update.updatedAt)} {update.updatedAt.slice(11, 16)}</time></div>{update.note && <><p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{update.note}</p></>}<p className="mt-1 text-xs text-slate-500">Cập nhật bởi {update.updatedBy}</p></li>)}</ol> : <p className="mt-2 text-sm text-slate-500">Chưa có lịch sử cập nhật.</p>}
        </section>
        <section><h3 className="font-semibold text-slate-900">Lịch sử thay đổi hạn</h3>
          {details?.extensions?.length ? <div className="mt-2 space-y-2">{[...details.extensions].reverse().map(change => <div key={change.id} className="rounded-lg border border-amber-100 bg-amber-50/60 p-3 text-sm"><b>{formatDate(change.previousDueDate)} → {formatDate(change.newDueDate)}</b><p className="mt-1 text-slate-600">{change.reason}</p><p className="mt-1 text-xs text-slate-500">{formatDate(change.createdAt)} · {change.extendedBy}</p></div>)}</div> : <p className="mt-2 text-sm text-slate-500">Chưa có thay đổi hạn.</p>}
        </section>
      </div>
      <div className="mt-4 flex justify-end border-t border-slate-100 pt-3"><Button variant="outline" onClick={() => setDetails(null)}>Đóng</Button></div>
    </Dialog>
    <Dialog open={!!selected} title="Cập nhật công việc" description={selected?.title} onOpenChange={open => { if (!open && !saving) setSelected(null) }}>
      <form onSubmit={event => void submit(event)} className="space-y-4">
        <label className="block text-sm font-medium">Trạng thái
          <Select className="mt-1" value={draft.status} onChange={event => {
            const status = event.target.value as MyWorkUpdate['status']
            setDraft(current => ({ ...current, status, progress: status === 'Hoàn thành' ? '100' : status === 'Chưa bắt đầu' ? '0' : String(Math.min(Number(current.progress), 99)) }))
          }}>{memberStatuses.map(status => <option key={status} value={status}>{status}</option>)}</Select>
        </label>
        <label className="block text-sm font-medium">Tiến độ (%)
          <Input className="mt-1" type="number" min={draft.status === 'Chưa bắt đầu' ? 0 : 0} max={draft.status === 'Hoàn thành' ? 100 : 99} value={draft.status === 'Hoàn thành' ? 100 : draft.progress} disabled={draft.status === 'Hoàn thành' || draft.status === 'Chưa bắt đầu'} onChange={event => setDraft(current => ({ ...current, progress: event.target.value }))} />
        </label>
        <label className="block text-sm font-medium">Kết quả / ghi chú
          <Textarea className="mt-1" maxLength={2000} required={draft.status === 'Hoàn thành' || draft.status === 'Cần hỗ trợ'} placeholder={draft.status === 'Cần hỗ trợ' ? "Nêu khó khăn và hỗ trợ cần thiết…" : "Mô tả tiến độ hoặc kết quả đạt được…" } value={draft.impact} onChange={event => setDraft(current => ({ ...current, impact: event.target.value }))} />
          <span className="mt-1 block text-xs font-normal text-slate-500">Bắt buộc ghi kết quả khi hoàn thành hoặc mô tả khó khăn khi cần hỗ trợ. Ngày hoàn thành được hệ thống ghi nhận tự động.</span>
        </label>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" disabled={saving} onClick={() => setSelected(null)}>Hủy</Button>
          <Button type="submit" loading={saving} loadingText="Đang lưu…">Lưu cập nhật</Button>
        </div>
      </form>
    </Dialog>
  </div>
}
