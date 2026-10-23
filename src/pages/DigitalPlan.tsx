import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LessonStatus } from '../types';
import { useAppStore } from '../stores/useAppStore';
import { digitalLessonsOf, PROGRAM_LABEL } from '../data/catalog';
import { digitalPlanActions } from '../stores/actions';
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

export default function DigitalPlan() {
  const { id, registrationId } = useParams()
  const { schools, registrations, digitalPlans, progress } = useAppStore()
  const [gradeSel, setGrade] = useState<number | null>(null)
  const school = schools.find(s => s.id === id)
  const reg = registrations.find(r => r.id === registrationId && r.schoolId === id)
  if (!school || !reg || !reg.digital) return <p>Không tìm thấy đăng ký Công dân số. <Link className="text-brand underline" to="/schools">Về danh sách trường</Link></p>
  const program = reg.digital.program
  const grades = reg.digital.grades
  if (grades.length === 0) return <p>Đăng ký này chưa chọn khối lớp. <Link className="text-brand underline" to={`/schools/${school.id}`}>Vào chi tiết trường</Link> và chọn "Sửa khối".</p>
  const grade = gradeSel !== null && grades.includes(gradeSel) ? gradeSel : grades[0]
  const myPlans = digitalPlans.filter(p => p.registrationId === reg.id)
  const statusOf = (planId: string, lessonId: string) => progress.find(p => p.key === `${planId}:${lessonId}`)?.status ?? 'TODO'

  const total = myPlans.reduce((n, p) => n + digitalLessonsOf(program, p.grade).length, 0)
  const done = myPlans.reduce((n, p) => n + digitalLessonsOf(program, p.grade).filter(l => statusOf(p.id, l.id) === 'DONE').length, 0)
  const item = myPlans.find(p => p.grade === grade)
  const lessons = digitalLessonsOf(program, grade)

  return (
    <div>
      <BackLink to={`/schools/${school.id}`} label={`Trở về ${school.name}`} />
      <PageHeader className="mb-4 mt-2" title={`Kế hoạch Công dân số · ${PROGRAM_LABEL[program]}`} description={`Năm học ${reg.academicYear} · ${myPlans.length} lớp · ${done}/${total} bài hoàn thành`} />

      <div className="flex gap-1 flex-wrap mb-5" role="tablist" aria-label="Chọn lớp">
        {grades.map(g => (
          <Button key={g} size="sm" variant={g === grade ? 'default' : 'outline'} role="tab" aria-selected={g === grade} onClick={() => setGrade(g)}>
            Lớp {g}{myPlans.some(p => p.grade === g) && <span className="ml-1" title="Trường có học lớp này">●</span>}
          </Button>
        ))}
      </div>

      <Card className="max-w-3xl"><CardContent className="p-4">
        <h3 className="font-medium mb-3">Công dân số lớp {grade}</h3>
        {item ? (
          <ol className="space-y-2">
            {lessons.map(l => {
              const st = statusOf(item.id, l.id)
              const info = STATUS.find(s => s.key === st)!
              return (
                <li key={l.id} className="flex items-center justify-between gap-2 text-sm border-t border-slate-100 pt-2">
                  <span>Bài {l.order}. {l.title}</span>
                  <Select aria-label={`Trạng thái bài ${l.order}`} className={`h-9 w-auto py-1 ${info.cls}`} value={st}
                    onChange={e => digitalPlanActions.setStatus(item.id, l.id, e.target.value as LessonStatus)}>
                    {STATUS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </Select>
                </li>
              )
            })}
          </ol>
        ) : <p className="text-sm text-slate-500">Lớp này chưa có kế hoạch. Vào chi tiết trường, chọn "Sửa khối" rồi lưu lại để tạo.</p>}
      </CardContent></Card>
    </div>
  )
}
