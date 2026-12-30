import { useEffect, useState } from 'react'
import type { School } from '../types'
import { gradesOfLevel } from '../data/catalog'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { toast } from './ui/toast'
import { confirmDialog } from './ui/confirm-dialog'
import { useAppStore } from '../stores/useAppStore'

type Slot = { weekday: number; session: 'MORNING' | 'AFTERNOON'; period: number; subject: string }
type Classroom = { id: string; academicYear: string; grade: number; name: string; studentCount: number; slots: Slot[] }
type ClassForm = { id?: string; grade: number; name: string; studentCount: string }
const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
const sessions = [{ key: 'MORNING', label: 'Buổi sáng' }, { key: 'AFTERNOON', label: 'Buổi chiều' }] as const
const slotKey = (day: number, session: Slot['session'], period: number) => `${day}:${session}:${period}`
const changeKey = (id: string, day: number, session: Slot['session'], period: number) => `${id}:${slotKey(day, session, period)}`
const programs = ['STEM', 'CÔNG DÂN SỐ'] as const

export default function SchoolClassManagement({ school, mode, year, onYearChange, onDirtyChange }: { school: School; mode: 'classes' | 'timetable'; year: string; onYearChange: (year: string) => void; onDirtyChange: (dirty: boolean) => void }) {
  const grades = gradesOfLevel(school.level)
  const [classes, setClasses] = useState<Classroom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState<ClassForm | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [editingSlot, setEditingSlot] = useState<{ classroomId: string; day: number; session: Slot['session']; period: number } | null>(null)
  const [gradeFilter, setGradeFilter] = useState('ALL')
  const { registrations } = useAppStore()
  const registration = registrations.find(r => r.schoolId === school.id && r.academicYear === year)
  const allowedPrograms = (c: Classroom) => programs.filter(p => p === 'STEM'
    ? registration?.stem?.grades.includes(c.grade) : registration?.digital?.grades.includes(c.grade))
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [showWeekend, setShowWeekend] = useState(false)
  const base = `/schools/${school.id}/classrooms`
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])

  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setClasses([]); setDirty(false); setForm(null); setEditingSlot(null); setDraft({})
    if (!/^\d{4}-\d{4}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) {
      setLoading(false); setError('Nhập năm học theo dạng 2026-2027.'); return
    }
    api.get(base, { params: { academicYear: year } }).then(r => {
      if (!active) return
      const items = resultOf<Classroom[]>(r.data) ?? []
      setClasses(items)
      setDraft(Object.fromEntries(items.flatMap(c => (c.slots ?? []).map(s => [changeKey(c.id, s.weekday, s.session, s.period), s.subject]))))
      setShowWeekend(items.some(c => c.slots.some(s => s.weekday > 5)))
    }).catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [base, year, revision])

  const changeYear = async (value: string) => {
    if (dirty && !await confirmDialog({ title: 'Đổi năm học?', description: 'Các thay đổi thời khóa biểu chưa lưu sẽ bị bỏ.', confirmLabel: 'Đổi năm học' })) return
    onYearChange(value)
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
    const changes: { classroomId: string; weekday: number; session: Slot['session']; period: number; subject: string }[] = []
    for (const c of classes) for (let weekday = 1; weekday <= 7; weekday++) for (const session of sessions) for (let period = 1; period <= 4; period++) {
      const subject = draft[changeKey(c.id, weekday, session.key, period)] ?? ''
      const original = c.slots.find(s => s.weekday === weekday && s.session === session.key && s.period === period)?.subject ?? ''
      if (subject !== original) changes.push({ classroomId: c.id, weekday, session: session.key, period, subject })
    }
    setSaving(true)
    try {
      await api.put(`${base}/timetable`, changes, { params: { academicYear: year } })
      setClasses(items => items.map(c => {
        const slots: Slot[] = []
        for (let weekday = 1; weekday <= 7; weekday++) for (const session of sessions) for (let period = 1; period <= 4; period++) {
          const subject = draft[changeKey(c.id, weekday, session.key, period)]
          if (subject) slots.push({ weekday, session: session.key, period, subject })
        }
        return { ...c, slots }
      }))
      setDirty(false); toast('Đã lưu thời khóa biểu.')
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
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b px-4 py-3"><h4 className="font-semibold">Danh sách lớp</h4></div>
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>{['Khối', 'Tên lớp', 'Sĩ số', 'Thao tác'].map((label, i) => <th key={label} scope="col" className={`px-3 py-3 font-semibold sm:px-4 ${i === 3 ? 'text-right' : ''}`}>{label}</th>)}</tr>
            </thead>
            {grades.map(grade => {
              const items = classes.filter(c => c.grade === grade)
              return <tbody key={grade} className="border-t">
                {items.length ? items.map((c, index) => <tr key={c.id} className="border-b last:border-b-0 hover:bg-muted/40">
                  {index === 0 && <th scope="rowgroup" rowSpan={items.length} className="border-r bg-muted/30 px-3 py-3 align-top font-semibold sm:px-4">Khối {grade}</th>}
                  <td className="break-words px-3 py-2 font-medium sm:px-4">{c.name}</td>
                  <td className="px-3 py-2 sm:px-4">{c.studentCount}</td>
                  <td className="px-3 py-2 text-right sm:px-4"><div className="flex justify-end gap-1">
                    <Button size="sm" variant="outline" onClick={() => setForm({ id: c.id, grade: c.grade, name: c.name, studentCount: String(c.studentCount) })}>Sửa</Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void removeClass(c)}>Xóa</Button>
                  </div></td>
                </tr>) : <tr>
                  <th scope="row" className="border-r bg-muted/30 px-3 py-3 font-semibold sm:px-4">Khối {grade}</th>
                  <td colSpan={3} className="px-3 py-3 text-muted-foreground sm:px-4">Chưa có lớp</td>
                </tr>}
                {items.length > 0 && <tr className="border-t bg-muted/30">
                  <td colSpan={2} className="px-3 py-2 text-xs text-muted-foreground sm:px-4">{items.length} lớp</td>
                  <td colSpan={2} className="px-3 py-2 text-xs font-medium sm:px-4">Tổng {items.reduce((n, c) => n + c.studentCount, 0)} học sinh</td>
                </tr>}
              </tbody>
            })}
          </table>
        </div>
      </> : classes.length === 0 ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Hãy thêm lớp ở tab Lớp và sĩ số trước.</p> : <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-sm text-muted-foreground">Mỗi cột là một lớp, mỗi dòng là ngày và tiết học. Chọn ô để cập nhật.</p>
          <label className="text-sm">Khối<Select className="mt-1 w-32" value={gradeFilter} onChange={e => setGradeFilter(e.target.value)}>
            <option value="ALL">Tất cả khối</option>{grades.map(g => <option key={g} value={g}>Khối {g}</option>)}
          </Select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showWeekend} onChange={e => setShowWeekend(e.target.checked)} /> Hiện cuối tuần</label>
        </div>
        {!registration && <p className="rounded-lg border p-3 text-sm text-muted-foreground">Chưa có đăng ký STEM hoặc Công dân số cho năm học này.</p>}
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-muted text-muted-foreground"><tr>
              <th className="sticky left-0 z-10 min-w-28 border-b border-r bg-muted px-3 py-3">Ngày</th>
              <th className="min-w-24 border-b border-r px-3 py-3">Buổi / Tiết</th>
              {classes.filter(c => gradeFilter === 'ALL' || c.grade === Number(gradeFilter)).map(c =>
                <th key={c.id} scope="col" className="min-w-28 border-b border-r px-3 py-3 text-center">
                  <span className="block font-semibold text-foreground">{c.name}</span><span className="text-xs font-normal">Khối {c.grade}</span>
                </th>)}
            </tr></thead>
            {days.slice(0, showWeekend ? 7 : 5).map((day, i) => <tbody key={day}>
              {sessions.flatMap(session => [1, 2, 3, 4].map(period => ({ session, period }))).map(({ session, period }, index) =>
                <tr key={`${session.key}:${period}`} className={`${index === 0 ? 'border-t-2' : 'border-t'}`}>
                  {index === 0 && <th scope="rowgroup" rowSpan={8} className="sticky left-0 z-[1] border-r bg-muted px-3 py-3 align-top font-semibold">{day}</th>}
                  <th scope="row" className="border-r px-3 py-2 text-xs font-medium">
                    {session.key === 'MORNING' ? 'Sáng' : 'Chiều'} · {period}
                  </th>
                  {classes.filter(c => gradeFilter === 'ALL' || c.grade === Number(gradeFilter)).map(c => {
                    const value = draft[changeKey(c.id, i + 1, session.key, period)]
                    return <td key={c.id} className="border-r p-1">
                      <button type="button" className={`min-h-9 w-full rounded px-2 py-1 text-center text-xs font-medium hover:opacity-80 ${value === 'STEM' ? 'bg-sky-100 text-sky-900' : value === 'CÔNG DÂN SỐ' ? 'bg-emerald-100 text-emerald-900' : 'text-muted-foreground hover:bg-muted'}`}
                        aria-label={`${c.name}, ${day}, ${session.label}, tiết ${period} · chỉnh sửa`}
                        onClick={() => setEditingSlot({ classroomId: c.id, day: i + 1, session: session.key, period })}>{value || '—'}</button>
                    </td>
                  })}
                </tr>)}
            </tbody>)}
          </table>
        </div>
        {editingSlot && <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Chỉnh tiết học">
          <div className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border bg-card p-5 shadow-xl">
            <h4 className="font-semibold">{classes.find(c => c.id === editingSlot.classroomId)?.name} · {sessions.find(s => s.key === editingSlot.session)?.label} · {days[editingSlot.day - 1]} · Tiết {editingSlot.period}</h4>
            <p className="text-sm text-muted-foreground">Chọn chương trình đã đăng ký cho lớp.</p>
            {classes.filter(c => c.id === editingSlot.classroomId).map(c => {
              const key = changeKey(c.id, editingSlot.day, editingSlot.session, editingSlot.period)
              const options = allowedPrograms(c)
              return <label key={c.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm">
                <span className="font-medium">{c.name}</span>
                <Select className="w-44" value={draft[key] ?? ''} disabled={!options.length && !draft[key]} onChange={e => { setDraft(d => ({ ...d, [key]: e.target.value })); setDirty(true) }}>
                  <option value="">Không xếp</option>
                  {options.map(p => <option key={p} value={p}>{p}</option>)}
                  {draft[key] && !options.some(p => p === draft[key]) && <option value={draft[key]}>Đã lưu · {draft[key]}</option>}
                </Select>
              </label>
            })}
            <div className="flex justify-end"><Button onClick={() => setEditingSlot(null)}>Xong</Button></div>
          </div>
        </div>}
        <div className="flex justify-end"><Button disabled={!dirty} loading={saving} onClick={() => void saveTimetable()}>Lưu thời khóa biểu</Button></div>
      </>}
  </section>
}
