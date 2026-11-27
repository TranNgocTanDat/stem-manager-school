import { useEffect, useMemo, useRef, useState } from 'react'
import type { TaskRow } from '../pages/Announcements'
import { announcementActions } from '../stores/actions'
import { buildMessage } from '../stores/schedule'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import { fmtDM, fmtDMY } from '../utils/dates'
import { confirmZaloGroupSelection, formatZaloHandoffMessage, makeZaloDraftPayload, sendDraftToLocalTool, type ZaloDraftHandoff } from '../utils/zaloDraftTool'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'

type QueueStatus = 'queued' | 'processing' | 'awaitingGroup' | 'pasted' | 'partial' | 'reported' | 'failed' | 'unknown' | 'stopped'
type QueueEntry = {
  key: string
  row: TaskRow
  /** Exact message text sent to the Zalo tool — stored at queue-build time to avoid
   *  regeneration drift between the paste step and the confirmReported step. */
  message: string
  status: QueueStatus
  detail?: string
  toolUrl?: string
  statusCode?: number
  draftId?: string
  groupName?: string
}

const entryKey = (row: TaskRow) => JSON.stringify([row.reg.id, row.service, row.week.weekStart])
const statusLabel: Record<QueueStatus, string> = {
  queued: 'Chờ xử lý', processing: 'Đang chạy', awaitingGroup: 'Cần chọn nhóm thủ công', pasted: 'Đã dán · chưa gửi', partial: 'Đã dán một phần',
  reported: 'Đã gửi · đã ghi nhận', failed: 'Lỗi', unknown: 'Cần kiểm tra Zalo', stopped: 'Chưa chạy',
}
const statusClass: Record<QueueStatus, string> = {
  queued: 'bg-slate-100 text-slate-600', processing: 'bg-blue-50 text-blue-700', awaitingGroup: 'bg-amber-50 text-amber-800', pasted: 'bg-emerald-50 text-emerald-700',
  partial: 'bg-amber-50 text-amber-800', reported: 'bg-emerald-100 text-emerald-800', failed: 'bg-red-50 text-red-700',
  unknown: 'bg-amber-100 text-amber-900', stopped: 'bg-slate-100 text-slate-500',
}

function makeEntry(row: TaskRow): QueueEntry {
  return {
    key: entryKey(row),
    row,
    // Build message once so paste step and confirmReported always use identical text.
    message: buildMessage(row.school.name, row.reg, row.service, row.week),
    status: 'queued',
  }
}

/** Build the Zalo draft payload for a given entry, using the already-stored message. */
function entryPayload(item: QueueEntry) {
  const { row } = item
  const program = row.service === 'stem' ? stemProgramLabels(row.reg.stem!) : PROGRAM_LABEL[row.reg.digital!.program]
  return makeZaloDraftPayload(
    row.school,
    row.service,
    program,
    row.reg.academicYear,
    row.week,
    item.message,
  )
}

