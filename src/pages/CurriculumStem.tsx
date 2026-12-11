import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { hasAccessToken, refreshStemCatalog } from '../api/data'
import { STEM_PROGRAMS, SUBJECTS, GRADES, PROGRAM_LABEL, stemCourses, lessons as stemLessons } from '../data/catalog'
import type { StemProgram, StemSubject } from '../types'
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

type CourseRow = {id:string;code:string;program:StemProgram;subject:StemSubject;grade?:number;module?:number;part?:number|null;lessons:{id:string;order:number;title:string;note?:string;driveImageUrl?:string;driveImageUrlAig?:string;driveImageUrlEtech?:string}[]}
type CourseDraft = {code:string;program:StemProgram;subject:StemSubject;grade:string;module:string;part:string}
type LessonDraft = {id?:string;courseId:string;order:string;title:string;note:string;driveImageUrlAig:string;driveImageUrlEtech:string}
type DuplicateLessonDraft = {key:string;sourceOrder:number;replacementId:string;title:string;note:string;driveImageUrlAig:string;driveImageUrlEtech:string;removed:boolean}
type DuplicateCourseDraft = {sourceCourseId:string;sourceCode:string;code:string;lessons:DuplicateLessonDraft[]}
type ReplacementOption = CourseRow['lessons'][number] & {courseCode:string}
const draftKey = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
const normalizeCourseSearch = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

