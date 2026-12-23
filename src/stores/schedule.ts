import { stemCourses, lessonsOfCourse, digitalLessonsOf, isStemEventLesson, stemEventAssignments, stemEventTemplates, stemEventLessonForGrade, PROGRAM_LABEL } from '../data/catalog'
import { addDays, weekStartOf, fmtDM, fmtDMY, weeksForTerm } from '../utils/dates'
import type { Registration, ServiceKey, StemPlanItem, DigitalPlanItem, TermNo, Announcement, SchoolClosure, Holiday } from '../types'

export interface WeekItem { grade: number; code?: string; title: string; lessonNo: number; termWeekNo?: number; lessonWeekNo?: number; periodLabel?: string; term?: TermNo; originalWeekStart?: string; note?: string; driveImageUrl?: string; planItemId?: string; lessonId?: string; isEvent?: boolean; eventId?: string }
export interface WeekRow { weekStart: string; weekEnd: string; label: string; items: WeekItem[]; movedReason?: string }

function periodLabelFor(lessons: ReturnType<typeof lessonsOfCourse>, index: number): string {
  const titleKey = (title: string) => title.trim().toLocaleLowerCase('vi')
  const key = titleKey(lessons[index].title)
  let first = index
  let last = index
  while (first > 0 && titleKey(lessons[first - 1].title) === key) first--
  while (last + 1 < lessons.length && titleKey(lessons[last + 1].title) === key) last++
  const count = last - first + 1
  if (count === 1) return '1 tiết'
  const part = index - first + 1
  return part === 1 ? `Tiết ${part}/${count}` : `${part}/${count}`
}

export const annKey = (regId: string, service: ServiceKey, weekStart: string) => `${regId}:${service}:${weekStart}`

export function fullStemLessonOrder(plan: StemPlanItem) {
  const canonical = lessonsOfCourse(plan.courseId).filter(lesson => !isStemEventLesson(lesson))
  if (!plan.lessonOrder?.length) return canonical
  const byId = new Map(canonical.map(lesson => [lesson.id, lesson]))
  const ordered: typeof canonical = []
  const seen = new Set<string>()
  for (const lessonId of plan.lessonOrder) {
    const lesson = byId.get(lessonId)
    if (lesson && !seen.has(lessonId)) {
      ordered.push(lesson)
      seen.add(lessonId)
    }
  }
  canonical.forEach(lesson => {
    if (!seen.has(lesson.id)) ordered.push(lesson)
  })
  return ordered
}

export function orderedStemLessons(plan: StemPlanItem) {
  const excluded = new Set(plan.excludedLessonIds ?? [])
  return fullStemLessonOrder(plan).filter(lesson => !excluded.has(lesson.id))
}

export function scheduledStemLessonsForTerm(plan: StemPlanItem, termWeeks: number) {
  const ordered = orderedStemLessons(plan)
  return ordered.slice(0, Math.min(8, termWeeks))
}

