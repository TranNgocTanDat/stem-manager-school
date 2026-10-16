import type { Announcement, DigitalPlanItem, Registration, School, StemPlanItem } from '../types'
import { addDays, weekStartOf } from '../utils/dates'
import { coursesOf, SUBJECTS } from './catalog'
import { buildMessage, buildWeeks } from '../stores/schedule'

type SourceRow = {
  region: string
  name: string
  start: string
  stem: ('KDI' | 'ETECH')[]
  digital: 'KDC' | 'ETECH' | null
  reported: number[]
}

const sourceRows: SourceRow[] = [
  { region: 'Thuận An', name: 'TH An Phú 2', start: '2026-09-14', stem: ['KDI'], digital: null, reported: [1, 2, 3, 4, 5, 6] },
  { region: 'Thuận An', name: 'TH An Phú 3', start: '2026-10-05', stem: ['KDI'], digital: null, reported: [1, 2, 3] },
  { region: 'Thuận An', name: 'TH An Phú', start: '2026-10-05', stem: ['KDI', 'ETECH'], digital: 'ETECH', reported: [1, 2, 3] },
  { region: 'Bến Cát', name: 'TH An Tây', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2, 3] },
  { region: 'Thủ Dầu 1', name: 'TH Định Hòa', start: '2026-10-05', stem: ['KDI'], digital: 'KDC', reported: [1, 2, 3] },
  { region: 'Thủ Dầu 1', name: 'TH Định Hòa 2', start: '2026-09-07', stem: ['ETECH'], digital: 'KDC', reported: [1, 2, 3, 4, 5, 6, 7] },
  { region: 'Thuận An', name: 'TH Lái Thiêu', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: 'Thuận An', name: 'TH Phan Chu Trinh', start: '2026-09-14', stem: [], digital: 'KDC', reported: [1, 2, 3, 4] },
  { region: 'Thủ Dầu 1', name: 'TH Phú Lợi', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: 'Thuận An', name: 'TH Trần Quốc Toản', start: '2026-09-14', stem: [], digital: 'KDC', reported: [1, 2, 3, 4] },
  { region: 'Thuận An', name: 'TH Bình Nhâm', start: '2026-10-05', stem: ['KDI'], digital: 'KDC', reported: [1, 2, 3] },
  { region: 'Thuận An', name: 'TH Tuy An', start: '2026-10-12', stem: ['KDI'], digital: null, reported: [1, 2] },
  { region: 'Thuận An', name: 'TH Bình Hòa 2', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: 'Tân Uyên', name: 'TH Phú Chánh', start: '2026-09-14', stem: ['ETECH'], digital: null, reported: [1, 2, 4, 5, 6] },
  { region: 'Thuận An', name: 'TH Tân Thới', start: '2026-09-16', stem: ['KDI'], digital: null, reported: [1, 2, 3, 4, 5, 6] },
  { region: 'Thủ Dầu 1', name: 'TH Phú Lợi 2', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: 'Thuận An', name: 'TH Bình Chuẩn', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: 'Thuận An', name: 'TH Thuận An (TH An Sơn, TH Lý Tự Trọng, TH Hồ Văn Mên)', start: '2026-10-12', stem: [], digital: 'KDC', reported: [1] },
  { region: '', name: 'TH Vĩnh Tân (TH Vĩnh Tân, TH Tân Bình)', start: '2026-10-05', stem: ['KDI'], digital: 'KDC', reported: [1, 2, 3] },
  { region: '', name: 'TH Thường Tân', start: '2026-10-05', stem: ['KDI'], digital: null, reported: [1, 2, 3] },
  { region: 'Bến Cát', name: 'TH Lương Thế Vinh (Bến Cát)', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Bình Quới (TH Bình Quới, TH Bình Chuẩn 2)', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'THCS Tân Thới', start: '2026-10-05', stem: ['KDI'], digital: 'KDC', reported: [1, 2, 3] },
  { region: '', name: 'TH Hồ Hảo Hớn', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Thới Hòa', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Phú Tân', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Phú Mỹ', start: '2026-10-05', stem: ['KDI'], digital: null, reported: [1, 2, 3] },
  { region: '', name: 'TH Phú Hòa 2', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Tân An', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Bình Chuẩn 3', start: '2026-10-05', stem: ['ETECH'], digital: 'KDC', reported: [1, 2, 3] },
  { region: '', name: 'TH Bình Thuận', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'THCS Nguyễn Thái Bình', start: '2026-10-05', stem: ['KDI'], digital: null, reported: [1, 2, 3] },
  { region: '', name: 'TH An Thạnh (TH An Thạnh, TH Lương Thế Vinh – Thuận An)', start: '2026-10-12', stem: [], digital: 'KDC', reported: [1] },
  { region: '', name: 'THCS Bình Chuẩn', start: '2026-10-05', stem: ['KDI'], digital: 'KDC', reported: [1, 2, 3] },
  { region: '', name: 'TH Hòa Lợi (TH Hòa Lợi, TH Nguyễn Thái Bình)', start: '2026-10-05', stem: [], digital: 'KDC', reported: [1, 2] },
  { region: '', name: 'TH Nguyễn Du', start: '2026-10-05', stem: ['ETECH'], digital: null, reported: [1, 2, 3] },
  { region: '', name: 'TH Tân Thành (TH Tân Thành, TH–THCS Tân Định, TH Đất Cuốc)', start: '2026-10-19', stem: ['KDI', 'ETECH'], digital: 'ETECH', reported: [1] },
  { region: 'Thuận An', name: 'TH Bình Hòa', start: '2026-10-05', stem: ['KDI'], digital: 'ETECH', reported: [1, 2, 3] },
]

const regionRows = [
  { id: 'region-thuan-an', name: 'Thuận An' },
  { id: 'region-ben-cat', name: 'Bến Cát' },
  { id: 'region-thu-dau-1', name: 'Thủ Dầu 1' },
  { id: 'region-tan-uyen', name: 'Tân Uyên' },
  { id: 'region-unassigned', name: 'Chưa phân khu' },
]
const regionIdOf = (name: string) => regionRows.find(r => r.name === name)?.id ?? 'region-unassigned'
const gradesOfSchool = (name: string) => name.startsWith('THCS') ? [6, 7, 8, 9] : [1, 2, 3, 4, 5]
const year = '2026-2027'

export const seedRegions = regionRows
export const seedSchools: School[] = sourceRows.map((row, index) => ({
  id: `s${String(index + 1).padStart(2, '0')}`,
  name: row.name,
  code: `TR-${String(index + 1).padStart(3, '0')}`,
  address: '', contactName: '', phone: '',
  level: row.name.startsWith('THCS') ? 'MIDDLE' : 'PRIMARY',
  regionId: regionIdOf(row.region),
  createdAt: '2026-10-16',
}))

export const seedRegistrations: Registration[] = sourceRows.flatMap((row, index) => {
  if (!row.stem.length && !row.digital) return []
  const start = weekStartOf(row.start)
  return [{
    id: `r${String(index + 1).padStart(2, '0')}`,
    schoolId: `s${String(index + 1).padStart(2, '0')}`,
    academicYear: year,
    ...(row.stem.length ? { stem: {
      program: row.stem[0],
      ...(row.stem.length > 1 ? { programs: row.stem } : {}),
      grades: gradesOfSchool(row.name),
      termStarts: { 1: start, 2: addDays(start, 8 * 7) },
    } } : {}),
    ...(row.digital ? { digital: { program: row.digital, grades: gradesOfSchool(row.name), startDate: row.start } } : {}),
  }]
})

export const seedStemPlans: StemPlanItem[] = seedRegistrations.flatMap(reg => {
  if (!reg.stem) return []
  const subject = SUBJECTS.find(s => s.key === 'TINKERING')!
  return reg.stem.grades.flatMap(grade => ([1, 2] as const).flatMap(term => {
    const course = coursesOf(reg.stem!.program, subject.key, grade).find(c => c.part === term)
    return course ? [{ id: `sp-${reg.id}-${grade}-t${term}`, registrationId: reg.id, grade, term, courseId: course.id }] : []
  }))
})

export const seedDigitalPlans: DigitalPlanItem[] = seedRegistrations.flatMap(reg => reg.digital
  ? reg.digital.grades.map(grade => ({ id: `dp-${reg.id}-${grade}`, registrationId: reg.id, grade }))
  : [])

const seedMessages = (): Announcement[] => seedRegistrations.flatMap(reg => {
  const source = sourceRows[Number(reg.id.slice(1)) - 1]
  if (!reg.stem) return []
  const service = 'stem' as const
  const weeks = buildWeeks(reg, service, seedStemPlans, seedDigitalPlans)
  return source.reported.flatMap(lessonNo => {
    const week = weeks.find(w => w.items.some(item => item.term === 1 && item.lessonNo === lessonNo))
    return week ? [{
      key: `${reg.id}:${service}:${week.weekStart}`,
      registrationId: reg.id,
      service,
      weekStart: week.weekStart,
      message: buildMessage(seedSchools.find(s => s.id === reg.schoolId)!.name, reg, service, week),
    }] : []
  })
})

export const seedAnnouncements = seedMessages()
