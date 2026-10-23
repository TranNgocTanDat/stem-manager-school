import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { stemPlanActions } from '../stores/actions'
import { SUBJECTS, coursesOf, lessonsOfCourse, stemCourses, stemProgramLabels } from '../data/catalog'
import type { LessonStatus, StemSubject } from '../types'
import { BackLink } from '../components/ui/back-link'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { Select } from '../components/ui/select'
import { PageHeader } from '../components/ui/page-header'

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
      <BackLink to={`/schools/${school.id}`} label={`Trở về ${school.name}`} />
      <PageHeader className="mb-4 mt-2" title={`Kế hoạch STEM · ${stemProgramLabels(reg.stem)}`} description={`Năm học ${reg.academicYear} · ${done}/${total} bài hoàn thành`} />

      <div className="flex gap-1 flex-wrap mb-5" role="tablist" aria-label="Chọn lớp">
        {grades.map(g => (
          <Button key={g} size="sm" variant={g === grade ? 'default' : 'outline'} role="tab" aria-selected={g === grade} onClick={() => setGrade(g)}>
            Lớp {g}{myPlans.some(p => p.grade === g) && <span className="ml-1" title="Đã có kế hoạch">●</span>}
          </Button>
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
            <Card key={term}><CardContent className="p-4">
              <h3 className="font-semibold mb-2">Học phần {term}</h3>
              <label className="block text-sm mb-3">Môn học
                <Select className="mt-1" value={subject} onChange={e => onSubject(term, e.target.value)}>
                  <option value="">Chưa chọn môn</option>
                  {SUBJECTS.map(s => {
                    const n = options(s.key, term).length
                    const note = n > 0 || s.key === subject ? '' : coursesOf(program, s.key, grade).length === 0 ? ' (chưa có dữ liệu)' : ' (đã dùng hết khóa)'
                    return <option key={s.key} value={s.key} disabled={!!note}>{s.label}{note}</option>
                  })}
                </Select>
              </label>
              {item && course ? (
                <>
                  <label className="block text-sm mb-3">Khóa học
                    <Select className="mt-1" value={course.id}
                      onChange={e => stemPlanActions.setCourse(reg.id, grade, term, e.target.value)}>
                      {options(course.subject, term).map(c => <option key={c.id} value={c.id}>{c.code}</option>)}
                    </Select>
                  </label>
                  <ol className="space-y-2">
                    {lessonsOfCourse(course.id).map(l => {
                      const st = statusOf(item.id, l.id)
                      const info = STATUS.find(s => s.key === st)!
                      return (
                        <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_minmax(8.5rem,10rem)] items-center gap-3 border-t border-slate-100 pt-2 text-sm">
                          <span className="min-w-0 break-words leading-5 text-slate-700">Bài {l.order}. {l.title}</span>
                          <Select aria-label={`Trạng thái bài ${l.order}`} className={`h-9 w-full py-1 ${info.cls}`} value={st}
                            onChange={e => stemPlanActions.setStatus(item.id, l.id, e.target.value as LessonStatus)}>
                            {STATUS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                          </Select>
                        </li>
                      )
                    })}
                  </ol>
                </>
              ) : <p className="text-sm text-slate-500">Chọn môn để gán khóa học, sau đó có thể đổi sang khóa khác của cùng môn.</p>}
            </CardContent></Card>
          )
        })}
          </div>
        </div>
      ))}
    </div>
  )
}
