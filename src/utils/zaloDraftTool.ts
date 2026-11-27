import type { ServiceKey } from '../types'
import type { WeekRow } from '../stores/schedule'

export interface ZaloDraftPayload {
  school: { id: string; name: string; code: string }
  service: ServiceKey
  zaloGroupName: string
  program: string
  academicYear: string
  week: { label: string; start: string; end: string }
  message: string
  lessons: Array<{
    grade: number
    title: string
    lessonNo: number
    code?: string
    note?: string
    driveImageUrl?: string
  }>
}

const TOOL_ORIGIN = (import.meta.env.VITE_ZALO_TOOL_URL as string | undefined)?.replace(/\/$/, '')
  ?? 'http://127.0.0.1:17381'

export interface ZaloDraftHandoff {
  url: string
  prepared: boolean
  message: string
  /** False means the local tool may still be processing after the request timed out. */
  executionKnown: boolean
  statusCode?: number
  pastedImages?: number
  totalImages?: number
  imageWarnings?: string[]
  ocrStatus?: string
  needsGroupSelection?: boolean
  draftId?: string
  groupName?: string
}

type LoopbackRequestInit = RequestInit & { targetAddressSpace?: 'loopback' }

function fetchLocalTool(url: string, init: RequestInit): Promise<Response> {
  // Chrome's Local Network Access requires an explicit loopback destination
  // when the public HTTPS app calls the companion service on this computer.
  return fetch(url, { ...init, mode: 'cors', targetAddressSpace: 'loopback' } as LoopbackRequestInit)
}

function localToolConnectionMessage(error?: unknown): string {
  if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return 'Tool Zalo phản hồi quá lâu. Kiểm tra tool đang chạy và thử lại.'
  }
  return 'Không kết nối được tool Zalo trên máy này. Hãy chạy tool, rồi cho phép quyền Mạng cục bộ/Loopback cho website trong trình duyệt.'
}

export async function sendDraftToLocalTool(payload: ZaloDraftPayload): Promise<ZaloDraftHandoff> {
  if (!payload.zaloGroupName.trim()) {
    const serviceLabel = payload.service === 'stem' ? 'STEM' : 'Công dân số'
    throw new Error(`Trường ${payload.school.name} chưa có tên nhóm Zalo ${serviceLabel} trong hồ sơ. Hãy cập nhật tên nhóm ở thông tin trường rồi tạo bản nháp mới.`)
  }
  let response: Response
  try {
    response = await fetchLocalTool(`${TOOL_ORIGIN}/api/drafts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    })
  } catch (error) {
    throw new Error(localToolConnectionMessage(error))
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? `Tool Zalo trả về lỗi ${response.status}.`)
  }
  const result = await response.json() as { id?: string }
  if (!result.id) throw new Error('Tool Zalo không trả về mã bản nháp.')
  const url = `${TOOL_ORIGIN}/?draft=${encodeURIComponent(result.id)}`
  try {
    const handoff = await fetchLocalTool(`${TOOL_ORIGIN}/api/prepare-in-zalo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draftId: result.id }),
      // Downloading several public Drive images can take longer than pasting text only.
      signal: AbortSignal.timeout(120000),
    })
    const detail = await handoff.json().catch(() => null) as { message?: string; error?: string; pastedImages?: number; totalImages?: number; imageWarnings?: string[]; ocrStatus?: string; needsGroupSelection?: boolean; draftId?: string; groupName?: string } | null
    return {
      url,
      prepared: handoff.ok && !detail?.needsGroupSelection,
      message: detail?.message ?? detail?.error ?? (handoff.ok ? 'Đã đưa nội dung vào Zalo PC.' : `Tool trả về lỗi ${handoff.status}.`),
      executionKnown: true,
      statusCode: handoff.status,
      pastedImages: detail?.pastedImages,
      totalImages: detail?.totalImages,
      imageWarnings: detail?.imageWarnings,
      ocrStatus: detail?.ocrStatus,
      needsGroupSelection: detail?.needsGroupSelection,
      draftId: detail?.draftId ?? result.id,
      groupName: detail?.groupName,
    }
  } catch (error) {
    return { url, prepared: false, executionKnown: false, draftId: result.id, message: `Đã lưu bản nháp nhưng chưa xác định được tool có dán xong hay chưa. ${localToolConnectionMessage(error)}` }
  }
}

export async function confirmZaloGroupSelection(draftId: string): Promise<ZaloDraftHandoff> {
  const url = `${TOOL_ORIGIN}/?draft=${encodeURIComponent(draftId)}`
  try {
    const response = await fetchLocalTool(`${TOOL_ORIGIN}/api/confirm-group-selection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draftId }),
      signal: AbortSignal.timeout(120000),
    })
    const detail = await response.json().catch(() => null) as { message?: string; error?: string; pastedImages?: number; totalImages?: number; imageWarnings?: string[]; ocrStatus?: string } | null
    return {
      url,
      prepared: response.ok,
      message: detail?.message ?? detail?.error ?? (response.ok ? 'Đã dán nội dung vào Zalo; chưa gửi.' : `Tool trả về lỗi ${response.status}.`),
      executionKnown: true,
      statusCode: response.status,
      pastedImages: detail?.pastedImages,
      totalImages: detail?.totalImages,
      imageWarnings: detail?.imageWarnings,
      ocrStatus: detail?.ocrStatus,
      draftId,
    }
  } catch (error) {
    return {
      url,
      prepared: false,
      executionKnown: false,
      draftId,
      message: `Chưa xác định được tool đã dán hay chưa. ${localToolConnectionMessage(error)}`,
    }
  }
}

/** Format the OCR result as its own line in the main system's status message. */
export function formatZaloHandoffMessage(handoff: ZaloDraftHandoff): string {
  const message = handoff.message.trim()
  const ocrStatus = handoff.ocrStatus?.trim()
  if (!ocrStatus) return message
  const remainingMessage = message.startsWith(ocrStatus)
    ? message.slice(ocrStatus.length).trim()
    : message
  return remainingMessage ? `${ocrStatus}\n${remainingMessage}` : ocrStatus
}

export function makeZaloDraftPayload(
  school: { id: string; name: string; code: string; zaloGroupStem?: string; zaloGroupDigital?: string },
  service: ServiceKey,
  program: string,
  academicYear: string,
  week: WeekRow,
  message: string,
): ZaloDraftPayload {
  return {
    school: { id: school.id, name: school.name, code: school.code },
    service,
    zaloGroupName: (service === 'stem' ? school.zaloGroupStem : school.zaloGroupDigital)?.trim() ?? '',
    program,
    academicYear,
    week: { label: week.label, start: week.weekStart, end: week.weekEnd },
    message,
    lessons: week.items.map(item => ({
      grade: item.grade,
      title: item.title,
      lessonNo: item.lessonNo,
      code: item.code,
      note: item.note,
      driveImageUrl: item.driveImageUrl,
    })),
  }
}
