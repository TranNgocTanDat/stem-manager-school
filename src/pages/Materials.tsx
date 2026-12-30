import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiErrorMessage } from '../api/client'
import { materialRows, materialSchools, type MaterialRow, type MaterialSchool } from '../api/materials'
import { MaterialPhotoViewer, type MaterialProof } from '../components/MaterialPhoto'
import { Button, buttonVariants } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { addDays, fmtDM, fmtDMY, mondayOf, todayISO } from '../utils/dates'

type State = 'PENDING' | 'PACKED' | 'DELIVERED' | 'LATE'
const styles: Record<State, string> = {
  PENDING: 'border-slate-200 bg-slate-50 text-slate-700',
  PACKED: 'border-amber-300 bg-amber-100 text-amber-950',
  DELIVERED: 'border-emerald-300 bg-emerald-100 text-emerald-950',
  LATE: 'border-red-300 bg-red-100 text-red-950',
}
const names: Record<State, string> = { PENDING: 'Chưa xếp', PACKED: 'Đã xếp', DELIVERED: 'Đã giao', LATE: 'Chưa giao, còn ≤ 7 ngày' }
function stateOf(row: MaterialRow, today: string): State {
  if (row.delivered) return 'DELIVERED'
  if (row.packed) return 'PACKED'
  return (row.studyDate ?? row.weekStart) <= addDays(today, 7) ? 'LATE' : 'PENDING'
}
export default function Materials() {
  const [schools, setSchools] = useState<MaterialSchool[]>([])
  const [rows, setRows] = useState<MaterialRow[]>([])
  const [school, setSchool] = useState('')
  const [date, setDate] = useState(todayISO)
  const [filter, setFilter] = useState('ALL')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [proof, setProof] = useState<MaterialProof | null>(null)
  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setRows([])
    const load = async () => {
      const choices = await materialSchools()
      if (!active) return
      setSchools(choices)
      const targets = school ? choices.filter(s => s.registrationId === school) : choices
      const result: MaterialRow[] = []
      for (let i = 0; i < targets.length; i += 6) {
        const part = await Promise.all(targets.slice(i, i + 6).map(s => materialRows(s.registrationId)))
        if (!active) return
        result.push(...part.flat())
      }
      if (active) setRows(result)
    }
    void load().catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [school, revision])
  const start = mondayOf(date)
  const weeks = Array.from({ length: 4 }, (_, i) => addDays(start, i * 7))
  const scope = useMemo(() => rows.filter(r => r.weekStart >= start && r.weekStart <= weeks[3]), [rows, start, weeks[3]])
  const visible = scope.filter(r => filter === 'ALL' || stateOf(r, todayISO()) === filter)
  const groups = [...new Set(visible.map(r => r.registrationId))].map(id => ({
    id, rows: visible.filter(r => r.registrationId === id), name: visible.find(r => r.registrationId === id)!.schoolName,
  })).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold">Quản lý học liệu</h1><p className="mt-1 text-sm text-muted-foreground">Theo dõi học liệu Tinkering theo trường và tuần.</p></div>
      <Link className={buttonVariants({ variant: 'outline' })} to="/materials/warehouse">Trang xác nhận của kho</Link>
    </div>
    <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
      <label className="text-sm font-medium">Trường / năm học<Select className="mt-1" value={school} onChange={e => setSchool(e.target.value)}>
        <option value="">Tất cả trường</option>{schools.map(s => <option key={s.registrationId} value={s.registrationId}>{s.schoolName} · {s.academicYear}</option>)}
      </Select></label>
      <label className="text-sm font-medium">Tuần bắt đầu xem<Input type="date" className="mt-1" value={date} onChange={e => { if (e.target.value) setDate(e.target.value) }} /></label>
      <label className="text-sm font-medium">Trạng thái<Select className="mt-1" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="ALL">Tất cả</option>{Object.entries(names).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select></label>
    </div>
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" size="sm" onClick={() => setDate(addDays(start, -28))}>← 4 tuần trước</Button>
      <p className="text-center text-sm font-medium">{fmtDMY(start)} – {fmtDMY(addDays(start, 25))}</p>
      <Button variant="outline" size="sm" onClick={() => setDate(addDays(start, 28))}>4 tuần sau →</Button>
    </div>
    <div className="flex flex-wrap gap-2">{(Object.keys(names) as State[]).map(s =>
      <span key={s} className={`rounded-full border px-3 py-1 text-xs font-medium ${styles[s]}`}>{names[s]} · {scope.filter(r => stateOf(r, todayISO()) === s).length}</span>)}</div>
    {loading ? <p>Đang tải học liệu…</p> : error ? <p role="alert" className="text-destructive">{error} <Button onClick={() => setRevision(n => n + 1)}>Tải lại</Button></p> :
      !groups.length ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Không có bài Tinkering trong khoảng đã chọn.</p> :
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead className="bg-muted"><tr><th className="border-r p-3">Trường</th>{weeks.map(w => <th key={w} className="border-r p-3">{fmtDM(w)} – {fmtDM(addDays(w, 4))}</th>)}</tr></thead>
          <tbody>{groups.map(g => <tr key={g.id} className="border-t align-top">
            <th className="w-44 border-r p-3 font-semibold">{g.name}<p className="text-xs font-normal text-muted-foreground">{g.rows[0].academicYear}</p></th>
            {weeks.map(w => <td key={w} className="w-1/4 space-y-2 border-r p-2">
              {g.rows.filter(r => r.weekStart === w).map(r => {
                const s = stateOf(r, todayISO())
                return <div key={r.planId + r.lessonId} className={`rounded-lg border p-2 ${styles[s]}`}>
                  <p className="font-semibold">Khối {r.grade} · {r.title}</p><p className="mt-1 text-xs">HP {r.term} · Tuần {r.weekNo ?? '—'} · {names[s]}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs underline">
                    {r.packed && <button onClick={() => setProof(r.packed!)}>Ảnh xếp</button>}
                    {r.delivered && <button onClick={() => setProof(r.delivered!)}>Ảnh giao</button>}
                  </div>
                </div>
              })}
              {!g.rows.some(r => r.weekStart === w) && <span className="block p-2 text-muted-foreground">—</span>}
            </td>)}
          </tr>)}</tbody>
        </table>
      </div>}
    <p className="text-xs text-muted-foreground">Màu đỏ áp dụng khi tuần học bắt đầu trong 7 ngày tới hoặc đã qua mà chưa xếp. Đã xếp hiện vàng, đã giao hiện xanh.</p>
    {proof && <MaterialPhotoViewer proof={proof} close={() => setProof(null)} />}
  </section>
}
