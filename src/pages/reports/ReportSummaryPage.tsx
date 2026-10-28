import { useState } from 'react'
import { BarChart3, Copy, Download, FileSpreadsheet, FileText, GitCompare, Printer } from 'lucide-react'
import { apiErrorMessage } from '../../api/client'
import { exportReportExcel } from '../../api/reportWork'
import { toast } from '../../components/ui/toast'
import { useReportWork } from '../../components/reports/ReportWorkContext'
import { ReportPeriodPicker } from '../../components/reports/ReportPeriodPicker'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { PageHeader } from '../../components/ui/page-header'
import { Progress } from '../../components/ui/progress'
import { TableSkeleton } from '../../components/ui/loading'
import { buildReportText, filterByPeriod } from '../../utils/reportWork'
import { currentReportPeriod, createReportPeriod, type ReportPeriod } from '../../utils/reportPeriods'
import { currentWorkPeriod, isWorkInRangeAsOf, localDateISO, reportCutoffDate, reportPeriodPhase, workSnapshot, isCarryoverWork } from '../../utils/workPeriod'

const tabs = [
  { id: 'data', label: 'Số liệu', icon: BarChart3 },
  { id: 'compare', label: 'So sánh', icon: GitCompare },
  { id: 'text', label: 'Văn bản', icon: FileText },
] as const
type ReportTab = typeof tabs[number]['id']

function previousRangeOf(range: ReportPeriod): ReportPeriod {
  if (range.type === 'year') return createReportPeriod('year', range.year - 1, 1)
  const previousDate = new Date(range.startDate + 'T12:00:00')
  previousDate.setDate(previousDate.getDate() - 1)
  if (range.type === 'week') {
    const previous = currentWorkPeriod(previousDate)
    return createReportPeriod('week', previous.year, previous.week)
  }
  if (range.type === 'month') return createReportPeriod('month', previousDate.getFullYear(), previousDate.getMonth() + 1)
  return createReportPeriod('quarter', previousDate.getFullYear(), Math.floor(previousDate.getMonth() / 3) + 1)
}

function percent(value: number, total: number) {
  return total ? Math.round(value / total * 100) : 0
}

function signed(value: number) {
  return value > 0 ? '+' + value : String(value)
}

