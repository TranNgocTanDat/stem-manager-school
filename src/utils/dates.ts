import type { TermNo, TermWeeks } from '../types'

export const WEEKS_PER_TERM = 9
export const weeksForTerm = (term: TermNo, values?: Partial<Record<TermNo, number>>): TermWeeks =>
  values?.[term] === 8 ? 8 : 9
export const normalizeTermWeeks = (values?: Partial<Record<TermNo, number>>): Record<TermNo, TermWeeks> => ({
  1: weeksForTerm(1, values), 2: weeksForTerm(2, values), 3: weeksForTerm(3, values), 4: weeksForTerm(4, values),
})
const pad = (n: number) => String(n).padStart(2, '0')
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const todayISO = () => toISO(new Date())
export const addDays = (s: string, n: number) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d) }
export const fmtDM = (s: string) => `${pad(parseISO(s).getDate())}/${pad(parseISO(s).getMonth() + 1)}`
export const fmtDMY = (s: string) => `${fmtDM(s)}/${parseISO(s).getFullYear()}`

// Thứ 2 của tuần chứa ngày s
export const mondayOf = (s: string) => { const d = parseISO(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toISO(d) }
// Ngày bắt đầu học: chọn thứ 2-6 thì lấy thứ 2 của tuần đó; chọn thứ 7 / chủ nhật thì lấy thứ 2 tuần sau
export const weekStartOf = (s: string) => {
  const d = parseISO(s); const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() + (dow >= 5 ? 7 - dow : -dow)); return toISO(d)
}
export const normTerms = (t: Partial<Record<TermNo, string>>) =>
  Object.fromEntries(Object.entries(t).filter(([, v]) => v).map(([k, v]) => [k, weekStartOf(v as string)])) as Partial<Record<TermNo, string>>
