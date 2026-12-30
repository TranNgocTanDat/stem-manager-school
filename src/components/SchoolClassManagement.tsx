import { useEffect, useState } from 'react'
import type { School } from '../types'
import { gradesOfLevel } from '../data/catalog'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { toast } from './ui/toast'
import { confirmDialog } from './ui/confirm-dialog'

type Slot = { weekday: number; session: 'MORNING' | 'AFTERNOON'; period: number; subject: string }
type Classroom = { id: string; academicYear: string; grade: number; name: string; studentCount: number; slots: Slot[] }
type ClassForm = { id?: string; grade: number; name: string; studentCount: string }
const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
const sessions = [{ key: 'MORNING', label: 'Buổi sáng' }, { key: 'AFTERNOON', label: 'Buổi chiều' }] as const
const slotKey = (day: number, session: Slot['session'], period: number) => `${day}:${session}:${period}`

export default function SchoolClassManagement({ school, mode, year, onYearChange, onDirtyChange }: { school: School; mode: 'classes' | 'timetable'; year: string; onYearChange: (year: string) => void; onDirtyChange: (dirty: boolean) => void }) {
  const grades = gradesOfLevel(school.level)
  const [classes, setClasses] = useState<Classroom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState<ClassForm | null>(null)
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [showWeekend, setShowWeekend] = useState(false)
  const base = `/schools/${school.id}/classrooms`
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])

  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setClasses([]); setSelected(''); setDirty(false); setForm(null)
    if (!/^\d{4}-\d{4}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) {
      setLoading(false); setError('Nhập năm học theo dạng 2026-2027.'); return
    }
    api.get(base, { params: { academicYear: year } }).then(r => {
      if (!active) return
      const items = resultOf<Classroom[]>(r.data) ?? []
      setClasses(items); setSelected(items[0]?.id ?? '')
    }).catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [base, year, revision])

  const selectedClass = classes.find(c => c.id === selected)
  useEffect(() => {
    setDraft(Object.fromEntries((selectedClass?.slots ?? []).map(s => [slotKey(s.weekday, s.session, s.period), s.subject])))
    setShowWeekend((selectedClass?.slots ?? []).some(s => s.weekday > 5))
    setDirty(false)
  }, [selectedClass])
  const changeYear = async (value: string) => {
    if (dirty && !await confirmDialog({ title: 'Đổi năm học?', description: 'Các thay đổi thời khóa biểu chưa lưu sẽ bị bỏ.', confirmLabel: 'Đổi năm học' })) return
    onYearChange(value)
  }
  const chooseClass = async (id: string) => {
    if (dirty && !await confirmDialog({ title: 'Đổi lớp?', description: 'Các thay đổi thời khóa biểu chưa lưu sẽ bị bỏ.', confirmLabel: 'Đổi lớp' })) return
    setSelected(id)
  }
  const saveClass = async () => {
    if (!form || !form.name.trim() || form.studentCount === '' || !Number.isInteger(Number(form.studentCount)) || Number(form.studentCount) < 0 || Number(form.studentCount) > 1000) {
      toast('Nhập tên lớp và sĩ số hợp lệ.', 'error'); return
    }
    setSaving(true)
    try {
      const payload = { academicYear: year, grade: form.grade, name: form.name.trim(), studentCount: Number(form.studentCount) }
      if (form.id) await api.put(`${base}/${form.id}`, payload)
      else await api.post(base, payload)
      setForm(null); setRevision(n => n + 1); toast('Đã lưu lớp học.')
    } catch (e) { toast(apiErrorMessage(e), 'error') } finally { setSaving(false) }
  }
  const removeClass = async (c: Classroom) => {
    if (!await confirmDialog({ title: `Xóa lớp ${c.name}?`, description: 'Thời khóa biểu của lớp trong năm học này cũng sẽ bị xóa.', confirmLabel: 'Xóa lớp' })) return
    setSaving(true)
    try { await api.delete(`${base}/${c.id}`); setRevision(n => n + 1); toast('Đã xóa lớp.') }
    catch (e) { toast(apiErrorMessage(e), 'error') } finally { setSaving(false) }
  }
  const saveTimetable = async () => {
    if (!selectedClass) return
    const slots: Slot[] = []
    for (let weekday = 1; weekday <= 7; weekday++) for (const session of sessions) for (let period = 1; period <= 4; period++) {
      const subject = (draft[slotKey(weekday, session.key, period)] ?? '').trim()
      if (subject) slots.push({ weekday, session: session.key, period, subject })
    }
    setSaving(true)
    try {
      const r = await api.put(`${base}/${selectedClass.id}/timetable`, slots)
      const updated = resultOf<Classroom>(r.data)
      setClasses(items => items.map(c => c.id === updated.id ? updated : c)); setDirty(false); toast('Đã lưu thời khóa biểu.')
    } catch (e) { toast(apiErrorMessage(e), 'error') } finally { setSaving(false) }
  }

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h3 className="text-xl font-bold">{mode === 'classes' ? 'Quản lý lớp và sĩ số' : 'Thời khóa biểu'}</h3>
        <p className="mt-1 text-sm text-muted-foreground">Dữ liệu riêng theo từng trường và năm học.</p></div>
      <label className="text-sm font-medium">Năm học
        <Input className="mt-1 w-36" key={year} defaultValue={year} onBlur={e => { if (e.target.value !== year) void changeYear(e.target.value.trim()) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </label>
    </div>
    {loading ? <p>Đang tải dữ liệu…</p> : error ? <p role="alert" className="text-red-700">{error} <Button size="sm" variant="outline" onClick={() => setRevision(n => n + 1)}>Tải lại</Button></p> :
      mode === 'classes' ? <>
        <div className="grid gap-3 sm:grid-cols-3">
          {[['Tổng số lớp', classes.length], ['Tổng sĩ số', classes.reduce((n, c) => n + c.studentCount, 0)], ['Số khối có lớp', new Set(classes.map(c => c.grade)).size]].map(([label, value]) =>
            <div key={label} className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>)}
        </div>
        <div className="flex justify-end"><Button onClick={() => setForm({ grade: grades[0], name: '', studentCount: '' })}>+ Thêm lớp</Button></div>
        {form && <div className="space-y-3 rounded-xl border bg-card p-4">
          <h4 className="font-semibold">{form.id ? 'Chỉnh sửa lớp' : 'Thêm lớp'}</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Khối<Select className="mt-1" value={form.grade} onChange={e => setForm({ ...form, grade: Number(e.target.value) })}>{grades.map(g => <option key={g} value={g}>Khối {g}</option>)}</Select></label>
            <label className="text-sm">Tên lớp<Input className="mt-1" value={form.name} maxLength={80} placeholder="Ví dụ 1A" onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label className="text-sm">Sĩ số<Input className="mt-1" type="number" min={0} max={1000} value={form.studentCount} onChange={e => setForm({ ...form, studentCount: e.target.value })} /></label>
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setForm(null)}>Hủy</Button><Button loading={saving} onClick={() => void saveClass()}>Lưu lớp</Button></div>
        </div>}
        {grades.map(grade => {
          const items = classes.filter(c => c.grade === grade)
          return <div key={grade} className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2"><h4 className="font-semibold">Khối {grade}</h4><span className="text-sm text-muted-foreground">{items.length} lớp · {items.reduce((n, c) => n + c.studentCount, 0)} học sinh</span></div>
            {items.length ? <div className="divide-y">{items.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-sm font-medium">{c.name} <span className="font-normal text-muted-foreground">· {c.studentCount} học sinh</span></span>
              <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => setForm({ id: c.id, grade: c.grade, name: c.name, studentCount: String(c.studentCount) })}>Sửa</Button>
                <Button size="sm" variant="ghost" onClick={() => void removeClass(c)}>Xóa</Button></div>
            </div>)}</div> : <p className="text-sm text-muted-foreground">Chưa có lớp.</p>}
            <Button className="mt-2" size="sm" variant="outline" onClick={() => setForm({ grade, name: '', studentCount: '' })}>+ Thêm lớp khối {grade}</Button>
          </div>
        })}
      </> : classes.length === 0 ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Hãy thêm lớp ở tab Lớp và sĩ số trước.</p> : <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="text-sm font-medium">Lớp<Select className="mt-1 w-48" value={selected} onChange={e => void chooseClass(e.target.value)}>{classes.map(c => <option key={c.id} value={c.id}>Khối {c.grade} · {c.name}</option>)}</Select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showWeekend} onChange={e => setShowWeekend(e.target.checked)} /> Hiện cuối tuần</label>
        </div>
        {sessions.map(session => <div key={session.key} className="rounded-xl border bg-card p-3 sm:p-4">
          <h4 className="mb-3 font-semibold">{session.label} · 4 tiết</h4>
          <div className="space-y-3">
            {days.slice(0, showWeekend ? 7 : 5).map((day, i) => <div key={day} className="grid gap-2 border-t pt-3 sm:grid-cols-[5rem_repeat(4,minmax(0,1fr))]">
              <span className="self-center text-sm font-medium">{day}</span>
              {[1, 2, 3, 4].map(period => {
                const key = slotKey(i + 1, session.key, period)
                return <label key={key} className="text-xs text-muted-foreground">Tiết {period}
                  <Input className="mt-1" maxLength={200} placeholder="Môn học" value={draft[key] ?? ''} onChange={e => { setDraft(d => ({ ...d, [key]: e.target.value })); setDirty(true) }} />
                </label>
              })}
            </div>)}
          </div>
        </div>)}
        <div className="flex justify-end"><Button disabled={!dirty} loading={saving} onClick={() => void saveTimetable()}>Lưu thời khóa biểu</Button></div>
      </>}
  </section>
}
