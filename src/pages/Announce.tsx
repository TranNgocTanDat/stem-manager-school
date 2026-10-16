import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { announcementActions, registrationActions } from '../stores/actions'
import { reportableWeeks, buildMessage, annKey, type WeekRow } from '../stores/schedule'
import ScheduleForm from '../components/ScheduleForm'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import { fmtDM, fmtDMY, mondayOf, todayISO } from '../utils/dates'
import type { Announcement, Schedule, ServiceKey } from '../types'

function AnnounceModal({ title, message, ann, onMark, onUnmark, onClose }:
  { title: string; message: string; ann?: Announcement; onMark: (text: string) => void; onUnmark: () => void; onClose: () => void }) {
  const [text, setText] = useState(ann?.message ?? message)
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose])
  const copy = async () => {
    try { await navigator.clipboard.writeText(text) } catch { ref.current?.select(); document.execCommand('copy') }
    setCopied(true); setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white rounded p-5 w-full max-w-xl">
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <h3 className="text-lg font-semibold">{title}</h3>
          {ann && <span className="rounded px-2 py-0.5 text-xs font-medium bg-brand-soft text-brand">{ann.announcedAt ? `Đã báo lúc ${new Date(ann.announcedAt).toLocaleString('vi-VN')}` : 'Đã báo'}</span>}
        </div>
        <textarea ref={ref} className="w-full border border-slate-300 rounded p-2 text-sm h-64 read-only:bg-slate-50" value={text} readOnly={!!ann} onChange={e => setText(e.target.value)} aria-label="Nội dung thông báo" />
        {!ann && <p className="text-xs text-slate-500 mt-1">Có thể chỉnh nội dung trước khi sao chép.</p>}
        <div className="flex justify-between items-center gap-2 mt-4 flex-wrap">
          <div>{ann && <button className="text-sm text-red-600" onClick={onUnmark}>Bỏ đánh dấu đã báo</button>}</div>
          <div className="flex gap-2 items-center">
            {copied && <span role="status" className="text-sm text-brand">Đã sao chép</span>}
            <button className="px-4 py-2 rounded border border-slate-300" onClick={copy}>Sao chép</button>
            {!ann && <button className="px-4 py-2 rounded bg-brand text-white" onClick={() => onMark(text)}>Đã báo</button>}
            <button className="px-4 py-2 rounded border border-slate-300" onClick={onClose}>Đóng</button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Announce() {
  const { id, registrationId } = useParams()
  const { schools, registrations, stemPlans, digitalPlans, announcements, schoolClosures } = useAppStore()
  const [tab, setTab] = useState<ServiceKey | null>(null)
  const [modal, setModal] = useState<WeekRow | null>(null)
  const [editSched, setEditSched] = useState<Schedule | null>(null)
  const school = schools.find(s => s.id === id)
  const reg = registrations.find(r => r.id === registrationId && r.schoolId === id)
  if (!school || !reg) return <p>Không tìm thấy đăng ký. <Link className="text-brand underline" to="/schools">Về danh sách trường</Link></p>

  const services = (['stem', 'digital'] as const).filter(s => reg[s])
  const service: ServiceKey = tab && services.includes(tab) ? tab : services[0]
  const rows = reportableWeeks(reg, service, stemPlans, digitalPlans, announcements, schoolClosures)
  const annOf = (weekStart: string) => announcements.find(a => a.key === annKey(reg.id, service, weekStart))
  const announced = rows.filter(r => annOf(r.weekStart)).length
  const currentWeek = mondayOf(todayISO())
  const svcName = service === 'stem' ? 'STEM' : 'Công dân số'

  return (
    <div>
      <Link className="text-sm text-brand hover:underline" to={`/schools/${school.id}`}>{school.name}</Link>
      <div className="flex items-center justify-between mt-2 mb-4 flex-wrap gap-2">
        <h2 className="text-2xl font-semibold">Lịch học &amp; báo bài · {reg.academicYear}</h2>
        <button className="px-3 py-2 rounded border border-slate-300"
          onClick={() => setEditSched({ termStarts: reg.stem?.termStarts ?? {}, startDate: reg.digital?.startDate ?? '' })}>Sửa lịch bắt đầu</button>
      </div>

      {services.length > 1 && (
        <div className="flex gap-1 mb-4" role="tablist">
          {services.map(s => (
            <button key={s} role="tab" aria-selected={s === service} onClick={() => setTab(s)}
              className={`px-3 py-1.5 rounded text-sm border ${s === service ? 'bg-brand text-white border-brand' : 'bg-white border-slate-300'}`}>
              {s === 'stem' ? 'STEM' : 'Công dân số'}
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-slate-600 mb-3">{svcName} · {service === 'stem' ? stemProgramLabels(reg.stem!) : PROGRAM_LABEL[reg.digital!.program]} · {announced}/{rows.length} tuần đã báo</p>

      {rows.length === 0 ? (
        <p className="bg-white border border-slate-200 rounded p-4 text-sm text-slate-600">
          Chưa có lịch {svcName}, hoặc các khối chưa được xếp {service === 'stem' ? 'khóa' : 'bài'}. Bấm "Sửa lịch bắt đầu" để chọn ngày
          {service === 'stem' && <>, rồi vào <Link className="text-brand underline" to={`/schools/${school.id}/stem/${reg.id}`}>Kế hoạch STEM</Link> để chọn khóa cho từng học phần</>}.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full bg-white border border-slate-200 text-sm text-left">
            <thead className="bg-slate-100"><tr><th className="p-2">Tuần</th><th className="p-2">Thời gian</th><th className="p-2">Các lớp</th><th className="p-2">Trạng thái</th><th className="p-2"></th></tr></thead>
            <tbody>
              {rows.map(r => {
                const ann = annOf(r.weekStart)
                const grades = [...new Set(r.items.map(i => i.grade))]
                return (
                  <tr key={r.weekStart} className={`border-t border-slate-200 ${r.weekStart === currentWeek ? 'bg-brand-soft/40' : ''}`}>
                    <td className="p-2">{r.label}{r.weekStart === currentWeek && <span className="ml-2 text-xs font-medium text-brand">Tuần này</span>}</td>
                    <td className="p-2 whitespace-nowrap">{fmtDM(r.weekStart)} - {fmtDMY(r.weekEnd)}
                      {[...new Set(r.items.map(i => i.originalWeekStart).filter((d): d is string => !!d && d !== r.weekStart))].map(d => <div key={d} className="text-xs text-amber-800">Dời từ tuần {fmtDM(d)}</div>)}
                    </td>
                    <td className="p-2">{grades.length ? 'Lớp ' + grades.join(', ') : <span className="text-slate-400">Chưa xếp</span>}</td>
                    <td className="p-2">{ann ? <span className="rounded px-2 py-0.5 text-xs font-medium bg-brand-soft text-brand">Đã báo</span> : <span className="text-slate-500">Chưa báo</span>}</td>
                    <td className="p-2 text-right">
                      {r.items.length > 0 && <button className="px-3 py-1 rounded bg-brand text-white" onClick={() => setModal(r)}>{ann ? 'Xem thông báo' : 'Báo bài'}</button>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <AnnounceModal key={service + modal.weekStart} title={`Báo bài ${svcName} · ${modal.label}`} message={buildMessage(school.name, reg, service, modal)} ann={annOf(modal.weekStart)}
          onMark={text => announcementActions.mark(reg.id, service, modal.weekStart, text)}
          onUnmark={() => announcementActions.unmark(annKey(reg.id, service, modal.weekStart))}
          onClose={() => setModal(null)} />
      )}
      {editSched && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" role="dialog" aria-modal="true">
          <div className="bg-white rounded p-5 w-full max-w-lg">
            <h3 className="text-lg font-semibold mb-3">Lịch bắt đầu</h3>
            <ScheduleForm stem={!!reg.stem} digital={!!reg.digital} value={editSched} onChange={setEditSched} />
            <div className="flex justify-end gap-2 mt-4">
              <button className="px-4 py-2 rounded border border-slate-300" onClick={() => setEditSched(null)}>Hủy</button>
              <button className="px-4 py-2 rounded bg-brand text-white" onClick={() => { registrationActions.setSchedule(reg.id, editSched); setEditSched(null) }}>Lưu lịch</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
