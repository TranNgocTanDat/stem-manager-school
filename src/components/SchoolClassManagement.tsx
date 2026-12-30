import { useEffect, useRef, useState } from 'react'
import type { School } from '../types'
import { gradesOfLevel } from '../data/catalog'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { toast } from './ui/toast'
import { confirmDialog } from './ui/confirm-dialog'
import { useAppStore } from '../stores/useAppStore'
import { schoolWeekModuleLabel, useSchoolWeek } from '../stores/useSchoolWeek'
import { addDays, fmtDMY } from '../utils/dates'
import { X } from 'lucide-react'

type Slot = { weekday: number; session: 'MORNING' | 'AFTERNOON'; period: number; subject: string }
type Classroom = { id: string; academicYear: string; grade: number; name: string; studentCount: number; slots: Slot[] }
type ClassForm = { id?: string; grade: number; name: string; studentCount: string }
const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
const sessions = [{ key: 'MORNING', label: 'Buổi sáng' }, { key: 'AFTERNOON', label: 'Buổi chiều' }] as const
const slotKey = (day: number, session: Slot['session'], period: number) => `${day}:${session}:${period}`
const changeKey = (id: string, day: number, session: Slot['session'], period: number) => `${id}:${slotKey(day, session, period)}`
const programs = ['STEM', 'CÔNG DÂN SỐ'] as const
const programOf = (value?: string) => value?.startsWith('STEM:') ? 'STEM' : value ?? ''

function InlineClassName({ classroom, onSave }: { classroom: Classroom; onSave: (name: string) => Promise<boolean> }) {
  const [value, setValue] = useState(classroom.name)
  const [pending, setPending] = useState(false)
  const cancelled = useRef(false)
  const inFlight = useRef(false)
  useEffect(() => { setValue(classroom.name) }, [classroom.name])
  const commit = async () => {
    if (cancelled.current) { cancelled.current = false; return }
    if (inFlight.current || value.trim() === classroom.name) return
    const name = value.trim()
    if (!name || name.length > 80) {
      toast('Tên lớp không được để trống và tối đa 80 ký tự.', 'error'); setValue(classroom.name); return
    }
    inFlight.current = true; setPending(true)
    if (!await onSave(name)) setValue(classroom.name)
    else setValue(name)
    inFlight.current = false; setPending(false)
  }
  return <Input aria-label={`Tên lớp ${classroom.name}`} value={value} maxLength={80} disabled={pending}
    className="h-9 min-w-20 max-w-36 border-transparent bg-transparent text-center font-semibold shadow-none hover:border-input focus-visible:border-ring"
    onChange={e => setValue(e.target.value)} onBlur={() => void commit()}
    onKeyDown={e => {
      if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
      if (e.key === 'Escape') { e.preventDefault(); cancelled.current = true; setValue(classroom.name); e.currentTarget.blur() }
    }} />
}

function InlineStudentCount({ classroom, onSave }: { classroom: Classroom; onSave: (count: number) => Promise<boolean> }) {
  const [value, setValue] = useState(String(classroom.studentCount))
  const [pending, setPending] = useState(false)
  const cancelled = useRef(false)
  const inFlight = useRef(false)
  useEffect(() => { setValue(String(classroom.studentCount)) }, [classroom.studentCount])
  const commit = async () => {
    if (cancelled.current) { cancelled.current = false; return }
    if (inFlight.current || value === String(classroom.studentCount)) return
    const count = Number(value)
    if (!value.trim() || !Number.isInteger(count) || count < 0 || count > 1000) {
      toast('Sĩ số phải là số nguyên từ 0 đến 1000.', 'error')
      setValue(String(classroom.studentCount))
      return
    }
    inFlight.current = true
    setPending(true)
    if (!await onSave(count)) setValue(String(classroom.studentCount))
    inFlight.current = false
    setPending(false)
  }
  return <Input type="number" min={0} max={1000} step={1} aria-label={`Sĩ số lớp ${classroom.name}`}
    className="mx-auto h-9 w-20 border-transparent bg-transparent text-center font-medium shadow-none hover:border-input focus-visible:border-ring"
    value={value} disabled={pending} onChange={e => setValue(e.target.value)} onBlur={() => void commit()}
    onKeyDown={e => {
      if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
      if (e.key === 'Escape') { e.preventDefault(); cancelled.current = true; setValue(String(classroom.studentCount)); e.currentTarget.blur() }
    }} />
}

