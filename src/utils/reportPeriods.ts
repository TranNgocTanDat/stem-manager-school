import { currentWorkPeriod, isoWeeksInYear, workPeriodRange, type WorkPeriodType } from './workPeriod'

export type ReportPeriod = { type: WorkPeriodType; year: number; index: number; key: string; label: string; startDate: string; endDate: string }

export function createReportPeriod(type: WorkPeriodType, year: number, index: number): ReportPeriod {
  const range = workPeriodRange(type, year, index)
  const key = type === 'week' ? `${year}-W${String(index).padStart(2, '0')}`
    : type === 'month' ? `${year}-${String(index).padStart(2, '0')}`
      : type === 'quarter' ? `${year}-Q${index}` : `${year}`
  return { type, year, index, key, ...range }
}

export function currentReportPeriod(now = new Date()): ReportPeriod {
  const { year, week } = currentWorkPeriod(now)
  return createReportPeriod('week', year, week)
}

export function parseReportPeriod(value: string): ReportPeriod {
  if (/^\d{4}-W\d{2}$/.test(value)) return createReportPeriod('week', Number(value.slice(0, 4)), Number(value.slice(-2)))
  if (/^\d{4}-Q[1-4]$/.test(value)) return createReportPeriod('quarter', Number(value.slice(0, 4)), Number(value.slice(-1)))
  if (/^\d{4}-\d{2}$/.test(value)) return createReportPeriod('month', Number(value.slice(0, 4)), Number(value.slice(5)))
  if (/^\d{4}$/.test(value)) return createReportPeriod('year', Number(value), 1)
  return currentReportPeriod()
}

export function reportPeriodOptions(type: WorkPeriodType, year: number) {
  const count = type === 'week' ? isoWeeksInYear(year) : type === 'month' ? 12 : type === 'quarter' ? 4 : 1
  return Array.from({ length: count }, (_, i) => createReportPeriod(type, year, i + 1))
}

export function formatReportPeriod(value: string) {
  const period = parseReportPeriod(value)
  if (period.type === 'year') return `Năm ${period.year}`
  return period.label
}

export function containsPeriod(range: { startDate: string; endDate: string }, value: string) {
  let itemRange: { startDate: string; endDate: string }
  if (/^\d{4}-W\d{2}$/.test(value)) itemRange = workPeriodRange('week', Number(value.slice(0, 4)), Number(value.slice(-2)))
  else if (/^\d{4}-Q[1-4]$/.test(value)) itemRange = workPeriodRange('quarter', Number(value.slice(0, 4)), Number(value.slice(-1)))
  else if (/^\d{4}-\d{2}$/.test(value)) itemRange = workPeriodRange('month', Number(value.slice(0, 4)), Number(value.slice(5)))
  else if (/^\d{4}$/.test(value)) itemRange = workPeriodRange('year', Number(value), 1)
  else return false
  return itemRange.startDate >= range.startDate && itemRange.endDate <= range.endDate
}

export function nextReportRange(period: ReportPeriod) {
  const start = new Date(`${period.endDate}T00:00:00`)
  start.setDate(start.getDate() + 1)
  const year = start.getFullYear()
  const month = start.getMonth() + 1
  let end: Date
  if (period.type === 'week') { end = new Date(start); end.setDate(end.getDate() + 6) }
  else if (period.type === 'month') end = new Date(year, month, 0)
  else if (period.type === 'quarter') end = new Date(year, Math.ceil(month / 3) * 3, 0)
  else end = new Date(year, 11, 31)
  return { startDate: toISO(start), endDate: toISO(end) }
}

function toISO(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