// Dựng danh sách các tuần (thứ 2 - thứ 6) và bài học của từng khối trong tuần đó
export function buildWeeks(reg: Registration, service: ServiceKey, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[], closures: SchoolClosure[] = [], holidays: Holiday[] = []): WeekRow[] {
  const map = new Map<string, WeekRow>()
  const row = (weekStart: string, label: string, movedReason?: string) => {
    let r = map.get(weekStart)
    if (!r) { r = { weekStart, weekEnd: addDays(weekStart, 4), label, items: [], movedReason }; map.set(weekStart, r) }
    else if (!r.label.includes(label)) r.label += ' + ' + label
    if (movedReason && !r.movedReason?.includes(movedReason)) r.movedReason = r.movedReason ? `${r.movedReason}; ${movedReason}` : movedReason
    return r
  }
  const closedWeeks = new Set(closures.filter(c => c.schoolId === reg.schoolId).map(c => c.weekStart))
  const closedReasons = new Map(closures.filter(c => c.schoolId === reg.schoolId).map(c => [c.weekStart, c.reason || 'Trường nghỉ']))
  const stem = reg.stem, digital = reg.digital
  const studyDay = (service === 'stem' ? stem?.studyDay : digital?.studyDay)?.toUpperCase()
  if (studyDay) for (const holiday of holidays) {
    let day = holiday.startDate
    while (day <= holiday.endDate) {
      if (new Date(`${day}T00:00:00`).getDay() === ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'].indexOf(studyDay)) {
        const week = weekStartOf(day)
        closedWeeks.add(week)
        closedReasons.set(week, `Nghỉ lễ: ${holiday.name}`)
      }
      day = addDays(day, 1)
    }
  }
  if (service === 'stem' && stem?.termStarts) {
    let nextTermWeek: string | undefined
    for (const t of [1, 2, 3, 4] as TermNo[]) {
      const s = stem.termStarts[t]
      if (!s) continue
      const start = weekStartOf(s)
      let scheduledWeek = nextTermWeek && nextTermWeek > start ? nextTermWeek : start
      const configuredTermWeeks = weeksForTerm(t, stem.termWeeks)
      const regularSlots = Math.min(8, configuredTermWeeks)
      const termEvents = stemEventAssignments.filter(item => item.registrationId === reg.id && item.term === t)
      const eventsByWeek = new Map<string, typeof termEvents>()
      for (const assignment of termEvents) {
        let eventWeek = weekStartOf(assignment.eventDate)
        if (eventWeek < scheduledWeek) eventWeek = scheduledWeek
        while (closedWeeks.has(eventWeek)) eventWeek = addDays(eventWeek, 7)
        eventsByWeek.set(eventWeek, [...(eventsByWeek.get(eventWeek) ?? []), assignment])
      }
      let lessonWeekNo = 1
      let calendarWeekNo = 1
      while ((lessonWeekNo <= regularSlots || eventsByWeek.size > 0 || calendarWeekNo <= configuredTermWeeks) && calendarWeekNo <= 80) {
        let movedReason: string | undefined
        while (closedWeeks.has(scheduledWeek)) { movedReason = closedReasons.get(scheduledWeek) ?? 'Trường nghỉ'; scheduledWeek = addDays(scheduledWeek, 7) }
        const originalWeekStart = addDays(start, 7 * (calendarWeekNo - 1))
        const r = row(scheduledWeek, `Học phần ${t} · Tuần ${calendarWeekNo}`, movedReason)
        const events = eventsByWeek.get(scheduledWeek) ?? []
        if (events.length) {
          eventsByWeek.delete(scheduledWeek)
          for (const assignment of events) for (const grade of stem.grades) {
            const lesson = stemEventLessonForGrade(assignment.eventId, grade)
            const activePlans = stemPlans.filter(p => p.registrationId === reg.id && p.term === t && p.grade === grade && (p.effectiveFromWeek ?? 1) <= lessonWeekNo)
              .sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion))
            const plan = activePlans[activePlans.length - 1]
            if (lesson) r.items.push({ grade, title: lesson.title, lessonNo: lessonWeekNo, termWeekNo: calendarWeekNo, lessonWeekNo, term: t, originalWeekStart: weekStartOf(assignment.eventDate), note: lesson.note, driveImageUrl: lesson.driveImageUrl, planItemId: plan?.id, lessonId: lesson.id, isEvent: true, eventId: assignment.eventId })
          }
        } else {
          for (const grade of stem.grades) {
            const activePlans = stemPlans.filter(p => p.registrationId === reg.id && p.term === t && p.grade === grade && (p.effectiveFromWeek ?? 1) <= lessonWeekNo)
              .sort((a, b) => (a.effectiveFromWeek ?? 1) - (b.effectiveFromWeek ?? 1) || Number(!!a.isVersion) - Number(!!b.isVersion))
            const plan = activePlans[activePlans.length - 1]
            if (!plan) continue
            const course = stemCourses.find(c => c.id === plan.courseId)
            const lessonIndex = lessonWeekNo - (plan.effectiveFromWeek ?? 1)
            const lessons = scheduledStemLessonsForTerm(plan, regularSlots)
            const lesson = lessons[lessonIndex]
            if (course && lesson) r.items.push({ grade, code: course.code, title: lesson.title, lessonNo: lesson.order, termWeekNo: calendarWeekNo, lessonWeekNo, periodLabel: periodLabelFor(lessons, lessonIndex), term: t, originalWeekStart, note: lesson.note, driveImageUrl: reg.stem?.brandIdentity === 'ETECH' ? (lesson.driveImageUrlEtech || lesson.driveImageUrl || lesson.driveImageUrlAig) : (lesson.driveImageUrlAig || lesson.driveImageUrl), planItemId: plan.id, lessonId: lesson.id })
          }
          lessonWeekNo++
        }
        scheduledWeek = addDays(scheduledWeek, 7)
        calendarWeekNo++
      }
      nextTermWeek = scheduledWeek
    }
  }
  if (service === 'digital' && digital?.startDate) {
    const start = weekStartOf(digital.startDate)
    const plans = digitalPlans.filter(p => p.registrationId === reg.id && digital.grades.includes(p.grade))
    const max = Math.max(0, ...plans.map(p => digitalLessonsOf(digital.program, p.grade).length))
    let scheduledWeek = start
    for (let i = 0; i < max; i++) {
      let movedReason: string | undefined
      while (closedWeeks.has(scheduledWeek)) { movedReason = closedReasons.get(scheduledWeek) ?? 'Trường nghỉ'; scheduledWeek = addDays(scheduledWeek, 7) }
      const originalWeekStart = addDays(start, 7 * i)
      const r = row(scheduledWeek, `Tuần ${i + 1}`, movedReason)
      for (const p of plans) {
        const lesson = digitalLessonsOf(digital.program, p.grade)[i]
        if (lesson) r.items.push({ grade: p.grade, title: lesson.title, lessonNo: i + 1, originalWeekStart, note: lesson.note, driveImageUrl: lesson.driveImageUrl, planItemId: p.id, lessonId: lesson.id })
      }
      scheduledWeek = addDays(scheduledWeek, 7)
    }
  }
  return [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map(r => ({ ...r, items: r.items.sort((a, b) => a.grade - b.grade) }))
}

