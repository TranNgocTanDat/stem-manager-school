import { useEffect, useState, type FormEvent } from 'react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { apiMode, refreshAppData } from '../api/data'
import { STEM_PROGRAMS, SUBJECTS, GRADES, PROGRAM_LABEL } from '../data/catalog'
import type { StemProgram, StemSubject } from '../types'
import { Badge } from '../components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Select } from '../components/ui/select'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

type CourseRow = {id:string;code:string;program:StemProgram;subject:StemSubject;grade?:number;module?:number;part:number;lessons:{id:string;order:number;title:string}[]}
type CourseDraft = {code:string;program:StemProgram;subject:StemSubject;grade:string;module:string;part:string}

export default function CurriculumStem() {
  const [program, setProgram] = useState<StemProgram>('KDI')
  const [subject, setSubject] = useState<StemSubject>('TINKERING')
  const [grade, setGrade] = useState(1)
  const [apiCourses, setApiCourses] = useState<CourseRow[]>([])
  const [loaded, setLoaded] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState('')
  const [courseDraft, setCourseDraft] = useState<CourseDraft | null>(null)
  const [editingCourse, setEditingCourse] = useState<string | null>(null)
  const [lessonDraft, setLessonDraft] = useState<{courseId:string;order:string;title:string} | null>(null)
  const [busy, setBusy] = useState(false)
  const loadApi = async () => {
    if (!apiMode()) return
    try {
      const [catalog, me] = await Promise.all([api.get('/curriculum/stem'), api.get('/users/myInfo')])
      setApiCourses(resultOf<typeof apiCourses>(catalog.data) ?? [])
      setLoaded(true)
      const user = resultOf<{roles?:string[]}>(me.data)
      setIsAdmin(!!user.roles?.some(role => role === 'ADMIN' || role === 'ROLE_ADMIN'))
      setError('')
    } catch (e) { setError(apiErrorMessage(e)) }
  }
  useEffect(() => { void loadApi(); window.addEventListener('stem-api-auth', loadApi); return () => window.removeEventListener('stem-api-auth', loadApi) }, [])
  const reloadCatalog = async () => { await refreshAppData(); await loadApi() }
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
    try { await (editingCourse ? api.put(`/curriculum/stem/courses/${editingCourse}`, payload) : api.post('/curriculum/stem/courses', payload)); setCourseDraft(null); setEditingCourse(null); await reloadCatalog() }
    catch (e) { setError(apiErrorMessage(e)) } finally { setBusy(false) }
  }
  const deleteCourse = async (course: CourseRow) => {
    if (!window.confirm(`Xóa khóa ${course.code} cùng ${course.lessons.length} bài học?`)) return
    setBusy(true); setError('')
    try { await api.delete(`/curriculum/stem/courses/${course.id}`); await reloadCatalog() }
    catch (e) { setError(apiErrorMessage(e)) } finally { setBusy(false) }
  }
  const saveLesson = async (event: FormEvent) => {
    event.preventDefault(); if (!lessonDraft) return
    setBusy(true); setError('')
    try { await api.post(`/curriculum/stem/courses/${lessonDraft.courseId}/lessons`, { order: Number(lessonDraft.order), title: lessonDraft.title.trim() }); setLessonDraft(null); await reloadCatalog() }
    catch (e) { setError(apiErrorMessage(e)) } finally { setBusy(false) }
  }
  const deleteLesson = async (lesson: {id:string;title:string}) => {
    if (!window.confirm(`Xóa bài “${lesson.title}”?`)) return
    setBusy(true); setError('')
    try { await api.delete(`/curriculum/stem/lessons/${lesson.id}`); await reloadCatalog() }
    catch (e) { setError(apiErrorMessage(e)) } finally { setBusy(false) }
  }
  const subjectInfo = SUBJECTS.find(s => s.key === subject)!
  const visibleCourses = apiCourses.filter(c => c.program === program && c.subject === subject && (grade === undefined || c.grade == null || c.grade === grade))
  const lessonCount = visibleCourses.reduce((total, course) => total + course.lessons.length, 0)
  const renameLesson = async (courseId:string, lessonId:string, oldTitle:string) => {
    if (!isAdmin || !apiMode()) return
    const title = window.prompt('Tên bài học', oldTitle)?.trim()
    if (!title || title === oldTitle) return
    try { await api.patch(`/curriculum/stem/lessons/${lessonId}`, { title }); await reloadCatalog() }
    catch (e) { setError(apiErrorMessage(e)) }
  }

  return (
    <div className="space-y-5">
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Danh mục STEM</h2>
        <p className="mt-1 text-sm text-slate-600">Tra cứu khóa học và nội dung bài học theo chương trình, môn học và khối lớp.</p>
        {isAdmin && apiMode() && <Button className="mt-3" onClick={() => startCourse()}>Thêm khóa học</Button>}
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Điều kiện hiển thị</h3>
            <p className="mt-0.5 text-xs text-slate-500">Chọn bộ lọc để xem danh sách khóa phù hợp.</p>
          </div>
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
          <h3 className="text-lg font-semibold text-slate-900">Danh sách khóa học</h3>
          <p className="mt-0.5 text-sm text-slate-500">{subjectInfo.label}{subjectInfo.byGrade ? ` · Lớp ${grade}` : ''} · {PROGRAM_LABEL[program]}</p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline">{visibleCourses.length} khóa</Badge>
          <Badge variant="secondary">{lessonCount} bài</Badge>
        </div>
      </div>

      {visibleCourses.length === 0 ? <Card><CardContent className="p-8 text-center">
        <p className="font-medium text-slate-700">{!loaded ? 'Đang tải danh mục từ backend…' : 'Chưa có dữ liệu cho lựa chọn này'}</p>
        {loaded && <p className="mt-1 text-sm text-slate-500">Thử chọn chương trình, môn học hoặc khối khác.</p>}
      </CardContent></Card> : <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {visibleCourses.map(course => {
          const courseLessons = course.lessons
          return <Card key={course.id} className="h-full overflow-hidden">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70 pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base text-slate-900">{course.code}</CardTitle>
                <div className="flex items-center gap-1"><Badge variant="outline">{courseLessons.length} bài</Badge>{isAdmin && <><Button size="sm" variant="outline" onClick={() => startCourse(course)}>Sửa khóa</Button><Button size="sm" variant="ghost" className="text-red-700" onClick={() => void deleteCourse(course)}>Xóa</Button></>}</div>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <ol className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
                {courseLessons.map(lesson => <li key={lesson.id} className="flex min-w-0 items-center gap-2 border-b border-slate-100 py-2 text-sm leading-5 last:border-0">
                  <span className="shrink-0 font-semibold tabular-nums text-red-700">{lesson.order}.</span>
                  <span className="min-w-0 flex-1 text-slate-700">{lesson.title}</span>
                  {isAdmin && apiMode() && <><Button size="sm" variant="ghost" onClick={() => void renameLesson(course.id, lesson.id, lesson.title)}>Sửa</Button><Button size="sm" variant="ghost" className="text-red-700" onClick={() => void deleteLesson(lesson)}>Xóa</Button></>}
                </li>)}
              </ol>
              {isAdmin && <Button size="sm" variant="outline" className="mt-3" onClick={() => setLessonDraft({ courseId: course.id, order: String(Math.max(0, ...courseLessons.map(l => l.order)) + 1), title: '' })}>Thêm bài học</Button>}
            </CardContent>
          </Card>
        })}
      </div>}
      {courseDraft && <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 p-4"><form onSubmit={e => void saveCourse(e)} className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h3 className="text-lg font-semibold">{editingCourse ? 'Sửa khóa STEM' : 'Thêm khóa STEM'}</h3>
        <label className="block text-sm">Mã khóa<Input className="mt-1" required maxLength={40} value={courseDraft.code} onChange={e=>setCourseDraft({...courseDraft,code:e.target.value})}/></label>
        <div className="grid grid-cols-2 gap-3"><label className="block text-sm">Chương trình<Select className="mt-1" value={courseDraft.program} onChange={e=>setCourseDraft({...courseDraft,program:e.target.value as StemProgram})}>{STEM_PROGRAMS.map(x=><option key={x} value={x}>{PROGRAM_LABEL[x]}</option>)}</Select></label>
        <label className="block text-sm">Môn học<Select className="mt-1" value={courseDraft.subject} onChange={e=>setCourseDraft({...courseDraft,subject:e.target.value as StemSubject,grade:SUBJECTS.find(s=>s.key===e.target.value)?.byGrade?String(grade):''})}>{SUBJECTS.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}</Select></label></div>
        <div className="grid grid-cols-3 gap-3"><label className="block text-sm">Khối (để trống nếu không áp dụng)<Input className="mt-1" type="number" min={1} max={12} value={courseDraft.grade} onChange={e=>setCourseDraft({...courseDraft,grade:e.target.value})}/></label>
        <label className="block text-sm">Module<Input className="mt-1" type="number" min={1} value={courseDraft.module} onChange={e=>setCourseDraft({...courseDraft,module:e.target.value})}/></label>
        <label className="block text-sm">Học phần<Input className="mt-1" type="number" min={1} max={4} required value={courseDraft.part} onChange={e=>setCourseDraft({...courseDraft,part:e.target.value})}/></label></div>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={()=>setCourseDraft(null)}>Hủy</Button><Button type="submit" disabled={busy}>{busy?'Đang lưu…':'Lưu khóa học'}</Button></div>
      </form></div>}
      {lessonDraft && <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 p-4"><form onSubmit={e=>void saveLesson(e)} className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl"><h3 className="text-lg font-semibold">Thêm bài học STEM</h3><label className="block text-sm">Thứ tự bài<Input className="mt-1" type="number" min={1} required value={lessonDraft.order} onChange={e=>setLessonDraft({...lessonDraft,order:e.target.value})}/></label><label className="block text-sm">Tên bài<Input className="mt-1" required maxLength={500} value={lessonDraft.title} onChange={e=>setLessonDraft({...lessonDraft,title:e.target.value})}/></label>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={()=>setLessonDraft(null)}>Hủy</Button><Button type="submit" disabled={busy}>Thêm bài</Button></div></form></div>}
    </div>
  )
}
