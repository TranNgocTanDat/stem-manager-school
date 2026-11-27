import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { announcementActions, schoolClosureActions } from '../stores/actions'
import { annKey, buildMessage, reportableWeeks, type WeekRow } from '../stores/schedule'
import { groupExactAnnouncementRows } from '../stores/announcementGroups'
import { fmtDM, fmtDMY, mondayOf, todayISO, addDays, weekStartOf } from '../utils/dates'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import type { Announcement, Registration, School, ServiceKey } from '../types'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { Card, CardContent } from '../components/ui/card'
import { AnnouncementEditor, copyAnnouncement } from '../components/AnnouncementEditor'
import { DriveImagesPanel } from '../components/DriveImagesPanel'
import { exportAnnouncementsToExcel } from '../utils/exportAnnouncementExcel'
import { toast } from '../components/ui/toast'
import { PageHeader } from '../components/ui/page-header'
import { Dialog } from '../components/ui/dialog'
import { AnnouncementsWeekOverview } from '../components/AnnouncementsWeekOverview'
import { confirmZaloGroupSelection, formatZaloHandoffMessage, makeZaloDraftPayload, sendDraftToLocalTool } from '../utils/zaloDraftTool'
import { AnnouncementBatchDialog } from '../components/AnnouncementBatchDialog'

type ViewMode = 'THIS_WEEK' | 'NEXT_WEEK' | 'PENDING' | 'URGENT' | 'ANNOUNCED' | 'ALL'
type DisplayMode = 'SCHOOL' | 'MATCHED' | 'OVERVIEW'
export type TaskRow = { reg: Registration; school: Pick<School, 'id' | 'name' | 'code' | 'regionId' | 'zaloGroupStem' | 'zaloGroupDigital'>; service: ServiceKey; week: WeekRow; announcement?: Announcement }
const taskRowKey = (row: TaskRow) => JSON.stringify([row.reg.id, row.service, row.week.weekStart])

