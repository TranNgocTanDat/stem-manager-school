import { useState } from 'react'
import { Copy, Download, FileSpreadsheet, Printer } from 'lucide-react'
import { apiErrorMessage } from '../../api/client'
import { exportReportExcel } from '../../api/reportWork'
import { toast } from '../../components/ui/toast'
import { useReportWork } from '../../components/reports/ReportWorkContext'
import { ReportPeriodPicker } from '../../components/reports/ReportPeriodPicker'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { PageHeader } from '../../components/ui/page-header'
import { TableSkeleton } from '../../components/ui/loading'
import { buildReportText, filterByPeriod } from '../../utils/reportWork'
import { currentReportPeriod, createReportPeriod, type ReportPeriod } from '../../utils/reportPeriods'
import { isWorkInRangeAsOf, localDateISO, reportCutoffDate, reportPeriodPhase, workSnapshot, isCarryoverWork } from '../../utils/workPeriod'

export default function ReportSummaryPage() {
  const data = useReportWork()
  const [period, setPeriod] = useState<Pick<ReportPeriod, 'type' | 'year' | 'index'>>(currentReportPeriod)
  const [exporting, setExporting] = useState(false)
  const range = createReportPeriod(period.type, period.year, period.index)
  const today = localDateISO()
  const phase = reportPeriodPhase(range.startDate, range.endDate, today)
  const futurePeriod = phase === 'future'
  const closedPeriod = phase === 'past'
  const cutoffDate = reportCutoffDate(range.endDate, today)
  const text = buildReportText(data, range)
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
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `Bao_cao_${range.key}.txt`; anchor.click(); URL.revokeObjectURL(url)
  }
  const downloadExcel = async () => {
    setExporting(true)
    try {
      const workbook = await exportReportExcel(range.key, { startDate: range.startDate, endDate: range.endDate, cutoffDate })
      const url = URL.createObjectURL(workbook)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `Bao_cao_${range.key}.xlsx`; anchor.click(); URL.revokeObjectURL(url)
      toast('Đã xuất báo cáo Excel.')
    } catch (error) { toast(`Không xuất được Excel: ${apiErrorMessage(error)}`, 'error') }
    finally { setExporting(false) }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4"><PageHeader title="Báo cáo" description="Bản tóm tắt kỳ gồm kết quả, hạn, vướng mắc và trọng tâm tiếp theo."/><ReportPeriodPicker value={period} onChange={setPeriod}/></div>
    {data.loading ? <TableSkeleton rows={6} columns={2}/> : <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 sm:flex-row"><div><CardTitle>{range.label}</CardTitle><p className="mt-1 text-xs text-slate-500">Từ {range.startDate} đến {range.endDate} · {futurePeriod ? 'Kỳ chưa bắt đầu, đang xem kế hoạch' : 'Ngày chốt ' + cutoffDate}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!!data.loadError} onClick={() => void copy()}><Copy className="mr-2 h-4 w-4"/>Sao chép</Button><Button variant="outline" disabled={!!data.loadError} onClick={downloadText}><Download className="mr-2 h-4 w-4"/>Tải TXT</Button><Button variant="outline" disabled={!!data.loadError || exporting} loading={exporting} loadingText="Đang xuất…" onClick={() => void downloadExcel()}><FileSpreadsheet className="mr-2 h-4 w-4"/>Xuất Excel</Button><Button variant="outline" disabled={!!data.loadError} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4"/>In / Lưu PDF</Button></div></CardHeader>
      <CardContent className="space-y-4">
        {data.loadError ? <p role="alert" className="text-sm text-amber-800">Không tải được dữ liệu báo cáo. {data.loadError}</p> : <><div className="grid gap-3 sm:grid-cols-3">{futurePeriod ? <><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Công việc dự kiến</p><b>{periodWork.length} đầu việc đã lên kế hoạch</b></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Mục tiêu dự kiến</p><b>{periodGoals.length} mục tiêu</b></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Chỉ tiêu dự kiến</p><b>{periodKpis.length} chỉ tiêu</b></div></> : <><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Đầu việc kỳ này</p><b>{periodWork.length} đầu việc · {completedNewWork.length} việc mới hoàn thành · {completedCarryoverWork.length} tồn trước đã xử lý ({lateCarryoverWork} trễ) · {periodWork.filter(({ snapshot }) => snapshot && snapshot.status !== 'Hoàn thành').length} còn mở, gồm {openCarryoverWork} tồn trước</b></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Mục tiêu / KPI trong kỳ</p><b>{periodGoals.length} mục tiêu · {periodKpis.length} chỉ số</b></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Điểm cần theo dõi</p><b>{lateNewAtCutoff} việc mới trễ hạn · {lateCarryoverAtCutoff} tồn kỳ trước vẫn trễ tại ngày chốt · {data.issues.filter(row => !['RESOLVED', 'CLOSED'].includes(row.status ?? 'OPEN')).length} mục mở</b></div></>}</div>{futurePeriod && <p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">Kỳ chưa bắt đầu. Báo cáo chỉ liệt kê kế hoạch; chưa tính tiến độ, hoàn thành hoặc trễ hạn.</p>}<pre className="whitespace-pre-wrap rounded-lg bg-white font-sans text-sm leading-7 text-slate-700">{text}</pre></>}
      </CardContent>
    </Card>}
  </div>
}
