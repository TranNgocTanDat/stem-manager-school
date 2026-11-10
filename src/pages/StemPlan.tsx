import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { stemPlanActions } from '../stores/actions'
import { SUBJECTS, coursesOf, isStemEventLesson, lessonsOfCourse, stemCourses, stemEventAssignments, stemProgramLabels } from '../data/catalog'
import type { LessonStatus, StemSubject, TermNo } from '../types'
import { BackLink } from '../components/ui/back-link'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { Select } from '../components/ui/select'
import { Dialog } from '../components/ui/dialog'
import { PageHeader } from '../components/ui/page-header'
import { annKey, buildWeeks, orderedStemLessons, stemChangeBoundary } from '../stores/schedule'
import { assignedLessonsForTerm } from '../stores/stats'
import { weeksForTerm } from '../utils/dates'

const STATUS: { key: LessonStatus; label: string; cls: string }[] = [
  { key: 'TODO', label: 'Chưa dạy', cls: 'text-slate-600' },
  { key: 'DOING', label: 'Đang dạy', cls: 'text-amber-700' },
  { key: 'DONE', label: 'Hoàn thành', cls: 'text-brand' },
]
type PendingChange = { term: TermNo; courseId: string; weekNo: number; remainingWeeks: number; fromCode?: string }
const orderAssignments = (a: { effectiveFromWeek?: number; isVersion?: boolean }, b: { effectiveFromWeek?: number; isVersion?: boolean }) =>
  (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion)