export default function Announcements() {
  const [searchParams] = useSearchParams()
  const { schools, registrations, regions, stemPlans, digitalPlans, announcements, schoolClosures, holidays } = useAppStore()
  const [schoolQuery, setSchoolQuery] = useState('')
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceKey>('ALL')
  const [regionFilter, setRegionFilter] = useState('ALL')
  const [view, setView] = useState<ViewMode>(searchParams.get('view') === 'URGENT' ? 'URGENT' : 'NEXT_WEEK')
  const [displayMode, setDisplayMode] = useState<DisplayMode>('OVERVIEW')
  const [overviewWeekStart, setOverviewWeekStart] = useState('')
  const [selected, setSelected] = useState<TaskRow | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<TaskRow[] | null>(null)
  const [confirmGroup, setConfirmGroup] = useState<TaskRow[] | null>(null)
  const [groupMessageOverride, setGroupMessageOverride] = useState<string | null>(null)
  const [groupMarking, setGroupMarking] = useState(false)
  const [closureSchoolId, setClosureSchoolId] = useState<string | null>(null)
  const [closureDate, setClosureDate] = useState('')
  const [closureReason, setClosureReason] = useState('')
  const [message, setMessage] = useState('')
  const [marking, setMarking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [sendingToTool, setSendingToTool] = useState(false)
  const [toolError, setToolError] = useState('')
  const [toolStatus, setToolStatus] = useState('')
  const [toolDraftUrl, setToolDraftUrl] = useState('')
  const [pendingGroup, setPendingGroup] = useState<{ draftId: string; groupName: string } | null>(null)
  const [batchSelection, setBatchSelection] = useState<string[]>([])
  const [batchDialogOpen, setBatchDialogOpen] = useState(false)
  const textRef = useRef<HTMLDivElement>(null)
  const thisWeek = mondayOf(todayISO())
  const nextWeek = addDays(thisWeek, 7)
  const today = todayISO()

  const allRows = useMemo(() => registrations.flatMap(reg => {
    const school = schools.find(s => s.id === reg.schoolId)
    if (!school) return []
    return (['stem', 'digital'] as const).flatMap(service => {
      if (!reg[service]) return []
      return reportableWeeks(reg, service, stemPlans, digitalPlans, announcements, schoolClosures, holidays).filter(week => week.items.length > 0).map(week => ({
        reg, school, service, week,
        announcement: announcements.find(a => a.key === annKey(reg.id, service, week.weekStart)),
      }))
    })
  }).sort((a, b) => a.school.name.localeCompare(b.school.name, 'vi') || a.week.weekStart.localeCompare(b.week.weekStart) || a.service.localeCompare(b.service)),
  [registrations, schools, stemPlans, digitalPlans, announcements, schoolClosures, holidays])

  const matchesGeneralFilters = (row: TaskRow, query: string) => {
    if (serviceFilter !== 'ALL' && serviceFilter !== row.service) return false
    if (regionFilter !== 'ALL' && row.school.regionId !== regionFilter) return false
    return !query || `${row.school.name} ${row.school.code}`.toLocaleLowerCase('vi').includes(query)
  }
  const rows = useMemo(() => allRows.filter(row => {
    const q = schoolQuery.trim().toLocaleLowerCase('vi')
    if (!matchesGeneralFilters(row, q)) return false
    if (view === 'THIS_WEEK') return row.week.weekStart === thisWeek && !row.announcement
    if (view === 'NEXT_WEEK') return row.week.weekStart === nextWeek && !row.announcement && today <= addDays(row.week.weekStart, -4)
    if (view === 'URGENT') return !row.announcement && today > addDays(row.week.weekStart, -4)
    if (view === 'PENDING') return row.week.weekStart >= thisWeek && !row.announcement
    if (view === 'ANNOUNCED') return !!row.announcement
    return true
  }), [allRows, schoolQuery, serviceFilter, regionFilter, view, thisWeek, nextWeek, today])

  const groupCandidates = useMemo(() => {
    const query = schoolQuery.trim().toLocaleLowerCase('vi')
    return allRows.filter(row => matchesGeneralFilters(row, query))
  }, [allRows, schoolQuery, serviceFilter, regionFilter])

  const overviewWeekOptions = useMemo(() => [...new Set(groupCandidates.map(row => row.week.weekStart))].sort(), [groupCandidates])
  const defaultOverviewWeek = overviewWeekOptions.includes(nextWeek)
    ? nextWeek
    : overviewWeekOptions.find(date => date >= thisWeek) ?? overviewWeekOptions[0] ?? ''
  const selectedOverviewWeek = overviewWeekOptions.includes(overviewWeekStart) ? overviewWeekStart : defaultOverviewWeek
  const groups = schools.map(school => ({ school, rows: rows.filter(r => r.school.id === school.id) }))
    .filter(group => group.rows.length > 0)
    .sort((a, b) => a.school.name.localeCompare(b.school.name, 'vi'))
  const selectedBatchRows = useMemo(() => batchSelection.flatMap(key => {
    const row = allRows.find(item => taskRowKey(item) === key)
    return row && !row.announcement ? [row] : []
  }), [batchSelection, allRows])
  const visiblePendingRows = useMemo(() => rows.filter(row => !row.announcement), [rows])
  useEffect(() => {
    setBatchSelection(current => current.filter(key => allRows.some(row => taskRowKey(row) === key && !row.announcement)))
  }, [allRows])
  const exactGroups = useMemo(() => groupExactAnnouncementRows(groupCandidates, stemPlans, digitalPlans)
    .map(group => {
      const groupRows = group.rows.filter(row => {
        if (view === 'THIS_WEEK') return row.week.weekStart === thisWeek
        if (view === 'NEXT_WEEK') return row.week.weekStart === nextWeek && today <= addDays(row.week.weekStart, -4)
        if (view === 'URGENT') return today > addDays(row.week.weekStart, -4)
        if (view === 'PENDING') return row.week.weekStart >= thisWeek
        return true
      })
      const hasPending = groupRows.some(row => !row.announcement)
      const hasAnnounced = groupRows.some(row => !!row.announcement)
      const visible = view === 'ALL' ? groupRows.length > 0
        : view === 'ANNOUNCED' ? hasAnnounced
          : view === 'URGENT' ? hasPending && today > addDays(groupRows[0]?.week.weekStart ?? today, -4)
            : hasPending
      return { ...group, rows: groupRows, visible }
    })
    .filter(group => group.visible && group.rows.length > 1),
  [groupCandidates, stemPlans, digitalPlans, view, thisWeek, nextWeek, today])

  const openTask = (row: TaskRow) => {
    setSelectedGroup(null)
    setSelected(row)
    setMessage(buildMessage(row.school.name, row.reg, row.service, row.week))
    setCopied(false)
    setToolError('')
    setToolStatus('')
    setToolDraftUrl('')
    setPendingGroup(null)
  }
  const copy = async () => {
    await copyAnnouncement(message, textRef.current)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }
  const prepareZaloDraft = async () => {
    if (!selected) return
    setSendingToTool(true); setToolError(''); setToolStatus(''); setToolDraftUrl(''); setPendingGroup(null)
    try {
      const program = selected.service === 'stem' ? stemProgramLabels(selected.reg.stem!) : PROGRAM_LABEL[selected.reg.digital!.program]
      const handoff = await sendDraftToLocalTool(makeZaloDraftPayload(
        selected.school,
        selected.service, program, selected.reg.academicYear, selected.week, message,
      ))
      setToolDraftUrl(handoff.url)
      if (handoff.needsGroupSelection && handoff.draftId) {
        setPendingGroup({ draftId: handoff.draftId, groupName: handoff.groupName || '' })
        setToolStatus(formatZaloHandoffMessage(handoff))
      } else if (handoff.prepared) setToolStatus(`${formatZaloHandoffMessage(handoff)}\nKiểm tra đúng nhóm và nội dung rồi tự nhấn gửi.`)
      else setToolError(handoff.message)
    } catch (error) {
      setToolError(error instanceof Error ? error.message : 'Không kết nối được tool Zalo trên máy này.')
    } finally { setSendingToTool(false) }
  }
  const confirmSelectedGroup = async () => {
    if (!pendingGroup) return
    setSendingToTool(true); setToolError(''); setToolStatus('Đang dán vào cuộc trò chuyện đang mở…')
    try {
      const handoff = await confirmZaloGroupSelection(pendingGroup.draftId)
      if (handoff.prepared) {
        setPendingGroup(null)
        setToolStatus(`${formatZaloHandoffMessage(handoff)}\nKiểm tra bản nháp rồi tự nhấn gửi trong Zalo.`)
      } else {
        setPendingGroup(null)
        setToolStatus('')
        setToolError(handoff.executionKnown ? handoff.message : `${handoff.message} Hãy kiểm tra Zalo trước; nếu chưa có bản nháp thì tìm nhóm lại.`)
      }
    } catch (error) {
      setToolStatus('')
      setToolError(error instanceof Error ? error.message : 'Không xác nhận được nhóm Zalo.')
    } finally { setSendingToTool(false) }
  }
  const mark = async () => {
    if (!selected) return
    setMarking(true)
    try {
      if (await announcementActions.mark(selected.reg.id, selected.service, selected.week.weekStart, message)) setSelected(null)
    } finally { setMarking(false) }
  }
  const openGroupEditor = (group: TaskRow[]) => {
    const first = group[0]
    if (!first) return
    let text = buildMessage(first.school.name, first.reg, first.service, first.week)
    if (first.service === 'digital') text = text.replace(`Trường: ${first.school.name}`, 'Trường: [Tên trường]')
    setSelected(null)
    setSelectedGroup(group)
    setMessage(text)
    setCopied(false)
  }
  const markGroup = async () => {
    if (!confirmGroup?.length) return
    setGroupMarking(true)
    try {
      const ok = await announcementActions.markMany(confirmGroup.map(row => ({
        registrationId: row.reg.id,
        service: row.service,
        weekStart: row.week.weekStart,
        message: groupMessageOverride
          ? groupMessageOverride.replace(/\[Tên trường\]/g, row.school.name)
          : buildMessage(row.school.name, row.reg, row.service, row.week),
      })))
      if (ok) { setConfirmGroup(null); setSelectedGroup(null); setGroupMessageOverride(null) }
    } finally { setGroupMarking(false) }
  }
  const toggleBatchRow = (row: TaskRow, checked: boolean) => {
    const key = taskRowKey(row)
    if (!checked) {
      setBatchSelection(current => current.filter(item => item !== key))
      return
    }
    if (batchSelection.includes(key)) return
    if (batchSelection.length >= 100) {
      toast('Mỗi hàng đợi tối đa 100 lượt báo bài.', 'error')
      return
    }
    setBatchSelection(current => [...current, key])
  }
  const selectVisiblePendingRows = () => {
    const next = [...batchSelection]
    for (const row of visiblePendingRows) {
      if (next.length >= 100) break
      if (next.includes(taskRowKey(row))) continue
      next.push(taskRowKey(row))
    }
    setBatchSelection(next)
    const hasUnselectedVisible = visiblePendingRows.some(row => !next.includes(taskRowKey(row)))
    if (next.length === batchSelection.length) toast('Không còn lượt báo bài mới để chọn trong danh sách đang hiển thị.', 'info')
    else if (next.length >= 100 && hasUnselectedVisible) toast('Đã chọn tối đa 100 lượt báo bài cho một hàng đợi.', 'info')
  }
  const closeSchool = schools.find(s => s.id === closureSchoolId)
  const selectedClosureWeek = closureDate ? weekStartOf(closureDate) : ''

  return (
    <div>
      <PageHeader className="mb-4" title="Lịch & báo bài" description="Quản lý báo bài theo trường, nhóm trùng hoặc tổng quan tuần." actions={<>
        <span className="text-sm text-muted-foreground">{displayMode === 'OVERVIEW' ? groupCandidates.length + ' lịch · ' + overviewWeekOptions.length + ' tuần' : displayMode === 'MATCHED' ? exactGroups.length + ' nhóm · ' + exactGroups.reduce((sum, group) => sum + group.rows.length, 0) + ' trường trùng' : rows.length + ' mục · ' + groups.length + ' trường'}</span>
          <Button variant="outline" disabled={schools.length === 0} onClick={() => { setClosureSchoolId(schools[0]?.id ?? null); setClosureDate(''); setClosureReason('') }}>Quản lý tuần nghỉ</Button>
      </>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">{displayMode === 'OVERVIEW' ? 'Bảng tổng hợp khóa học và bài theo các tuần thực tế của từng trường, từng khối.' : displayMode === 'MATCHED' ? 'Nhóm trùng yêu cầu khớp toàn bộ cấu hình, bài học và tuần học thực tế.' : 'Xem và xử lý lịch báo bài riêng của từng trường.'}</p>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="tablist" aria-label="Cách xem lịch báo bài">
          <Button size="sm" variant={displayMode === 'OVERVIEW' ? 'default' : 'ghost'} role="tab" aria-selected={displayMode === 'OVERVIEW'} onClick={() => setDisplayMode('OVERVIEW')}>Tổng quan tuần</Button>
          <Button size="sm" variant={displayMode === 'SCHOOL' ? 'default' : 'ghost'} role="tab" aria-selected={displayMode === 'SCHOOL'} onClick={() => setDisplayMode('SCHOOL')}>Theo trường</Button>
          <Button size="sm" variant={displayMode === 'MATCHED' ? 'default' : 'ghost'} role="tab" aria-selected={displayMode === 'MATCHED'} onClick={() => setDisplayMode('MATCHED')}>Nhóm trường trùng</Button>
        </div>
      </div>

      <Card className="mb-5"><CardContent className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-semibold text-slate-900">Tìm kiếm &amp; bộ lọc</h3><p className="mt-0.5 text-xs text-slate-500">Lọc lịch theo trường, khu vực, tuần và chương trình.</p></div>
          {(schoolQuery || regionFilter !== 'ALL' || serviceFilter !== 'ALL' || view !== 'NEXT_WEEK' || (displayMode === 'OVERVIEW' && !!overviewWeekStart)) && <Button variant="ghost" size="sm" className="text-red-700" onClick={() => { setSchoolQuery(''); setRegionFilter('ALL'); setServiceFilter('ALL'); setView('NEXT_WEEK'); setOverviewWeekStart('') }}>Xóa bộ lọc</Button>}
        </div>
        <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(220px,1.4fr)_minmax(170px,1fr)_minmax(210px,1.25fr)_minmax(170px,1fr)]">
          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Tìm trường</span>
            <span className="relative block">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400">
                <circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" /><path d="m15.5 15.5 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <Input className="pl-10 pr-9" placeholder="Tên hoặc mã trường" aria-label="Tìm trường" value={schoolQuery} onChange={e => setSchoolQuery(e.target.value)} />
              {schoolQuery && <button type="button" aria-label="Xóa từ khóa" className="absolute right-3 top-1/2 -translate-y-1/2 text-lg leading-none text-slate-400 hover:text-slate-700" onClick={() => setSchoolQuery('')}>×</button>}
            </span>
          </label>
          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Khu vực</span>
            <span className="relative block"><Select aria-label="Lọc theo khu vực" className="pr-9" value={regionFilter} onChange={e => setRegionFilter(e.target.value)}>
              <option value="ALL">Tất cả khu vực</option>{regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
            </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
          </label>
          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">{displayMode === 'OVERVIEW' ? 'Tuần tham chiếu' : 'Tuần / trạng thái'}</span>
            <span className="relative block"><Select aria-label={displayMode === 'OVERVIEW' ? 'Tuần tham chiếu của bảng tổng quan' : 'Chọn tuần và trạng thái'} className="pr-9" value={displayMode === 'OVERVIEW' ? selectedOverviewWeek : view} disabled={displayMode === 'OVERVIEW' && overviewWeekOptions.length === 0} onChange={event => displayMode === 'OVERVIEW' ? setOverviewWeekStart(event.target.value) : setView(event.target.value as ViewMode)}>
              {displayMode === 'OVERVIEW'
                ? overviewWeekOptions.length ? overviewWeekOptions.map(date => <option key={date} value={date}>{fmtDM(date)} – {fmtDMY(addDays(date, 4))}</option>) : <option value="">Không có tuần phù hợp</option>
                : <><option value="NEXT_WEEK">Tuần sau · cần báo trước thứ Năm</option><option value="URGENT">Cảnh báo cần hoàn thành gấp</option>
                  <option value="THIS_WEEK">Tuần này · chưa báo</option><option value="PENDING">Tất cả tuần chưa báo</option>
                  <option value="ANNOUNCED">Đã báo</option><option value="ALL">Toàn bộ lịch</option></>}
            </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
          </label>
          <label className="block min-w-0">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Chương trình</span>
            <span className="relative block"><Select aria-label="Lọc dịch vụ" className="pr-9" value={serviceFilter} onChange={e => setServiceFilter(e.target.value as 'ALL' | ServiceKey)}>
              <option value="ALL">Tất cả chương trình</option><option value="stem">STEM</option><option value="digital">Công dân số</option>
            </Select><span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span></span>
          </label>
        </div>
      </CardContent></Card>

      {displayMode === 'SCHOOL' && <Card className="mb-4"><CardContent className="flex flex-wrap items-center justify-between gap-3 p-3 sm:px-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">Chọn nhiều lượt báo bài để dán</p>
          <p className="mt-0.5 text-xs text-slate-500">Mỗi lượt gắn với trường, chương trình và tuần; cùng một trường có thể chọn cả STEM lẫn Công dân số. Tool xử lý lần lượt và không gửi tin.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-slate-600">{selectedBatchRows.length} lượt đã chọn</span>
          <Button size="sm" variant="outline" onClick={selectVisiblePendingRows} disabled={!visiblePendingRows.length}>Chọn mục đang hiển thị</Button>
          <Button size="sm" variant="ghost" disabled={!batchSelection.length} onClick={() => setBatchSelection([])}>Bỏ chọn</Button>
          <Button size="sm" disabled={!selectedBatchRows.length} onClick={() => setBatchDialogOpen(true)}>Tạo hàng đợi</Button>
        </div>
      </CardContent></Card>}

      {displayMode === 'OVERVIEW' ? <AnnouncementsWeekOverview rows={groupCandidates} stemPlans={stemPlans} digitalPlans={digitalPlans} announcements={announcements} schoolClosures={schoolClosures} holidays={holidays} weekStart={selectedOverviewWeek} /> : displayMode === 'MATCHED' ? exactGroups.length === 0 ? <Card><CardContent className="p-5 text-sm text-slate-600">
        Không có từ hai trường trở lên trùng toàn bộ cấu hình và tuần học thực tế theo bộ lọc hiện tại. Các trường chỉ trùng một phần vẫn xem được trong chế độ “Theo trường”.
      </CardContent></Card> : <div className="space-y-3">
        {exactGroups.map(({ key, rows: matchedRows }) => {
          const first = matchedRows[0]
          const pendingRows = matchedRows.filter(row => !row.announcement)
          const announcedCount = matchedRows.length - pendingRows.length
          const program = first.service === 'stem' ? stemProgramLabels(first.reg.stem!) : PROGRAM_LABEL[first.reg.digital!.program]
          const lessonSummary = first.week.items.map(item => `Khối ${item.grade}${item.code ? ` · ${item.code}` : ''}: ${item.title}${item.periodLabel ? ` (${item.periodLabel})` : ''}`).join(' · ')
          const movedFrom = [...new Set(first.week.items.map(item => item.originalWeekStart).filter((date): date is string => !!date && date !== first.week.weekStart))]
          return <Card key={key} className="overflow-hidden">
            <CardContent className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${first.service === 'stem' ? 'bg-brand-soft text-brand' : 'bg-amber-100 text-amber-800'}`}>{first.service === 'stem' ? 'STEM' : 'Công dân số'} · {program}</span>
                    <span className="text-xs text-slate-500">Năm học {first.reg.academicYear}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{matchedRows.length} trường trùng</span>
                  </div>
                  <h3 className="font-semibold text-slate-900">{first.week.label} · {fmtDM(first.week.weekStart)} – {fmtDMY(first.week.weekEnd)}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-700">{lessonSummary}</p>
                  {movedFrom.length > 0 && <p className="mt-1 text-xs text-amber-800">Lịch nhóm được dời từ tuần {movedFrom.map(fmtDMY).join(', ')}.</p>}
                  <p className="mt-2 text-xs text-slate-500">Cấu hình, danh sách khối, kế hoạch học và nội dung tuần này trùng hoàn toàn.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">{pendingRows.length} chưa báo</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">{announcedCount} đã báo</span>
                  <Button size="sm" variant="outline" onClick={() => openGroupEditor(matchedRows)}>Nội dung &amp; hình ảnh</Button>
                  <Button size="sm" variant="outline" onClick={() => exportAnnouncementsToExcel(matchedRows)}>Xuất Excel</Button>
                  <Button size="sm" disabled={!pendingRows.length} onClick={() => { setGroupMessageOverride(null); setConfirmGroup(pendingRows) }}>Đánh dấu đã báo · {pendingRows.length}</Button>
                </div>
              </div>
              <details className="mt-4 border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-sm font-medium text-brand">Xem danh sách {matchedRows.length} trường</summary>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {matchedRows.map(row => <li key={row.reg.id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate"><Link className="font-medium text-slate-800 hover:text-brand hover:underline" to={`/schools/${row.school.id}`}>{row.school.name}</Link><span className="ml-1 text-xs text-slate-500">{row.school.code}</span></span>
                    <span className={`shrink-0 text-xs font-medium ${row.announcement ? 'text-emerald-700' : 'text-amber-800'}`}>{row.announcement ? 'Đã báo' : 'Chưa báo'}</span>
                  </li>)}
                </ul>
              </details>
            </CardContent>
          </Card>
        })}
      </div> : groups.length === 0 ? <Card><CardContent className="p-5 text-sm text-slate-600">
        {view === 'URGENT' ? 'Chưa có mục quá hạn. Mục chưa báo sẽ chuyển vào đây từ thứ Sáu.' : view === 'NEXT_WEEK' ? 'Không có mục cần báo cho tuần tới theo bộ lọc hiện tại.' : 'Không tìm thấy lịch phù hợp. Kiểm tra bộ lọc, lịch bắt đầu và kế hoạch của các trường.'}
      </CardContent></Card> : <div className="space-y-3">
        {groups.map(({ school, rows: schoolRows }) => <Card key={school.id} className="overflow-hidden">
          <CardContent className="p-0">
          <div className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
            <div><Link className="font-semibold text-brand hover:underline" to={`/schools/${school.id}`}>{school.name}</Link><span className="text-xs text-slate-500 ml-2">{school.code}</span></div>
            <div className="flex items-center gap-3"><span className="text-xs text-slate-500">{schoolRows.length} mục</span>
              <Button size="sm" variant="ghost" className="text-red-700" onClick={() => { setClosureSchoolId(school.id); setClosureDate(''); setClosureReason('') }}>Quản lý tuần nghỉ</Button></div>
          </div>
          <div className="divide-y divide-slate-100">
            {schoolRows.map(row => {
              const grades = [...new Set(row.week.items.map(item => item.grade))]
              const movedFrom = [...new Set(row.week.items.map(item => item.originalWeekStart).filter((d): d is string => !!d && d !== row.week.weekStart))]
              const urgent = !row.announcement && today > addDays(row.week.weekStart, -4)
              const program = row.service === 'stem' ? stemProgramLabels(row.reg.stem!) : PROGRAM_LABEL[row.reg.digital!.program]
              const copyThisWeek = async () => {
                try {
                  await copyAnnouncement(row.announcement?.message ?? buildMessage(row.school.name, row.reg, row.service, row.week))
                  toast(`Đã sao chép thông báo tuần ${fmtDM(row.week.weekStart)} – ${fmtDMY(row.week.weekEnd)}.`)
                } catch {
                  toast('Không thể sao chép thông báo. Hãy mở nội dung thông báo và thử lại.', 'error')
                }
              }
              return <div key={`${row.reg.id}:${row.service}:${row.week.weekStart}`} className="px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-64 flex-1">
                  <div className="flex items-center gap-2 flex-wrap text-sm">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${row.service === 'stem' ? 'bg-brand-soft text-brand' : 'bg-amber-100 text-amber-800'}`}>{row.service === 'stem' ? 'STEM' : 'Công dân số'} · {program}</span>
                    <span className="text-slate-500">Năm học {row.reg.academicYear}</span>
                    <span className="font-medium">{row.week.label}</span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1">{fmtDM(row.week.weekStart)} – {fmtDMY(row.week.weekEnd)} · Lớp {grades.join(', ')}</p>
                  {movedFrom.length > 0 && <p className="text-xs text-amber-800 mt-1">Được dời từ tuần {movedFrom.map(fmtDMY).join(', ')} do trường nghỉ.</p>}
                </div>
                <div className="flex items-center gap-3">
                  {!row.announcement && <label className="flex items-center gap-1.5 text-xs text-slate-600" title="Chọn lượt báo bài của chương trình này">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-red-700"
                      aria-label={'Chọn ' + (row.service === 'stem' ? 'STEM' : 'Công dân số') + ' cho ' + row.school.name + ', ' + row.week.label}
                      checked={batchSelection.includes(taskRowKey(row))}
                      onChange={event => toggleBatchRow(row, event.target.checked)}
                    />
                    Chọn
                  </label>}
                  {row.announcement && <span className="text-xs font-medium text-brand">Đã báo</span>}
                  {urgent && <span className="text-xs font-semibold text-red-700">Gấp · hạn {fmtDMY(addDays(row.week.weekStart, -4))}</span>}
                  <Button size="sm" variant="outline" onClick={copyThisWeek}>Sao chép</Button>
                  <Button size="sm" variant="outline" onClick={() => exportAnnouncementsToExcel([row])}>Xuất Excel</Button>
                  <Button size="sm" variant={row.announcement ? 'outline' : 'default'} onClick={() => openTask(row)}>{row.announcement ? 'Xem thông báo' : urgent ? 'Báo gấp' : 'Báo bài'}</Button>
                </div>
              </div>
            })}
          </div>
          </CardContent>
        </Card>)}
      </div>}

      {closeSchool && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`Lịch nghỉ của ${closeSchool.name}`}>
        <Card className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-xl"><CardContent className="p-5">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div><h3 className="text-lg font-semibold">Tuần nghỉ · {closeSchool.name}</h3><p className="text-sm text-slate-600 mt-1">Đánh dấu tuần không học. Lịch của trường này sẽ tự dời bài và các tuần sau; trường khác không bị ảnh hưởng.</p></div>
            <Button size="sm" variant="ghost" onClick={() => setClosureSchoolId(null)}>Đóng</Button>
          </div>
          <label className="block text-sm mt-3">Trường
            <Select className="mt-1" value={closeSchool.id} onChange={e => setClosureSchoolId(e.target.value)}>
              {schools.map(s => <option key={s.id} value={s.id}>{s.name} · {s.code}</option>)}
            </Select>
          </label>
          <div className="rounded bg-amber-50 border border-amber-200 p-3 text-sm my-4">Chọn một ngày trong tuần nghỉ. Hệ thống áp dụng cho cả tuần từ thứ Hai đến thứ Sáu.</div>
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <label className="block text-sm">Ngày trong tuần nghỉ
              <Input type="date" className="mt-1" value={closureDate} onChange={e => setClosureDate(e.target.value)} />
            </label>
            <label className="block text-sm">Lý do
              <Input className="mt-1" placeholder="Ví dụ: Nghỉ lễ" value={closureReason} onChange={e => setClosureReason(e.target.value)} />
            </label>
          </div>
          {selectedClosureWeek && <p className="text-sm text-brand mt-2">Áp dụng tuần {fmtDM(selectedClosureWeek)} – {fmtDMY(addDays(selectedClosureWeek, 4))}. Bài học trong tuần này và các bài sau sẽ được xếp lại.</p>}
          <Button disabled={!selectedClosureWeek} className="mt-3" onClick={() => {
            if (!closeSchool || !selectedClosureWeek) return
            schoolClosureActions.add(closeSchool.id, selectedClosureWeek, closureReason || 'Trường nghỉ')
            setClosureDate(''); setClosureReason('')
          }}>Thêm tuần nghỉ</Button>

          <h4 className="font-medium mt-5 mb-2">Các tuần nghỉ đã khai báo</h4>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {schoolClosures.filter(c => c.schoolId === closeSchool.id).sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map(c => <li key={c.id} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span><b>{fmtDM(c.weekStart)} – {fmtDMY(addDays(c.weekStart, 4))}</b><span className="text-slate-600"> · {c.reason}</span></span>
              <Button size="sm" variant="ghost" className="text-red-700" onClick={() => schoolClosureActions.remove(c.id)}>Xóa</Button>
            </li>)}
            {schoolClosures.every(c => c.schoolId !== closeSchool.id) && <li className="py-3 text-sm text-slate-500">Chưa khai báo tuần nghỉ nào.</li>}
          </ul>
        </CardContent></Card>
      </div>}

      {selectedGroup && <div className="modal-scrollbar-hidden fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Nội dung báo bài của nhóm trường">
        <Card className="modal-scrollbar-hidden my-auto flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden shadow-xl"><CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-5">
          <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">Soạn thông báo cho nhóm trường</h3>
              <p className="text-sm text-slate-600">{selectedGroup.length} trường · {selectedGroup[0].service === 'stem' ? 'STEM' : 'Công dân số'} · {selectedGroup[0].week.label} · {fmtDM(selectedGroup[0].week.weekStart)} – {fmtDMY(selectedGroup[0].week.weekEnd)}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSelectedGroup(null)}>Đóng</Button>
          </div>
          <div className="modal-scrollbar-hidden grid min-h-0 flex-1 grid-cols-1 items-start gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.8fr)]">
            <section className="min-w-0">
              <h4 className="mb-2 text-sm font-semibold text-slate-800">Nội dung thông báo</h4>
              <AnnouncementEditor ref={textRef} value={message} readOnly={false} onChange={setMessage} ariaLabel="Nội dung thông báo cho nhóm trường" />
              {selectedGroup[0].service === 'digital' && <p className="mt-1 text-xs text-slate-500">Mẫu dùng chung có [Tên trường]. Khi đánh dấu đã báo, hệ thống thay bằng tên riêng của từng trường.</p>}
              <p className="mt-1 text-xs text-slate-500">Bạn có thể sửa nội dung rồi sao chép. Ảnh minh họa được copy riêng từ khung bên phải.</p>
            </section>
            <div className="modal-scrollbar-hidden min-h-0 max-h-[min(55vh,460px)] overflow-y-auto rounded-xl"><DriveImagesPanel items={selectedGroup[0].week.items} /></div>
          </div>
          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white pt-3">
            {copied && <span role="status" className="mr-auto text-sm text-brand">Đã sao chép nội dung</span>}
            <Button variant="outline" onClick={copy}>Sao chép nội dung</Button>
            <Button variant="outline" onClick={() => setSelectedGroup(null)}>Đóng</Button>
            {selectedGroup.some(row => !row.announcement) && <Button onClick={() => {
              const pendingRows = selectedGroup.filter(row => !row.announcement)
              setGroupMessageOverride(message)
              setConfirmGroup(pendingRows)
            }}>Đánh dấu đã báo · {selectedGroup.filter(row => !row.announcement).length}</Button>}
          </div>
        </CardContent></Card>
      </div>}

      {selected && <div className="modal-scrollbar-hidden fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Thông báo bài học">
        <Card className="modal-scrollbar-hidden my-auto flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden shadow-xl"><CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-5">
          <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
            <div><h3 className="text-lg font-semibold">{selected.announcement ? 'Thông báo đã gửi' : 'Soạn thông báo bài học'}</h3>
              <p className="text-sm text-slate-600">{selected.school.name} · {selected.service === 'stem' ? 'STEM' : 'Công dân số'} · {selected.week.label}</p></div>
            <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>Đóng</Button>
          </div>
          {selected.announcement && <p className="mb-2 shrink-0 text-xs text-brand">{selected.announcement.announcedAt ? `Đã đánh dấu báo lúc ${new Date(selected.announcement.announcedAt).toLocaleString('vi-VN')}` : 'Đã báo trước đó (chưa có thời điểm cụ thể).'}</p>}
          <div className="modal-scrollbar-hidden grid min-h-0 flex-1 grid-cols-1 items-start gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.8fr)]">
            <section className="min-w-0">
              <h4 className="mb-2 text-sm font-semibold text-slate-800">Nội dung thông báo</h4>
              <AnnouncementEditor ref={textRef} value={message} readOnly={!!selected.announcement} onChange={setMessage} ariaLabel="Nội dung thông báo" />
              {!selected.announcement && <p className="mt-1 text-xs text-slate-500">Bạn có thể chỉnh nội dung trước khi sao chép hoặc đánh dấu đã báo.</p>}
            </section>
            <div className="modal-scrollbar-hidden min-h-0 max-h-[min(55vh,460px)] overflow-y-auto rounded-xl"><DriveImagesPanel items={selected.week.items} /></div>
          </div>
          {toolError && <p role="alert" className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{toolError}{!toolDraftUrl && ' Hãy kiểm tra tool Zalo đang chạy và Zalo Desktop đã mở, đăng nhập.'}</p>}
          {toolStatus && <p role="status" className={'mt-3 whitespace-pre-line rounded-md border px-3 py-2 text-sm ' + (pendingGroup ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}>{toolStatus}</p>}
          {toolDraftUrl && !toolStatus && <p className="mt-2 text-xs text-slate-600">Mở bản nháp đã tạo trong tool Zalo: <a className="font-medium text-brand underline" href={toolDraftUrl} target="_blank" rel="noreferrer">mở bản nháp</a>.</p>}
          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white pt-3">
            {copied && <span role="status" className="text-sm text-brand">Đã sao chép</span>}
            {selected.announcement && <Button variant="ghost" className="mr-auto text-red-700" onClick={async () => { if (await announcementActions.unmark(selected.announcement!.key)) setSelected(null) }}>Bỏ đánh dấu đã báo</Button>}
            {!selected.announcement && pendingGroup && <Button loading={sendingToTool} loadingText="Đang dán…" disabled={sendingToTool} onClick={() => void confirmSelectedGroup()}>Đã chọn đúng nhóm · dán nội dung</Button>}
            {!selected.announcement && !pendingGroup && <Button variant="outline" loading={sendingToTool} loadingText="Đang tìm nhóm và dán…" disabled={sendingToTool} onClick={() => void prepareZaloDraft()}>Tự tìm nhóm và dán vào Zalo</Button>}
            <Button variant="outline" onClick={copy}>Sao chép</Button>
            {!selected.announcement && <Button loading={marking} loadingText="Đang báo…" onClick={() => void mark()}>Đã báo</Button>}
            <Button variant="outline" onClick={() => setSelected(null)}>Đóng</Button>
          </div>
        </CardContent></Card>
      </div>}

      <Dialog open={!!confirmGroup} title={`Đánh dấu đã báo cho ${confirmGroup?.length ?? 0} trường?`}
        description="Các trường trong nhóm có cùng cấu hình đầy đủ và cùng tuần học thực tế."
        onOpenChange={open => { if (open || !groupMarking) setConfirmGroup(open ? confirmGroup : null) }}>
        <p className="text-sm leading-6 text-slate-600">Thao tác này lưu nội dung thông báo riêng cho từng trường và chuyển các bài trong tuần sang hoàn thành. Hệ thống không tự gửi tin nhắn ra nhóm chat.</p>
        {confirmGroup && <ul className="modal-scrollbar-hidden my-4 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-3 text-sm">
          {confirmGroup.map(row => <li key={row.reg.id} className="flex justify-between gap-3"><span>{row.school.name}</span><span className="text-slate-500">{row.school.code}</span></li>)}
        </ul>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={groupMarking} onClick={() => setConfirmGroup(null)}>Hủy</Button>
          <Button loading={groupMarking} loadingText="Đang cập nhật…" disabled={!confirmGroup?.length} onClick={() => void markGroup()}>Xác nhận đã báo</Button>
        </div>
      </Dialog>
      <AnnouncementBatchDialog open={batchDialogOpen} rows={selectedBatchRows} onOpenChange={setBatchDialogOpen} />
    </div>
  )
}