// Open the next term after the usual seventh lesson, or the penultimate
// content week when exclusions leave the term without a seventh lesson.
export function reportableWeeks(reg: Registration, service: ServiceKey, stemPlans: StemPlanItem[], digitalPlans: DigitalPlanItem[], announcements: Announcement[], closures: SchoolClosure[] = [], holidays: Holiday[] = []): WeekRow[] {
  const weeks = buildWeeks(reg, service, stemPlans, digitalPlans, closures, holidays)
  if (service !== 'stem') return weeks

  const unlocked = new Set<TermNo>([1])
  for (const term of [1, 2, 3] as const) {
    if (!unlocked.has(term)) break
    const contentWeeks = weeks.filter(w => w.items.some(item => item.term === term))
    const unlockWeek = contentWeeks.find(w => w.items.some(item => item.term === term && !item.isEvent && item.lessonWeekNo === 7))
      ?? contentWeeks[Math.max(0, contentWeeks.length - 2)]
    if (!unlockWeek || !announcements.some(a => a.key === annKey(reg.id, 'stem', unlockWeek.weekStart))) break
    unlocked.add((term + 1) as TermNo)
  }

  return weeks.map(week => {
    const items = week.items.filter(item => !item.term || unlocked.has(item.term))
    const label = week.label.split(' + ').filter(part => {
      const match = /^Học phần (\d+)/.exec(part)
      return !match || unlocked.has(Number(match[1]) as TermNo)
    }).join(' + ')
    return { ...week, label, items }
  }).filter(week => week.items.length > 0)
}


export interface StemChangeBoundary { weekNo: number; weekStart?: string; remainingWeeks: number }

