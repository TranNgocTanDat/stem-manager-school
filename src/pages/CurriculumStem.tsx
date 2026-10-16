import { useState } from 'react'
import { STEM_PROGRAMS, SUBJECTS, GRADES, PROGRAM_LABEL, coursesOf, lessonsOfCourse } from '../data/catalog'
import type { StemProgram, StemSubject } from '../types'
import { Badge } from '../components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Select } from '../components/ui/select'

export default function CurriculumStem() {
  const [program, setProgram] = useState<StemProgram>('KDI')
  const [subject, setSubject] = useState<StemSubject>('TINKERING')
  const [grade, setGrade] = useState(1)
  const subjectInfo = SUBJECTS.find(s => s.key === subject)!
  const courses = coursesOf(program, subject, subjectInfo.byGrade ? grade : undefined)
  const lessonCount = courses.reduce((total, course) => total + lessonsOfCourse(course.id).length, 0)

  return (
    <div className="space-y-5">
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Danh mục STEM</h2>
        <p className="mt-1 text-sm text-slate-600">Tra cứu khóa học và nội dung bài học theo chương trình, môn học và khối lớp.</p>
      </header>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Điều kiện hiển thị</h3>
            <p className="mt-0.5 text-xs text-slate-500">Chọn bộ lọc để xem danh sách khóa phù hợp.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Chương trình</span>
              <span className="relative block"><Select className="pr-9" value={program} onChange={e => setProgram(e.target.value as StemProgram)}>
                {STEM_PROGRAMS.map(p => <option key={p} value={p}>{PROGRAM_LABEL[p]}</option>)}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Môn học</span>
              <span className="relative block"><Select className="pr-9" value={subject} onChange={e => setSubject(e.target.value as StemSubject)}>
                {SUBJECTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Khối lớp</span>
              <span className="relative block"><Select disabled={!subjectInfo.byGrade} className="pr-9" value={grade} onChange={e => setGrade(+e.target.value)}>
                {subjectInfo.byGrade
                  ? GRADES.map(g => <option key={g} value={g}>Lớp {g}</option>)
                  : <option value={grade}>Không áp dụng cho môn này</option>}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Danh sách khóa học</h3>
          <p className="mt-0.5 text-sm text-slate-500">{subjectInfo.label}{subjectInfo.byGrade ? ` · Lớp ${grade}` : ''} · {PROGRAM_LABEL[program]}</p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline">{courses.length} khóa</Badge>
          <Badge variant="secondary">{lessonCount} bài</Badge>
        </div>
      </div>

      {courses.length === 0 ? <Card><CardContent className="p-8 text-center">
        <p className="font-medium text-slate-700">Chưa có dữ liệu cho lựa chọn này</p>
        <p className="mt-1 text-sm text-slate-500">Thử chọn chương trình, môn học hoặc khối khác.</p>
      </CardContent></Card> : <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {courses.map(course => {
          const courseLessons = lessonsOfCourse(course.id)
          return <Card key={course.id} className="h-full overflow-hidden">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70 pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base text-slate-900">{course.code}</CardTitle>
                <Badge variant="outline">{courseLessons.length} bài</Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <ol className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
                {courseLessons.map(lesson => <li key={lesson.id} className="flex min-w-0 gap-2 border-b border-slate-100 py-2 text-sm leading-5 last:border-0">
                  <span className="shrink-0 font-semibold tabular-nums text-red-700">{lesson.order}.</span>
                  <span className="min-w-0 text-slate-700">{lesson.title}</span>
                </li>)}
              </ol>
            </CardContent>
          </Card>
        })}
      </div>}
    </div>
  )
}