export default function SchoolClassManagement({ school, mode, year, onYearChange, onDirtyChange, referenceDate, onReferenceDateChange }: { school: School; mode: 'classes' | 'timetable'; year: string; onYearChange: (year: string) => void; onDirtyChange: (dirty: boolean) => void; referenceDate: string; onReferenceDateChange: (date: string) => void }) {
  const grades = gradesOfLevel(school.level)
  const [classes, setClasses] = useState<Classroom[]>([])
  const classUpdates = useRef(new Map<string, Promise<void>>())
  const latestClasses = useRef(new Map<string, Classroom>())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState<ClassForm | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [editingSlot, setEditingSlot] = useState<{ day: number; session: Slot['session']; period: number } | null>(null)
  const { registration, weekStart, modules } = useSchoolWeek(school.id, year, referenceDate)
  const slotLabel = (value: string, grade: number) => programOf(value) === 'STEM' ? `STEM · ${schoolWeekModuleLabel(modules.get(grade))}` : value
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
      latestClasses.current = new Map(items.map(c => [c.id, c]))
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
  const updateClassField = async (c: Classroom, patch: Partial<Pick<Classroom, 'name' | 'studentCount'>>, message: string): Promise<boolean> => {
    const previous = classUpdates.current.get(c.id) ?? Promise.resolve()
    let success = false
    const operation = previous.then(async () => {
      const current = latestClasses.current.get(c.id) ?? c
      const next = { ...current, ...patch }
      try {
        await api.put(`${base}/${c.id}`, { academicYear: next.academicYear, grade: next.grade, name: next.name, studentCount: next.studentCount })
        latestClasses.current.set(c.id, next)
        setClasses(items => items.map(item => item.id === c.id ? { ...item, ...patch } : item))
        toast(message); success = true
      } catch (e) { toast(apiErrorMessage(e), 'error') }
    })
    classUpdates.current.set(c.id, operation)
    await operation
    if (classUpdates.current.get(c.id) === operation) classUpdates.current.delete(c.id)
    return success
  }
  const updateStudentCount = (c: Classroom, studentCount: number) => updateClassField(c, { studentCount }, 'Đã lưu sĩ số.')
  const updateClassName = (c: Classroom, name: string) => updateClassField(c, { name }, 'Đã lưu tên lớp.')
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
        {form && <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Thêm lớp"
          onClick={e => { if (e.target === e.currentTarget && !saving) setForm(null) }}>
          <form className="w-full max-w-md space-y-4 rounded-xl border bg-card p-5 shadow-xl" onSubmit={e => { e.preventDefault(); void saveClass() }}
            onKeyDown={e => { if (e.key === 'Escape' && !saving) setForm(null) }}>
          <div className="flex items-center justify-between"><h4 className="text-lg font-semibold">Thêm lớp</h4>
            <button type="button" aria-label="Đóng" onClick={() => setForm(null)}><X size={20} /></button></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Khối<Select className="mt-1" value={form.grade} onChange={e => setForm({ ...form, grade: Number(e.target.value) })}>{grades.map(g => <option key={g} value={g}>Khối {g}</option>)}</Select></label>
            <label className="text-sm">Tên lớp<Input autoFocus className="mt-1" value={form.name} maxLength={80} placeholder="Ví dụ 1A" onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label className="text-sm">Sĩ số<Input className="mt-1" type="number" min={0} max={1000} value={form.studentCount} onChange={e => setForm({ ...form, studentCount: e.target.value })} /></label>
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setForm(null)}>Hủy</Button><Button type="submit" loading={saving}>Lưu lớp</Button></div>
          </form>
        </div>}
        <div className="overflow-x-auto rounded-xl border bg-card">
          <div className="border-b px-4 py-3"><h4 className="font-semibold">Danh sách lớp</h4></div>
          <table className="w-full border-collapse text-left text-sm">
            {grades.map(grade => {
              const items = classes.filter(c => c.grade === grade)
              return <tbody key={grade} className="border-t-2">
                <tr className="bg-muted">
                  <th scope="row" className="min-w-28 border-r px-3 py-3 font-semibold">Khối {grade}</th>
                  {items.length ? items.map(c => <th key={c.id} scope="col" className="min-w-28 border-r px-3 py-3 text-center font-semibold">
                    <div className="flex items-center justify-center gap-1">
                      <InlineClassName classroom={c} onSave={name => updateClassName(c, name)} />
                      <button type="button" className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Xóa lớp ${c.name}`} title="Xóa lớp" onClick={() => void removeClass(c)}><X size={15} /></button>
                    </div>
                  </th>)
                    : <td className="px-3 py-3 text-muted-foreground">Chưa có lớp</td>}
                </tr>
                {items.length > 0 && <>
                  <tr className="border-t">
                    <th scope="row" className="border-r bg-muted/30 px-3 py-2 font-medium">Sĩ số</th>
                    {items.map(c => <td key={c.id} className="border-r px-2 py-1 text-center"><InlineStudentCount classroom={c} onSave={count => updateStudentCount(c, count)} /></td>)}
                  </tr>
                  <tr className="border-t bg-muted/30"><td colSpan={items.length + 1} className="px-3 py-2 text-xs text-muted-foreground">{items.length} lớp · Tổng {items.reduce((n, c) => n + c.studentCount, 0)} học sinh</td></tr>
                </>}
              </tbody>
            })}
          </table>
        </div>
      </> : classes.length === 0 ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Hãy thêm lớp ở tab Lớp và sĩ số trước.</p> : <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-sm text-muted-foreground">Xếp lớp vào tiết học. Học phần STEM tự lấy từ kế hoạch của từng khối trong tuần đang xem.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showWeekend} onChange={e => setShowWeekend(e.target.checked)} /> Hiện cuối tuần</label>
        </div>
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
          <label className="text-sm font-medium">Tuần áp dụng để xem học phần<Input type="date" className="mt-1 w-40" value={referenceDate} onChange={e => { if (e.target.value) onReferenceDateChange(e.target.value) }} /></label>
          <p className="pb-2 text-sm text-muted-foreground">{fmtDMY(weekStart)} – {fmtDMY(addDays(weekStart, 4))} · Lịch xếp lớp lặp lại mỗi tuần.</p>
        </div>
        {!registration && <p className="rounded-lg border p-3 text-sm text-muted-foreground">Chưa có đăng ký STEM hoặc Công dân số cho năm học này.</p>}
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-muted text-muted-foreground"><tr>
              <th className="w-20 border-b border-r px-2 py-3 sm:w-28">Buổi / Tiết</th>
              {days.slice(0, showWeekend ? 7 : 5).map(day => <th key={day} className="border-b border-r px-2 py-3 text-center">{day}</th>)}
            </tr></thead>
            {sessions.map(session => <tbody key={session.key}>
              <tr><th colSpan={showWeekend ? 8 : 6} className="border-b bg-muted/40 px-3 py-2 font-semibold">{session.label}</th></tr>
              {[1, 2, 3, 4].map(period => <tr key={period} className="border-b last:border-b-0">
                <th scope="row" className="border-r px-2 py-3 align-top font-medium">Tiết {period}</th>
                {days.slice(0, showWeekend ? 7 : 5).map((day, i) => {
                  const placed = classes.filter(c => draft[changeKey(c.id, i + 1, session.key, period)])
                  const labelOf = (c: Classroom) => slotLabel(draft[changeKey(c.id, i + 1, session.key, period)], c.grade)
                  const labels = [...new Set(placed.map(labelOf))]
                  const entries = labels.map(label => {
                    const matching = placed.filter(c => labelOf(c) === label)
                    return { label, program: programOf(draft[changeKey(matching[0].id, i + 1, session.key, period)]), classes: matching }
                  })
                  return <td key={day} className="border-r p-1 align-top">
                    <button type="button" className={`min-h-16 w-full rounded-md p-1 text-left hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${entries.length ? 'grid grid-cols-2 gap-1 content-start' : ''}`}
                      aria-label={`${session.label}, ${day}, tiết ${period} · chỉnh sửa`} onClick={() => setEditingSlot({ day: i + 1, session: session.key, period })}>
                      {entries.length ? entries.map(entry => <div key={entry.label} className={`min-w-0 break-words rounded px-1.5 py-1 text-xs ${entries.length === 1 ? 'col-span-2' : ''} ${entry.program === 'STEM' ? 'bg-sky-100 text-sky-900' : 'bg-emerald-100 text-emerald-900'}`}>
                        <div className="font-semibold">{entry.label}</div><div className="break-words">{entry.classes.map(c => c.name).join(', ')}</div>
                      </div>) : <span className="block text-center text-muted-foreground">—</span>}
                    </button>
                  </td>
                })}
              </tr>)}
            </tbody>)}
          </table>
        </div>
        {editingSlot && <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Chỉnh tiết học">
          <div className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border bg-card p-5 shadow-xl">
            <h4 className="font-semibold">{sessions.find(s => s.key === editingSlot.session)?.label} · {days[editingSlot.day - 1]} · Tiết {editingSlot.period}</h4>
            <p className="text-sm text-muted-foreground">Chọn lớp và chương trình đã đăng ký. Học phần tự lấy theo kế hoạch tuần.</p>
            {classes.map(c => {
              const key = changeKey(c.id, editingSlot.day, editingSlot.session, editingSlot.period)
              const options = allowedPrograms(c)
              return <label key={c.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm">
                <span className="font-medium">{c.name}<span className="block text-xs font-normal text-muted-foreground">Khối {c.grade} · {schoolWeekModuleLabel(modules.get(c.grade))}</span></span>
                {options.length === 1 && (!draft[key] || programOf(draft[key]) === options[0]) ? <span className="flex items-center gap-2">
                  <input type="checkbox" checked={!!draft[key]} onChange={e => { const value = e.target.checked ? options[0] : ''; setDraft(d => ({ ...d, [key]: value })); setDirty(true) }} /> Xếp lớp
                </span> : <Select className="w-44" value={programOf(draft[key])} disabled={!options.length && !draft[key]} onChange={e => { setDraft(d => ({ ...d, [key]: e.target.value })); setDirty(true) }}>
                  <option value="">Không xếp</option>
                  {options.map(p => <option key={p} value={p}>{p}</option>)}
                  {draft[key] && !options.some(p => p === programOf(draft[key])) && <option value={programOf(draft[key])}>Đã lưu · {programOf(draft[key])}</option>}
                </Select>}
              </label>
            })}
            <div className="flex justify-end"><Button onClick={() => setEditingSlot(null)}>Xong</Button></div>
          </div>
        </div>}
        <div className="flex justify-end"><Button disabled={!dirty} loading={saving} onClick={() => void saveTimetable()}>Lưu thời khóa biểu</Button></div>
      </>}
  </section>
}
