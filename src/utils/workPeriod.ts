export type WorkPeriodType = 'week' | 'month' | 'quarter' | 'year'

export function currentWorkPeriod(now = new Date()) {
  const [yearPart, monthPart, dayPart] = localDateISO(now).split('-').map(Number)
  const date = new Date(yearPart, monthPart - 1, dayPart)
  const weekday = date.getDay() || 7
  date.setDate(date.getDate() + 4 - weekday)
  const year = date.getFullYear()
  const firstThursday = new Date(year, 0, 4)
  const firstWeekday = firstThursday.getDay() || 7
  firstThursday.setDate(firstThursday.getDate() + 4 - firstWeekday)
  const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / 604800000)
  return { year, week }
}

export function isCarryoverWork(work: { startDate?: string }, periodStart: string) {
  return !!work.startDate && work.startDate < periodStart
}

export function workWeekLabel(dateValue: string) {
  const [year, month, day] = dateValue.slice(0, 10).split('-').map(Number)
  const period = currentWorkPeriod(new Date(year, month - 1, day, 12))
  return 'Tuần ' + period.week + '/' + period.year
}

export function isoWeeksInYear(year: number) {
  const mondayOfWeekOne = (value: number) => { const jan4 = new Date(value, 0, 4); const day = jan4.getDay() || 7; return new Date(value, 0, 4 - (day - 1)) }
  return Math.round((mondayOfWeekOne(year + 1).getTime() - mondayOfWeekOne(year).getTime()) / 604800000)
}

export function workPeriodRange(type: WorkPeriodType, year: number, index = 1) {
  let start: Date
  let end: Date
  if (type === 'week') {
    const jan4 = new Date(year, 0, 4)
    const monday = new Date(year, 0, 4 - ((jan4.getDay() || 7) - 1) + (index - 1) * 7)
    start = monday
    end = new Date(monday); end.setDate(end.getDate() + 6)
  } else if (type === 'month') {
    start = new Date(year, index - 1, 1)
    end = new Date(year, index, 0)
  } else if (type === 'quarter') {
    start = new Date(year, (index - 1) * 3, 1)
    end = new Date(year, index * 3, 0)
  } else {
    start = new Date(year, 0, 1)
    end = new Date(year, 11, 31)
  }
  return { startDate: toISO(start), endDate: toISO(end), label: type === 'week' ? `Tuần ${index}/${year}` : type === 'month' ? `Tháng ${index}/${year}` : type === 'quarter' ? `Quý ${index}/${year}` : `Năm ${year}` }
}

function toISO(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }

export function localDateISO(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
  return part('year') + '-' + part('month') + '-' + part('day')
}

export function reportPeriodPhase(startDate: string, endDate: string, today = localDateISO()) {
  if (startDate > today) return 'future' as const
  if (endDate < today) return 'past' as const
  return 'current' as const
}

export function reportCutoffDate(endDate: string, today = localDateISO()) {
  return endDate < today ? endDate : today
}

export function isWorkInRange(work: { startDate?: string; completedDate?: string | null; createdAt?: string; period?: string; updates?: { updatedAt: string }[]; extensions?: { changeType?: string }[] }, startDate: string, endDate: string) {
  if (work.startDate) return work.startDate <= endDate && (!work.completedDate || work.completedDate >= startDate)
  if (!work.period) return false
  let periodRange: { startDate: string; endDate: string }
  if (/^\d{4}$/.test(work.period)) periodRange = workPeriodRange('year', Number(work.period), 1)
  else if (/^\d{4}-Q[1-4]$/.test(work.period)) periodRange = workPeriodRange('quarter', Number(work.period.slice(0, 4)), Number(work.period.slice(-1)))
  else if (/^\d{4}-W\d{2}$/.test(work.period)) periodRange = workPeriodRange('week', Number(work.period.slice(0, 4)), Number(work.period.slice(-2)))
  else if (/^\d{4}-\d{2}$/.test(work.period)) periodRange = workPeriodRange('month', Number(work.period.slice(0, 4)), Number(work.period.slice(5, 7)))
  else return false
  return periodRange.startDate <= endDate && periodRange.endDate >= startDate
}

export function isWorkInRangeAsOf(work: { startDate?: string; completedDate?: string | null; createdAt?: string; period?: string; updates?: { updatedAt: string }[]; extensions?: { changeType?: string }[] }, startDate: string, endDate: string, asOfDate: string) {
  const hasAdminCorrection = work.extensions?.some(item => item.changeType === 'ADMIN_CORRECTION') ?? false
  const completedByCutoffInRange = !!work.completedDate && work.completedDate >= startDate && work.completedDate <= asOfDate
  return isWorkInRange(work, startDate, endDate)
    && (!!work.startDate || hasAdminCorrection || completedByCutoffInRange || !work.createdAt || work.createdAt.slice(0, 10) <= asOfDate)
}