export function stemChangeBoundary(
  reg: Registration,
  grade: number,
  term: TermNo,
  stemPlans: StemPlanItem[],
  digitalPlans: DigitalPlanItem[],
  progress: import('../types').LessonProgress[],
  announcements: Announcement[],
  closures: SchoolClosure[] = [],
  holidays: Holiday[] = [],
): StemChangeBoundary | null {
  const weeks = buildWeeks(reg, 'stem', stemPlans, digitalPlans, closures, holidays)
  const termLength = Math.min(8, weeksForTerm(term, reg.stem?.termWeeks))
  if (!weeks.some(week => week.items.some(item => item.term === term))) return { weekNo: 1, remainingWeeks: termLength }

  let lastProtectedWeek = 0
  for (const row of weeks) {
    const items = row.items.filter(item => item.grade === grade && item.term === term && item.lessonWeekNo != null)
    if (!items.length) continue
    const announced = announcements.some(item => item.key === annKey(reg.id, 'stem', row.weekStart))
    const hasProgress = items.some(item => item.planItemId && item.lessonId
      && progress.some(saved => saved.key === item.planItemId + ':' + item.lessonId && saved.status !== 'TODO'))
    if (announced || hasProgress) lastProtectedWeek = Math.max(lastProtectedWeek, ...items.map(item => item.lessonWeekNo ?? 0))
  }
  if (lastProtectedWeek >= termLength) return null
  const weekNo = lastProtectedWeek + 1
  return { weekNo, remainingWeeks: termLength - weekNo + 1 }
}

