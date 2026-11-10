import { useEffect, useState, type FormEvent } from 'react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { hasAccessToken, refreshStemCatalog } from '../api/data'
import { STEM_PROGRAMS, SUBJECTS, GRADES, PROGRAM_LABEL, stemCourses, lessons as stemLessons, stemEvents } from '../data/catalog'
import type { StemEventLesson, StemProgram, StemSubject } from '../types'
import { Badge } from '../components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Select } from '../components/ui/select'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Textarea } from '../components/ui/textarea'
import { toast } from '../components/ui/toast'
import { PageHeader } from '../components/ui/page-header'
import { SectionLoading } from '../components/ui/loading'
import { confirmDialog } from '../components/ui/confirm-dialog'
import { ModalCloseButton } from '../components/ui/modal-close-button'

type CourseRow = {id:string;code:string;program:StemProgram;subject:StemSubject;grade?:number;module?:number;part:number;lessons:{id:string;order:number;title:string;note?:string;driveImageUrl?:string}[]}
type CourseDraft = {code:string;program:StemProgram;subject:StemSubject;grade:string;module:string;part:string}
type LessonDraft = {id?:string;courseId:string;order:string;title:string;note:string;driveImageUrl:string}
type EventDraft = {grade:number;title:string;note:string;driveImageUrl:string}

