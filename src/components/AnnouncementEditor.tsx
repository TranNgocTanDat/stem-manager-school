import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function formatMessageHtml(value: string) {
  let inNotes = false
  return value.split('\n').map(line => {
    if (!line) { inNotes = false; return '&nbsp;' }
    const escaped = escapeHtml(line)
    if (/^Lưu ý:/i.test(line.trim())) inNotes = true
    if (inNotes) return `<em style="color:#b91c1c;font-style:italic">${escaped}</em>`
    return escaped
  }).join('<br>')
}

export async function copyAnnouncement(text: string, editor?: HTMLDivElement | null) {
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      const html = `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${formatMessageHtml(text)}</div>`
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })])
      return
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return
    }
  } catch {
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); return } catch { /* use selection fallback */ }
    }
  }
  if (editor) {
    const selection = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(editor)
    selection?.removeAllRanges()
    selection?.addRange(range)
    document.execCommand('copy')
    selection?.removeAllRanges()
  }
}

export const AnnouncementEditor = forwardRef<HTMLDivElement, {
  value: string
  onChange: (value: string) => void
  readOnly: boolean
  ariaLabel: string
}>(function AnnouncementEditor({ value, onChange, readOnly, ariaLabel }, forwardedRef) {
  const editor = useRef<HTMLDivElement>(null)
  useImperativeHandle(forwardedRef, () => editor.current as HTMLDivElement, [])

  useEffect(() => {
    if (editor.current && document.activeElement !== editor.current) {
      editor.current.innerHTML = formatMessageHtml(value)
    }
  }, [value])

  return <div
    ref={editor}
    role="textbox"
    aria-label={ariaLabel}
    aria-multiline="true"
    aria-readonly={readOnly}
    contentEditable={!readOnly}
    suppressContentEditableWarning
    onInput={event => onChange(event.currentTarget.innerText.replace(/\r/g, '').replace(/\u00a0/g, ' '))}
    className={`h-[min(55vh,460px)] overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white px-3 py-2 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-red-200 ${readOnly ? 'bg-slate-50' : ''}`}
  />
})
