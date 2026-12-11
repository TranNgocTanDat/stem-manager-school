export type ServiceType = 'STEM' | 'DIGITAL'
export type StemProgram = 'KDI' | 'ETECH'
export type StemBrandIdentity = 'AIG' | 'ETECH'
export type DigitalProgram = 'KDC' | 'ETECH'
export type StemSubject = 'TINKERING' | 'ROVER' | 'STRAWBEES' | 'ME' | 'THREE_D' | 'AI' | 'UNCODRIO' | 'RIO'
export type SchoolLevel = 'PRIMARY' | 'MIDDLE' | 'HIGH'
export type TermNo = 1 | 2 | 3 | 4
export type TermWeeks = 8 | 9
export type ServiceKey = 'stem' | 'digital'
export type LessonStatus = 'TODO' | 'DOING' | 'DONE'

export interface Region { id: string; name: string }
export interface School { id: string; name: string; code: string; address: string; contactName: string; phone: string; level: SchoolLevel; regionId: string; createdAt: string; zaloGroupStem?: string; zaloGroupDigital?: string }
export interface Registration {
  id: string; schoolId: string; academicYear: string
  stem?: { program: StemProgram; programs?: StemProgram[]; brandIdentity?: StemBrandIdentity; grades: number[]; termStarts?: Partial<Record<TermNo, string>>; termWeeks?: Partial<Record<TermNo, TermWeeks>>; studyDay?: string }
  digital?: { program: DigitalProgram; grades: number[]; startDate?: string; studyDay?: string }
}

// Các kiểu dữ liệu của danh mục chương trình học.
export interface StemCourse { id: string; code: string; program: StemProgram; subject: StemSubject; grade?: number; module?: number; part?: number }
export interface Lesson { id: string; courseId: string; order: number; title: string; note?: string; driveImageUrl?: string; driveImageUrlAig?: string; driveImageUrlEtech?: string }
export interface StemEventGradeLesson { id: string; eventId: string; grade: number; title: string; note?: string; driveImageUrl?: string }
export interface StemEventTemplate { id: string; name: string; announcementIntro?: string; announcementGreeting?: string; gradeLessons: StemEventGradeLesson[] }
export interface RegistrationStemEvent { id: string; registrationId: string; eventId: string; eventName: string; term: TermNo; eventDate: string }
export interface DigitalLesson { id: string; program: DigitalProgram; grade: number; order: number; title: string; note?: string; driveImageUrl?: string }

// Kế hoạch & tiến độ của từng trường
export interface StemPlanItem { id: string; registrationId: string; grade: number; term: 1 | 2 | 3 | 4; courseId: string; effectiveFromWeek: number; changeNote?: string; isVersion?: boolean; lessonOrder?: string[]; excludedLessonIds?: string[] }
export interface DigitalPlanItem { id: string; registrationId: string; grade: number }
export interface LessonProgress { key: string; status: LessonStatus; date?: string } // key = planItemId:lessonId

// Lịch bắt đầu (ISO yyyy-mm-dd): STEM theo từng học phần, Công dân số một ngày chung
export interface Schedule { termStarts: Partial<Record<TermNo, string>>; termWeeks?: Partial<Record<TermNo, TermWeeks>>; startDate: string; stemStudyDay?: string; digitalStudyDay?: string }
export interface Announcement { key: string; registrationId: string; service: ServiceKey; weekStart: string; message: string; announcedAt?: string }
export interface SchoolClosure { id: string; schoolId: string; weekStart: string; reason: string }
export interface Holiday { id: string; name: string; startDate: string; endDate: string }
