import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, PackageCheck, Truck, X } from 'lucide-react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { addDays, fmtDMY, mondayOf, todayISO } from '../utils/dates'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { toast } from '../components/ui/toast'

type Choice = { schoolId: string; schoolName: string; registrationId: string; academicYear: string }
type Proof = { id: string; stage: string; note: string; recordedBy: string; recordedAt: string }
type Row = { registrationId: string; planId: string; lessonId: string; schoolName: string; academicYear: string; grade: number; weekStart: string; weekEnd: string; term: number; weekNo?: number; lessonNo: number; title: string; packed?: Proof; delivered?: Proof }
type Stage = 'PACKED' | 'DELIVERED'
const rowKey = (r: Row) => r.planId + ':' + r.lessonId
const status = (r: Row) => r.delivered ? 'DELIVERED' : r.packed ? 'PACKED' : 'PENDING'
const statusText = { DELIVERED: 'Đã cấp', PACKED: 'Đã xếp', PENDING: 'Chưa xếp' }
const statusStyle = { DELIVERED: 'bg-emerald-100 text-emerald-900', PACKED: 'bg-amber-100 text-amber-900', PENDING: 'bg-red-100 text-red-900' }

async function preparePhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Không xử lý được ảnh.')
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Không xử lý được ảnh.')), 'image/jpeg', 0.82))
    if (blob.size > 4 * 1024 * 1024) throw new Error('Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.')
    return new File([blob], 'minh-chung.jpg', { type: 'image/jpeg' })
  } finally { bitmap.close() }
}

function Confirmation({ rows, stage, onClose, onSaved }: { rows: Row[]; stage: Stage; onClose: () => void; onSaved: (row: Row, p: Proof) => void }) {
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [processing, setProcessing] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!photo) { setPreview(''); return }
    const url = URL.createObjectURL(photo); setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])
  const choose = async (file?: File) => {
    if (!file) return
    setProcessing(true); setError(''); setPhoto(null)
    try { setPhoto(await preparePhoto(file)) } catch { setError('Không đọc được ảnh. Hãy chọn ảnh JPG hoặc PNG khác.') }
    finally { setProcessing(false) }
  }
  const save = async () => {
    if (!photo) { setError('Vui lòng chụp hoặc chọn ảnh minh chứng.'); return }
    setBusy(true); setError('')
    let saved = 0
    try {
      for (const row of rows) {
        const data = new FormData()
        Object.entries({ registrationId: row.registrationId, planId: row.planId, lessonId: row.lessonId, stage, note }).forEach(([k, v]) => data.append(k, v))
        data.append('photo', photo)
        const response = await api.post('/materials/confirm', data)
        onSaved(row, resultOf<Proof>(response.data)); saved++
      }
      toast('Đã lưu xác nhận học liệu.')
    } catch (e) { setError(`Đã lưu ${saved}/${rows.length} bài. ${apiErrorMessage(e)}. Đóng và chọn lại các bài còn lại.`) }
    finally { setBusy(false) }
  }
  const row = rows[0]
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Xác nhận học liệu">
    <div className="max-h-[95dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-card p-4 shadow-xl sm:rounded-2xl sm:p-5">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{stage === 'PACKED' ? 'Xác nhận đã xếp' : 'Xác nhận đã cấp'}</h2>
        <button type="button" aria-label="Đóng" disabled={busy || processing} onClick={onClose} className="rounded-lg p-2"><X size={20} /></button></div>
      <div className="rounded-xl bg-muted p-3 text-sm"><p className="font-semibold">{row.schoolName}</p>
        <p className="text-muted-foreground">Tuần {fmtDMY(row.weekStart)} – {fmtDMY(row.weekEnd)}</p>
        {rows.map(item => <p key={rowKey(item)}>Khối {item.grade} · {item.title}</p>)}
        {rows.length > 1 && <p className="mt-2 text-xs">Ảnh này sẽ được lưu cho cả {rows.length} bài đã chọn.</p>}
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-12" onClick={() => camera.current?.click()} disabled={busy || processing}><Camera size={20} /> Chụp ảnh</Button>
        <Button className="h-12" variant="outline" onClick={() => gallery.current?.click()} disabled={busy || processing}><ImageIcon size={20} /> Chọn ảnh</Button>
      </div>
      {processing && <p className="text-sm">Đang xử lý ảnh…</p>}
      {preview && <img src={preview} alt="Ảnh minh chứng xem trước" className="max-h-64 w-full rounded-xl object-contain bg-muted" />}
      <label className="block text-sm font-medium">Ghi chú (không bắt buộc)<Input className="mt-1 h-11" maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Ví dụ số bộ hoặc người nhận" /></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="h-12 w-full" loading={busy} disabled={!photo || processing} onClick={() => void save()}>Lưu xác nhận</Button>
    </div>
  </div>
}

