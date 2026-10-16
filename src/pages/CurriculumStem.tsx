import { useState } from 'react'
import { STEM_PROGRAMS, SUBJECTS, GRADES, PROGRAM_LABEL, coursesOf, lessonsOfCourse } from '../data/catalog'
import type { StemProgram, StemSubject } from '../types'
export default function CurriculumStem() {
  const [program, setProgram] = useState<StemProgram>('KDI')
  const [subject, setSubject] = useState<StemSubject>('TINKERING')
  const [grade, setGrade] = useState(1)
  const byGrade = SUBJECTS.find(s => s.key === subject)!.byGrade
  const courses = coursesOf(program, subject, byGrade ? grade : undefined)
  const sel = 'border border-slate-300 rounded px-2 py-1 bg-white'
  return (
    <div>
      <h2 className="text-2xl font-semibold mb-4">Danh mục STEM</h2>
      <div className="flex gap-3 mb-4 flex-wrap">
        <select className={sel} value={program} onChange={e => setProgram(e.target.value as StemProgram)}>{STEM_PROGRAMS.map(p => <option key={p} value={p}>{PROGRAM_LABEL[p]}</option>)}</select>
        <select className={sel} value={subject} onChange={e => setSubject(e.target.value as StemSubject)}>{SUBJECTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        {byGrade && <select className={sel} value={grade} onChange={e => setGrade(+e.target.value)}>{GRADES.map(g => <option key={g} value={g}>Lớp {g}</option>)}</select>}
      </div>
      {courses.length === 0 && <p className="text-sm text-slate-500">Chưa có dữ liệu cho môn này.</p>}
      <div className="grid md:grid-cols-2 gap-4">
        {courses.map(c => (
          <div key={c.id} className="bg-white border border-slate-200 rounded p-4">
            <h3 className="font-semibold mb-2">{c.code}</h3>
            <ol className="list-decimal pl-5 text-sm space-y-1">{lessonsOfCourse(c.id).map(l => <li key={l.id}>{l.title}</li>)}</ol>
          </div>
        ))}
      </div>
    </div>
  )
}
