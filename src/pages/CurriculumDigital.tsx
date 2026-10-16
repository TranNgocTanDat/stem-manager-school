import { useState } from 'react'
import { DIGITAL_PROGRAMS, GRADES, PROGRAM_LABEL, digitalLessonsOf } from '../data/catalog'
import type { DigitalProgram } from '../types'
export default function CurriculumDigital() {
  const [program, setProgram] = useState<DigitalProgram>('KDC')
  const [grade, setGrade] = useState(1)
  const sel = 'border border-slate-300 rounded px-2 py-1 bg-white'
  return (
    <div>
      <h2 className="text-2xl font-semibold mb-4">Danh mục Công dân số</h2>
      <div className="flex gap-3 mb-4">
        <select className={sel} value={program} onChange={e => setProgram(e.target.value as DigitalProgram)}>{DIGITAL_PROGRAMS.map(p => <option key={p} value={p}>{PROGRAM_LABEL[p]}</option>)}</select>
        <select className={sel} value={grade} onChange={e => setGrade(+e.target.value)}>{GRADES.map(g => <option key={g} value={g}>Lớp {g}</option>)}</select>
      </div>
      <ol className="list-decimal bg-white border border-slate-200 rounded p-4 pl-9 text-sm space-y-1">{digitalLessonsOf(program, grade).map(l => <li key={l.id}>{l.title}</li>)}</ol>
    </div>
  )
}
