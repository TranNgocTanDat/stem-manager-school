import type { StemCourse, Lesson, StemEventTemplate, RegistrationStemEvent, DigitalLesson, StemProgram, DigitalProgram, StemSubject, SchoolLevel } from '../types'

export const STEM_PROGRAMS: StemProgram[] = ['KDI', 'ETECH']
export const DIGITAL_PROGRAMS: DigitalProgram[] = ['KDC', 'ETECH']
export const GRADES = Array.from({ length: 12 }, (_, i) => i + 1)
// byGrade: khóa gắn với khối (Tink-G1.1). Rover/Strawbees theo module (M1.1) nên dùng được cho mọi khối.
export const SUBJECTS: { key: StemSubject; prefix: string; label: string; byGrade: boolean }[] = [
  { key: 'TINKERING', prefix: 'Tink', label: 'Tinkering', byGrade: true },
  { key: 'ROVER', prefix: 'Rover', label: 'Rover', byGrade: false },
  { key: 'STRAWBEES', prefix: 'Straw', label: 'Strawbees', byGrade: false },
  { key: 'ME', prefix: 'ME', label: 'ME', byGrade: false },
  { key: 'THREE_D', prefix: '3D', label: '3D Design', byGrade: false },
  { key: 'AI', prefix: 'AI', label: 'AI', byGrade: false },
  { key: 'UNCODRIO', prefix: 'UnCodRio', label: 'UnCodRio', byGrade: false },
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

// Danh mục nội dung được nạp từ API sau khi đăng nhập; không khởi tạo bằng dữ liệu mẫu.
export const stemCourses: StemCourse[] = []
export const lessons: Lesson[] = []
export const stemEventTemplates: StemEventTemplate[] = []
export const stemEventAssignments: RegistrationStemEvent[] = []
export const digitalLessons: DigitalLesson[] = []

// Khóa của môn theo khối chỉ trả về đúng khối; khóa theo module (Rover, Strawbees) dùng được cho mọi khối.
export const coursesOf = (p: StemProgram, subject?: StemSubject, grade?: number) =>
  stemCourses.filter(c => c.program === p && (!subject || c.subject === subject) && (grade === undefined || c.grade === undefined || c.grade === grade))
export const lessonsOfCourse = (courseId: string) => lessons.filter(l => l.courseId === courseId)
export const stemEventLessonForGrade = (eventId: string, grade: number) =>
  stemEventTemplates.find(event => event.id === eventId)?.gradeLessons.find(lesson => lesson.grade === grade)
export const isStemEventLesson = (lesson: Pick<Lesson, 'title'>) =>
  lesson.title.trim().toLocaleLowerCase('vi') === 'event tổng kết học phần'
export const digitalLessonsOf = (p: DigitalProgram, grade: number) => digitalLessons.filter(l => l.program === p && l.grade === grade)
