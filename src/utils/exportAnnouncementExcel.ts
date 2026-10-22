import type { TaskRow } from '../pages/Announcements'
import { fmtDMY } from './dates'

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const columnStyle = 'border:1px solid #cbd5e1;padding:8px 10px;vertical-align:top;'

export function exportAnnouncementsToExcel(rows: TaskRow[]) {
  const sections = rows.map(row => {
    const items = row.week.items.map(item => {
      const duration = row.service === 'stem' ? (item.periodLabel ?? '1 tiết') : '1 tiết'
      const image = item.driveImageUrl?.trim()
        ? `<a href="${escapeHtml(item.driveImageUrl.trim())}">Mở hình ảnh</a>`
        : '—'
      return `<tr>
        <td style="${columnStyle}text-align:center;">Khối ${item.grade}</td>
        <td style="${columnStyle}">${escapeHtml(item.title)}</td>
        <td style="${columnStyle}text-align:center;">${escapeHtml(duration)}</td>
        <td style="${columnStyle}color:#b91c1c;font-style:italic;">${escapeHtml(item.note?.trim() || '—')}</td>
        <td style="${columnStyle}">${image}</td>
      </tr>`
    }).join('')
    const program = row.service === 'stem'
      ? row.reg.stem?.program ?? 'STEM'
      : row.reg.digital?.program ?? 'Công dân số'
    return `<tr><td colspan="5" style="${columnStyle}background:#fff1f2;font-weight:bold;color:#991b1b;">${escapeHtml(row.school.name)} · ${escapeHtml(row.school.code)} · ${escapeHtml(program)}</td></tr>
      <tr><th colspan="5" style="${columnStyle}background:#fee2e2;color:#991b1b;font-size:16px;">🔔 BÁO BÀI MÔN ${row.service === 'stem' ? 'STEM' : 'CÔNG DÂN SỐ'} 🔔</th></tr>
      <tr><th colspan="5" style="${columnStyle}background:#fff7f7;color:#7f1d1d;">📋 ${fmtDMY(row.week.weekStart)} - ${fmtDMY(row.week.weekEnd)} 📋</th></tr>
      <tr style="background:#f1f5f9;">
        <th style="${columnStyle}">KHỐI</th><th style="${columnStyle}">TÊN BÀI HỌC</th><th style="${columnStyle}">THỜI LƯỢNG</th><th style="${columnStyle}">LƯU Ý</th><th style="${columnStyle}">HÌNH ẢNH</th>
      </tr>${items}`
  }).join('<tr><td colspan="5" style="height:12px;border:0;"></td></tr>')

  const document = `<!doctype html><html><head><meta charset="utf-8"></head><body>
    <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;">
      <colgroup><col width="100"><col width="280"><col width="130"><col width="420"><col width="180"></colgroup>
      ${sections}
    </table>
  </body></html>`
  const blob = new Blob(['\ufeff', document], { type: 'application/vnd.ms-excel;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = window.document.createElement('a')
  anchor.href = url
  const row = rows[0]
  const safeSchool = row?.school.code.replace(/[^a-z0-9-]/gi, '-') ?? 'truong'
  anchor.download = `bao-bai-${safeSchool}-${row?.week.weekStart ?? new Date().toISOString().slice(0, 10)}.xls`
  window.document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
