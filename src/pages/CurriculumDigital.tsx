import { useState } from 'react'
import { DIGITAL_PROGRAMS, GRADES, PROGRAM_LABEL, digitalLessonsOf } from '../data/catalog'
import type { DigitalProgram } from '../types'
import { Badge } from '../components/ui/badge'
import { Card, CardContent } from '../components/ui/card'
import { Select } from '../components/ui/select'

export default function CurriculumDigital() {
  const [program, setProgram] = useState<DigitalProgram>('KDC')
  const [grade, setGrade] = useState(1)
  const lessons = digitalLessonsOf(program, grade)

  return (
    <div className="space-y-5">
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Danh mục Công dân số</h2>
        <p className="mt-1 text-sm text-slate-600">Tra cứu nội dung bài học theo chương trình và khối lớp.</p>
      </header>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Điều kiện hiển thị</h3>
            <p className="mt-0.5 text-xs text-slate-500">Chọn chương trình và khối để xem danh mục bài học.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Chương trình</span>
              <span className="relative block"><Select className="pr-9" value={program} onChange={e => setProgram(e.target.value as DigitalProgram)}>
                {DIGITAL_PROGRAMS.map(p => <option key={p} value={p}>{PROGRAM_LABEL[p]}</option>)}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Khối lớp</span>
              <span className="relative block"><Select className="pr-9" value={grade} onChange={e => setGrade(+e.target.value)}>
                {GRADES.map(g => <option key={g} value={g}>Lớp {g}</option>)}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Bài học lớp {grade}</h3>
          <p className="mt-0.5 text-sm text-slate-500">Chương trình {PROGRAM_LABEL[program]} · danh sách theo thứ tự học.</p>
        </div>
        <Badge variant="secondary">{lessons.length} / 36 bài trong năm</Badge>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-5">
          {lessons.length ? <ol className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
            {lessons.map(lesson => <li key={lesson.id} className="flex min-w-0 items-start gap-3 border-b border-slate-100 py-3 last:border-0">
              <span className="flex h-7 w-10 shrink-0 items-center justify-center rounded-md bg-red-50 text-xs font-semibold tabular-nums text-red-700">{String(lesson.order).padStart(2, '0')}</span>
              <span className="pt-1 text-sm leading-5 text-slate-700">{lesson.title}</span>
            </li>)}
          </ol> : <div className="py-10 text-center">
            <p className="font-medium text-slate-700">Chưa có bài học cho lựa chọn này</p>
            <p className="mt-1 text-sm text-slate-500">Kiểm tra lại chương trình và khối lớp.</p>
          </div>}
        </CardContent>
      </Card>
    </div>
  )
}
