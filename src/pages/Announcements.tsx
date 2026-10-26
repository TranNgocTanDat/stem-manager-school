import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { announcementActions, schoolClosureActions } from '../stores/actions'
import { annKey, buildMessage, reportableWeeks, type WeekRow } from '../stores/schedule'
import { fmtDM, fmtDMY, mondayOf, todayISO, addDays, weekStartOf } from '../utils/dates'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import type { Announcement, Registration, ServiceKey } from '../types'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { Card, CardContent } from '../components/ui/card'
import { AnnouncementEditor, copyAnnouncement } from '../components/AnnouncementEditor'
import { DriveImagesPanel } from '../components/DriveImagesPanel'
import { exportAnnouncementsToExcel } from '../utils/exportAnnouncementExcel'
import { toast } from '../components/ui/toast'
import { PageHeader } from '../components/ui/page-header'

type ViewMode = 'THIS_WEEK' | 'NEXT_WEEK' | 'PENDING' | 'URGENT' | 'ANNOUNCED' | 'ALL'
export type TaskRow = { reg: Registration; school: { id: string; name: string; code: string; regionId: string }; service: ServiceKey; week: WeekRow; announcement?: Announcement }

export default function Announcements() {
  const [searchParams] = useSearchParams()
  const { schools, registrations, regions, stemPlans, digitalPlans, announcements, schoolClosures, holidays } = useAppStore()
  const [schoolQuery, setSchoolQuery] = useState('')
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceKey>('ALL')
  const [regionFilter, setRegionFilter] = useState('ALL')
  const [view, setView] = useState<ViewMode>(searchParams.get('view') === 'URGENT' ? 'URGENT' : 'NEXT_WEEK')
  const [selected, setSelected] = useState<TaskRow | null>(null)
  const [closureSchoolId, setClosureSchoolId] = useState<string | null>(null)
  const [closureDate, setClosureDate] = useState('')
  const [closureReason, setClosureReason] = useState('')
  const [message, setMessage] = useState('')
  const [marking, setMarking] = useState(false)
  const [copied, setCopied] = useState(false)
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

  const groups = schools.map(school => ({ school, rows: rows.filter(r => r.school.id === school.id) }))
    .filter(group => group.rows.length > 0)
    .sort((a, b) => a.school.name.localeCompare(b.school.name, 'vi'))

  const openTask = (row: TaskRow) => {
    setSelected(row)
    setMessage(buildMessage(row.school.name, row.reg, row.service, row.week))
    setCopied(false)
  }
  const copy = async () => {
    await copyAnnouncement(message, textRef.current)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }
  const mark = async () => {
    if (!selected) return
    setMarking(true)
    try {
      if (await announcementActions.mark(selected.reg.id, selected.service, selected.week.weekStart, message)) setSelected(null)
    } finally { setMarking(false) }
  }
  const closeSchool = schools.find(s => s.id === closureSchoolId)
  const selectedClosureWeek = closureDate ? weekStartOf(closureDate) : ''

  return (
    <div>
      <PageHeader className="mb-4" title="Lịch & báo bài" description="Danh sách được gom theo trường. Chọn tuần cần xem rồi mở thông báo ngay tại đây." actions={<>
        <span className="text-sm text-muted-foreground">{rows.length} mục · {groups.length} trường</span>
          <Button variant="outline" disabled={schools.length === 0} onClick={() => { setClosureSchoolId(schools[0]?.id ?? null); setClosureDate(''); setClosureReason('') }}>Quản lý tuần nghỉ</Button>
      </>} />

      <Card className="mb-5"><CardContent className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-semibold text-slate-900">Tìm kiếm &amp; bộ lọc</h3><p className="mt-0.5 text-xs text-slate-500">Lọc lịch theo trường, khu vực, tuần và chương trình.</p></div>
          {(schoolQuery || regionFilter !== 'ALL' || serviceFilter !== 'ALL' || view !== 'NEXT_WEEK') && <Button variant="ghost" size="sm" className="text-red-700" onClick={() => { setSchoolQuery(''); setRegionFilter('ALL'); setServiceFilter('ALL'); setView('NEXT_WEEK') }}>Xóa bộ lọc</Button>}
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
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Tuần / trạng thái</span>
            <span className="relative block"><Select aria-label="Chọn tuần và trạng thái" className="pr-9" value={view} onChange={e => setView(e.target.value as ViewMode)}>
              <option value="NEXT_WEEK">Tuần sau · cần báo trước thứ Năm</option><option value="URGENT">Cảnh báo cần hoàn thành gấp</option>
              <option value="THIS_WEEK">Tuần này · chưa báo</option><option value="PENDING">Tất cả tuần chưa báo</option>
              <option value="ANNOUNCED">Đã báo</option><option value="ALL">Toàn bộ lịch</option>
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

      {groups.length === 0 ? <Card><CardContent className="p-5 text-sm text-slate-600">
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
          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white pt-3">
            {copied && <span role="status" className="text-sm text-brand">Đã sao chép</span>}
            {selected.announcement && <Button variant="ghost" className="mr-auto text-red-700" onClick={async () => { if (await announcementActions.unmark(selected.announcement!.key)) setSelected(null) }}>Bỏ đánh dấu đã báo</Button>}
            <Button variant="outline" onClick={copy}>Sao chép</Button>
            {!selected.announcement && <Button loading={marking} loadingText="Đang báo…" onClick={() => void mark()}>Đã báo</Button>}
            <Button variant="outline" onClick={() => setSelected(null)}>Đóng</Button>
          </div>
        </CardContent></Card>
      </div>}
    </div>
  )
}