function PhotoViewer({ proof, close }: { proof: Proof; close: () => void }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true; let objectUrl = ''
    api.get<Blob>('/materials/photos/' + proof.id, { responseType: 'blob' }).then(r => {
      if (!active) return
      objectUrl = URL.createObjectURL(r.data); setUrl(objectUrl)
    }).catch(e => { if (active) setError(apiErrorMessage(e)) })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [proof.id])
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Ảnh minh chứng">
    <div className="max-h-[90dvh] w-full max-w-lg space-y-3 overflow-auto rounded-xl bg-card p-4">
      <div className="flex justify-between"><h2 className="font-semibold">Ảnh minh chứng</h2><button aria-label="Đóng" onClick={close}><X size={20} /></button></div>
      {url ? <img src={url} alt="Minh chứng học liệu" className="max-h-[65vh] w-full object-contain" /> : <p>{error || 'Đang tải ảnh…'}</p>}
      <p className="text-sm text-muted-foreground">{proof.recordedBy} · {new Date(proof.recordedAt).toLocaleString('vi-VN')}</p>
      {proof.note && <p className="text-sm">{proof.note}</p>}
    </div>
  </div>
}

export default function Materials() {
  const [choices, setChoices] = useState<Choice[]>([])
  const [selected, setSelected] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [date, setDate] = useState(todayISO)
  const [allWeeks, setAllWeeks] = useState(false)
  const [filter, setFilter] = useState('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [confirm, setConfirm] = useState<{ rows: Row[]; stage: Stage } | null>(null)
  const [checked, setChecked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [lessonNumber, setLessonNumber] = useState('')
  const [view, setView] = useState<Proof | null>(null)
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    api.get('/materials/schools').then(r => { if (active) setChoices(resultOf<Choice[]>(r.data) ?? []) })
      .catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [revision])
  useEffect(() => {
    let active = true
    if (!choices.length) { setRows([]); return }
    setLoading(true); setError(''); setRows([])
    const load = async () => {
      const targets = selected ? choices.filter(c => c.registrationId === selected) : choices
      const all: Row[] = []
      for (let i = 0; i < targets.length; i += 6) {
        const responses = await Promise.all(targets.slice(i, i + 6).map(c => api.get('/materials/registrations/' + c.registrationId)))
        if (!active) return
        responses.forEach(r => all.push(...(resultOf<Row[]>(r.data) ?? [])))
      }
      if (active) setRows(all)
    }
    void load().catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [choices, selected])
  const week = mondayOf(date)
  const filtered = useMemo(() => rows.filter(r => (allWeeks || r.weekStart === week) && (filter === 'ALL' || status(r) === filter)
    && (!lessonNumber || r.lessonNo === Number(lessonNumber))
    && (r.schoolName + ' ' + r.title + ' ' + r.grade).toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.schoolName.localeCompare(b.schoolName, 'vi') || a.grade - b.grade), [rows, allWeeks, week, filter, query, lessonNumber])
  const scope = rows.filter(r => allWeeks || r.weekStart === week)
  const update = (row: Row, p: Proof) => {
    if (!confirm) return
    const key = rowKey(row), stage = confirm.stage
    setRows(old => old.map(r => rowKey(r) === key ? { ...r, [stage === 'PACKED' ? 'packed' : 'delivered']: p } : r))
    setChecked(old => old.filter(k => k !== key))
    if (confirm.rows[confirm.rows.length - 1] === row) setConfirm(null)
  }
  const selectedRows = filtered.filter(r => checked.includes(rowKey(r)))
  const toggle = (r: Row) => setChecked(old => old.includes(rowKey(r)) ? old.filter(k => k !== rowKey(r)) : [...old, rowKey(r)])
  const canBatch = selectedRows.length > 0 && selectedRows.every(r => r.registrationId === selectedRows[0].registrationId
    && r.weekStart === selectedRows[0].weekStart && status(r) === status(selectedRows[0]) && status(r) !== 'DELIVERED')
  return <section className="space-y-5">
    <div><h1 className="text-2xl font-bold tracking-tight">Quản lý học liệu</h1><p className="mt-1 text-sm text-muted-foreground">Theo dõi xếp và cấp học liệu cho Tinkering theo kế hoạch từng trường.</p></div>
    <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-sm font-medium">Trường / năm học<Select className="mt-1 h-11" value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">Tất cả trường</option>{choices.map(c => <option key={c.registrationId} value={c.registrationId}>{c.schoolName} · {c.academicYear}</option>)}
      </Select></label>
      <label className="text-sm font-medium">Ngày trong tuần<Input type="date" className="mt-1 h-11" value={date} disabled={allWeeks} onChange={e => { if (e.target.value) setDate(e.target.value) }} />
        <span className="mt-1 flex items-center gap-2 text-xs font-normal text-muted-foreground"><input type="checkbox" checked={allWeeks} onChange={e => setAllWeeks(e.target.checked)} /> Tất cả các tuần</span></label>
      <label className="text-sm font-medium">Trạng thái<Select className="mt-1 h-11" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="ALL">Tất cả</option><option value="PENDING">Chưa xếp</option><option value="PACKED">Đã xếp, chưa cấp</option><option value="DELIVERED">Đã cấp</option>
      </Select></label>
    </div>
    {!allWeeks && <p className="text-sm text-muted-foreground">Tuần {fmtDMY(week)} – {fmtDMY(addDays(week, 4))}</p>}
    <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
      <Input placeholder="Tìm trường hoặc tên bài…" value={query} onChange={e => setQuery(e.target.value)} />
      <Select aria-label="Số bài" value={lessonNumber} onChange={e => setLessonNumber(e.target.value)}>
        <option value="">Tất cả số bài</option>{[...new Set(rows.map(r => r.lessonNo))].sort((a, b) => a - b).map(n => <option key={n} value={n}>Bài {n}</option>)}
      </Select>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[
      ['Tổng bài', scope.length], ['Chưa xếp', scope.filter(r => status(r) === 'PENDING').length],
      ['Đã xếp', scope.filter(r => status(r) === 'PACKED').length], ['Đã cấp', scope.filter(r => status(r) === 'DELIVERED').length],
    ].map(([label, count]) => <div key={label} className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-bold">{count}</p></div>)}</div>
    {loading ? <p>Đang tải học liệu…</p> : error ? <p role="alert" className="text-destructive">{error} <Button variant="outline" onClick={() => setRevision(n => n + 1)}>Tải lại</Button></p> :
      !filtered.length ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Không có bài Tinkering trong bộ lọc này.</p> : <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">Đã chọn {selectedRows.length} bài</span>
        <Button size="sm" variant="outline" disabled={!checked.length} onClick={() => setChecked([])}>Bỏ chọn</Button>
        <Button size="sm" disabled={!canBatch} onClick={() => setConfirm({ rows: selectedRows, stage: status(selectedRows[0]) === 'PENDING' ? 'PACKED' : 'DELIVERED' })}>Xác nhận nhiều bài</Button>
        <span className="text-xs text-muted-foreground">Chọn cùng trường, tuần và trạng thái.</span>
      </div>
      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block"><table className="w-full text-left text-sm">
        <thead className="bg-muted"><tr>{['Chọn', 'Trường', 'Tuần', 'Khối / bài', 'Trạng thái', 'Thao tác'].map(h => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
        <tbody>{filtered.map(r => <tr key={rowKey(r)} className="border-t"><td className="px-3"><input aria-label={'Chọn ' + r.title} type="checkbox" checked={checked.includes(rowKey(r))} disabled={status(r) === 'DELIVERED'} onChange={() => toggle(r)} /></td><td className="px-3 py-3 font-medium">{r.schoolName}<p className="text-xs text-muted-foreground">{r.academicYear}</p></td>
          <td className="px-3 py-3">{fmtDMY(r.weekStart)} – {fmtDMY(r.weekEnd)}<p className="text-xs text-muted-foreground">HP {r.term} · Tuần {r.weekNo ?? '—'} · Bài {r.lessonNo}</p></td>
          <td className="px-3 py-3">Khối {r.grade} · {r.title}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle[status(r)]}`}>{statusText[status(r)]}</span></td>
          <td className="px-3 py-3"><RowActions row={r} onConfirm={stage => setConfirm({ rows: [r], stage })} onView={setView} /></td></tr>)}</tbody>
      </table></div>
      <div className="space-y-3 md:hidden">{filtered.map(r => <article key={rowKey(r)} className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-bold">{r.schoolName}</h3><span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle[status(r)]}`}>{statusText[status(r)]}</span></div>
        <p className="text-sm text-muted-foreground">{fmtDMY(r.weekStart)} – {fmtDMY(r.weekEnd)} · HP {r.term}</p>
        <p className="font-medium">Khối {r.grade} · {r.title}</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked.includes(rowKey(r))} disabled={status(r) === 'DELIVERED'} onChange={() => toggle(r)} /> Chọn bài</label>
        <RowActions row={r} onConfirm={stage => setConfirm({ rows: [r], stage })} onView={setView} />
      </article>)}</div>
    </>}
    {confirm && <Confirmation key={rowKey(confirm.rows[0]) + confirm.stage} rows={confirm.rows} stage={confirm.stage} onClose={() => setConfirm(null)} onSaved={update} />}
    {view && <PhotoViewer proof={view} close={() => setView(null)} />}
  </section>
}

function RowActions({ row, onConfirm, onView }: { row: Row; onConfirm: (stage: Stage) => void; onView: (proof: Proof) => void }) {
  return <div className="flex flex-wrap gap-2">
    {!row.packed && <Button size="sm" onClick={() => onConfirm('PACKED')}><PackageCheck size={16} /> Đã xếp</Button>}
    {row.packed && !row.delivered && <Button size="sm" onClick={() => onConfirm('DELIVERED')}><Truck size={16} /> Đã cấp</Button>}
    {row.packed && <Button size="sm" variant="outline" onClick={() => onView(row.packed!)}>Ảnh xếp</Button>}
    {row.delivered && <Button size="sm" variant="outline" onClick={() => onView(row.delivered!)}>Ảnh cấp</Button>}
  </div>
}
