import { REPORT_KPIS, type Goal, type Issue, type Kpi, type ReportState, type Work } from '../api/reportWork'
import { containsPeriod, formatReportPeriod, nextReportRange, type ReportPeriod } from './reportPeriods'
import { effectiveWorkDueDate, isWorkInRangeAsOf, localDateISO, reportCutoffDate, reportPeriodPhase, workSnapshot, workWeekLabel, isCarryoverWork } from './workPeriod'

export const average = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0
export const isInReportPeriod = (item: string, selected: string) => item === selected || (item.includes('-Q') && item.slice(0, 4) === selected.slice(0, 4) && selected.includes('-Q'))
export const getReportPeriodLabel = formatReportPeriod

export function filterByPeriod<T extends Work | Goal | Kpi>(rows: T[], period: string, range?: Pick<ReportPeriod, 'startDate' | 'endDate'>) {
  if (!range) return rows.filter(row => isInReportPeriod(row.period, period))
  const selected = rows.filter(row => containsPeriod(range, row.period))
  const exact = selected.filter(row => row.period === period)
  if (exact.length) return exact
  const tiers = period.length === 4 ? ['quarter', 'month', 'week'] : period.includes('-Q') ? ['month', 'week'] : period.includes('-W') ? [] : ['week']
  for (const tier of tiers) {
    const tierRows = selected.filter(row => tier === 'quarter' ? row.period.includes('-Q') : tier === 'week' ? row.period.includes('-W') : /^\d{4}-\d{2}$/.test(row.period))
    if (tierRows.length) return tierRows
  }
  return []
}

