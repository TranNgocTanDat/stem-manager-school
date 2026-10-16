import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { stemPlanActions } from '../stores/actions'
import { SUBJECTS, coursesOf, lessonsOfCourse, stemCourses, stemProgramLabels } from '../data/catalog'
import type { LessonStatus, StemSubject } from '../types'

const STATUS: { key: LessonStatus; label: string; cls: string }[] = [
  { key: 'TODO', label: 'Chưa dạy', cls: 'text-slate-600' },
  { key: 'DOING', label: 'Đang dạy', cls: 'text-amber-700' },
  { key: 'DONE', label: 'Hoàn thành', cls: 'text-brand' },
]

export default function StemPlan() {
  const { id, registrationId } = useParams()
  const { schools, registrations, stemPlans, progress } = useAppStore()
  const [gradeSel, setGrade] = useState<number | null>(null)
  const school = schools.find(s => s.id === id)
  const reg = registrations.find(r => r.id === registrationId && r.schoolId === id)
  if (!school || !reg || !reg.stem) return <p>Không tìm thấy đăng ký STEM. <Link className="text-brand underline" to="/schools">Về danh sách trường</Link></p>
  const program = reg.stem.program
  const grades = reg.stem.grades
  if (grades.length === 0) return <p>Đăng ký này chưa chọn khối lớp. <Link className="text-brand underline" to={`/schools/${school.id}`}>Vào chi tiết trường</Link> và chọn "Sửa khối".</p>
  const grade = gradeSel !== null && grades.includes(gradeSel) ? gradeSel : grades[0]
  const myPlans = stemPlans.filter(p => p.registrationId === reg.id)
  const statusOf = (planId: string, lessonId: string) => progress.find(p => p.key === `${planId}:${lessonId}`)?.status ?? 'TODO'

  const total = myPlans.reduce((n, p) => n + lessonsOfCourse(p.courseId).length, 0)
  const done = myPlans.reduce((n, p) => n + lessonsOfCourse(p.courseId).filter(l => statusOf(p.id, l.id) === 'DONE').length, 0)

  // Khóa còn chọn được cho một học phần: cùng môn, đúng khối, và chưa dùng ở học phần còn lại của khối này
  const options = (subject: StemSubject, term: number) => {
    const used = myPlans.filter(p => p.grade === grade && p.term !== term).map(p => p.courseId)
    return coursesOf(program, subject, grade).filter(c => !used.includes(c.id))
  }
  const onSubject = (term: 1 | 2 | 3 | 4, subject: string) => {
    if (!subject) return stemPlanActions.setCourse(reg.id, grade, term, null)
    const first = options(subject as StemSubject, term)[0]
    if (first) stemPlanActions.setCourse(reg.id, grade, term, first.id)
  }

  return (
    <div>
      <Link className="text-sm text-brand hover:underline" to={`/schools/${school.id}`}>{school.name}</Link>
      <h2 className="text-2xl font-semibold mt-2">Kế hoạch STEM · {stemProgramLabels(reg.stem)}</h2>
      <p className="text-sm text-slate-600 mb-4">Năm học {reg.academicYear} · {done}/{total} bài hoàn thành</p>

      <div className="flex gap-1 flex-wrap mb-5" role="tablist" aria-label="Chọn lớp">
        {grades.map(g => (
          <button key={g} role="tab" aria-selected={g === grade} onClick={() => setGrade(g)}
            className={`px-3 py-1.5 rounded text-sm border ${g === grade ? 'bg-brand text-white border-brand' : 'bg-white border-slate-300'}`}>
            Lớp {g}{myPlans.some(p => p.grade === g) && <span className="ml-1" title="Đã có kế hoạch">●</span>}
          </button>
        ))}
      </div>

      {([1, 2] as const).map(sem => (
        <div key={sem} className="mb-6">
          <h3 className="text-lg font-semibold mb-2">Học kỳ {sem}</h3>
          <div className="grid lg:grid-cols-2 gap-4">
        {([sem * 2 - 1, sem * 2] as (1 | 2 | 3 | 4)[]).map(term => {
          const item = myPlans.find(p => p.grade === grade && p.term === term)
          const course = item && stemCourses.find(c => c.id === item.courseId)
          const subject = course?.subject ?? ''
          return (
            <section key={term} className="bg-white border border-slate-200 rounded p-4">
              <h3 className="font-semibold mb-2">Học phần {term}</h3>
              <label className="block text-sm mb-3">Môn học
                <select className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 bg-white" value={subject} onChange={e => onSubject(term, e.target.value)}>
                  <option value="">Chưa chọn môn</option>
                  {SUBJECTS.map(s => {
                    const n = options(s.key, term).length
                    const note = n > 0 || s.key === subject ? '' : coursesOf(program, s.key, grade).length === 0 ? ' (chưa có dữ liệu)' : ' (đã dùng hết khóa)'
                    return <option key={s.key} value={s.key} disabled={!!note}>{s.label}{note}</option>
                  })}
                </select>
              </label>
              {item && course ? (
                <>
                  <label className="block text-sm mb-3">Khóa học
                    <select className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 bg-white" value={course.id}
                      onChange={e => stemPlanActions.setCourse(reg.id, grade, term, e.target.value)}>
                      {options(course.subject, term).map(c => <option key={c.id} value={c.id}>{c.code} · {lessonsOfCourse(c.id)[0]?.title}</option>)}
                    </select>
                  </label>
                  <ol className="space-y-2">
                    {lessonsOfCourse(course.id).map(l => {
                      const st = statusOf(item.id, l.id)
                      const info = STATUS.find(s => s.key === st)!
                      return (
                        <li key={l.id} className="flex items-center justify-between gap-2 text-sm border-t border-slate-100 pt-2">
                          <span>Bài {l.order}. {l.title}</span>
                          <select aria-label={`Trạng thái bài ${l.order}`} className={`border border-slate-300 rounded px-1 py-1 bg-white ${info.cls}`} value={st}
                            onChange={e => stemPlanActions.setStatus(item.id, l.id, e.target.value as LessonStatus)}>
                            {STATUS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                          </select>
                        </li>
                      )
                    })}
                  </ol>
                </>
              ) : <p className="text-sm text-slate-500">Chọn môn để gán khóa học, sau đó có thể đổi sang khóa khác của cùng môn.</p>}
            </section>
          )
        })}
          </div>
        </div>
      ))}
    </div>
  )
}
