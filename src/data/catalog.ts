import type { StemCourse, Lesson, DigitalLesson, StemProgram, DigitalProgram, StemSubject, SchoolLevel } from '../types'
import { parseStemTable } from './stem/parse'
import { KDI_STEM_TABLE } from './stem/kdi'
import { ETECH_STEM_TABLE } from './stem/etech'
import { KDC_DIGITAL } from './digital/kdc'
import { ETECH_DIGITAL } from './digital/etech'

export const STEM_PROGRAMS: StemProgram[] = ['KDI', 'ETECH']
export const DIGITAL_PROGRAMS: DigitalProgram[] = ['KDC', 'ETECH']
export const GRADES = Array.from({ length: 12 }, (_, i) => i + 1)
// byGrade: khóa gắn với khối (Tink-G1.1). Rover/Strawbees theo module (M1.1) nên dùng được cho mọi khối.
export const SUBJECTS: { key: StemSubject; prefix: string; label: string; byGrade: boolean }[] = [
  { key: 'TINKERING', prefix: 'Tink', label: 'Tinkering', byGrade: true },
  { key: 'ROVER', prefix: 'Rover', label: 'Rover', byGrade: false },
  { key: 'STRAWBEES', prefix: 'Straw', label: 'Strawbees', byGrade: false },
  { key: 'RIO', prefix: 'Rio', label: 'Rio', byGrade: false },
]
export const PROGRAM_LABEL: Record<string, string> = { KDI: 'KDI', ETECH: 'ETech', KDC: 'KDC' }
export const stemProgramLabels = (stem: { program: StemProgram; programs?: StemProgram[] }) =>
  (stem.programs?.length ? stem.programs : [stem.program]).map(p => PROGRAM_LABEL[p]).join(', ')

export const LEVELS: { key: SchoolLevel; label: string; grades: number[] }[] = [
  { key: 'PRIMARY', label: 'Tiểu học', grades: [1, 2, 3, 4, 5] },
  { key: 'MIDDLE', label: 'THCS', grades: [6, 7, 8, 9] },
  { key: 'HIGH', label: 'THPT', grades: [10, 11, 12] },
]
export const gradesOfLevel = (k?: SchoolLevel) => (LEVELS.find(l => l.key === k) ?? LEVELS[0]).grades
export const levelLabel = (k?: SchoolLevel) => LEVELS.find(l => l.key === k)?.label ?? ''

// ---- STEM: mỗi chương trình có bảng dữ liệu riêng (data/stem/kdi.ts, etech.ts) ----
const STEM_SOURCES: Record<StemProgram, string> = { KDI: KDI_STEM_TABLE, ETECH: ETECH_STEM_TABLE }
export const stemCourses: StemCourse[] = []
export const lessons: Lesson[] = []
for (const program of STEM_PROGRAMS)
  for (const raw of parseStemTable(STEM_SOURCES[program])) {
    const subject = SUBJECTS.find(s => s.prefix === raw.prefix)!.key
    const id = `${program}-${raw.code}`
    stemCourses.push({ id, code: raw.code, program, subject, grade: raw.grade, module: raw.module, part: raw.part })
    raw.lessons.forEach((title, i) => lessons.push({ id: `${id}-L${i + 1}`, courseId: id, order: i + 1, title }))
  }

// ---- Công dân số: mỗi chương trình có dữ liệu riêng (data/digital/kdc.ts, etech.ts) ----
const DIGITAL_SOURCES: Record<DigitalProgram, Record<number, string[]>> = { KDC: KDC_DIGITAL, ETECH: ETECH_DIGITAL }
export const digitalLessons: DigitalLesson[] = []
for (const program of DIGITAL_PROGRAMS)
  for (const grade of GRADES)
    (DIGITAL_SOURCES[program][grade] ?? []).forEach((title, i) =>
      digitalLessons.push({ id: `${program}-G${grade}-L${i + 1}`, program, grade, order: i + 1, title }))

// Khóa của môn theo khối chỉ trả về đúng khối; khóa theo module (Rover, Strawbees) dùng được cho mọi khối.
export const coursesOf = (p: StemProgram, subject?: StemSubject, grade?: number) =>
  stemCourses.filter(c => c.program === p && (!subject || c.subject === subject) && (grade === undefined || c.grade === undefined || c.grade === grade))
export const lessonsOfCourse = (courseId: string) => lessons.filter(l => l.courseId === courseId)
export const digitalLessonsOf = (p: DigitalProgram, grade: number) => digitalLessons.filter(l => l.program === p && l.grade === grade)