export function buildReportText(state: ReportState, period: ReportPeriod) {
  const today = localDateISO()
  const phase = reportPeriodPhase(period.startDate, period.endDate, today)
  const cutoffDate = reportCutoffDate(period.endDate, today)
  const closedPeriod = phase === 'past'
  const scopedWork = state.work.filter(row => isWorkInRangeAsOf(row, period.startDate, period.endDate, phase === 'future' ? today : cutoffDate))
  if (phase === 'future') {
    const plannedGoals = filterByPeriod(state.goals, '', period)
    const plannedKpis = filterByPeriod(state.kpis, '', period)
    const plannedActions = state.issues.filter(issue => issue.kind === 'ACTION' && issue.dueDate && issue.dueDate >= period.startDate && issue.dueDate <= period.endDate)
    const staffName = (id: string) => state.staff.find(person => person.id === id)?.name ?? 'Chưa gán'
    const lines = (items: string[]) => items.length ? items.join(String.fromCharCode(10)) : '- Chưa có dữ liệu'
    return [
      'KẾ HOẠCH CÔNG VIỆC · ' + period.label,
      'Thời gian dự kiến: ' + period.startDate + ' – ' + period.endDate,
      'Kỳ chưa bắt đầu. Tiến độ, hoàn thành và trễ hạn chưa được tính.',
      '1. Công việc dự kiến',
      lines(scopedWork.map(row => '- ' + row.title + ' — ' + staffName(row.ownerId) + '; bắt đầu ' + (row.startDate || 'chưa đặt') + '; hạn dự kiến ' + (effectiveWorkDueDate(row, today) ?? 'chưa đặt') + '; nhóm ' + row.group + '.')),
      '2. Mục tiêu dự kiến',
      lines(plannedGoals.map(row => '- ' + row.title + ' — đầu ra: ' + row.output + '; phụ trách: ' + (row.owner || 'chưa phân công') + '.')),
      '3. Chỉ tiêu dự kiến',
      lines(plannedKpis.map(row => '- ' + (REPORT_KPIS[row.key]?.label ?? row.key) + ': mục tiêu ' + row.target + ' ' + (REPORT_KPIS[row.key]?.unit ?? '') + '.')),
      '4. Hành động dự kiến',
      lines(plannedActions.map(issue => '- ' + issue.title + ' — phụ trách: ' + (issue.owner || 'chưa phân công') + '; hạn dự kiến ' + issue.dueDate + '.')),
    ].join(String.fromCharCode(10) + String.fromCharCode(10))
  }
  const work = scopedWork.map(row => ({ row, snapshot: workSnapshot(row, cutoffDate, { closedPeriod }) }))
  const completedInPeriod = work.filter(({ snapshot }) => snapshot.completedDate && snapshot.completedDate >= period.startDate && snapshot.completedDate <= cutoffDate)
  const completedNewInPeriod = completedInPeriod.filter(({ row }) => !isCarryoverWork(row, period.startDate))
  const completedCarryoverInPeriod = completedInPeriod.filter(({ row }) => isCarryoverWork(row, period.startDate))
  const newWorkInPeriod = work.filter(({ row }) => !isCarryoverWork(row, period.startDate) && row.startDate >= period.startDate && row.startDate <= cutoffDate)
  const lateCarryoverCompleted = completedCarryoverInPeriod.filter(({ snapshot }) => snapshot.deadlineResult === 'Hoàn thành trễ').length
  const lateNewCompleted = completedNewInPeriod.filter(({ snapshot }) => snapshot.deadlineResult === 'Hoàn thành trễ').length
  const lateAtEnd = work.filter(({ snapshot }) => snapshot.status === 'Trễ hạn')
  const lateNewAtEnd = lateAtEnd.filter(({ row }) => !isCarryoverWork(row, period.startDate))
  const lateCarryoverAtEnd = lateAtEnd.filter(({ row }) => isCarryoverWork(row, period.startDate))
  const openAtCutoff = work.filter(({ snapshot }) => snapshot.status !== 'Hoàn thành')
  const openCarryoverAtCutoff = openAtCutoff.filter(({ row }) => isCarryoverWork(row, period.startDate))
  const openNewAtCutoff = openAtCutoff.filter(({ row }) => !isCarryoverWork(row, period.startDate))
  const kpis = filterByPeriod(state.kpis, '', period)
  const goals = filterByPeriod(state.goals, '', period)
  const openIssues = state.issues.filter(issue => !['RESOLVED', 'CLOSED'].includes(issue.status ?? 'OPEN'))
  const inPeriodIssues = openIssues.filter(issue => issue.dueDate && issue.dueDate >= period.startDate && issue.dueDate <= period.endDate || !issue.period || containsPeriod(period, issue.period))
  const following = nextReportRange(period)
  const nextWork = state.work.filter(row => !row.completedDate && ((row.currentDueDate ?? row.originalDueDate ?? '') >= following.startDate && (row.currentDueDate ?? row.originalDueDate ?? '') <= following.endDate || row.startDate >= following.startDate && row.startDate <= following.endDate))
  const nextActions = openIssues.filter(issue => issue.kind === 'ACTION' && issue.dueDate && issue.dueDate >= following.startDate && issue.dueDate <= following.endDate)
  const lines = (items: string[]) => items.length ? items.join('\n') : '- Chưa có dữ liệu'
  const staffName = (id: string) => state.staff.find(person => person.id === id)?.name ?? 'Chưa gán'
  const onTimeOriginal = completedNewInPeriod.filter(({ snapshot }) => snapshot.deadlineResult === 'Đúng hạn ban đầu').length
  const onTimeExtended = completedNewInPeriod.filter(({ snapshot }) => snapshot.deadlineResult === 'Đúng hạn sau gia hạn').length
  const onTimeShortened = completedNewInPeriod.filter(({ snapshot }) => snapshot.deadlineResult === 'Đúng hạn theo hạn rút ngắn').length
  const onTimeAdjusted = completedNewInPeriod.filter(({ snapshot }) => snapshot.deadlineResult === 'Đúng hạn sau điều chỉnh').length
  const lateCompleted = lateNewCompleted
  const deadlineChanges = work.flatMap(({ row }) => row.extensions ?? [])
  const extensions = deadlineChanges.filter(item => (item.changeType === undefined || item.changeType === 'EXTENSION') && item.createdAt.slice(0, 10) >= period.startDate && item.createdAt.slice(0, 10) <= cutoffDate).length
  const shortenings = deadlineChanges.filter(item => item.changeType === 'SHORTENING' && item.createdAt.slice(0, 10) >= period.startDate && item.createdAt.slice(0, 10) <= cutoffDate).length
  const resets = deadlineChanges.filter(item => item.changeType === 'RESET' && item.createdAt.slice(0, 10) >= period.startDate && item.createdAt.slice(0, 10) <= cutoffDate).length
  const adjustments = deadlineChanges.filter(item => item.changeType === 'ADMIN_CORRECTION').length
  const adjustmentLines = work.flatMap(({ row }) => (row.extensions ?? [])
    .filter(item => item.changeType === 'ADMIN_CORRECTION')
    .map(item => `- ${row.title}: ${item.previousDueDate} → ${item.newDueDate}; lý do: ${item.reason}; ghi nhận ngày ${item.createdAt.slice(0, 10)} bởi ${item.extendedBy}.`))
  return [
    `BÁO CÁO QUẢN TRỊ · ${period.label}`,
    `Thời gian: ${period.startDate} – ${period.endDate} | Chốt dữ liệu đến: ${cutoffDate}`,
    `
1. Tóm tắt điều hành`,
    `- Đầu việc trong phạm vi kỳ: ${work.length}; phát sinh mới: ${newWorkInPeriod.length}; việc mới hoàn thành: ${completedNewInPeriod.length}; tồn từ kỳ trước hoàn tất: ${completedCarryoverInPeriod.length} (${lateCarryoverCompleted} hoàn thành trễ); còn mở tại ngày chốt: ${openAtCutoff.length} (${openNewAtCutoff.length} việc mới, ${openCarryoverAtCutoff.length} tồn trước); việc mới trễ tại ngày chốt: ${lateNewAtEnd.length}; tồn kỳ trước vẫn trễ: ${lateCarryoverAtEnd.length}.`,
    '- Kết quả hạn của ' + completedNewInPeriod.length + ' việc phát sinh hoàn thành: ban đầu đúng hạn ' + onTimeOriginal + '; đúng hạn sau gia hạn ' + onTimeExtended + '; đúng hạn theo hạn rút ngắn ' + onTimeShortened + '; đúng hạn sau điều chỉnh bởi ADMIN ' + onTimeAdjusted + '; hoàn thành trễ ' + lateCompleted + '.',
    '- Tồn từ kỳ trước đã hoàn thành: ' + completedCarryoverInPeriod.length + '; trong đó hoàn thành trễ ' + lateCarryoverCompleted + '. Có ' + extensions + ' lần gia hạn, ' + shortenings + ' lần rút ngắn hạn, ' + resets + ' lần khôi phục hạn ban đầu và ' + adjustments + ' lần điều chỉnh hạn ADMIN trong phạm vi báo cáo.',
    `- Chi tiết điều chỉnh hạn ADMIN`,
    lines(adjustmentLines),
    `- Vướng mắc/rủi ro/hành động đang mở cần theo dõi: ${inPeriodIssues.length}.`,
    `
2. Kết quả việc phát sinh trong kỳ`,
    lines(completedNewInPeriod.map(({ row }) => '- ' + row.title + ' — ' + staffName(row.ownerId) + '; nhóm ' + row.group + '; kết quả: ' + (row.impact || 'chưa cập nhật') + '.')),
    `
3. Tồn từ kỳ trước đã xử lý`,
    lines(completedCarryoverInPeriod.map(({ row, snapshot }) => '- ' + row.title + ' — hạn thuộc ' + (snapshot.effectiveDueDate ? workWeekLabel(snapshot.effectiveDueDate) : 'kỳ trước') + '; ' + snapshot.deadlineResult + '; hoàn thành ' + snapshot.completedDate + '.')),
    `
4. KPI trong kỳ`,
    lines(kpis.map(row => `- ${REPORT_KPIS[row.key]?.label ?? row.key}: ${row.actual}/${row.target} ${REPORT_KPIS[row.key]?.unit ?? ''} (${row.target ? Math.round(row.actual / row.target * 100) : 0}%).`)),
    `
5. Mục tiêu trong kỳ`,
    lines(goals.map(row => `- ${row.title}: ${row.progress}%, ${row.status}; đầu ra: ${row.output}; phụ trách: ${row.owner}.`)),
    `
6. Công việc còn mở / trễ tại ngày chốt`,
    lines(work.filter(({ snapshot }) => snapshot.status !== 'Hoàn thành').map(({ row, snapshot }) => '- ' + row.title + ' — ' + staffName(row.ownerId) + '; ' + (isCarryoverWork(row, period.startDate) ? 'tồn từ kỳ trước; ' : 'phát sinh trong kỳ; ') + snapshot.progress + '%; ' + snapshot.status + '; hạn ban đầu ' + row.originalDueDate + ', hạn tại ngày chốt ' + (snapshot.effectiveDueDate ?? row.originalDueDate) + (snapshot.status === 'Trễ hạn' && snapshot.effectiveDueDate ? '; hạn thuộc ' + workWeekLabel(snapshot.effectiveDueDate) : '') + '.')),
    `
7. Vướng mắc, rủi ro và hỗ trợ cần thiết`,
    lines(inPeriodIssues.map((issue: Issue) => `- [${issue.kind ?? 'ISSUE'} · ${issue.level} · ${issue.status ?? 'OPEN'}] ${issue.title}; phụ trách: ${issue.owner || 'chưa phân công'}; hạn: ${issue.dueDate || 'chưa đặt'}; ảnh hưởng: ${issue.impact || 'chưa cập nhật'}; hành động: ${issue.proposal}.`)),
    `
8. Trọng tâm kỳ tiếp theo (${following.startDate} – ${following.endDate})`,
    lines([...nextWork.map(row => `- ${row.title} — ${staffName(row.ownerId)}; hạn ${row.currentDueDate ?? row.originalDueDate ?? 'chưa đặt'}.`), ...nextActions.map(issue => `- Hỗ trợ: ${issue.title} — ${issue.owner || 'chưa phân công'}; hạn ${issue.dueDate}.`)]),
  ].join('\n')
}
