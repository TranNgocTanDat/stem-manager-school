import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { announcementActions, registrationActions } from '../stores/actions'
import { reportableWeeks, buildMessage, annKey, type WeekRow } from '../stores/schedule'
import ScheduleForm from '../components/ScheduleForm'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import { fmtDM, fmtDMY, mondayOf, todayISO } from '../utils/dates'
import type { Announcement, Schedule, ServiceKey } from '../types'
import { BackLink } from '../components/ui/back-link'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { DriveImagesPanel } from '../components/DriveImagesPanel'
import { AnnouncementEditor, copyAnnouncement } from '../components/AnnouncementEditor'
import { PageHeader } from '../components/ui/page-header'
import { ModalCloseButton } from '../components/ui/modal-close-button'
import { exportAnnouncementsToExcel } from '../utils/exportAnnouncementExcel'
import type { TaskRow } from './Announcements'
import { confirmZaloGroupSelection, makeZaloDraftPayload, sendDraftToLocalTool } from '../utils/zaloDraftTool'

function AnnounceModal({ title, message, items, ann, school, service, program, academicYear, week, onMark, onUnmark, onClose }:
  { title: string; message: string; items: WeekRow['items']; ann?: Announcement; school: { id: string; name: string; code: string; zaloGroupStem?: string; zaloGroupDigital?: string }; service: ServiceKey; program: string; academicYear: string; week: WeekRow; onMark: (text: string) => Promise<boolean>; onUnmark: () => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(message)
  const [copied, setCopied] = useState(false)
  const [submitting, setSubmitting] = useState<'mark' | 'unmark' | null>(null)
  const [sendingToTool, setSendingToTool] = useState(false)
  const [toolError, setToolError] = useState('')
  const [toolStatus, setToolStatus] = useState('')
  const [toolDraftUrl, setToolDraftUrl] = useState('')
  const [pendingGroup, setPendingGroup] = useState<{ draftId: string; groupName: string } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose])
  const copy = async () => {
    await copyAnnouncement(text, ref.current)
    setCopied(true); setTimeout(() => setCopied(false), 2000)
  }
  const prepareZaloDraft = async () => {
    setSendingToTool(true); setToolError(''); setToolStatus(''); setToolDraftUrl(''); setPendingGroup(null)
    try {
      const handoff = await sendDraftToLocalTool(makeZaloDraftPayload(school, service, program, academicYear, { ...week, items }, text))
      setToolDraftUrl(handoff.url)
      if (handoff.needsGroupSelection && handoff.draftId) {
        setPendingGroup({ draftId: handoff.draftId, groupName: handoff.groupName || '' })
        setToolStatus(`Zalo đang tìm “${handoff.groupName || 'nhóm đã cấu hình'}”. Hãy chọn đúng tên trường trong Zalo, kiểm tra tiêu đề cuộc trò chuyện rồi xác nhận để dán.`)
      } else if (handoff.prepared) setToolStatus(`${handoff.message} Kiểm tra đúng nhóm và nội dung rồi tự nhấn gửi.`)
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
        setToolStatus(`${handoff.message} Kiểm tra bản nháp rồi tự nhấn gửi trong Zalo.`)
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
    setSubmitting('mark')
    try { await onMark(text) } finally { setSubmitting(null) }
  }
  const unmark = async () => {
    setSubmitting('unmark')
    try { await onUnmark() } finally { setSubmitting(null) }
  }
  return (
    <div className="modal-scrollbar-hidden fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <Card className="modal-scrollbar-hidden my-auto flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden shadow-xl"><CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-5">
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold">{title}</h3>
          <ModalCloseButton onClick={onClose} />
          {ann && <span className="rounded px-2 py-0.5 text-xs font-medium bg-brand-soft text-brand">{ann.announcedAt ? `Đã báo lúc ${new Date(ann.announcedAt).toLocaleString('vi-VN')}` : 'Đã báo'}</span>}
        </div>
        <div className="modal-scrollbar-hidden grid min-h-0 flex-1 grid-cols-1 items-start gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.8fr)]">
          <section className="min-w-0">
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Nội dung thông báo</h4>
            <AnnouncementEditor ref={ref} value={text} readOnly={!!ann} onChange={setText} ariaLabel="Nội dung thông báo" />
            {!ann && <p className="mt-1 text-xs text-slate-500">Có thể chỉnh nội dung trước khi sao chép.</p>}
          </section>
          <div className="modal-scrollbar-hidden min-h-0 max-h-[min(55vh,460px)] overflow-y-auto rounded-xl"><DriveImagesPanel items={items} /></div>
        </div>
        {toolError && <p role="alert" className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{toolError}{!toolDraftUrl && ' Hãy kiểm tra tool Zalo đang chạy và Zalo PC đã mở, đăng nhập.'}</p>}
        {toolStatus && <p role="status" className={'mt-3 rounded-md border px-3 py-2 text-sm ' + (pendingGroup ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}>{toolStatus}</p>}
        {toolDraftUrl && !toolStatus && <p className="mt-2 text-xs text-slate-600">Mở tool để ghép tên nhóm cho trường này: <a className="font-medium text-brand underline" href={toolDraftUrl} target="_blank" rel="noreferrer">cấu hình nhóm Zalo</a>.</p>}
        <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white pt-3">
          <div>{ann && <Button variant="ghost" className="text-red-700" loading={submitting === 'unmark'} loadingText="Đang bỏ báo…" disabled={submitting !== null} onClick={() => void unmark()}>Bỏ đánh dấu đã báo</Button>}</div>
          <div className="flex gap-2 items-center">
            {copied && <span role="status" className="text-sm text-brand">Đã sao chép</span>}
            {!ann && pendingGroup && <Button loading={sendingToTool} loadingText="Đang dán…" disabled={sendingToTool || submitting !== null} onClick={() => void confirmSelectedGroup()}>Đã chọn đúng nhóm · dán nội dung</Button>}
            {!ann && !pendingGroup && <Button variant="outline" loading={sendingToTool} loadingText="Đang chuẩn bị Zalo…" disabled={sendingToTool || submitting !== null} onClick={() => void prepareZaloDraft()}>Mở Zalo để chọn nhóm</Button>}
            <Button variant="outline" onClick={copy}>Sao chép</Button>
            {!ann && <Button loading={submitting === 'mark'} loadingText="Đang báo…" disabled={submitting !== null} onClick={() => void mark()}>Đã báo</Button>}
            <Button variant="outline" onClick={onClose}>Đóng</Button>
          </div>
        </div>
      </CardContent></Card>
    </div>
  )
}

export default function Announce() {
  const { id, registrationId } = useParams()
  const { schools, registrations, stemPlans, digitalPlans, announcements, schoolClosures, holidays } = useAppStore()
  const [tab, setTab] = useState<ServiceKey | null>(null)
  const [modal, setModal] = useState<WeekRow | null>(null)
  const [editSched, setEditSched] = useState<Schedule | null>(null)
  const school = schools.find(s => s.id === id)
  const reg = registrations.find(r => r.id === registrationId && r.schoolId === id)
  if (!school || !reg) return <p>Không tìm thấy đăng ký. <Link className="text-brand underline" to="/schools">Về danh sách trường</Link></p>

  const services = (['stem', 'digital'] as const).filter(s => reg[s])
  const service: ServiceKey = tab && services.includes(tab) ? tab : services[0]
  const rows = reportableWeeks(reg, service, stemPlans, digitalPlans, announcements, schoolClosures, holidays)
  const annOf = (weekStart: string) => announcements.find(a => a.key === annKey(reg.id, service, weekStart))
  const announced = rows.filter(r => annOf(r.weekStart)).length
  const currentWeek = mondayOf(todayISO())
  const svcName = service === 'stem' ? 'STEM' : 'Công dân số'

  return (
    <div>
      <BackLink to={`/schools/${school.id}`} label={`Trở về ${school.name}`} />
      <PageHeader className="mb-4 mt-2" title={`Lịch học & báo bài · ${reg.academicYear}`} actions={<Button variant="outline"
        onClick={() => setEditSched({ termStarts: reg.stem?.termStarts ?? {}, startDate: reg.digital?.startDate ?? '', stemStudyDay: reg.stem?.studyDay ?? 'MONDAY', digitalStudyDay: reg.digital?.studyDay ?? 'MONDAY' })}>Sửa lịch bắt đầu</Button>} />

      {services.length > 1 && (
        <div className="flex gap-1 mb-4" role="tablist">
          {services.map(s => (
            <Button key={s} size="sm" variant={s === service ? 'default' : 'outline'} role="tab" aria-selected={s === service} onClick={() => setTab(s)}>
              {s === 'stem' ? 'STEM' : 'Công dân số'}
            </Button>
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
                      {[...new Set(r.items.map(i => i.originalWeekStart).filter((d): d is string => !!d && d !== r.weekStart))].map(d => <div key={d} className="text-xs text-amber-800">Dời từ tuần {fmtDM(d)}{r.movedReason ? ` · ${r.movedReason}` : ''}</div>)}
                    </td>
                    <td className="p-2">{grades.length ? 'Lớp ' + grades.join(', ') : <span className="text-slate-400">Chưa xếp</span>}</td>
                    <td className="p-2">{ann ? <span className="rounded px-2 py-0.5 text-xs font-medium bg-brand-soft text-brand">Đã báo</span> : <span className="text-slate-500">Chưa báo</span>}</td>
                    <td className="p-2 text-right">
                      {r.items.length > 0 && <div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => exportAnnouncementsToExcel([{ reg, school: { id: school.id, name: school.name, code: school.code, regionId: school.regionId }, service, week: r, announcement: ann } satisfies TaskRow])}>Xuất Excel</Button><Button size="sm" onClick={() => setModal(r)}>{ann ? 'Xem thông báo' : 'Báo bài'}</Button></div>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <AnnounceModal key={service + modal.weekStart} title={`Báo bài ${svcName} · ${modal.label}`} message={buildMessage(school.name, reg, service, modal)} items={modal.items} ann={annOf(modal.weekStart)} school={school} service={service} program={service === 'stem' ? stemProgramLabels(reg.stem!) : PROGRAM_LABEL[reg.digital!.program]} academicYear={reg.academicYear} week={modal}
          onMark={text => announcementActions.mark(reg.id, service, modal.weekStart, text)}
          onUnmark={async () => { if (await announcementActions.unmark(annKey(reg.id, service, modal.weekStart))) setModal(null) }}
          onClose={() => setModal(null)} />
      )}
      {editSched && (
        <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
          <Card className="modal-scrollbar-hidden my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-xl"><CardContent className="p-5">
            <div className="mb-3 flex items-start justify-between gap-3"><h3 className="text-lg font-semibold">Lịch bắt đầu</h3><ModalCloseButton onClick={() => setEditSched(null)} /></div>
            <ScheduleForm stem={!!reg.stem} digital={!!reg.digital} value={editSched} onChange={setEditSched} />
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => setEditSched(null)}>Hủy</Button>
              <Button onClick={() => { registrationActions.setSchedule(reg.id, editSched); setEditSched(null) }}>Lưu lịch</Button>
            </div>
          </CardContent></Card>
        </div>
      )}
    </div>
  )
}