function ReplacementLessonPicker({ value, options, onChange }: { value: string; options: ReplacementOption[]; onChange: (id: string) => void }) {
  const pickerId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null)
  const normalizedSearch = normalizeCourseSearch(search.trim())
  const filteredOptions = normalizedSearch
    ? options.filter(option => normalizeCourseSearch(`${option.courseCode} ${option.order} ${option.title}`).includes(normalizedSearch))
    : options
  const selected = options.find(option => option.id === value)

  useEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const width = Math.min(rect.width, viewportWidth - 16)
      const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8))
      const desiredHeight = Math.min(360, viewportHeight * 0.55)
      const below = viewportHeight - rect.bottom - 12
      const above = rect.top - 12
      const openAbove = below < Math.min(220, desiredHeight) && above > below
      const availableHeight = Math.max(150, Math.min(desiredHeight, openAbove ? above : below))
      const top = openAbove ? Math.max(8, rect.top - availableHeight - 4) : Math.min(rect.bottom + 4, viewportHeight - availableHeight - 8)
      setPosition({ left, top, width, maxHeight: availableHeight })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      document.removeEventListener('pointerdown', closeOutside)
    }
  }, [open])

  useEffect(() => {
    if (open && position) searchRef.current?.focus()
  }, [open, position])

  const choose = (id: string) => {
    onChange(id)
    setSearch('')
    setOpen(false)
    triggerRef.current?.focus()
  }

  return <>
    <button ref={triggerRef} type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${pickerId}-options`} onClick={() => { setSearch(''); setOpen(current => !current) }} className="mt-1 flex h-10 w-full items-center justify-between gap-3 rounded-md border border-input bg-background px-3 py-2 text-left text-sm text-foreground shadow-sm outline-none transition-colors hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20">
      <span className="min-w-0 truncate">{selected ? `${selected.courseCode} · Bài ${selected.order}: ${selected.title}` : 'Giữ nội dung hiện tại / tự chỉnh'}</span>
      <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">▾</span>
    </button>
    {open && position && createPortal(
      <div ref={popoverRef} className="fixed z-[130] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl" style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}>
        <div className="border-b border-slate-200 bg-white p-2">
          <Input ref={searchRef} type="search" role="searchbox" aria-label="Tìm bài học để thay thế" aria-controls={`${pickerId}-options`} value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); triggerRef.current?.focus() } }} placeholder="Tìm theo tên bài hoặc mã khóa..." />
          <p className="px-1 pt-1.5 text-xs text-slate-500">{filteredOptions.length} bài phù hợp · có thể tìm không dấu</p>
        </div>
        <div id={`${pickerId}-options`} role="listbox" aria-label="Bài học có thể thay thế" className="overflow-y-auto p-1" style={{ maxHeight: position.maxHeight - 68 }}>
          <button type="button" role="option" aria-selected={!value} onClick={() => choose('')} className={`block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 ${!value ? 'bg-slate-100 font-medium' : ''}`}>
            Giữ nội dung hiện tại / tự chỉnh
          </button>
          {filteredOptions.map(option => <button key={option.id} type="button" role="option" aria-selected={value === option.id} onClick={() => choose(option.id)} className={`block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-indigo-50 ${value === option.id ? 'bg-indigo-50 font-medium text-indigo-900' : ''}`}>
            <span className="font-medium">{option.courseCode} · Bài {option.order}:</span> {option.title}
          </button>)}
          {filteredOptions.length === 0 && <p className="px-3 py-4 text-center text-sm text-slate-500">Không tìm thấy bài phù hợp.</p>}
        </div>
      </div>,
      document.body,
    )}
  </>
}

export default function CurriculumStem() {
  const [program, setProgram] = useState<StemProgram>('KDI')
  const [subject, setSubject] = useState<StemSubject>('TINKERING')
  const [grade, setGrade] = useState(1)
  const [lessonSearch, setLessonSearch] = useState('')
  const [apiCourses, setApiCourses] = useState<CourseRow[]>(() => stemCourses.map(course => ({ ...course, lessons: stemLessons.filter(lesson => lesson.courseId === course.id) })))
  const [loaded, setLoaded] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState('')
  const [courseDraft, setCourseDraft] = useState<CourseDraft | null>(null)
  const [editingCourse, setEditingCourse] = useState<string | null>(null)
  const [duplicateDraft, setDuplicateDraft] = useState<DuplicateCourseDraft | null>(null)
  const [lessonDraft, setLessonDraft] = useState<LessonDraft | null>(null)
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
    try { const catalog = await refreshStemCatalog(); setApiCourses(catalog as CourseRow[]) }
    finally { setLoaded(true) }
  }
  const startCourse = (course?: CourseRow) => {
    const selectedSubject = course?.subject ?? subject
    setEditingCourse(course?.id ?? null)
    setCourseDraft({ code: course?.code ?? '', program: course?.program ?? program, subject: selectedSubject,
      grade: course?.grade == null ? (course ? '' : (SUBJECTS.find(s=>s.key===selectedSubject)?.byGrade ? String(grade) : '')) : String(course.grade),
      module: course?.module == null ? '' : String(course.module), part: course?.part == null ? '' : String(course.part) })
  }
  const startDuplicateCourse = (course: CourseRow) => {
    const baseCode = `${course.code}-COPY`.slice(0, 40)
    let suggestedCode = baseCode
    let suffix = 2
    while (apiCourses.some(item => item.program === course.program && item.code.toLocaleLowerCase('vi') === suggestedCode.toLocaleLowerCase('vi'))) {
      const tail = `-COPY-${suffix++}`
      suggestedCode = `${course.code.slice(0, 40 - tail.length)}${tail}`
    }
    setCourseDraft(null)
    setLessonDraft(null)
    setError('')
    setDuplicateDraft({
      sourceCourseId: course.id,
      sourceCode: course.code,
      code: suggestedCode,
      lessons: course.lessons.map(lesson => ({
        key: draftKey(), sourceOrder: lesson.order, replacementId: '', title: lesson.title,
        note: lesson.note ?? '', driveImageUrlAig: lesson.driveImageUrlAig ?? lesson.driveImageUrl ?? '',
        driveImageUrlEtech: lesson.driveImageUrlEtech ?? '', removed: false,
      })),
    })
  }
  const editDuplicateLesson = (key: string, patch: Partial<DuplicateLessonDraft>) => setDuplicateDraft(current => current
    ? { ...current, lessons: current.lessons.map(lesson => lesson.key === key ? { ...lesson, ...patch } : lesson) }
    : current)
  const replaceDuplicateLesson = (key: string, sourceLessonId: string) => {
    if (!sourceLessonId) { editDuplicateLesson(key, { replacementId: '' }); return }
    const source = apiCourses.flatMap(course => course.lessons.map(lesson => ({ ...lesson, sourceCode: course.code })))
      .find(lesson => lesson.id === sourceLessonId)
    if (!source) return
    editDuplicateLesson(key, {
      replacementId: sourceLessonId,
      title: source.title,
      note: source.note ?? '',
      driveImageUrlAig: source.driveImageUrlAig ?? source.driveImageUrl ?? '',
      driveImageUrlEtech: source.driveImageUrlEtech ?? '',
    })
  }
  const saveCourse = async (event: FormEvent) => {
    event.preventDefault(); if (!courseDraft) return
    setBusy(true); setError('')
    const payload = { ...courseDraft, grade: courseDraft.grade ? Number(courseDraft.grade) : null, module: courseDraft.module ? Number(courseDraft.module) : null, part: courseDraft.part.trim() ? Number(courseDraft.part) : null }
    try { await (editingCourse ? api.put(`/curriculum/stem/courses/${editingCourse}`, payload) : api.post('/curriculum/stem/courses', payload)); setCourseDraft(null); setEditingCourse(null); await reloadCatalog(); toast(editingCourse ? 'Đã cập nhật khóa học STEM.' : 'Đã tạo khóa học STEM.') }
    catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const saveDuplicateCourse = async (event: FormEvent) => {
    event.preventDefault()
    if (!duplicateDraft) return
    const lessons = duplicateDraft.lessons.filter(lesson => !lesson.removed).map((lesson, index) => {
      const aigImageUrl = lesson.driveImageUrlAig.trim()
      return {
        order: index + 1,
        title: lesson.title.trim(),
        note: lesson.note.trim(),
        driveImageUrl: aigImageUrl,
        driveImageUrlAig: aigImageUrl,
        driveImageUrlEtech: lesson.driveImageUrlEtech.trim(),
      }
    })
    if (!lessons.length) { setError('Bản sao cần có ít nhất một bài học.'); return }
    setBusy(true)
    setError('')
    try {
      await api.post(`/curriculum/stem/courses/${encodeURIComponent(duplicateDraft.sourceCourseId)}/duplicate`, {
        code: duplicateDraft.code.trim(), lessons,
      })
      setDuplicateDraft(null)
      await reloadCatalog()
      toast(`Đã tạo khóa ${duplicateDraft.code.trim()} từ ${duplicateDraft.sourceCode}.`)
    } catch (e) {
      const message = apiErrorMessage(e)
      setError(message)
      toast(message, 'error')
    } finally { setBusy(false) }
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
    const aigImageUrl = lessonDraft.driveImageUrlAig.trim()
    const payload = { order: Number(lessonDraft.order), title: lessonDraft.title.trim(), note: lessonDraft.note.trim(), driveImageUrl: aigImageUrl, driveImageUrlAig: aigImageUrl, driveImageUrlEtech: lessonDraft.driveImageUrlEtech.trim() }
    try {
      if (lessonDraft.id) await api.patch(`/curriculum/stem/lessons/${lessonDraft.id}`, payload)
      else await api.post(`/curriculum/stem/courses/${lessonDraft.courseId}/lessons`, [payload])
      setLessonDraft(null); await reloadCatalog(); toast(lessonDraft.id ? 'Đã cập nhật bài học STEM.' : 'Đã tạo bài học STEM.')
    }
    catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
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
  const replacementOptions = apiCourses.flatMap(course => course.lessons.map(lesson => ({
    ...lesson, courseCode: course.code,
  }))).sort((a, b) => a.courseCode.localeCompare(b.courseCode, 'vi') || a.order - b.order)
  const startAddLesson = (course:CourseRow) => setLessonDraft({ courseId: course.id, order: String(Math.max(0, ...course.lessons.map(l => l.order)) + 1), title: '', note: '', driveImageUrlAig: '', driveImageUrlEtech: '' })
  const startEditLesson = (courseId:string, lesson:CourseRow['lessons'][number]) => setLessonDraft({ id: lesson.id, courseId, order: String(lesson.order), title: lesson.title, note: lesson.note ?? '', driveImageUrlAig: lesson.driveImageUrlAig ?? lesson.driveImageUrl ?? '', driveImageUrlEtech: lesson.driveImageUrlEtech ?? '' })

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
                <div className="flex items-center gap-1"><Badge variant="outline">{courseLessons.length} bài</Badge>{isAdmin && <><Button size="sm" variant="outline" disabled={busy} onClick={() => startDuplicateCourse(course)}>Sao chép</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => startCourse(course)}>Sửa khóa</Button><Button size="sm" variant="ghost" className="text-red-700" loading={deletingId === course.id} loadingText="Đang xóa…" onClick={() => void deleteCourse(course)}>Xóa</Button></>}</div>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <ol className="grid grid-cols-1">
                {courseLessons.map(lesson => <li key={lesson.id} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 border-b border-slate-100 py-2 text-sm leading-5 last:border-0">
                  <span className="row-span-2 shrink-0 font-semibold tabular-nums text-red-700">{lesson.order}.</span>
                  <span className="min-w-0 text-slate-700">{lesson.title}</span>
                  {isAdmin && hasAccessToken() && <span className="flex items-center gap-1"> <Button size="sm" variant="ghost" disabled={busy} onClick={() => startEditLesson(course.id, lesson)}>Sửa</Button><Button size="sm" variant="ghost" className="text-red-700" loading={deletingId === lesson.id} loadingText="Đang xóa…" onClick={() => void deleteLesson(lesson)}>Xóa</Button></span>}
                  {(lesson.note || lesson.driveImageUrlAig || lesson.driveImageUrlEtech || lesson.driveImageUrl) && <span className="col-start-2 min-w-0 space-y-1 text-xs text-slate-500">
                    {lesson.note && <span className="block">Lưu ý: {lesson.note}</span>}
                    {(lesson.driveImageUrlAig || lesson.driveImageUrl) && <a className="block truncate text-red-700 hover:underline" href={lesson.driveImageUrlAig || lesson.driveImageUrl} target="_blank" rel="noreferrer">Mở ảnh AIG</a>}
                    {lesson.driveImageUrlEtech && <a className="block truncate text-red-700 hover:underline" href={lesson.driveImageUrlEtech} target="_blank" rel="noreferrer">Mở ảnh ETECH</a>}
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
        <label className="block text-sm">Học phần (không bắt buộc)<Input className="mt-1" type="number" min={1} max={4} value={courseDraft.part} onChange={e=>setCourseDraft({...courseDraft,part:e.target.value})}/><span className="mt-1 block text-xs text-slate-500">Để trống nếu khóa học không gắn với học phần cụ thể.</span></label></div>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setCourseDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">Lưu khóa học</Button></div>
      </form></div>}
      {duplicateDraft && <div className="modal-scrollbar-hidden fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/50 p-3 sm:p-5">
        <form onSubmit={event => void saveDuplicateCourse(event)} className="modal-scrollbar-hidden my-auto max-h-[92vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><h3 className="text-xl font-semibold text-slate-900">Sao chép khóa STEM</h3><p className="mt-1 text-sm text-slate-500">Tạo bản độc lập từ {duplicateDraft.sourceCode}; chỉnh sửa ở đây không ảnh hưởng khóa gốc.</p></div>
            <ModalCloseButton onClick={() => setDuplicateDraft(null)} />
          </div>
          <label className="block text-sm font-medium">Mã khóa mới<Input className="mt-1" required maxLength={40} value={duplicateDraft.code} onChange={event => setDuplicateDraft({ ...duplicateDraft, code: event.target.value })} /></label>
          <p className="text-xs text-slate-500">Chương trình, môn, khối, module và học phần được giữ như khóa gốc. Bài được lưu với mã riêng; Event dùng chung không được sao chép vào danh sách này.</p>
          <div className="space-y-3">
            {duplicateDraft.lessons.map((lesson, index) => {
              const newOrder = duplicateDraft.lessons.slice(0, index).filter(item => !item.removed).length + 1
              return <section key={lesson.key} className={'rounded-xl border p-3 sm:p-4 ' + (lesson.removed ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white')}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div><p className="text-sm font-semibold text-slate-800">Bài gốc {lesson.sourceOrder}{!lesson.removed && <span className="ml-2 text-xs font-normal text-slate-500">→ vị trí mới {newOrder}</span>}</p>{lesson.removed && <p className="mt-1 text-xs text-rose-700">Bài này sẽ không có trong bản sao.</p>}</div>
                  <Button type="button" size="sm" variant={lesson.removed ? 'outline' : 'ghost'} className={lesson.removed ? '' : 'text-rose-700'} onClick={() => editDuplicateLesson(lesson.key, { removed: !lesson.removed })}>{lesson.removed ? 'Giữ lại' : 'Bỏ bài'}</Button>
                </div>
                {!lesson.removed && <div className="space-y-3">
                  <label className="block text-sm">Thay bằng bài có sẵn (không bắt buộc)
                    <ReplacementLessonPicker value={lesson.replacementId} options={replacementOptions} onChange={sourceLessonId => replaceDuplicateLesson(lesson.key, sourceLessonId)} />
                  </label>
                  <label className="block text-sm">Tên bài<Input className="mt-1" required maxLength={500} value={lesson.title} onChange={event => editDuplicateLesson(lesson.key, { title: event.target.value })} /></label>
                  <label className="block text-sm">Lưu ý (không bắt buộc)<Textarea className="mt-1" maxLength={2000} value={lesson.note} onChange={event => editDuplicateLesson(lesson.key, { note: event.target.value })} /></label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">Link ảnh AIG<Input className="mt-1" type="url" maxLength={2048} value={lesson.driveImageUrlAig} onChange={event => editDuplicateLesson(lesson.key, { driveImageUrlAig: event.target.value })} /></label>
                    <label className="block text-sm">Link ảnh ETECH<Input className="mt-1" type="url" maxLength={2048} value={lesson.driveImageUrlEtech} onChange={event => editDuplicateLesson(lesson.key, { driveImageUrlEtech: event.target.value })} /></label>
                  </div>
                </div>}
              </section>
            })}
          </div>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setDuplicateDraft(current => current ? { ...current, lessons: [...current.lessons, { key: draftKey(), sourceOrder: Math.max(0, ...current.lessons.map(lesson => lesson.sourceOrder)) + 1, replacementId: '', title: '', note: '', driveImageUrlAig: '', driveImageUrlEtech: '', removed: false }] } : current)}>+ Thêm bài mới</Button>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDuplicateDraft(null)}>Hủy</Button>
            <Button type="submit" loading={busy} loadingText="Đang tạo bản sao…" disabled={!duplicateDraft.lessons.some(lesson => !lesson.removed && lesson.title.trim())}>Tạo khóa học mới</Button>
          </div>
        </form>
      </div>}
      {lessonDraft && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={e=>void saveLesson(e)} className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-semibold">{lessonDraft.id ? 'Sửa bài học STEM' : 'Thêm bài học STEM'}</h3><ModalCloseButton onClick={() => setLessonDraft(null)} /></div>
        <label className="block text-sm">Thứ tự bài<Input className="mt-1" type="number" min={1} required disabled={!!lessonDraft.id} value={lessonDraft.order} onChange={e=>setLessonDraft({...lessonDraft,order:e.target.value})}/></label>
        <label className="block text-sm">Tên bài<Input className="mt-1" required maxLength={500} value={lessonDraft.title} onChange={e=>setLessonDraft({...lessonDraft,title:e.target.value})}/></label>
        <label className="block text-sm">Lưu ý (không bắt buộc)<Textarea className="mt-1" maxLength={2000} placeholder="Hướng dẫn hoặc lưu ý khi triển khai bài học" value={lessonDraft.note} onChange={e=>setLessonDraft({...lessonDraft,note:e.target.value})}/><span className="mt-1 block text-xs text-slate-500">Mỗi dòng bắt đầu bằng “-” sẽ thành một gạch đầu dòng trong thông báo.</span></label>
        <label className="block text-sm">Link Drive hình ảnh bộ nhận diện AIG<Input className="mt-1" type="url" maxLength={2048} placeholder="https://drive.google.com/..." value={lessonDraft.driveImageUrlAig} onChange={e=>setLessonDraft({...lessonDraft,driveImageUrlAig:e.target.value})}/><span className="mt-1 block text-xs text-slate-500">Link ảnh cũ đã được chuyển sang ô AIG.</span></label>
        <label className="block text-sm">Link Drive hình ảnh bộ nhận diện ETECH<Input className="mt-1" type="url" maxLength={2048} placeholder="https://drive.google.com/..." value={lessonDraft.driveImageUrlEtech} onChange={e=>setLessonDraft({...lessonDraft,driveImageUrlEtech:e.target.value})}/></label>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setLessonDraft(null)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">{lessonDraft.id?'Lưu thay đổi':'Thêm bài'}</Button></div>
      </form></div>}
    </div>
  )
}
