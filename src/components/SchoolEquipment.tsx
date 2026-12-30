import { useEffect, useMemo, useState } from 'react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { toast } from './ui/toast'
import { useSchoolWeek } from '../stores/useSchoolWeek'
import { addDays, fmtDMY } from '../utils/dates'

type Slot = { weekday: number; session: 'MORNING' | 'AFTERNOON'; period: number; subject: string }
type Classroom = { id: string; name: string; grade: number; studentCount: number; slots: Slot[] }
const tabletTypes = ['A9', 'A9+', 'JOYSTAR']
const labels: Record<string, string> = { A9: 'A9', 'A9+': 'A9+', JOYSTAR: 'Joystar' }
const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
type Demand = { key: string; label: string; tablet: number; rover: number; rio: number; classes: string[] }
const rules: Record<string, [number, number, number]> = {
  TINKERING: [0, 0, 0], THREE_D: [1, 0, 0], RIO_M1_1: [1, 0, 1],
  ROVER: [1, 1, 0], AI: [1, 0, 0], RIO: [0, 0, 1], UNCODRIO: [0, 0, 1],
}
export default function SchoolEquipment({ schoolId, year, onYearChange, onDirtyChange, referenceDate, onReferenceDateChange }: {
  schoolId: string; year: string; onYearChange: (year: string) => void; onDirtyChange: (dirty: boolean) => void; referenceDate: string; onReferenceDateChange: (date: string) => void
}) {
  const [classes, setClasses] = useState<Classroom[]>([])
  const [types, setTypes] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const { weekStart, modules } = useSchoolWeek(schoolId, year, referenceDate)
  const base = `/schools/${schoolId}/classrooms`
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setClasses([]); setTypes([]); setDirty(false)
    if (!/^\d{4}-\d{4}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) {
      setError('Năm học không hợp lệ.'); setLoading(false); return
    }
    Promise.all([api.get(base, { params: { academicYear: year } }), api.get(`${base}/equipment`, { params: { academicYear: year } })])
      .then(([a, b]) => {
        if (!active) return
        setClasses(resultOf<Classroom[]>(a.data) ?? [])
        setTypes(resultOf<{ tabletTypes: string[] }>(b.data)?.tabletTypes ?? [])
      }).catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [base, year, revision])
  const { periods, unknown } = useMemo(() => {
    const grouped = new Map<string, Demand>()
    const unknown = new Set<string>()
    for (const c of classes) for (const slot of c.slots ?? []) {
      if (slot.subject === 'CÔNG DÂN SỐ') continue
      const module = modules.get(c.grade)
      const subject = module?.subject === 'RIO' && module.module === 1 && module.part === 1 ? 'RIO_M1_1' : module?.subject
      const rule = module?.event ? undefined : subject ? rules[subject] : undefined
      if (!rule) { if (slot.subject.startsWith('STEM')) unknown.add(c.name); continue }
      const key = `${slot.weekday}:${slot.session}:${slot.period}`
      const row = grouped.get(key) ?? { key, label: `${days[slot.weekday - 1]} · ${slot.session === 'MORNING' ? 'Sáng' : 'Chiều'} · Tiết ${slot.period}`, tablet: 0, rover: 0, rio: 0, classes: [] }
      row.tablet += c.studentCount * rule[0]; row.rover += c.studentCount * rule[1]; row.rio += c.studentCount * rule[2]
      row.classes.push(c.name); grouped.set(key, row)
    }
    const order = (key: string) => { const [day, session, period] = key.split(':'); return Number(day) * 10 + (session === 'MORNING' ? 0 : 4) + Number(period) }
    return { periods: [...grouped.values()].sort((a, b) => order(a.key) - order(b.key)), unknown: [...unknown] }
  }, [classes, modules])
  const resources = [{ key: 'tablet', name: 'Tablet' }, { key: 'rover', name: 'Bộ Rover' }, { key: 'rio', name: 'Bộ Rio' }] as const
  const save = async () => {
    setSaving(true)
    try {
      await api.put(`${base}/equipment`, { tabletTypes: types }, { params: { academicYear: year } })
      setDirty(false); toast('Đã lưu cấu hình thiết bị.')
    } catch (e) { toast(apiErrorMessage(e), 'error') } finally { setSaving(false) }
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h3 className="text-xl font-bold">Thiết bị</h3><p className="text-sm text-muted-foreground">Tính theo sĩ số và các tiết học trùng nhau.</p></div>
      <label className="text-sm">Năm học<Input className="mt-1 w-36" key={year} defaultValue={year} onBlur={e => { if (!dirty) onYearChange(e.target.value.trim()) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} disabled={dirty} /></label>
    </div>
    {loading ? <p>Đang tải dữ liệu…</p> : error ? <p role="alert">{error} <Button variant="outline" onClick={() => setRevision(n => n + 1)}>Tải lại</Button></p> : <>
      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
        <label className="text-sm font-medium">Tuần tính thiết bị<Input type="date" className="mt-1 w-40" value={referenceDate} onChange={e => { if (e.target.value) onReferenceDateChange(e.target.value) }} /></label>
        <p className="pb-2 text-sm text-muted-foreground">{fmtDMY(weekStart)} – {fmtDMY(addDays(weekStart, 4))} · Theo kế hoạch STEM của từng khối.</p>
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <h4 className="font-semibold">Loại tablet của trường</h4>
        <div className="flex flex-wrap gap-4">{tabletTypes.map(type => <label key={type} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={types.includes(type)} onChange={e => { setTypes(old => e.target.checked ? [...old, type] : old.filter(t => t !== type)); setDirty(true) }} />{labels[type]}
        </label>)}</div>
        <p className="text-xs text-muted-foreground">Các loại được chọn dùng chung nhu cầu tablet của trường.</p>
        <Button disabled={!dirty} loading={saving} onClick={() => void save()}>Lưu cấu hình</Button>
      </div>
      {unknown.length > 0 && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        Chưa tính thiết bị cho các lớp {unknown.join(', ')} vì học phần tuần này chưa có quy tắc thiết bị hoặc là Event. Kiểm tra kế hoạch STEM của tuần đang xem.
      </p>}
      <div className="grid gap-3 sm:grid-cols-3">{resources.map(r => {
        const peak = Math.max(0, ...periods.map(p => p[r.key]))
        return <div key={r.key} className="rounded-xl border bg-card p-4">
          <h4 className="font-semibold">{r.name}</h4><p className="mt-2 text-2xl font-bold">{Math.ceil(peak / 5)} – {Math.ceil(peak / 4)}</p>
          <p className="text-xs text-muted-foreground">Thiết bị cần · 5–4 học sinh/thiết bị</p>
          <p className="mt-2 text-xs text-muted-foreground">{peak ? periods.filter(p => p[r.key] === peak).map(p => p.label).join('; ') : 'Chưa có nhu cầu'}</p>
        </div>
      })}</div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <h4 className="border-b px-4 py-3 font-semibold">Nhu cầu theo tiết</h4>
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-muted"><tr>{['Thời gian', 'Lớp', ...resources.map(r => r.name)].map(h => <th key={h} className="border-b px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{periods.map(p => <tr key={p.key} className="border-b">
            <td className="px-3 py-2">{p.label}</td><td className="px-3 py-2">{p.classes.join(', ')}</td>
            {resources.map(r => <td key={r.key} className="px-3 py-2">{Math.ceil(p[r.key] / 5)} – {Math.ceil(p[r.key] / 4)}</td>)}
          </tr>)}</tbody>
        </table>
        {!periods.length && <p className="p-4 text-sm text-muted-foreground">Chưa có tiết STEM với học phần có thể tính thiết bị trong tuần này.</p>}
      </div>
      <p className="text-xs text-muted-foreground">Nhu cầu cộng học sinh trong cùng thứ, buổi và tiết, sau đó làm tròn lên. Tổng hợp lấy mức cao nhất của từng loại thiết bị trong tuần.</p>
    </>}
  </section>
}
