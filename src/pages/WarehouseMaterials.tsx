import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { materialBatches, materialRows, materialSchools, coversMaterial, type Dispatch, type MaterialRow, type MaterialSchool } from '../api/materials'
import { MaterialPhotoViewer, PhotoInput, type MaterialProof } from '../components/MaterialPhoto'
import { Button, buttonVariants } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { toast } from '../components/ui/toast'
import { addDays, fmtDMY, mondayOf, todayISO } from '../utils/dates'

export default function WarehouseMaterials() {
  const [schools, setSchools] = useState<MaterialSchool[]>([])
  const [school, setSchool] = useState('')
  const [from, setFrom] = useState(() => mondayOf(todayISO()))
  const [to, setTo] = useState(() => addDays(mondayOf(todayISO()), 25))
  const [batches, setBatches] = useState<Dispatch[]>([])
  const [rows, setRows] = useState<MaterialRow[]>([])
  const [stage, setStage] = useState<'PACKED' | 'DELIVERED'>('PACKED')
  const [batchId, setBatchId] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoKey, setPhotoKey] = useState(0)
  const [view, setView] = useState<MaterialProof | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    materialSchools().then(s => { if (active) setSchools(s) })
      .catch(e => { if (active) { setError(apiErrorMessage(e)); setLoading(false) } })
    return () => { active = false }
  }, [])
  useEffect(() => {
    let active = true
    setBatches([]); setRows([]); setBatchId(''); setPhoto(null); setPhotoKey(k => k + 1); setError('')
    if (!school) { setLoading(false); return }
    setLoading(true)
    Promise.all([materialBatches(school), materialRows(school)]).then(([b, r]) => {
      if (active) { setBatches(b); setRows(r) }
    }).catch(e => { if (active) setError(apiErrorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [school, revision])
  const batch = batches.find(b => b.id === batchId)
  const validRange = !!from && !!to && to >= from && to <= addDays(from, 34)
  const covered = stage === 'DELIVERED' ? (batch ? rows.filter(r => coversMaterial(batch, r)) : [])
    : validRange ? rows.filter(r => coversMaterial({ fromDate: from, toDate: to }, r)) : []
  const overlap = validRange && batches.some(b => b.fromDate <= addDays(mondayOf(to), 4) && b.toDate >= mondayOf(from))
  const save = async () => {
    if (!photo || !school || (stage === 'PACKED' ? !validRange || !covered.length || overlap : !batch || !!batch.delivered)) return
    setSaving(true); setError('')
    const data = new FormData()
    data.append('photo', photo)
    if (stage === 'PACKED') { data.append('registrationId', school); data.append('fromDate', from); data.append('toDate', to) }
    try {
      const response = await api.post(stage === 'PACKED' ? '/materials/dispatches' : '/materials/dispatches/' + batchId + '/deliver', data)
      const saved = resultOf<Dispatch>(response.data)
      setBatches(old => [...old.filter(b => b.id !== saved.id), saved].sort((a, b) => a.fromDate.localeCompare(b.fromDate)))
      setPhoto(null); setPhotoKey(k => k + 1); setBatchId(''); toast(stage === 'PACKED' ? 'Đã lưu ảnh xếp học liệu.' : 'Đã lưu ảnh giao học liệu.')
      if (stage === 'PACKED') { setStage('DELIVERED'); setBatchId(saved.id) }
    } catch (e) { setError(apiErrorMessage(e)) } finally { setSaving(false) }
  }
  const changeStage = (s: 'PACKED' | 'DELIVERED') => { setStage(s); setPhoto(null); setPhotoKey(k => k + 1); setError('') }
  const changeDate = (value: string, setter: (date: string) => void) => {
    setter(value); setPhoto(null); setPhotoKey(k => k + 1)
  }
  return <section className="mx-auto max-w-xl space-y-4 pb-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold">Xác nhận học liệu của kho</h1>
      <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} to="/materials">Bảng quản lý</Link></div>
    <div className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
      <label className="block text-sm font-semibold">1. Chọn trường<Select className="mt-2 h-12 text-base" value={school} onChange={e => setSchool(e.target.value)}>
        <option value="">Chọn trường / năm học</option>{schools.map(s => <option key={s.registrationId} value={s.registrationId}>{s.schoolName} · {s.academicYear}</option>)}
      </Select></label>
      <div><p className="mb-2 text-sm font-semibold">2. Chọn bước xác nhận</p>
        <div className="grid grid-cols-2 gap-2">{([['PACKED', 'Đã xếp'], ['DELIVERED', 'Đã tới trường']] as const).map(([key, label]) =>
          <Button key={key} className="h-12" variant={stage === key ? 'default' : 'outline'} onClick={() => changeStage(key)}>{label}</Button>)}</div>
      </div>
      {stage === 'PACKED' ? <div className="space-y-2"><p className="text-sm font-semibold">3. Khoảng ngày học liệu đã xếp</p>
        <div className="grid grid-cols-2 gap-2"><label className="text-xs">Từ ngày<Input type="date" className="mt-1 h-12" value={from} onChange={e => changeDate(e.target.value, setFrom)} /></label>
          <label className="text-xs">Đến ngày<Input type="date" className="mt-1 h-12" value={to} onChange={e => changeDate(e.target.value, setTo)} /></label></div>
        <p className="text-xs text-muted-foreground">Mặc định 4 tuần. Hệ thống đối chiếu ngày học đã đăng ký. Nếu chưa có ngày học, dùng khoảng thứ 2–thứ 6 của tuần.</p>
        {overlap && <p className="text-sm text-destructive">Khoảng này trùng đợt đã xếp. Chọn khoảng khác hoặc xác nhận giao đợt cũ.</p>}
      </div> : <label className="block text-sm font-semibold">3. Chọn đợt đã xếp<Select className="mt-2 h-12" value={batchId} onChange={e => { setBatchId(e.target.value); setPhoto(null); setPhotoKey(k => k + 1) }}>
        <option value="">Chọn đợt chưa giao</option>{batches.filter(b => !b.delivered).map(b => <option key={b.id} value={b.id}>{fmtDMY(b.fromDate)} – {fmtDMY(b.toDate)}</option>)}
      </Select></label>}
      {loading ? <p className="text-sm">Đang tải…</p> : school && <div className="rounded-xl bg-muted p-3 text-sm">
        <p className="font-semibold">{covered.length} bài Tinkering trong khoảng</p>
        {covered.map(r => <p key={r.planId + r.lessonId} className="mt-1">Khối {r.grade} · {r.title} · {fmtDMY(r.weekStart)}</p>)}
      </div>}
      <p className="text-sm font-semibold">4. {stage === 'PACKED' ? 'Ảnh học liệu đã xếp' : 'Ảnh học liệu đã tới trường'}</p>
      <PhotoInput key={photoKey} onChange={setPhoto} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="h-12 w-full text-base" loading={saving} disabled={!photo || !school || loading || !covered.length || (stage === 'PACKED' ? !validRange || overlap : !batch || !!batch.delivered)} onClick={() => void save()}>
        {stage === 'PACKED' ? 'Lưu xác nhận đã xếp' : 'Lưu xác nhận đã giao'}
      </Button>
    </div>
    {batches.length > 0 && <div className="space-y-2 rounded-xl border bg-card p-4"><h2 className="font-semibold">Các đợt của trường</h2>
      {batches.map(b => <div key={b.id} className="space-y-2 border-t pt-3 text-sm">
        <p className="font-medium">{fmtDMY(b.fromDate)} – {fmtDMY(b.toDate)} · {b.delivered ? 'Đã giao' : 'Đã xếp'}</p>
        <div className="flex gap-3"><button className="text-primary underline" onClick={() => setView(b.packed)}>Ảnh xếp</button>
          {b.delivered ? <button className="text-primary underline" onClick={() => setView(b.delivered!)}>Ảnh giao</button>
            : <button className="text-primary underline" onClick={() => { changeStage('DELIVERED'); setBatchId(b.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Xác nhận giao</button>}</div>
      </div>)}
    </div>}
    {view && <MaterialPhotoViewer proof={view} close={() => setView(null)} />}
  </section>
}