export default function StemPlan() {
  const { id, registrationId } = useParams()
  const { schools, registrations, stemPlans, digitalPlans, progress, announcements, schoolClosures, holidays } = useAppStore()
  const [gradeSel, setGrade] = useState<number | null>(null)
  const [expandedAssignmentId, setExpandedAssignmentId] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingChange | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string[]>>({})
  const [dragging, setDragging] = useState<{ planId: string; position: number } | null>(null)
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null)
  const school = schools.find(s => s.id === id)
  const reg = registrations.find(r => r.id === registrationId && r.schoolId === id)
  if (!school || !reg || !reg.stem) return <p>Không tìm thấy đăng ký STEM. <Link className="text-brand underline" to="/schools">Về danh sách trường</Link></p>
  const grades = reg.stem.grades
  if (!grades.length) return <p>Đăng ký này chưa chọn khối lớp. <Link className="text-brand underline" to={'/schools/' + school.id}>Vào chi tiết trường</Link> và chọn "Sửa khối".</p>
  const grade = gradeSel !== null && grades.includes(gradeSel) ? gradeSel : grades[0]
  const plans = stemPlans.filter(p => p.registrationId === reg.id)
  const statusOf = (planId: string, lessonId: string) => progress.find(p => p.key === planId + ':' + lessonId)?.status ?? 'TODO'
  const gradePlans = plans.filter(p => p.grade === grade)
  const totals = ([1, 2, 3, 4] as TermNo[]).flatMap(term => assignedLessonsForTerm(reg, gradePlans.filter(p => p.term === term), term))
  const total = totals.reduce((n, assignment) => n + assignment.lessons.length, 0)
  const done = totals.reduce((n, assignment) => n + assignment.lessons.filter(lesson => statusOf(assignment.plan.id, lesson.id) === 'DONE').length, 0)
  const termPlans = (term: TermNo) => plans.filter(p => p.grade === grade && p.term === term).sort(orderAssignments)
  const boundary = (term: TermNo) => stemChangeBoundary(reg, grade, term, stemPlans, digitalPlans, progress, announcements, schoolClosures, holidays)
  const scheduledStemWeeks = buildWeeks(reg, 'stem', stemPlans, digitalPlans, schoolClosures, holidays)
  const courseOptions = (subject: StemSubject, term: number) => {
    const used = plans.filter(p => p.grade === grade && p.term !== term).map(p => p.courseId)
    return coursesOf(reg.stem!.program, subject, grade).filter(course => !used.includes(course.id))
  }
  const moveLesson = (planId: string, lessonIds: string[], from: number, to: number, min: number, max: number) => {
    if (from < min || to < min || from >= max || to >= max || from === to) return
    const next = [...lessonIds]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setOrderDrafts(current => ({ ...current, [planId]: next }))
  }
  const saveLessonOrder = async (assignment: (typeof plans)[number], lessonIds: string[]) => {
    setSavingOrderId(assignment.id)
    try {
      if (await stemPlanActions.setLessonOrder(reg.id, grade, assignment.term, assignment.id, lessonIds)) {
        setOrderDrafts(current => {
          const next = { ...current }
          delete next[assignment.id]
          return next
        })
      }
    } finally { setSavingOrderId(null) }
  }
  const requestChange = (term: TermNo, courseId: string) => {
    if (!courseId) return
    const safe = boundary(term)
    if (!safe) return
    const timeline = termPlans(term)
    const prior = timeline.filter(p => (p.effectiveFromWeek ?? 1) <= safe.weekNo)
    const current = prior[prior.length - 1]
    const future = timeline.some(p => (p.effectiveFromWeek ?? 1) > safe.weekNo)
    if (current?.courseId === courseId && !future) return
    setNote('')
    setPending({ term, courseId, weekNo: safe.weekNo, remainingWeeks: safe.remainingWeeks,
      fromCode: current ? stemCourses.find(c => c.id === current.courseId)?.code : undefined })
  }
  const save = async () => {
    if (!pending) return
    setSaving(true)
    try {
      if (await stemPlanActions.setCourse(reg.id, grade, pending.term, pending.courseId, pending.weekNo, note.trim() || undefined)) setPending(null)
    } finally { setSaving(false) }
  }

  return <div>
    <BackLink to={'/schools/' + school.id} label={'Trở về ' + school.name} />
    <PageHeader className="mb-4 mt-2" title={'Kế hoạch STEM · ' + stemProgramLabels(reg.stem)} description={'Năm học ' + reg.academicYear + ' · ' + done + '/' + total + ' bài hoàn thành'} />
    <div className="mb-5 flex flex-wrap gap-1" role="tablist" aria-label="Chọn lớp">
      {grades.map(g => <Button key={g} size="sm" variant={g === grade ? 'default' : 'outline'} role="tab" aria-selected={g === grade} onClick={() => setGrade(g)}>Lớp {g}{plans.some(p => p.grade === g) && <span className="ml-1" title="Đã có kế hoạch">●</span>}</Button>)}
    </div>
    {([1, 2] as const).map(semester => <div key={semester} className="mb-6">
      <h3 className="mb-2 text-lg font-semibold">Học kỳ {semester}</h3>
      <div className="grid gap-4 lg:grid-cols-2">
        {([semester * 2 - 1, semester * 2] as TermNo[]).map(term => {
          const timeline = termPlans(term)
          const termLength = weeksForTerm(term, reg.stem?.termWeeks)
          const safe = boundary(term)
          const eligible = safe ? timeline.filter(p => (p.effectiveFromWeek ?? 1) <= safe.weekNo) : timeline
          const editPlan = eligible[eligible.length - 1] ?? timeline[0]
          const selectedCourse = editPlan && stemCourses.find(c => c.id === editPlan.courseId)
          const subject = selectedCourse?.subject ?? ''
          const visible = timeline.map((assignment, index) => {
            const start = assignment.effectiveFromWeek ?? 1
            const next = timeline[index + 1]?.effectiveFromWeek ?? 10
            const end = Math.min(termLength, next - 1)
            const scheduledCount = Math.max(0, end - start + 1)
            const canonical = lessonsOfCourse(assignment.courseId).filter(lesson => !isStemEventLesson(lesson))
            const originalOrder = orderedStemLessons(assignment).map(lesson => lesson.id)
            const lessonIds = orderDrafts[assignment.id] ?? originalOrder
            const byId = new Map(canonical.map(lesson => [lesson.id, lesson]))
            const ordered = lessonIds.map(lessonId => byId.get(lessonId)).filter((lesson): lesson is (typeof canonical)[number] => !!lesson)
            const regularScheduledCount = Math.max(0, Math.min(8, end) - start + 1)
            const courseWeekItems = scheduledStemWeeks.flatMap(week => week.items
              .filter(item => item.term === term && !item.isEvent && item.grade === grade && item.planItemId === assignment.id && item.lessonId)
              .map(item => ({ lessonId: item.lessonId!, calendarWeekNo: item.termWeekNo ?? item.lessonWeekNo ?? 0 })))
            const eventRows = scheduledStemWeeks.flatMap(week => week.items
              .filter(item => item.term === term && item.isEvent && item.grade === grade && item.planItemId === assignment.id && item.lessonId)
              .map(item => ({ lesson: { id: item.lessonId!, title: item.title, order: item.lessonNo, note: item.note, driveImageUrl: item.driveImageUrl }, position: -1, isEvent: true, weekNo: item.termWeekNo })))
            const rows: { lesson: { id: string; order: number; title: string; note?: string; driveImageUrl?: string }; position: number; isEvent: boolean; weekNo?: number }[] = [
              ...ordered.slice(0, regularScheduledCount).map((lesson, position) => ({ lesson, position, isEvent: false })),
              ...ordered.map((lesson, position) => ({ lesson, position, isEvent: false })).filter(({ lesson, position }) => position >= regularScheduledCount && statusOf(assignment.id, lesson.id) !== 'TODO'),
              ...eventRows,
            ]
            if (!rows.length) return null
            const actualWeeks = courseWeekItems.filter(item => item.calendarWeekNo > 0).map(item => item.calendarWeekNo)
            const course = stemCourses.find(c => c.id === assignment.courseId)
            const protectedSlot = (position: number) => {
              const lesson = ordered[position]
              if (!lesson || statusOf(assignment.id, lesson.id) !== 'TODO') return true
              const weekNo = start + position
              const row = scheduledStemWeeks.find(week => week.items.some(item => item.planItemId === assignment.id && !item.isEvent && item.lessonWeekNo === weekNo))
              return !!row && announcements.some(item => item.key === annKey(reg.id, 'stem', row.weekStart))
            }
            const moveBounds = (position: number): [number, number] | null => {
              if (position < 0 || position >= regularScheduledCount || protectedSlot(position)) return null
              let min = position
              let max = position + 1
              while (min > 0 && !protectedSlot(min - 1)) min--
              while (max < regularScheduledCount && !protectedSlot(max)) max++
              return [min, max]
            }
            const orderChanged = lessonIds.join('|') !== originalOrder.join('|')
            const isExpanded = expandedAssignmentId === assignment.id
            const completedCount = rows.filter(({ lesson }) => statusOf(assignment.id, lesson.id) === 'DONE').length
            return <section key={assignment.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0"><b className="text-slate-900">{course?.code ?? assignment.courseId}</b><p className="text-xs text-slate-500">{scheduledCount ? 'Áp dụng tuần ' + (actualWeeks.length ? Math.min(...actualWeeks) + '–' + Math.max(...actualWeeks) : start + '–' + end) : 'Khóa đã được thay trước tuần ' + start}{assignment.isVersion && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Đã đổi khóa</span>}</p></div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {rows.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">{rows.length} bài theo lịch</span>}
                  <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">{completedCount}/{rows.length} bài hoàn thành</span>
                  {orderChanged && <Button size="sm" loading={savingOrderId === assignment.id} loadingText="Đang lưu…" onClick={() => void saveLessonOrder(assignment, [...lessonIds, ...orderedStemLessons(assignment).map(lesson => lesson.id).filter(lessonId => !lessonIds.includes(lessonId))])}>Lưu thứ tự</Button>}
                  <Button size="sm" variant="outline" aria-expanded={isExpanded} aria-controls={'stem-plan-lessons-' + assignment.id} onClick={() => setExpandedAssignmentId(current => current === assignment.id ? null : assignment.id)}>{isExpanded ? 'Ẩn danh sách' : 'Xem danh sách'}</Button>
                </div>
              </div>
              {assignment.changeNote && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">{assignment.changeNote}</p>}
              <div id={'stem-plan-lessons-' + assignment.id} className={isExpanded ? 'mt-3' : 'hidden'}>
              {rows.length > 0 && <p className="mt-2 text-xs text-slate-500">Event được xếp theo ngày đã chọn cho học phần; tuần Event không làm mất bài STEM, các bài còn lại tự dời sang tuần kế tiếp.</p>}
              <ol className="mt-2 space-y-2">{rows.map(({ lesson, position, isEvent, weekNo }) => {
                const state = statusOf(assignment.id, lesson.id)
                const style = STATUS.find(x => x.key === state)!
                const lessonWeek = isEvent ? weekNo ?? 0 : start + position
                const eventWeekRow = isEvent ? scheduledStemWeeks.find(week => week.items.some(item => item.isEvent && item.planItemId === assignment.id && item.lessonId === lesson.id)) : undefined
                const actualLessonWeek = isEvent ? lessonWeek : courseWeekItems.find(item => item.lessonId === lesson.id)?.calendarWeekNo ?? lessonWeek
                const locked = isEvent
                  ? !eventWeekRow || announcements.some(item => item.key === annKey(reg.id, 'stem', eventWeekRow.weekStart))
                  : !safe || lessonWeek < safe.weekNo || lessonWeek > end
                const bounds = isEvent ? null : moveBounds(position)
                const movable = !!bounds
                return <li key={lesson.id}
                  draggable={movable}
                  onDragStart={() => movable && setDragging({ planId: assignment.id, position })}
                  onDragOver={event => { if (dragging?.planId === assignment.id && movable) event.preventDefault() }}
                  onDrop={event => {
                    event.preventDefault()
                    if (dragging?.planId === assignment.id && bounds && dragging.position >= bounds[0] && dragging.position < bounds[1])
                      moveLesson(assignment.id, lessonIds, dragging.position, position, bounds[0], bounds[1])
                    setDragging(null)
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={'grid grid-cols-[minmax(0,1fr)_minmax(8rem,10rem)] items-center gap-3 border-t border-slate-100 pt-2 text-sm ' + (movable ? 'cursor-grab active:cursor-grabbing' : '')}>
                  <span className="flex min-w-0 items-center gap-2 break-words leading-5 text-slate-700">
                    {movable && <span className="shrink-0 select-none text-slate-400" aria-hidden="true">⠿</span>}
                    <span className="min-w-0">{isEvent ? 'Event · ' : `Bài ${lesson.order}. `}{lesson.title}<span className="ml-2 text-xs text-slate-400">Tuần {actualLessonWeek}</span></span>
                    {movable && <span className="ml-auto flex shrink-0 gap-1">
                      <button type="button" aria-label={'Đưa bài ' + lesson.order + ' lên'} disabled={!bounds || position <= bounds[0]} onClick={() => bounds && moveLesson(assignment.id, lessonIds, position, position - 1, bounds[0], bounds[1])} className="rounded border border-slate-200 px-2 py-1 text-slate-600 disabled:opacity-40">↑</button>
                      <button type="button" aria-label={'Đưa bài ' + lesson.order + ' xuống'} disabled={!bounds || position >= bounds[1] - 1} onClick={() => bounds && moveLesson(assignment.id, lessonIds, position, position + 1, bounds[0], bounds[1])} className="rounded border border-slate-200 px-2 py-1 text-slate-600 disabled:opacity-40">↓</button>
                    </span>}
                  </span>
                  <Select aria-label={isEvent ? 'Trạng thái Event ' + lesson.title : 'Trạng thái bài ' + lesson.order} className={'h-9 w-full py-1 ' + style.cls} value={state} disabled={locked} onChange={e => stemPlanActions.setStatus(assignment.id, lesson.id, e.target.value as LessonStatus)}>
                    {STATUS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                  </Select>
                </li>
              })}</ol>
              </div>
            </section>
          }).filter(Boolean)
          return <Card key={term}><CardContent className="p-4">
            <h3 className="mb-3 font-semibold">Học phần {term}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block min-w-0 text-sm">Môn học
                <Select className="mt-1" value={subject} disabled={!safe} onChange={e => {
                  const first = courseOptionsForSubject(e.target.value as StemSubject, term)
                  if (first) requestChange(term, first)
                }}>
                  <option value="">Chọn môn</option>
                  {SUBJECTS.map(s => {
                    const choices = courseOptions(s.key, term)
                    const exists = coursesOf(reg.stem!.program, s.key, grade).length > 0
                    return <option key={s.key} value={s.key} disabled={!choices.length && s.key !== subject}>{s.label}{!exists ? ' (chưa có dữ liệu)' : !choices.length && s.key !== subject ? ' (đã dùng ở học phần khác)' : ''}</option>
                  })}
                </Select>
              </label>
              <label className="block min-w-0 text-sm">Khóa học{safe ? ' · áp dụng từ tuần ' + safe.weekNo : ''}
                <Select className="mt-1" value={editPlan?.courseId ?? ''} disabled={!safe || !subject} onChange={e => requestChange(term, e.target.value)}>
                  <option value="">Chọn khóa học</option>{subject && courseOptions(subject, term).map(course => <option key={course.id} value={course.id}>{course.code}</option>)}
                </Select>
              </label>
            </div>
            {safe
              ? <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">Khóa mới bắt đầu từ bài 1 ở tuần {safe.weekNo}; còn {safe.remainingWeeks} tuần. Tuần đã báo hoặc có tiến độ sẽ được giữ nguyên.</p>
              : <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">Cả {termLength} tuần đã được báo hoặc có tiến độ. Không còn tuần an toàn để đổi khóa.</p>}
            {visible.length ? <div className="mt-4 space-y-3">{visible}</div> : <p className="mt-4 text-sm text-slate-500">Chưa có khóa học được xếp lịch cho học phần này.</p>}
          </CardContent></Card>
        })}
      </div>
    </div>)}
    <Dialog open={!!pending} title="Xác nhận đổi khóa học" description="Việc đổi chỉ có hiệu lực từ tuần chưa báo tiếp theo." onOpenChange={open => { if (!saving && !open) setPending(null) }}>
      {pending && (() => {
        const course = stemCourses.find(c => c.id === pending.courseId)
        return <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
            <p><b>Học phần {pending.term}</b> sẽ đổi {pending.fromCode ? 'từ ' + pending.fromCode + ' sang ' : 'sang '}<b>{course?.code ?? pending.courseId}</b>, từ tuần {pending.weekNo}.</p>
            <p className="mt-1">Khóa mới bắt đầu từ bài 1; còn {pending.remainingWeeks} tuần bài thường. Các Event đã chọn cho học phần vẫn giữ ngày và sẽ tiếp tục đẩy bài phía sau sang tuần kế tiếp.</p>
            <p className="mt-1">Lịch sử báo bài và tiến độ đã ghi nhận được giữ nguyên.</p>
          </div>
          <label className="block text-sm font-medium text-slate-700">Ghi chú thay đổi (không bắt buộc)
            <textarea className="mt-1 min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/20" value={note} onChange={e => setNote(e.target.value)} placeholder="Ví dụ: Điều chỉnh theo kế hoạch của trường" />
          </label>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setPending(null)}>Hủy</Button>
            <Button type="button" loading={saving} loadingText="Đang cập nhật…" onClick={() => void save()}>Xác nhận đổi khóa</Button>
          </div>
        </div>
      })()}
    </Dialog>
  </div>

  function courseOptionsForSubject(subject: StemSubject, term: TermNo) {
    return courseOptions(subject, term)[0]?.id ?? ''
  }
}