export function effectiveWorkDueDate(work: { originalDueDate?: string; extensions?: { createdAt: string; newDueDate: string; changeType?: string }[] }, asOfDate: string) {
  // ADMIN corrections restate historical deadlines; ordinary extensions remain cutoff-bound.
  const eligibleChanges = [...(work.extensions ?? [])]
    .filter(change => change.changeType === 'ADMIN_CORRECTION' || change.createdAt.slice(0, 10) <= asOfDate)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return eligibleChanges[eligibleChanges.length - 1]?.newDueDate ?? work.originalDueDate
}

export function workSnapshot(work: { status: string; progress: number; originalDueDate?: string; currentDueDate?: string; completedDate?: string | null; updates?: { updatedAt: string; status: string; progress: number }[]; extensions?: { createdAt: string; newDueDate: string; changeType?: string }[] }, asOfDate: string, options: { closedPeriod?: boolean } = {}) {
  const history = [...(work.updates ?? [])].filter(update => update.updatedAt.slice(0, 10) <= asOfDate).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  const last = history[history.length - 1]
  let completionEventDate: string | undefined
  let wasComplete = false
  for (const update of history) {
    const isComplete = update.status === 'Hoàn thành'
    if (isComplete && !wasComplete) completionEventDate = update.updatedAt.slice(0, 10)
    wasComplete = isComplete
  }
  const recordedCompletionDate = work.completedDate && work.completedDate <= asOfDate ? work.completedDate : undefined
  const completedDate = last
    ? last.status === 'Hoàn thành' ? recordedCompletionDate ?? completionEventDate : undefined
    : recordedCompletionDate
  const completedByCutoff = !!completedDate
  const currentStatus = last?.status ?? work.status
  // The API used to return a live "Trễ hạn" status. Normalize it so it cannot leak into a historical snapshot.
  const baseStatus = currentStatus === 'Trễ hạn' ? 'Đang thực hiện' : currentStatus
  const completedAfterCutoff = !last && !!work.completedDate && work.completedDate > asOfDate
  const status = completedByCutoff ? 'Hoàn thành' : completedAfterCutoff && baseStatus === 'Hoàn thành' ? 'Đang thực hiện' : baseStatus
  const progress = last?.progress
    ?? (completedByCutoff ? 100 : completedAfterCutoff ? Math.min(work.progress, 99) : work.progress)
  const dueDate = effectiveWorkDueDate(work, asOfDate)
  const eligibleDeadlineChanges = [...(work.extensions ?? [])]
    .filter(item => item.changeType === 'ADMIN_CORRECTION' || item.createdAt.slice(0, 10) <= asOfDate)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const latestDeadlineChange = eligibleDeadlineChanges[eligibleDeadlineChanges.length - 1]
  let deadlineResult: string
  if (completedByCutoff) {
    if (completedDate && dueDate && completedDate > dueDate) deadlineResult = 'Hoàn thành trễ'
    else if (latestDeadlineChange?.changeType === 'SHORTENING') deadlineResult = 'Đúng hạn theo hạn rút ngắn'
    else if (latestDeadlineChange?.changeType === 'ADMIN_CORRECTION' && work.originalDueDate && completedDate && completedDate > work.originalDueDate) deadlineResult = 'Đúng hạn sau điều chỉnh'
    else if ((latestDeadlineChange?.changeType === 'EXTENSION' || latestDeadlineChange?.changeType === undefined) && latestDeadlineChange && work.originalDueDate && completedDate && completedDate > work.originalDueDate) deadlineResult = 'Đúng hạn sau gia hạn'
    else deadlineResult = 'Đúng hạn ban đầu'
  } else {
    deadlineResult = dueDate && (options.closedPeriod ? dueDate <= asOfDate : dueDate < asOfDate) ? 'Quá hạn' : 'Trong hạn'
  }
  const late = !completedByCutoff && dueDate !== undefined && (options.closedPeriod ? dueDate <= asOfDate : dueDate < asOfDate)
  return { status: late ? 'Trễ hạn' : status, progress, deadlineResult, effectiveDueDate: dueDate, completedDate: completedDate ?? null }
}

export function formatDate(value?: string | null) {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}