export default function CurriculumStem() {
  const [program, setProgram] = useState<StemProgram>('KDI')
  const [subject, setSubject] = useState<StemSubject>('TINKERING')
  const [grade, setGrade] = useState(1)
  const [lessonSearch, setLessonSearch] = useState('')
  const [apiCourses, setApiCourses] = useState<CourseRow[]>(() => stemCourses.map(course => ({ ...course, lessons: stemLessons.filter(lesson => lesson.courseId === course.id) })))
  const [apiEvents, setApiEvents] = useState<StemEventLesson[]>(() => [...stemEvents])
  const [loaded, setLoaded] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState('')
  const [courseDraft, setCourseDraft] = useState<CourseDraft | null>(null)
  const [editingCourse, setEditingCourse] = useState<string | null>(null)
  const [lessonDraft, setLessonDraft] = useState<LessonDraft | null>(null)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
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
    try { const catalog = await refreshStemCatalog(); setApiCourses(catalog as CourseRow[]); setApiEvents([...stemEvents]) }
    finally { setLoaded(true) }
  }
  const startCourse = (course?: CourseRow) => {
    const selectedSubject = course?.subject ?? subject
    setEditingCourse(course?.id ?? null)
    setCourseDraft({ code: course?.code ?? '', program: course?.program ?? program, subject: selectedSubject,
      grade: course?.grade == null ? (course ? '' : (SUBJECTS.find(s=>s.key===selectedSubject)?.byGrade ? String(grade) : '')) : String(course.grade),
      module: course?.module == null ? '' : String(course.module), part: String(course?.part ?? 1) })
  }
  const saveCourse = async (event: FormEvent) => {
    event.preventDefault(); if (!courseDraft) return
    setBusy(true); setError('')
    const payload = { ...courseDraft, grade: courseDraft.grade ? Number(courseDraft.grade) : null, module: courseDraft.module ? Number(courseDraft.module) : null, part: Number(courseDraft.part) }
    try { await (editingCourse ? api.put(`/curriculum/stem/courses/${editingCourse}`, payload) : api.post('/curriculum/stem/courses', payload)); setCourseDraft(null); setEditingCourse(null); await reloadCatalog(); toast(editingCourse ? 'Đã cập nhật khóa học STEM.' : 'Đã tạo khóa học STEM.') }
    catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const deleteCourse = async (course: CourseRow) => {
    if (!await confirmDialog({ title: 'Xóa khóa học STEM?', description: `Khóa ${course.code} và ${course.lessons.length} bài học đi kèm sẽ bị xóa.`, confirmLabel: 'Xóa khóa học' })) return
    setBusy(true); setDeletingId(course.id); setError('')
    try { await api.delete(`/curriculum/stem/courses/${course.id}`); await reloadCatalog(); toast('Đã xóa khóa học STEM.') }
    catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false); setDeletingId(null) }
  }
  const saveLesson = async (event: FormEvent) => {
    event.preventDefault(); if (!lessonDraft) return
    setBusy(true); setError('')
    const payload = { order: Number(lessonDraft.order), title: lessonDraft.title.trim(), note: lessonDraft.note.trim(), driveImageUrl: lessonDraft.driveImageUrl.trim() }
    try {
      if (lessonDraft.id) await api.patch(`/curriculum/stem/lessons/${lessonDraft.id}`, payload)
      else await api.post(`/curriculum/stem/courses/${lessonDraft.courseId}/lessons`, [payload])
      setLessonDraft(null); await reloadCatalog(); toast(lessonDraft.id ? 'Đã cập nhật bài học STEM.' : 'Đã tạo bài học STEM.')
    }
    catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const saveEvent = async (event: FormEvent) => {
    event.preventDefault(); if (!eventDraft) return
    setBusy(true); setError('')
    try {
      await api.put(`/curriculum/stem/events/${eventDraft.grade}`, { title: eventDraft.title.trim(), note: eventDraft.note.trim(), driveImageUrl: eventDraft.driveImageUrl.trim() })
      setEventDraft(null); await reloadCatalog(); toast(`Đã cập nhật Event dùng chung cho khối ${eventDraft.grade}.`)
    } catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') }
    finally { setBusy(false) }
  }
  const startEditEvent = (item: StemEventLesson) => setEventDraft({ grade: item.grade, title: item.title, note: item.note ?? '', driveImageUrl: item.driveImageUrl ?? '' })
  const deleteLesson = async (lesson: {id:string;title:string}) => {
    if (!await confirmDialog({ title: 'Xóa bài học STEM?', description: `“${lesson.title}” sẽ bị xóa khỏi khóa học.`, confirmLabel: 'Xóa bài học' })) return
    setBusy(true); setDeletingId(lesson.id); setError('')
    try { await api.delete(`/curriculum/stem/lessons/${lesson.id}`); await reloadCatalog(); toast('Đã xóa bài học STEM.') }
    catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false); setDeletingId(null) }
  }
  const subjectInfo = SUBJECTS.find(s => s.key === subject)!
  const normalizedSearch = lessonSearch.trim().toLocaleLowerCase('vi')
  const visibleCourses = normalizedSearch
    ? (() => {
        const coursesByIdentity = new Map<string, CourseRow>()
        apiCourses.filter(course => course.program === program).forEach(course => {
          const matchesCourse = course.code.toLocaleLowerCase('vi').includes(normalizedSearch)
          const matchingLessons = course.lessons.filter(lesson => lesson.title.toLocaleLowerCase('vi').includes(normalizedSearch))
          if (!matchesCourse && matchingLessons.length === 0) return
          const visibleLessons = matchesCourse ? course.lessons : matchingLessons
          const identity = [course.program, course.subject, course.code.trim().toLocaleLowerCase('vi'), course.grade ?? '', course.module ?? '', course.part].join('|')
          const existing = coursesByIdentity.get(identity)
          if (!existing) {
            coursesByIdentity.set(identity, { ...course, lessons: visibleLessons })
            return
          }
          const lessonsByIdentity = new Map<string, CourseRow['lessons'][number]>()
          ;[...existing.lessons, ...visibleLessons].forEach(lesson => {
            const lessonIdentity = `${lesson.order}|${lesson.title.trim().toLocaleLowerCase('vi')}`
            if (!lessonsByIdentity.has(lessonIdentity)) lessonsByIdentity.set(lessonIdentity, lesson)
          })
          coursesByIdentity.set(identity, { ...existing, lessons: [...lessonsByIdentity.values()].sort((a, b) => a.order - b.order) })
        })
        return [...coursesByIdentity.values()]
      })()
    : apiCourses.filter(c => c.program === program && c.subject === subject && (grade === undefined || c.grade == null || c.grade === grade))
  const lessonCount = visibleCourses.reduce((total, course) => total + course.lessons.length, 0)
  const startAddLesson = (course:CourseRow) => setLessonDraft({ courseId: course.id, order: String(Math.max(0, ...course.lessons.map(l => l.order)) + 1), title: '', note: '', driveImageUrl: '' })
  const startEditLesson = (courseId:string, lesson:CourseRow['lessons'][number]) => setLessonDraft({ id: lesson.id, courseId, order: String(lesson.order), title: lesson.title, note: lesson.note ?? '', driveImageUrl: lesson.driveImageUrl ?? '' })

  return (
    <div className="space-y-5">
      <PageHeader title="Danh mục STEM" description="Tra cứu khóa học và nội dung bài học theo chương trình, môn học và khối lớp." actions={isAdmin && hasAccessToken() && <Button onClick={() => startCourse()}>Thêm khóa học</Button>} />
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Điều kiện hiển thị</h3>
            <p className="mt-0.5 text-xs text-slate-500">Tìm theo mã khóa học hoặc tên bài học trong chương trình đang chọn.</p>
          </div>
          <label className="mb-3 block min-w-0">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Tìm khóa học hoặc bài học trong {PROGRAM_LABEL[program]}</span>
            <Input type="search" value={lessonSearch} onChange={e => setLessonSearch(e.target.value)} placeholder="Nhập mã khóa học hoặc tên bài học..." aria-label={`Tìm khóa học hoặc bài học trong ${PROGRAM_LABEL[program]}`} />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Chương trình</span>
              <span className="relative block"><Select className="pr-9" value={program} onChange={e => setProgram(e.target.value as StemProgram)}>
                {STEM_PROGRAMS.map(p => <option key={p} value={p}>{PROGRAM_LABEL[p]}</option>)}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Môn học</span>
              <span className="relative block"><Select className="pr-9" value={subject} onChange={e => setSubject(e.target.value as StemSubject)}>
                {SUBJECTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Khối lớp</span>
              <span className="relative block"><Select disabled={!subjectInfo.byGrade} className="pr-9" value={grade} onChange={e => setGrade(+e.target.value)}>
                {subjectInfo.byGrade
                  ? GRADES.map(g => <option key={g} value={g}>Lớp {g}</option>)
                  : <option value={grade}>Không áp dụng cho môn này</option>}
              </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Event tổng kết dùng chung theo khối</CardTitle>
          <p className="text-xs text-slate-500">Mỗi khối có một Event dùng cho mọi khóa STEM. Học phần có Event sẽ lấy đúng Event của các khối trường đã đăng ký.</p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 12 }, (_, index) => index + 1).map(eventGrade => {
            const item = apiEvents.find(candidate => candidate.grade === eventGrade)
            return <div key={eventGrade} className="min-w-0 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2"><b className="text-sm">Khối {eventGrade}</b>{isAdmin && hasAccessToken() && <Button size="sm" variant="outline" disabled={busy} onClick={() => startEditEvent(item ?? { id: '', grade: eventGrade, title: 'Event tổng kết học phần' })}>Sửa Event</Button>}</div>
              <p className="mt-2 text-sm text-slate-700">{item?.title ?? 'Event tổng kết học phần'}</p>
              {item?.note && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-500">{item.note}</p>}
              {item?.driveImageUrl && <a className="mt-1 block truncate text-xs text-red-700 hover:underline" href={item.driveImageUrl} target="_blank" rel="noreferrer">Mở hình ảnh Drive</a>}
            </div>
          })}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{normalizedSearch ? 'Kết quả tìm kiếm' : 'Danh sách khóa học'}</h3>
          <p className="mt-0.5 text-sm text-slate-500">{normalizedSearch ? `Đang tìm mã khóa học và tên bài trong ${PROGRAM_LABEL[program]}, trên tất cả môn học và khối lớp.` : `${subjectInfo.label}${subjectInfo.byGrade ? ` · Lớp ${grade}` : ''} · ${PROGRAM_LABEL[program]}`}</p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline">{visibleCourses.length} khóa</Badge>
          <Badge variant="secondary">{lessonCount} bài</Badge>
        </div>
      </div>

      {!loaded ? <SectionLoading label="Đang cập nhật danh sách khóa học…" /> : visibleCourses.length === 0 ? <Card><CardContent className="p-8 text-center">
        <p className="font-medium text-slate-700">{!loaded ? 'Đang tải danh mục từ backend…' : normalizedSearch ? 'Không tìm thấy khóa học hoặc bài học phù hợp' : 'Chưa có dữ liệu cho lựa chọn này'}</p>
        {loaded && <p className="mt-1 text-sm text-slate-500">{normalizedSearch ? `Thử mã khóa học hoặc tên bài khác, hoặc chọn ${PROGRAM_LABEL[program === 'KDI' ? 'ETECH' : 'KDI']} để tìm riêng chương trình đó.` : 'Thử chọn chương trình, môn học hoặc khối khác.'}</p>}
      </CardContent></Card> : <div className="grid grid-cols-1 gap-4">
        {visibleCourses.map(course => {
          const courseLessons = course.lessons
          return <Card key={course.id} className="h-full overflow-hidden">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70 pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base text-slate-900">{course.code}</CardTitle>
                <div className="flex items-center gap-1"><Badge variant="outline">{courseLessons.length} bài</Badge>{isAdmin && <><Button size="sm" variant="outline" disabled={busy} onClick={() => startCourse(course)}>Sửa khóa</Button><Button size="sm" variant="ghost" className="text-red-700" loading={deletingId === course.id} loadingText="Đang xóa…" onClick={() => void deleteCourse(course)}>Xóa</Button></>}</div>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <ol className="grid grid-cols-1">
                {courseLessons.map(lesson => <li key={lesson.id} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 border-b border-slate-100 py-2 text-sm leading-5 last:border-0">
                  <span className="row-span-2 shrink-0 font-semibold tabular-nums text-red-700">{lesson.order}.</span>
                  <span className="min-w-0 text-slate-700">{lesson.title}</span>
                  {isAdmin && hasAccessToken() && <span className="flex items-center gap-1"> <Button size="sm" variant="ghost" disabled={busy} onClick={() => startEditLesson(course.id, lesson)}>Sửa</Button><Button size="sm" variant="ghost" className="text-red-700" loading={deletingId === lesson.id} loadingText="Đang xóa…" onClick={() => void deleteLesson(lesson)}>Xóa</Button></span>}
                  {(lesson.note || lesson.driveImageUrl) && <span className="col-start-2 min-w-0 space-y-1 text-xs text-slate-500">
                    {lesson.note && <span className="block">Lưu ý: {lesson.note}</span>}
                    {lesson.driveImageUrl && <a className="block truncate text-red-700 hover:underline" href={lesson.driveImageUrl} target="_blank" rel="noreferrer">Mở hình ảnh Drive</a>}
                  </span>}
                </li>)}
              </ol>
              {isAdmin && <Button size="sm" variant="outline" className="mt-3" onClick={() => startAddLesson(course)}>Thêm bài học</Button>}
            </CardContent>
          </Card>
        })}
      </div>}
      {courseDraft && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={e => void saveCourse(e)} className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-semibold">{editingCourse ? 'Sửa khóa STEM' : 'Thêm khóa STEM'}</h3><ModalCloseButton onClick={() => setCourseDraft(null)} /></div>
        <label className="block text-sm">Mã khóa<Input className="mt-1" required maxLength={40} value={courseDraft.code} onChange={e=>setCourseDraft({...courseDraft,code:e.target.value})}/></label>
        <div className="grid grid-cols-2 gap-3"><label className="block text-sm">Chương trình<Select className="mt-1" value={courseDraft.program} onChange={e=>setCourseDraft({...courseDraft,program:e.target.value as StemProgram})}>{STEM_PROGRAMS.map(x=><option key={x} value={x}>{PROGRAM_LABEL[x]}</option>)}</Select></label>
        <label className="block text-sm">Môn học<Select className="mt-1" value={courseDraft.subject} onChange={e=>setCourseDraft({...courseDraft,subject:e.target.value as StemSubject,grade:SUBJECTS.find(s=>s.key===e.target.value)?.byGrade?String(grade):''})}>{SUBJECTS.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}</Select></label></div>
        <div className="grid grid-cols-3 gap-3"><label className="block text-sm">Khối (để trống nếu không áp dụng)<Input className="mt-1" type="number" min={1} max={12} value={courseDraft.grade} onChange={e=>setCourseDraft({...courseDraft,grade:e.target.value})}/></label>
        <label className="block text-sm">Module<Input className="mt-1" type="number" min={1} value={courseDraft.module} onChange={e=>setCourseDraft({...courseDraft,module:e.target.value})}/></label>
        <label className="block text-sm">Học phần<Input className="mt-1" type="number" min={1} max={4} required value={courseDraft.part} onChange={e=>setCourseDraft({...courseDraft,part:e.target.value})}/></label></div>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setCourseDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">Lưu khóa học</Button></div>
      </form></div>}
      {lessonDraft && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={e=>void saveLesson(e)} className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-semibold">{lessonDraft.id ? 'Sửa bài học STEM' : 'Thêm bài học STEM'}</h3><ModalCloseButton onClick={() => setLessonDraft(null)} /></div>
        <label className="block text-sm">Thứ tự bài<Input className="mt-1" type="number" min={1} required disabled={!!lessonDraft.id} value={lessonDraft.order} onChange={e=>setLessonDraft({...lessonDraft,order:e.target.value})}/></label>
        <label className="block text-sm">Tên bài<Input className="mt-1" required maxLength={500} value={lessonDraft.title} onChange={e=>setLessonDraft({...lessonDraft,title:e.target.value})}/></label>
        <label className="block text-sm">Lưu ý (không bắt buộc)<Textarea className="mt-1" maxLength={2000} placeholder="Hướng dẫn hoặc lưu ý khi triển khai bài học" value={lessonDraft.note} onChange={e=>setLessonDraft({...lessonDraft,note:e.target.value})}/><span className="mt-1 block text-xs text-slate-500">Mỗi dòng bắt đầu bằng “-” sẽ thành một gạch đầu dòng trong thông báo.</span></label>
        <label className="block text-sm">Link Drive hình ảnh (không bắt buộc)<Input className="mt-1" type="url" maxLength={2048} placeholder="https://drive.google.com/..." value={lessonDraft.driveImageUrl} onChange={e=>setLessonDraft({...lessonDraft,driveImageUrl:e.target.value})}/></label>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setLessonDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">{lessonDraft.id?'Lưu thay đổi':'Thêm bài'}</Button></div>
      </form></div>}
      {eventDraft && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={e=>void saveEvent(e)} className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">Sửa Event dùng chung</h3><p className="text-sm text-slate-500">Khối {eventDraft.grade} · dùng cho mọi khóa và học phần có Event</p></div><ModalCloseButton onClick={() => setEventDraft(null)} /></div>
        <label className="block text-sm">Tên Event<Input className="mt-1" required maxLength={500} value={eventDraft.title} onChange={e=>setEventDraft({...eventDraft,title:e.target.value})}/></label>
        <label className="block text-sm">Lưu ý (không bắt buộc)<Textarea className="mt-1" maxLength={2000} value={eventDraft.note} onChange={e=>setEventDraft({...eventDraft,note:e.target.value})}/></label>
        <label className="block text-sm">Link Drive hình ảnh (không bắt buộc)<Input className="mt-1" type="url" maxLength={2048} value={eventDraft.driveImageUrl} onChange={e=>setEventDraft({...eventDraft,driveImageUrl:e.target.value})}/></label>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setEventDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">Lưu Event</Button></div>
      </form></div>}
    </div>
  )
}