export default function ReportSummaryPage() {
  const data = useReportWork()
  const [period, setPeriod] = useState<Pick<ReportPeriod, 'type' | 'year' | 'index'>>(currentReportPeriod)
  const [activeTab, setActiveTab] = useState<ReportTab>('data')
  const [exporting, setExporting] = useState(false)
  const range = createReportPeriod(period.type, period.year, period.index)
  const previousRange = previousRangeOf(range)
  const today = localDateISO()
  const phase = reportPeriodPhase(range.startDate, range.endDate, today)
  const futurePeriod = phase === 'future'
  const closedPeriod = phase === 'past'
  const cutoffDate = reportCutoffDate(range.endDate, today)
  const text = buildReportText(data, range)

  const summarize = (selectedRange: ReportPeriod) => {
    const selectedPhase = reportPeriodPhase(selectedRange.startDate, selectedRange.endDate, today)
    const future = selectedPhase === 'future'
    const cutoff = reportCutoffDate(selectedRange.endDate, today)
    const rows = future ? [] : data.work
      .filter(row => isWorkInRangeAsOf(row, selectedRange.startDate, selectedRange.endDate, cutoff))
      .map(row => ({ ...row, ...workSnapshot(row, cutoff, { closedPeriod: selectedPhase === 'past' }) }))
    const goals = filterByPeriod(data.goals, selectedRange.key, selectedRange)
    const kpis = filterByPeriod(data.kpis, selectedRange.key, selectedRange)
    return {
      future,
      total: rows.length,
      planned: future ? data.work.filter(row => isWorkInRangeAsOf(row, selectedRange.startDate, selectedRange.endDate, today)).length : rows.length,
      started: rows.filter(row => row.startDate >= selectedRange.startDate && row.startDate <= cutoff).length,
      completed: rows.filter(row => row.status === 'Hoàn thành' && row.completedDate && row.completedDate >= selectedRange.startDate && row.completedDate <= cutoff).length,
      open: rows.filter(row => row.status !== 'Hoàn thành').length,
      overdue: rows.filter(row => row.status === 'Trễ hạn').length,
      rows,
      goals,
      goalsDone: goals.filter(row => row.status === 'Hoàn thành' || row.progress >= 100).length,
      kpis,
      kpisMet: kpis.filter(row => row.target > 0 && row.actual >= row.target).length,
    }
  }

  const current = summarize(range)
  const previous = summarize(previousRange)
  const periodWork = data.work.filter(row => isWorkInRangeAsOf(row, range.startDate, range.endDate, futurePeriod ? today : cutoffDate))
    .map(row => ({ row, snapshot: futurePeriod ? null : workSnapshot(row, cutoffDate, { closedPeriod }) }))
  const completedPeriodWork = periodWork.filter(({ snapshot }) => snapshot?.completedDate && snapshot.completedDate >= range.startDate && snapshot.completedDate <= cutoffDate)
  const completedNewWork = completedPeriodWork.filter(({ row }) => !isCarryoverWork(row, range.startDate))
  const completedCarryoverWork = completedPeriodWork.filter(({ row }) => isCarryoverWork(row, range.startDate))
  const lateCarryoverWork = completedCarryoverWork.filter(({ snapshot }) => snapshot?.deadlineResult === 'Hoàn thành trễ').length
  const lateNewAtCutoff = periodWork.filter(({ row, snapshot }) => snapshot?.status === 'Trễ hạn' && !isCarryoverWork(row, range.startDate)).length
  const lateCarryoverAtCutoff = periodWork.filter(({ row, snapshot }) => snapshot?.status === 'Trễ hạn' && isCarryoverWork(row, range.startDate)).length
  const openCarryoverWork = periodWork.filter(({ row, snapshot }) => snapshot && snapshot.status !== 'Hoàn thành' && isCarryoverWork(row, range.startDate)).length
  const periodGoals = filterByPeriod(data.goals, range.key, range)
  const periodKpis = filterByPeriod(data.kpis, range.key, range)

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('Đã sao chép báo cáo.') }
    catch { toast('Không sao chép được báo cáo.', 'error') }
  }
  const downloadText = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'Bao_cao_' + range.key + '.txt'
    anchor.click()
    URL.revokeObjectURL(url)
  }
  const downloadExcel = async () => {
    setExporting(true)
    try {
      const workbook = await exportReportExcel(range.key, { startDate: range.startDate, endDate: range.endDate, cutoffDate })
      const url = URL.createObjectURL(workbook)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'Bao_cao_' + range.key + '.xlsx'
      anchor.click()
      URL.revokeObjectURL(url)
      toast('Đã xuất báo cáo Excel.')
    } catch (error) { toast('Không xuất được Excel: ' + apiErrorMessage(error), 'error') }
    finally { setExporting(false) }
  }

  const donePercent = percent(current.completed, current.total)
  const goalsPercent = percent(current.goalsDone, current.goals.length)
  const kpisPercent = percent(current.kpisMet, current.kpis.length)
  const statusGroups = [
    { label: 'Hoàn thành', count: current.rows.filter(row => row.status === 'Hoàn thành').length, color: 'bg-emerald-500' },
    { label: 'Đang thực hiện', count: current.rows.filter(row => row.status === 'Đang thực hiện').length, color: 'bg-blue-500' },
    { label: 'Chưa bắt đầu', count: current.rows.filter(row => row.status === 'Chưa bắt đầu').length, color: 'bg-slate-300' },
    { label: 'Trễ hạn', count: current.rows.filter(row => row.status === 'Trễ hạn').length, color: 'bg-red-600' },
    { label: 'Cần hỗ trợ', count: current.rows.filter(row => row.status === 'Cần hỗ trợ').length, color: 'bg-amber-500' },
  ]
  const statusTotal = statusGroups.reduce((sum, item) => sum + item.count, 0)
  const goalDelta = percent(current.goalsDone, current.goals.length) - percent(previous.goalsDone, previous.goals.length)
  const kpiDelta = percent(current.kpisMet, current.kpis.length) - percent(previous.kpisMet, previous.kpis.length)

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <PageHeader title="Báo cáo" description="Xem số liệu, so sánh kết quả theo kỳ và đọc bản tóm tắt có thể xuất." />
      <ReportPeriodPicker value={period} onChange={setPeriod} />
    </div>

    <div role="tablist" aria-label="Các dạng báo cáo" className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={activeTab === id} aria-controls={'report-panel-' + id} onClick={() => setActiveTab(id)} className={activeTab === id ? 'inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500' : 'inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500'}>
        <Icon className="h-4 w-4" />{label}
      </button>)}
    </div>

    {data.loading ? <TableSkeleton rows={6} columns={2} /> : <div id={'report-panel-' + activeTab} role="tabpanel" className="space-y-4">
      {data.loadError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Không tải đủ dữ liệu báo cáo: {data.loadError}</p>}

      {activeTab === 'data' && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-lg font-semibold text-slate-900">Số liệu kỳ {range.label}</h2><p className="mt-1 text-sm text-slate-500">{futurePeriod ? 'Kế hoạch của kỳ chưa bắt đầu.' : 'Kết quả được chốt đến ' + cutoffDate + '.'}</p></div>
          {!futurePeriod && <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">Mốc chốt {cutoffDate}</span>}
        </div>
        {futurePeriod ? <div className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Công việc dự kiến</p><p className="mt-2 text-2xl font-bold">{current.planned}</p><p className="mt-1 text-xs text-slate-500">Đầu việc nằm trong kỳ đã chọn</p></CardContent></Card>
          <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Mục tiêu dự kiến</p><p className="mt-2 text-2xl font-bold">{current.goals.length}</p><p className="mt-1 text-xs text-slate-500">Mục tiêu được gắn với kỳ này</p></CardContent></Card>
          <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">KPI dự kiến</p><p className="mt-2 text-2xl font-bold">{current.kpis.length}</p><p className="mt-1 text-xs text-slate-500">Chỉ tiêu được gắn với kỳ này</p></CardContent></Card>
        </div> : <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Đầu việc trong kỳ</p><p className="mt-2 text-2xl font-bold">{current.total}</p><p className="mt-1 text-xs text-slate-500">{current.started} việc bắt đầu trong kỳ</p></CardContent></Card>
            <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Hoàn thành trong kỳ</p><p className="mt-2 text-2xl font-bold text-emerald-700">{current.completed}</p><p className="mt-1 text-xs text-slate-500">Tỷ lệ hoàn thành {donePercent}%</p></CardContent></Card>
            <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Còn mở tại ngày chốt</p><p className="mt-2 text-2xl font-bold">{current.open}</p><p className="mt-1 text-xs text-slate-500">Chưa bắt đầu hoặc đang thực hiện</p></CardContent></Card>
            <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Trễ tại ngày chốt</p><p className={'mt-2 text-2xl font-bold ' + (current.overdue ? 'text-red-700' : 'text-slate-900')}>{current.overdue}</p><p className="mt-1 text-xs text-slate-500">Việc còn mở và đã quá hạn</p></CardContent></Card>
            <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">Mục tiêu hoàn thành</p><p className="mt-2 text-2xl font-bold">{current.goalsDone}/{current.goals.length}</p><p className="mt-1 text-xs text-slate-500">{current.goals.length ? goalsPercent + '% hoàn thành' : 'Chưa có mục tiêu trong kỳ'}</p></CardContent></Card>
            <Card><CardContent className="min-h-28 p-4"><p className="text-xs font-medium text-slate-500">KPI đạt mục tiêu</p><p className="mt-2 text-2xl font-bold">{current.kpisMet}/{current.kpis.length}</p><p className="mt-1 text-xs text-slate-500">{current.kpis.length ? kpisPercent + '% đạt hoặc vượt' : 'Chưa có KPI trong kỳ'}</p></CardContent></Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card><CardHeader><CardTitle>Trạng thái công việc tại ngày chốt</CardTitle></CardHeader><CardContent className="space-y-4">
              {statusTotal ? <>
                <div className="flex h-4 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Biểu đồ phân bổ trạng thái công việc">
                  {statusGroups.map(item => item.count ? <span key={item.label} title={item.label + ': ' + item.count} className={item.color} style={{ width: (item.count / statusTotal * 100) + '%' }} /> : null)}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">{statusGroups.map(item => <div key={item.label} className="flex items-center justify-between gap-3 text-sm"><span className="flex min-w-0 items-center gap-2 text-slate-600"><i className={'h-2.5 w-2.5 shrink-0 rounded-full ' + item.color} />{item.label}</span><b className="tabular-nums">{item.count} <span className="font-normal text-slate-400">({percent(item.count, statusTotal)}%)</span></b></div>)}</div>
              </> : <p className="rounded-lg bg-slate-50 px-3 py-8 text-center text-sm text-slate-500">Kỳ này chưa có đầu việc để hiển thị.</p>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle>Tiến độ mục tiêu và KPI</CardTitle></CardHeader><CardContent className="space-y-5">
              <div><div className="mb-2 flex justify-between gap-3 text-sm"><span className="font-medium">Mục tiêu hoàn thành</span><b>{current.goalsDone}/{current.goals.length}</b></div><Progress value={goalsPercent} /><p className="mt-1 text-xs text-slate-500">{current.goals.length ? goalsPercent + '% hoàn thành' : 'Chưa có mục tiêu trong kỳ'}</p></div>
              <div className="border-t border-slate-100 pt-4"><div className="mb-2 flex justify-between gap-3 text-sm"><span className="font-medium">KPI đạt mục tiêu</span><b>{current.kpisMet}/{current.kpis.length}</b></div><Progress value={kpisPercent} /><p className="mt-1 text-xs text-slate-500">{current.kpis.length ? kpisPercent + '% KPI đạt hoặc vượt' : 'Chưa có KPI trong kỳ'}</p></div>
            </CardContent></Card>
          </div>
        </>}
      </>}

      {activeTab === 'compare' && <>
        <div><h2 className="text-lg font-semibold text-slate-900">So sánh với kỳ liền trước</h2><p className="mt-1 text-sm text-slate-500">{range.label} so với {previousRange.label}</p></div>
        {futurePeriod ? <Card><CardContent className="p-5"><p className="font-medium text-slate-900">Kỳ {range.label} chưa bắt đầu</p><p className="mt-1 text-sm text-slate-600">Hiện có {current.planned} công việc, {current.goals.length} mục tiêu và {current.kpis.length} KPI trong kế hoạch. Chưa có kết quả thực hiện để so sánh.</p></CardContent></Card> : <Card>
          <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-semibold">Chỉ số</th><th className="px-4 py-3 font-semibold">{range.label}</th><th className="px-4 py-3 font-semibold">{previousRange.label}</th><th className="px-4 py-3 font-semibold">Thay đổi</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{[
              { label: 'Đầu việc trong phạm vi kỳ', now: String(current.total), before: String(previous.total), delta: current.total - previous.total, unit: '', direction: 'neutral' },
              { label: 'Bắt đầu trong kỳ', now: String(current.started), before: String(previous.started), delta: current.started - previous.started, unit: '', direction: 'neutral' },
              { label: 'Hoàn thành trong kỳ', now: String(current.completed), before: String(previous.completed), delta: current.completed - previous.completed, unit: '', direction: 'higher' },
              { label: 'Còn mở tại ngày chốt', now: String(current.open), before: String(previous.open), delta: current.open - previous.open, unit: '', direction: 'lower' },
              { label: 'Trễ tại ngày chốt', now: String(current.overdue), before: String(previous.overdue), delta: current.overdue - previous.overdue, unit: '', direction: 'lower' },
              { label: 'Mục tiêu hoàn thành', now: current.goalsDone + '/' + current.goals.length + ' (' + percent(current.goalsDone, current.goals.length) + '%)', before: previous.goalsDone + '/' + previous.goals.length + ' (' + percent(previous.goalsDone, previous.goals.length) + '%)', delta: percent(current.goalsDone, current.goals.length) - percent(previous.goalsDone, previous.goals.length), unit: ' điểm %', direction: 'higher' },
              { label: 'KPI đạt mục tiêu', now: current.kpisMet + '/' + current.kpis.length + ' (' + percent(current.kpisMet, current.kpis.length) + '%)', before: previous.kpisMet + '/' + previous.kpis.length + ' (' + percent(previous.kpisMet, previous.kpis.length) + '%)', delta: percent(current.kpisMet, current.kpis.length) - percent(previous.kpisMet, previous.kpis.length), unit: ' điểm %', direction: 'higher' },
            ].map(row => {
              const favorable = row.direction === 'neutral' || row.delta === 0 ? null : row.direction === 'higher' ? row.delta > 0 : row.delta < 0
              const color = favorable === null ? 'text-slate-500' : favorable ? 'text-emerald-700' : 'text-red-700'
              return <tr key={row.label}><th scope="row" className="px-4 py-3 font-medium text-slate-800">{row.label}</th><td className="px-4 py-3 tabular-nums text-slate-700">{row.now}</td><td className="px-4 py-3 tabular-nums text-slate-500">{row.before}</td><td className={'px-4 py-3 font-semibold tabular-nums ' + color}>{signed(row.delta) + row.unit}</td></tr>
            })}</tbody>
          </table></div>
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Mỗi kỳ dùng mốc chốt riêng. Việc còn mở hoặc trễ vẫn được ghi nhận trong kỳ phát sinh, kể cả khi tiếp tục sang kỳ sau.</p>
        </Card>}
      </>}

      {activeTab === 'text' && <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 sm:flex-row">
          <div><CardTitle>{range.label}</CardTitle><p className="mt-1 text-xs text-slate-500">Từ {range.startDate} đến {range.endDate} · {futurePeriod ? 'Kỳ chưa bắt đầu, đang xem kế hoạch' : 'Ngày chốt ' + cutoffDate}</p></div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!!data.loadError} onClick={() => void copy()}><Copy className="mr-2 h-4 w-4"/>Sao chép</Button>
            <Button variant="outline" disabled={!!data.loadError} onClick={downloadText}><Download className="mr-2 h-4 w-4"/>Tải TXT</Button>
            <Button variant="outline" disabled={!!data.loadError || exporting} loading={exporting} loadingText="Đang xuất…" onClick={() => void downloadExcel()}><FileSpreadsheet className="mr-2 h-4 w-4"/>Xuất Excel</Button>
            <Button variant="outline" disabled={!!data.loadError} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4"/>In / Lưu PDF</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.loadError ? <p role="alert" className="text-sm text-amber-800">Không tải được dữ liệu báo cáo. {data.loadError}</p> : <>
            <div className="grid gap-3 sm:grid-cols-3">{futurePeriod ? <>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Công việc dự kiến</p><b>{periodWork.length} đầu việc đã lên kế hoạch</b></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Mục tiêu dự kiến</p><b>{periodGoals.length} mục tiêu</b></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Chỉ tiêu dự kiến</p><b>{periodKpis.length} chỉ tiêu</b></div>
            </> : <>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Đầu việc kỳ này</p><b>{periodWork.length} đầu việc · {completedNewWork.length} việc mới hoàn thành · {completedCarryoverWork.length} tồn trước đã xử lý ({lateCarryoverWork} trễ) · {periodWork.filter(({ snapshot }) => snapshot && snapshot.status !== 'Hoàn thành').length} còn mở, gồm {openCarryoverWork} tồn trước</b></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Mục tiêu / KPI trong kỳ</p><b>{periodGoals.length} mục tiêu · {periodKpis.length} chỉ số</b></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Điểm cần theo dõi</p><b>{lateNewAtCutoff} việc mới trễ hạn · {lateCarryoverAtCutoff} tồn kỳ trước vẫn trễ tại ngày chốt · {data.issues.filter(row => !['RESOLVED', 'CLOSED'].includes(row.status ?? 'OPEN')).length} mục mở</b></div>
            </>}</div>
            {futurePeriod && <p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">Kỳ chưa bắt đầu. Báo cáo chỉ liệt kê kế hoạch; chưa tính tiến độ, hoàn thành hoặc trễ hạn.</p>}
            <pre className="whitespace-pre-wrap rounded-lg bg-white font-sans text-sm leading-7 text-slate-700">{text}</pre>
          </>}
        </CardContent>
      </Card>}
    </div>}
  </div>
}
