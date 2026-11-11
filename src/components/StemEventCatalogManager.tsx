import { useState, type FormEvent } from 'react'
import { api, apiErrorMessage } from '../api/client'
import { refreshStemEventCatalog } from '../api/data'
import { GRADES, stemEventTemplates } from '../data/catalog'
import type { StemEventGradeLesson, StemEventTemplate } from '../types'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { Textarea } from './ui/textarea'
import { ModalCloseButton } from './ui/modal-close-button'
import { toast } from './ui/toast'

type Draft = { id?: string; name: string; announcementIntro: string; announcementGreeting: string; gradeLessons: StemEventGradeLesson[] }
const blankGrade = (eventId: string, grade: number, title = ''): StemEventGradeLesson => ({ id: '', eventId, grade, title, note: '', driveImageUrl: '' })

export default function StemEventCatalogManager({ isAdmin }: { isAdmin: boolean }) {
  const [events, setEvents] = useState<StemEventTemplate[]>(() => [...stemEventTemplates])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [grade, setGrade] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const reload = async () => setEvents([...(await refreshStemEventCatalog())])
  const start = (event?: StemEventTemplate) => {
    const id = event?.id ?? ''
    setDraft({
      id: event?.id,
      name: event?.name ?? '',
      announcementIntro: event?.announcementIntro ?? '',
      announcementGreeting: event?.announcementGreeting ?? '',
      gradeLessons: GRADES.map(item => event?.gradeLessons.find(lesson => lesson.grade === item)
        ?? blankGrade(id, item, event?.name ?? '')),
    })
    setGrade(1)
    setError('')
  }
  const updateGrade = (patch: Partial<StemEventGradeLesson>) => setDraft(current => current && ({
    ...current,
    gradeLessons: current.gradeLessons.map(item => item.grade === grade ? { ...item, ...patch } : item),
  }))
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    setBusy(true); setError('')
    const payload = {
      name: draft.name.trim(),
      announcementIntro: draft.announcementIntro.trim(),
      announcementGreeting: draft.announcementGreeting.trim(),
      gradeLessons: draft.gradeLessons.map(item => ({ grade: item.grade, title: item.title.trim() || draft.name.trim(), note: item.note?.trim() ?? '', driveImageUrl: item.driveImageUrl?.trim() ?? '' })),
    }
    try {
      if (draft.id) await api.put(`/curriculum/stem/event-catalog/${encodeURIComponent(draft.id)}`, payload)
      else await api.post('/curriculum/stem/event-catalog', payload)
      await reload()
      setDraft(null)
      toast(draft.id ? 'Đã cập nhật danh mục Event.' : 'Đã thêm Event vào danh mục.')
    } catch (e) {
      const message = apiErrorMessage(e)
      setError(message)
      toast(message, 'error')
    } finally { setBusy(false) }
  }

  const currentGradeLesson = draft?.gradeLessons.find(item => item.grade === grade)
  return <>
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><CardTitle className="text-base">Danh mục Event theo dịp</CardTitle><p className="mt-1 text-xs text-slate-500">Cấu hình nội dung theo khối tại đây; ngày và học phần áp dụng được chọn trong đăng ký của từng trường.</p></div>
          {isAdmin && <Button size="sm" onClick={() => start()}>Thêm Event</Button>}
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {events.map(event => <div key={event.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
          <div className="flex items-start justify-between gap-2"><b className="text-sm text-slate-900">{event.name}</b>{isAdmin && <Button size="sm" variant="outline" onClick={() => start(event)}>Sửa</Button>}</div>
          <div className="mt-2 flex flex-wrap gap-1">{event.gradeLessons.map(item => <Badge key={item.id} variant="outline">Khối {item.grade}</Badge>)}</div>
          <p className="mt-2 line-clamp-2 text-xs text-slate-500">{event.gradeLessons.find(item => item.grade === 1)?.title ?? event.name}</p>
        </div>)}
        {!events.length && <p className="text-sm text-slate-500">Chưa có Event trong danh mục.</p>}
      </CardContent>
    </Card>
    {draft && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={e => void save(e)} className="modal-scrollbar-hidden my-auto max-h-[92vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
      <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">{draft.id ? 'Sửa Event' : 'Thêm Event'}</h3><p className="text-sm text-slate-500">Tên và nội dung Event dùng chung trong danh mục. Việc chọn ngày/học phần lưu riêng ở đăng ký.</p></div><ModalCloseButton onClick={() => setDraft(null)} /></div>
      <label className="block text-sm">Tên dịp Event<Input className="mt-1" required maxLength={200} placeholder="Ví dụ: 20/10 - Ngày Phụ nữ Việt Nam" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
      <label className="block text-sm">Lời mở đầu thông báo Event (không bắt buộc)<Textarea className="mt-1 min-h-24" maxLength={2000} placeholder="Nhân dịp ... trong tuần này, Quý Thầy/Cô sẽ triển khai..." value={draft.announcementIntro} onChange={e => setDraft({ ...draft, announcementIntro: e.target.value })}/></label>
      <label className="block text-sm">Lời chúc cuối thông báo (không bắt buộc)<Textarea className="mt-1 min-h-24" maxLength={3000} placeholder="Nhân dịp ..., kính chúc Quý Thầy/Cô..." value={draft.announcementGreeting} onChange={e => setDraft({ ...draft, announcementGreeting: e.target.value })}/></label>
      <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <label className="block text-sm">Nội dung cho<Select className="mt-1" value={grade} onChange={e => setGrade(Number(e.target.value))}>{GRADES.map(item => <option key={item} value={item}>Khối {item}</option>)}</Select></label>
        {currentGradeLesson && <div className="space-y-3 rounded-lg border border-slate-200 p-3">
          <label className="block text-sm">Tên bài<Input className="mt-1" required maxLength={500} value={currentGradeLesson.title || draft.name} onChange={e => updateGrade({ title: e.target.value })}/></label>
          <label className="block text-sm">Lưu ý (không bắt buộc)<Textarea className="mt-1" maxLength={2000} value={currentGradeLesson.note ?? ''} onChange={e => updateGrade({ note: e.target.value })}/></label>
          <label className="block text-sm">Link Drive hình ảnh (không bắt buộc)<Input className="mt-1" type="url" maxLength={2048} value={currentGradeLesson.driveImageUrl ?? ''} onChange={e => updateGrade({ driveImageUrl: e.target.value })}/></label>
        </div>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">Lưu Event</Button></div>
    </form></div>}
  </>
}