export function AnnouncementBatchDialog({ open, rows, onOpenChange }: {
  open: boolean
  rows: TaskRow[]
  onOpenChange: (open: boolean) => void
}) {
  const [entries, setEntries] = useState<QueueEntry[]>([])
  const [running, setRunning] = useState(false)
  const [started, setStarted] = useState(false)
  const [continueAcknowledged, setContinueAcknowledged] = useState(false)
  const [markingKey, setMarkingKey] = useState('')
  const stopAfterCurrent = useRef(false)
  const runningRef = useRef(false)
  const openedRef = useRef(false)
  const entriesRef = useRef<QueueEntry[]>([])

  useEffect(() => {
    if (!open) {
      openedRef.current = false
      return
    }
    if (openedRef.current) return
    openedRef.current = true
    const incomingKeys = rows.map(entryKey).sort()
    const unfinishedKeys = entries.filter(item => item.status !== 'reported').map(item => item.key).sort()
    if (entries.length && incomingKeys.length === unfinishedKeys.length && incomingKeys.every((key, index) => key === unfinishedKeys[index])) return
    stopAfterCurrent.current = false
    setStarted(false)
    setContinueAcknowledged(false)
    const nextEntries = rows.map(makeEntry)
    entriesRef.current = nextEntries
    setEntries(nextEntries)
  }, [open, rows, entries])

  const counts = useMemo(() => entries.reduce((acc, item) => {
    acc.total += 1
    if (item.status === 'pasted' || item.status === 'partial' || item.status === 'reported' || item.status === 'failed' || item.status === 'unknown') acc.finished += 1
    if (item.status === 'pasted' || item.status === 'partial' || item.status === 'reported') acc.staged += 1
    if (item.status === 'reported') acc.reported += 1
    if (item.status === 'failed' || item.status === 'unknown') acc.failed += 1
    if (item.status === 'queued' || item.status === 'processing' || item.status === 'awaitingGroup' || item.status === 'stopped') acc.remaining += 1
    return acc
  }, { total: 0, finished: 0, staged: 0, reported: 0, failed: 0, remaining: 0 }), [entries])

  const updateEntry = (key: string, patch: Partial<QueueEntry>) => {
    const next = entriesRef.current.map(item => item.key === key ? { ...item, ...patch } : item)
    entriesRef.current = next
    setEntries(next)
  }

  const stopQueuedEntries = (detail: string) => {
    const next = entriesRef.current.map(item => item.status === 'queued' ? { ...item, status: 'stopped' as const, detail } : item)
    entriesRef.current = next
    setEntries(next)
  }

  const applyHandoff = (key: string, handoff: ZaloDraftHandoff) => {
    const status: QueueStatus = handoff.needsGroupSelection && handoff.draftId ? 'awaitingGroup'
      : !handoff.executionKnown ? 'unknown'
      : !handoff.prepared ? 'failed'
        : (handoff.imageWarnings?.length || (handoff.totalImages ?? 0) > (handoff.pastedImages ?? 0)) ? 'partial' : 'pasted'
    updateEntry(key, {
      status,
      detail: formatZaloHandoffMessage(handoff),
      toolUrl: handoff.url,
      statusCode: handoff.statusCode,
      draftId: handoff.draftId,
      groupName: handoff.groupName,
    })
    if (status === 'unknown' || (status === 'failed' && handoff.statusCode !== 409)) setContinueAcknowledged(false)
    return status
  }

  const runQueue = async () => {
    if (runningRef.current) return
    const currentEntries = entriesRef.current
    if (currentEntries.some(item => item.status === 'awaitingGroup')) return
    const pending = currentEntries.filter(item => item.status === 'queued' || item.status === 'stopped')
    if (!pending.length) return
    runningRef.current = true
    stopAfterCurrent.current = false
    setRunning(true)
    setStarted(true)
    try {
      for (let index = 0; index < pending.length; index += 1) {
        if (stopAfterCurrent.current) {
          stopQueuedEntries('Đã dừng theo yêu cầu trước khi xử lý mục này.')
          break
        }
        const item = pending[index]
        updateEntry(item.key, { status: 'processing', detail: 'Tool đang dò tên nhóm đã lưu; nếu tìm được đúng một kết quả và xác minh được cuộc trò chuyện, tool sẽ tự mở nhóm rồi dán.' })
        let handoff: ZaloDraftHandoff
        try {
          // Use item.message (frozen at queue-build time) so payload is consistent with confirmReported.
          handoff = await sendDraftToLocalTool(entryPayload(item))
        } catch (error) {
          updateEntry(item.key, { status: 'failed', detail: error instanceof Error ? error.message : 'Không kết nối được tool Zalo.' })
          stopQueuedEntries('Chưa chạy vì tool không kết nối được. Hãy kiểm tra tool rồi chạy lại các mục này.')
          break
        }

        const status = applyHandoff(item.key, handoff)
        if (status === 'awaitingGroup') {
          stopQueuedEntries('Đang chờ bạn chọn đúng nhóm và xác nhận dán lượt trước. Các lượt tiếp theo tạm dừng.')
          break
        }
        if (status === 'unknown') {
          stopQueuedEntries('Đã dừng vì kết quả của mục trước chưa xác định. Hãy kiểm tra Zalo trước khi chạy tiếp.')
          break
        }
        if (status === 'failed' && handoff.statusCode !== 409) {
          stopQueuedEntries('Đã dừng sau lỗi thao tác. Kiểm tra trạng thái Zalo trước khi tiếp tục.')
          break
        }
      }
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }

  const confirmSelectedGroup = async (item: QueueEntry) => {
    if (runningRef.current || item.status !== 'awaitingGroup' || !item.draftId) return
    runningRef.current = true
    setRunning(true)
    updateEntry(item.key, { status: 'processing', detail: `Đang dán vào nhóm "${item.groupName || item.row.school.name}"…` })
    let shouldContinue = false
    try {
      const handoff = await confirmZaloGroupSelection(item.draftId)
      const status = applyHandoff(item.key, handoff)
      shouldContinue = status === 'pasted' || status === 'partial'
      if (!shouldContinue) stopQueuedEntries('Chưa chạy tiếp vì lượt này chưa xác nhận dán thành công. Hãy kiểm tra Zalo rồi xử lý lại.')
    } catch (error) {
      updateEntry(item.key, { status: 'failed', detail: error instanceof Error ? error.message : 'Không xác nhận được nhóm Zalo.' })
      stopQueuedEntries('Chưa chạy tiếp vì không xác nhận được lượt hiện tại.')
    } finally {
      runningRef.current = false
      setRunning(false)
    }
    if (shouldContinue) void runQueue()
  }

  const retryFailedItem = async (item: QueueEntry) => {
    if (runningRef.current || item.status !== 'failed') return
    runningRef.current = true
    setRunning(true)
    updateEntry(item.key, { status: 'processing', detail: 'Đang tạo lượt tìm nhóm mới; chưa dán nội dung.' })
    try {
      // Use item.message (frozen at queue-build time) for payload consistency.
      const handoff = await sendDraftToLocalTool(entryPayload(item))
      const status = applyHandoff(item.key, handoff)
      if (status === 'awaitingGroup') stopQueuedEntries('Đang chờ bạn chọn đúng nhóm và xác nhận dán lượt trước. Các lượt tiếp theo tạm dừng.')
    } catch (error) {
      updateEntry(item.key, { status: 'failed', detail: error instanceof Error ? error.message : 'Không kết nối được tool Zalo.' })
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }

  const confirmReported = async (item: QueueEntry) => {
    if (runningRef.current || (item.status !== 'pasted' && item.status !== 'partial')) return
    setMarkingKey(item.key)
    try {
      // Use item.message — the exact text that was pasted — instead of regenerating,
      // so the saved announcement always matches what was actually sent in Zalo.
      if (await announcementActions.mark(item.row.reg.id, item.row.service, item.row.week.weekStart, item.message)) {
        updateEntry(item.key, { status: 'reported', detail: 'Bạn đã xác nhận tin được gửi; hệ thống đã lưu báo bài và cập nhật tiến độ.' })
      }
    } finally {
      setMarkingKey('')
    }
  }

  const needsContinueAcknowledgement = entries.some(item => item.status === 'unknown' || (item.status === 'failed' && item.statusCode !== 409))
  const isAwaitingGroup = entries.some(item => item.status === 'awaitingGroup')

  return <Dialog
    open={open}
    title={'Xếp hàng dán báo bài · ' + entries.length + ' lượt'}
    description="Mỗi lượt dùng đúng trường, chương trình, lịch, nội dung, ảnh và nhóm Zalo riêng. Tool chỉ dán, không gửi tin."
    onOpenChange={next => { if (next || !runningRef.current) onOpenChange(next) }}
    className="max-w-4xl"
  >
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm leading-5 text-amber-900">
        Giữ trang này mở trong khi chạy. Tool tự mở và dán khi tìm được một nhóm trùng tên chính xác; nếu kết quả mơ hồ hoặc không xác minh được tên cuộc trò chuyện, lượt đó sẽ dừng để bạn chọn thủ công. Tool chỉ dán, không gửi. Tự kiểm tra và gửi từng tin trong Zalo trước khi chọn "Đã gửi · ghi nhận".
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium text-slate-700">Đã xử lý {counts.finished}/{counts.total} · Đã dán {counts.staged} · Đã ghi nhận gửi {counts.reported} · Lỗi/cần kiểm tra {counts.failed}</span>
        {running && <span className="text-blue-700">Đang xử lý tuần tự; lượt hiện tại hoàn tất trước khi chuyển lượt.</span>}
        {!running && isAwaitingGroup && <span className="text-amber-800">Đang chờ bạn chọn nhóm đúng trong Zalo.</span>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Tiến độ dán báo bài" aria-valuemin={0} aria-valuemax={counts.total || 1} aria-valuenow={counts.finished}>
        <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: (counts.total ? counts.finished / counts.total * 100 : 0) + '%' }} />
      </div>

      <div className="modal-scrollbar-hidden max-h-[48vh] space-y-2 overflow-y-auto pr-1">
        {entries.map((item, index) => {
          const row = item.row
          const program = row.service === 'stem' ? stemProgramLabels(row.reg.stem!) : PROGRAM_LABEL[row.reg.digital!.program]
          const lessonNames = row.week.items.map(lesson => 'K' + lesson.grade + ': ' + lesson.title).join(' · ')
          return <div key={item.key} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">{index + 1}. {row.school.name} <span className="font-normal text-slate-500">· {row.school.code}</span></p>
                <p className="mt-0.5 text-xs text-slate-600">Nhóm {row.service === 'stem' ? 'STEM' : 'Công dân số'} · {program} · {row.week.label} · {fmtDM(row.week.weekStart)}–{fmtDMY(row.week.weekEnd)}</p>
                <p className="mt-1 truncate text-xs text-slate-500" title={lessonNames}>{lessonNames || 'Không có bài học trong tuần này'}</p>
              </div>
              <span className={'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ' + statusClass[item.status]}>{statusLabel[item.status]}</span>
            </div>
            {item.detail && <p className={'mt-2 whitespace-pre-line text-xs leading-5 ' + (item.status === 'failed' || item.status === 'unknown' ? 'text-red-700' : item.status === 'awaitingGroup' ? 'text-amber-800' : 'text-slate-600')}>{item.detail}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {item.status === 'awaitingGroup' && <>
                <span className="text-xs text-slate-600">Trong Zalo, chọn cuộc trò chuyện có tên trường chính xác: <strong>{item.groupName || row.school.name}</strong>.</span>
                <Button size="sm" disabled={running} onClick={() => void confirmSelectedGroup(item)}>Đã chọn đúng nhóm · dán nội dung</Button>
              </>}
              {item.status === 'failed' && <>
                {item.statusCode === 409 && item.toolUrl && <a className="text-xs font-medium text-brand underline" href={item.toolUrl} target="_blank" rel="noreferrer">Ghép tên nhóm Zalo</a>}
                <Button size="sm" variant="outline" disabled={running} onClick={() => void retryFailedItem(item)}>Tìm nhóm lại</Button>
              </>}
              {(item.status === 'pasted' || item.status === 'partial') && <Button size="sm" disabled={running || markingKey === item.key} loading={markingKey === item.key} loadingText="Đang lưu…" onClick={() => void confirmReported(item)}>Đã gửi · ghi nhận</Button>}
            </div>
          </div>
        })}
        {entries.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Chưa có lượt báo bài nào được chọn.</p>}
      </div>

      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
        {running && <Button variant="outline" onClick={() => { stopAfterCurrent.current = true }}>Dừng sau lượt đang xử lý</Button>}
        {!started && <Button disabled={!entries.length || running} onClick={() => void runQueue()}>Bắt đầu dán {entries.length} lượt</Button>}
        {started && !running && !isAwaitingGroup && counts.remaining > 0 && needsContinueAcknowledgement && !continueAcknowledged && <Button variant="outline" onClick={() => setContinueAcknowledged(true)}>Tôi đã kiểm tra Zalo, cho phép tiếp tục</Button>}
    {started && !running && !isAwaitingGroup && counts.remaining > 0 && (!needsContinueAcknowledgement || continueAcknowledged) && <Button variant="outline" onClick={() => void runQueue()}>Tiếp tục các lượt chưa chạy</Button>}
        <Button variant="outline" disabled={running} onClick={() => onOpenChange(false)}>Đóng</Button>
      </div>
    </div>
  </Dialog>
}
