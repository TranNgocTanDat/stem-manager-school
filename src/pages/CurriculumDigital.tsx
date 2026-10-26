import { useEffect, useState, type FormEvent } from 'react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { hasAccessToken, refreshDigitalCatalog } from '../api/data'
import { DIGITAL_PROGRAMS, GRADES, PROGRAM_LABEL, digitalLessons } from '../data/catalog'
import type { DigitalProgram } from '../types'
import { Badge } from '../components/ui/badge'
import { Card, CardContent } from '../components/ui/card'
import { Select } from '../components/ui/select'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Textarea } from '../components/ui/textarea'
import { toast } from '../components/ui/toast'
import { PageHeader } from '../components/ui/page-header'
import { confirmDialog } from '../components/ui/confirm-dialog'
import { ModalCloseButton } from '../components/ui/modal-close-button'
import { SectionLoading } from '../components/ui/loading'

type DigitalLessonRow = {id:string;program:DigitalProgram;grade:number;order:number;title:string;note?:string;driveImageUrl?:string}
type DigitalLessonDraft = {id?:string;program:DigitalProgram;grade:number;order:string;title:string;note:string;driveImageUrl:string}

export default function CurriculumDigital() {
  const [program, setProgram] = useState<DigitalProgram>('KDC')
  const [grade, setGrade] = useState(1)
  const [apiLessons, setApiLessons] = useState<DigitalLessonRow[]>(() => [...digitalLessons])
  const [loaded, setLoaded] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<DigitalLessonDraft|null>(null)
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string|null>(null)
  const loadRole = async () => {
    if (!hasAccessToken()) return
    try {
      const me = await api.get('/users/myInfo')
      const user = resultOf<{roles?:string[]}>(me.data)
      setIsAdmin(!!user.roles?.some(role => ['ADMIN', 'ROLE_ADMIN', 'ADMIN_SCHOOL', 'ROLE_ADMIN_SCHOOL'].includes(role)))
      setError('')
    } catch (e) { setError(apiErrorMessage(e)) }
  }
  useEffect(() => { void loadRole(); window.addEventListener('stem-api-auth', loadRole); return () => window.removeEventListener('stem-api-auth', loadRole) }, [])
  const reloadCatalog = async () => {
    setLoaded(false)
    try { const catalog = await refreshDigitalCatalog(); setApiLessons(catalog as DigitalLessonRow[]) }
    finally { setLoaded(true) }
  }
  const startAdd = () => setDraft({ program, grade, order: String(Math.max(0, ...lessons.map(l=>l.order)) + 1), title: '', note: '', driveImageUrl: '' })
  const startEdit = (lesson:DigitalLessonRow) => setDraft({ id:lesson.id, program:lesson.program, grade:lesson.grade, order:String(lesson.order), title:lesson.title, note:lesson.note ?? '', driveImageUrl:lesson.driveImageUrl ?? '' })
  const saveLesson = async (event:FormEvent) => {
    event.preventDefault(); if(!draft)return
    setBusy(true);setError('')
    try {
      const payload = { program:draft.program, grade:draft.grade, order:Number(draft.order), title:draft.title.trim(), note:draft.note.trim(), driveImageUrl:draft.driveImageUrl.trim() }
      if(draft.id) await api.put(`/curriculum/digital/lessons/${draft.id}`, { order:payload.order, title:payload.title, note:payload.note, driveImageUrl:payload.driveImageUrl })
      else await api.post('/curriculum/digital/lessons', payload)
      setDraft(null); await reloadCatalog(); toast(draft.id ? 'Đã cập nhật bài học Công dân số.' : 'Đã tạo bài học Công dân số.')
    } catch(e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const deleteLesson = async (lesson:DigitalLessonRow) => {
    if (!await confirmDialog({ title: 'Xóa bài học?', description: `Bài ${lesson.order}: “${lesson.title}” sẽ bị xóa khỏi danh mục Công dân số.`, confirmLabel: 'Xóa bài học' })) return
    setBusy(true);setDeletingId(lesson.id);setError('')
    try { await api.delete(`/curriculum/digital/lessons/${lesson.id}`); await reloadCatalog(); toast('Đã xóa bài học Công dân số.') }
    catch(e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false);setDeletingId(null) }
  }
  const lessons = apiLessons.filter(x => x.program === program && x.grade === grade)
  return (
    <div className="space-y-5">
      <PageHeader title="Danh mục Công dân số" description="Tra cứu nội dung bài học theo chương trình và khối lớp." actions={isAdmin && hasAccessToken() && <Button onClick={startAdd}>Thêm bài học</Button>} />
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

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
          {!loaded ? <SectionLoading label="Đang cập nhật danh sách bài học…" /> : lessons.length ? <ol className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
            {lessons.map(lesson => <li key={lesson.id} className="flex min-w-0 items-start gap-3 border-b border-slate-100 py-3 last:border-0">
              <span className="flex h-7 w-10 shrink-0 items-center justify-center rounded-md bg-red-50 text-xs font-semibold tabular-nums text-red-700">{String(lesson.order).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 pt-1 text-sm leading-5 text-slate-700">{lesson.title}
                {(lesson.note || lesson.driveImageUrl) && <span className="mt-1 block space-y-1 text-xs text-slate-500">
                  {lesson.note && <span className="block">Lưu ý: {lesson.note}</span>}
                  {lesson.driveImageUrl && <a className="block truncate text-red-700 hover:underline" href={lesson.driveImageUrl} target="_blank" rel="noreferrer">Mở hình ảnh Drive</a>}
                </span>}
              </span>
              {isAdmin && hasAccessToken() && <><Button size="sm" variant="outline" disabled={busy} onClick={() => startEdit(lesson)}>Sửa</Button><Button size="sm" variant="ghost" className="text-red-700" loading={deletingId === lesson.id} loadingText="Đang xóa…" onClick={() => void deleteLesson(lesson)}>Xóa</Button></>}
            </li>)}
          </ol> : <div className="py-10 text-center">
            <p className="font-medium text-slate-700">Chưa có bài học cho lựa chọn này</p>
            <p className="mt-1 text-sm text-slate-500">Kiểm tra lại chương trình và khối lớp.</p>
          </div>}
        </CardContent>
      </Card>
      {draft && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={e=>void saveLesson(e)} className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-semibold">{draft.id?'Sửa bài Công dân số':'Thêm bài Công dân số'}</h3><ModalCloseButton onClick={() => setDraft(null)} /></div>
        <label className="block text-sm">Chương trình<Select className="mt-1" disabled={!!draft.id} value={draft.program} onChange={e=>setDraft({...draft,program:e.target.value as DigitalProgram})}>{DIGITAL_PROGRAMS.map(p=><option key={p} value={p}>{PROGRAM_LABEL[p]}</option>)}</Select></label>
        <label className="block text-sm">Khối lớp<Select className="mt-1" disabled={!!draft.id} value={draft.grade} onChange={e=>setDraft({...draft,grade:Number(e.target.value)})}>{GRADES.map(g=><option key={g} value={g}>Lớp {g}</option>)}</Select></label>
        <label className="block text-sm">Thứ tự bài<Input className="mt-1" type="number" min={1} required value={draft.order} onChange={e=>setDraft({...draft,order:e.target.value})}/></label>
        <label className="block text-sm">Tên bài<Input className="mt-1" required maxLength={500} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
        <label className="block text-sm">Lưu ý (không bắt buộc)<Textarea className="mt-1" maxLength={2000} placeholder="Hướng dẫn hoặc lưu ý khi triển khai bài học" value={draft.note} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
        <label className="block text-sm">Link Drive hình ảnh (không bắt buộc)<Input className="mt-1" type="url" maxLength={2048} placeholder="https://drive.google.com/..." value={draft.driveImageUrl} onChange={e=>setDraft({...draft,driveImageUrl:e.target.value})}/></label>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">Lưu bài học</Button></div>
      </form></div>}
    </div>
  )
}
