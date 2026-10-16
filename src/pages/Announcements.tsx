import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { announcementActions, schoolClosureActions } from '../stores/actions'
import { annKey, buildMessage, reportableWeeks, type WeekRow } from '../stores/schedule'
import { fmtDM, fmtDMY, mondayOf, todayISO, addDays, weekStartOf } from '../utils/dates'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import type { Announcement, Registration, ServiceKey } from '../types'

type ViewMode = 'THIS_WEEK' | 'NEXT_WEEK' | 'PENDING' | 'URGENT' | 'ANNOUNCED' | 'ALL'
type TaskRow = { reg: Registration; school: { id: string; name: string; code: string }; service: ServiceKey; week: WeekRow; announcement?: Announcement }

export default function Announcements() {
  const [searchParams] = useSearchParams()
  const { schools, registrations, stemPlans, digitalPlans, announcements, schoolClosures } = useAppStore()
  const [schoolQuery, setSchoolQuery] = useState('')
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceKey>('ALL')
  const [view, setView] = useState<ViewMode>(searchParams.get('view') === 'URGENT' ? 'URGENT' : 'NEXT_WEEK')
  const [selected, setSelected] = useState<TaskRow | null>(null)
  const [closureSchoolId, setClosureSchoolId] = useState<string | null>(null)
  const [closureDate, setClosureDate] = useState('')
  const [closureReason, setClosureReason] = useState('')
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const thisWeek = mondayOf(todayISO())
  const nextWeek = addDays(thisWeek, 7)
  const today = todayISO()

  const rows = useMemo(() => registrations.flatMap(reg => {
    const school = schools.find(s => s.id === reg.schoolId)
    if (!school) return []
    return (['stem', 'digital'] as const).flatMap(service => {
      if (!reg[service] || (serviceFilter !== 'ALL' && serviceFilter !== service)) return []
      return reportableWeeks(reg, service, stemPlans, digitalPlans, announcements, schoolClosures).filter(week => week.items.length > 0).map(week => ({
        reg, school, service, week,
        announcement: announcements.find(a => a.key === annKey(reg.id, service, week.weekStart)),
      }))
    })
  }).filter(row => {
    const q = schoolQuery.trim().toLocaleLowerCase('vi')
    if (q && !`${row.school.name} ${row.school.code}`.toLocaleLowerCase('vi').includes(q)) return false
    if (view === 'THIS_WEEK') return row.week.weekStart === thisWeek && !row.announcement
    if (view === 'NEXT_WEEK') return row.week.weekStart === nextWeek && !row.announcement && today <= addDays(row.week.weekStart, -4)
    if (view === 'URGENT') return !row.announcement && today > addDays(row.week.weekStart, -4)
    if (view === 'PENDING') return row.week.weekStart >= thisWeek && !row.announcement
    if (view === 'ANNOUNCED') return !!row.announcement
    return true
  }).sort((a, b) => a.school.name.localeCompare(b.school.name, 'vi') || a.week.weekStart.localeCompare(b.week.weekStart) || a.service.localeCompare(b.service)),
  [registrations, schools, stemPlans, digitalPlans, announcements, schoolClosures, schoolQuery, serviceFilter, view, thisWeek, nextWeek, today])

  const groups = schools.map(school => ({ school, rows: rows.filter(r => r.school.id === school.id) }))
    .filter(group => group.rows.length > 0)
    .sort((a, b) => a.school.name.localeCompare(b.school.name, 'vi'))

  const openTask = (row: TaskRow) => {
    setSelected(row)
    setMessage(row.announcement?.message ?? buildMessage(row.school.name, row.reg, row.service, row.week))
    setCopied(false)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(message) }
    catch { textRef.current?.select(); document.execCommand('copy') }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }
  const mark = () => {
    if (!selected) return
    announcementActions.mark(selected.reg.id, selected.service, selected.week.weekStart, message)
    setSelected(null)
  }
  const closeSchool = schools.find(s => s.id === closureSchoolId)
  const selectedClosureWeek = closureDate ? weekStartOf(closureDate) : ''

  const selectClass = 'border border-slate-300 rounded px-2 py-1.5 bg-white'
  return (
    <div>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div>
          <h2 className="text-2xl font-semibold">Lịch &amp; báo bài</h2>
          <p className="text-sm text-slate-600 mt-1">Danh sách được gom theo trường. Chọn tuần cần xem rồi mở thông báo ngay tại đây.</p>
        </div>
        <div className="flex items-center gap-3"><span className="text-sm text-slate-600">{rows.length} mục · {groups.length} trường</span>
          <button disabled={schools.length === 0} className="px-3 py-2 rounded border border-slate-300 text-sm disabled:opacity-40" onClick={() => { setClosureSchoolId(schools[0]?.id ?? null); setClosureDate(''); setClosureReason('') }}>Quản lý tuần nghỉ</button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap mb-5">
        <input className={`${selectClass} min-w-56`} placeholder="Tìm tên hoặc mã trường" aria-label="Tìm trường" value={schoolQuery} onChange={e => setSchoolQuery(e.target.value)} />
        <select aria-label="Chọn tuần và trạng thái" className={selectClass} value={view} onChange={e => setView(e.target.value as ViewMode)}>
          <option value="NEXT_WEEK">Tuần sau · cần báo trước thứ Năm</option>
          <option value="URGENT">Cảnh báo cần hoàn thành gấp</option>
          <option value="THIS_WEEK">Tuần này · chưa báo</option>
          <option value="PENDING">Tất cả tuần chưa báo</option>
          <option value="ANNOUNCED">Đã báo</option>
          <option value="ALL">Toàn bộ lịch</option>
        </select>
        <select aria-label="Lọc dịch vụ" className={selectClass} value={serviceFilter} onChange={e => setServiceFilter(e.target.value as 'ALL' | ServiceKey)}>
          <option value="ALL">Tất cả dịch vụ</option><option value="stem">STEM</option><option value="digital">Công dân số</option>
        </select>
      </div>

      {groups.length === 0 ? <div className="bg-white border border-slate-200 rounded p-5 text-sm text-slate-600">
        {view === 'URGENT' ? 'Chưa có mục quá hạn. Mục chưa báo sẽ chuyển vào đây từ thứ Sáu.' : view === 'NEXT_WEEK' ? 'Không có mục cần báo cho tuần tới theo bộ lọc hiện tại.' : 'Không tìm thấy lịch phù hợp. Kiểm tra bộ lọc, lịch bắt đầu và kế hoạch của các trường.'}
      </div> : <div className="space-y-3">
        {groups.map(({ school, rows: schoolRows }) => <section key={school.id} className="bg-white border border-slate-200 rounded overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
            <div><Link className="font-semibold text-brand hover:underline" to={`/schools/${school.id}`}>{school.name}</Link><span className="text-xs text-slate-500 ml-2">{school.code}</span></div>
            <div className="flex items-center gap-3"><span className="text-xs text-slate-500">{schoolRows.length} mục</span>
              <button className="text-sm text-brand hover:underline" onClick={() => { setClosureSchoolId(school.id); setClosureDate(''); setClosureReason('') }}>Quản lý tuần nghỉ</button></div>
          </div>
          <div className="divide-y divide-slate-100">
            {schoolRows.map(row => {
              const grades = [...new Set(row.week.items.map(item => item.grade))]
              const movedFrom = [...new Set(row.week.items.map(item => item.originalWeekStart).filter((d): d is string => !!d && d !== row.week.weekStart))]
              const urgent = !row.announcement && today > addDays(row.week.weekStart, -4)
              const program = row.service === 'stem' ? stemProgramLabels(row.reg.stem!) : PROGRAM_LABEL[row.reg.digital!.program]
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
                  <button className={`px-3 py-1.5 rounded text-sm ${row.announcement ? 'border border-slate-300 text-slate-700' : urgent ? 'bg-red-700 text-white' : 'bg-brand text-white'}`} onClick={() => openTask(row)}>{row.announcement ? 'Xem thông báo' : urgent ? 'Báo gấp' : 'Báo bài'}</button>
                </div>
              </div>
            })}
          </div>
        </section>)}
      </div>}

      {closeSchool && <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-20" role="dialog" aria-modal="true" aria-label={`Lịch nghỉ của ${closeSchool.name}`}>
        <div className="bg-white rounded p-5 w-full max-w-lg max-h-[90vh] overflow-y-auto">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div><h3 className="text-lg font-semibold">Tuần nghỉ · {closeSchool.name}</h3><p className="text-sm text-slate-600 mt-1">Đánh dấu tuần không học. Lịch của trường này sẽ tự dời bài và các tuần sau; trường khác không bị ảnh hưởng.</p></div>
            <button className="text-sm text-slate-600" onClick={() => setClosureSchoolId(null)}>Đóng</button>
          </div>
          <label className="block text-sm mt-3">Trường
            <select className="mt-1 border border-slate-300 rounded px-2 py-1.5 w-full bg-white" value={closeSchool.id} onChange={e => setClosureSchoolId(e.target.value)}>
              {schools.map(s => <option key={s.id} value={s.id}>{s.name} · {s.code}</option>)}
            </select>
          </label>
          <div className="rounded bg-amber-50 border border-amber-200 p-3 text-sm my-4">Chọn một ngày trong tuần nghỉ. Hệ thống áp dụng cho cả tuần từ thứ Hai đến thứ Sáu.</div>
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <label className="block text-sm">Ngày trong tuần nghỉ
              <input type="date" className="mt-1 border border-slate-300 rounded px-2 py-1.5 w-full bg-white" value={closureDate} onChange={e => setClosureDate(e.target.value)} />
            </label>
            <label className="block text-sm">Lý do
              <input className="mt-1 border border-slate-300 rounded px-2 py-1.5 w-full bg-white" placeholder="Ví dụ: Nghỉ lễ" value={closureReason} onChange={e => setClosureReason(e.target.value)} />
            </label>
          </div>
          {selectedClosureWeek && <p className="text-sm text-brand mt-2">Áp dụng tuần {fmtDM(selectedClosureWeek)} – {fmtDMY(addDays(selectedClosureWeek, 4))}. Bài học trong tuần này và các bài sau sẽ được xếp lại.</p>}
          <button disabled={!selectedClosureWeek} className="mt-3 px-4 py-2 rounded bg-brand text-white disabled:opacity-40" onClick={() => {
            if (!closeSchool || !selectedClosureWeek) return
            schoolClosureActions.add(closeSchool.id, selectedClosureWeek, closureReason || 'Trường nghỉ')
            setClosureDate(''); setClosureReason('')
          }}>Thêm tuần nghỉ</button>

          <h4 className="font-medium mt-5 mb-2">Các tuần nghỉ đã khai báo</h4>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {schoolClosures.filter(c => c.schoolId === closeSchool.id).sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map(c => <li key={c.id} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span><b>{fmtDM(c.weekStart)} – {fmtDMY(addDays(c.weekStart, 4))}</b><span className="text-slate-600"> · {c.reason}</span></span>
              <button className="text-red-600" onClick={() => schoolClosureActions.remove(c.id)}>Xóa</button>
            </li>)}
            {schoolClosures.every(c => c.schoolId !== closeSchool.id) && <li className="py-3 text-sm text-slate-500">Chưa khai báo tuần nghỉ nào.</li>}
          </ul>
        </div>
      </div>}

      {selected && <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-20" role="dialog" aria-modal="true" aria-label="Thông báo bài học">
        <div className="bg-white rounded p-5 w-full max-w-2xl">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div><h3 className="text-lg font-semibold">{selected.announcement ? 'Thông báo đã gửi' : 'Soạn thông báo bài học'}</h3>
              <p className="text-sm text-slate-600">{selected.school.name} · {selected.service === 'stem' ? 'STEM' : 'Công dân số'} · {selected.week.label}</p></div>
            <button className="text-sm text-slate-600" onClick={() => setSelected(null)}>Đóng</button>
          </div>
          {selected.announcement && <p className="text-xs text-brand mb-2">{selected.announcement.announcedAt ? `Đã đánh dấu báo lúc ${new Date(selected.announcement.announcedAt).toLocaleString('vi-VN')}` : 'Đã báo trước đó (chưa có thời điểm cụ thể).'}</p>}
          <textarea ref={textRef} className="w-full border border-slate-300 rounded p-2 text-sm h-64 read-only:bg-slate-50" value={message} readOnly={!!selected.announcement} onChange={e => setMessage(e.target.value)} aria-label="Nội dung thông báo" />
          {!selected.announcement && <p className="text-xs text-slate-500 mt-1">Bạn có thể chỉnh nội dung trước khi sao chép hoặc đánh dấu đã báo.</p>}
          <div className="flex justify-end items-center gap-2 mt-4 flex-wrap">
            {copied && <span role="status" className="text-sm text-brand">Đã sao chép</span>}
            {selected.announcement && <button className="text-sm text-red-600 mr-auto" onClick={() => { announcementActions.unmark(selected.announcement!.key); setSelected(null) }}>Bỏ đánh dấu đã báo</button>}
            <button className="px-4 py-2 rounded border border-slate-300" onClick={copy}>Sao chép</button>
            {!selected.announcement && <button className="px-4 py-2 rounded bg-brand text-white" onClick={mark}>Đã báo</button>}
            <button className="px-4 py-2 rounded border border-slate-300" onClick={() => setSelected(null)}>Đóng</button>
          </div>
        </div>
      </div>}
    </div>
  )
}