export function buildMessage(schoolName: string, reg: Registration, service: ServiceKey, row: WeekRow): string {
  const prog = reg[service]?.program
  const movedFrom = [...new Set(row.items.map(i => i.originalWeekStart).filter((d): d is string => !!d && d !== row.weekStart))]
  const lines = row.items.flatMap(i => {
    const lesson = service === 'stem' ? `Khối ${i.grade}: ${i.title} (${i.periodLabel ?? '1 tiết'})` : `Khối ${i.grade}: ${i.title}`
    const noteLines = (i.note ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      .map(line => line.replace(/^-\s*/, match => match ? '- ' : ''))
    return [lesson, ...(noteLines.length ? ['Lưu ý:', ...noteLines, ''] : [])]
  })
  const weekNo = row.items.find(item => item.termWeekNo)?.termWeekNo
    ?? Number(/Tuần\s+(\d+)/i.exec(row.label)?.[1] ?? 0)
  const weekHeader = `📋 Tuần ${weekNo || 1}, ${fmtDMY(row.weekStart)} - ${fmtDMY(row.weekEnd)} 📋`
  const eventItems = service === 'stem' ? row.items.filter(item => item.isEvent) : []
  if (eventItems.length) {
    const eventIds = [...new Set(eventItems.map(item => item.eventId).filter((id): id is string => !!id))]
    const isTeachersDayEvent = eventIds.some(id => {
      const template = stemEventTemplates.find(event => event.id === id)
      const assignment = stemEventAssignments.find(item => item.eventId === id)
      const label = `${id} ${template?.name ?? assignment?.eventName ?? ''}`
      return id === 'stem-event-20-11' || /20\s*[/.\-]\s*11|ngày nhà giáo việt nam/i.test(label)
    })
    const templates = eventIds.flatMap(id => {
      const template = stemEventTemplates.find(event => event.id === id)
      return template ? [template] : []
    })
    const eventIntros = [...new Set(eventIds.map(id => {
      const template = stemEventTemplates.find(event => event.id === id)
      return template?.announcementIntro?.trim()
        || `Nhân dịp ${template?.name ?? stemEventAssignments.find(assignment => assignment.eventId === id)?.eventName ?? 'Event'}, trong tuần này, Quý Thầy/Cô sẽ triển khai giảng dạy các bài học Event theo nội dung thông báo báo bài như sau:`
    }))]
    const eventGreetings = [...new Set(eventIds.map(id => {
      const template = stemEventTemplates.find(event => event.id === id)
      const greeting = template?.announcementGreeting?.trim()
      if (greeting) return greeting

      const assignment = stemEventAssignments.find(item => item.eventId === id)
      const eventLabel = `${id} ${template?.name ?? assignment?.eventName ?? ''}`
      if (id === 'stem-event-20-11' || /20\s*[/.\-]\s*11|ngày nhà giáo việt nam/i.test(eventLabel)) {
        return '💐 Nhân dịp Ngày Nhà giáo Việt Nam 20/11, kính chúc Quý Thầy/Cô luôn mạnh khỏe, hạnh phúc, tràn đầy nhiệt huyết và thành công trong sự nghiệp trồng người. Chúc Quý Thầy/Cô có một ngày lễ thật ý nghĩa, nhiều niềm vui và nhận được thật nhiều tình cảm yêu thương từ các thế hệ học sinh!'
      }
      return undefined
    }).filter((text): text is string => !!text))]
    const formatItems = (items: WeekItem[]) => items.flatMap(item => {
      const lesson = `Khối ${item.grade}: ${item.title} (${item.periodLabel ?? '1 tiết'})`
      const noteLines = (item.note ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
        .map(line => line.replace(/^-\s*/, match => match ? '- ' : ''))
      return [lesson, ...(noteLines.length ? ['* Lưu ý:', ...noteLines, ''] : [])]
    })
    const regularItems = row.items.filter(item => !item.isEvent)
    return [
      '🔔 BÁO BÀI MÔN STEM 🔔',
      `📋 Tuần ${weekNo || 1}: ${fmtDMY(row.weekStart)} - ${fmtDMY(row.weekEnd)} 📋`,
      '',
      'Kính chào Quý Thầy/Cô! @All',
      '',
      ...eventIntros.flatMap((intro, index) => [...(index ? [''] : []), ...intro.split(/\r?\n/)]),
      '',
      ...(movedFrom.length ? [`Lịch đã điều chỉnh từ tuần ${movedFrom.map(fmtDMY).join(', ')} do ${row.movedReason ?? 'trường nghỉ'}.`, ''] : []),
      ...(isTeachersDayEvent ? ['Các khối lớp'] : []),
      ...formatItems(eventItems),
      ...(regularItems.length ? ['', 'Các bài STEM thường trong tuần:', '', ...formatItems(regularItems)] : []),
      '',
      '⚙️ Nếu Quý Thầy/Cô có thắc mắc hoặc trong quá trình triển khai tiết dạy gặp khó khăn, vui lòng nhắn tin trực tiếp vào group trường để công ty kịp thời hỗ trợ ạ.',
      ...eventGreetings.flatMap(greeting => ['', greeting]),
      '',
      'Xin trân trọng cảm ơn Quý Thầy/Cô!',
    ].join('\n')
  }
  if (service === 'stem') return [
    '🔔 BÁO BÀI MÔN STEM 🔔',
    weekHeader,
    '',
    'Kính chào Quý Thầy/Cô! @All',
    '',
    'Quý Thầy/Cô triển khai giảng dạy tại trường với tiến độ như sau:',
    '',
    ...(movedFrom.length ? [`Lịch đã điều chỉnh từ tuần ${movedFrom.map(fmtDMY).join(', ')} do ${row.movedReason ?? 'trường nghỉ'}.`, ''] : []),
    ...lines,
    '',
    '⚙️ Nếu Quý Thầy/Cô có thắc mắc hoặc trong quá trình triển khai tiết dạy gặp khó khăn, Quý Thầy/Cô vui lòng nhắn tin trực tiếp vào group trường để công ty kịp thời hỗ trợ ạ.',
    '',
    'Xin cảm ơn Quý Thầy/Cô!',
  ].join('\n')
  return [
    'THÔNG BÁO BÀI HỌC CÔNG DÂN SỐ',
    `Trường: ${schoolName}`,
    prog ? `Chương trình: ${PROGRAM_LABEL[prog]}` : '',
    weekHeader,
    ...(movedFrom.length ? [`Lịch đã điều chỉnh từ tuần ${movedFrom.map(fmtDMY).join(', ')} do ${row.movedReason ?? 'trường nghỉ'}.`] : []),
    '', 'Các lớp học bài như sau:', ...lines,
  ].filter((l, i) => l !== '' || i > 3).join('\n')
}
