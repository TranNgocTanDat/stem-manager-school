import { useRef, useState } from 'react'
import { useAppStore, migrate, type DB } from '../stores/useAppStore'

const KEYS = ['schools', 'registrations', 'stemPlans', 'digitalPlans', 'progress', 'announcements', 'schoolClosures', 'regions'] as const
const REQUIRED = KEYS.slice(0, 5)

export default function Settings() {
  const reset = useAppStore(s => s.reset)
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const exportJson = () => {
    const s = useAppStore.getState()
    const data = Object.fromEntries(KEYS.map(k => [k, s[k]]))
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = `stem-data-${new Date().toISOString().slice(0, 10)}.json`; a.click()
    URL.revokeObjectURL(url)
    setMsg({ ok: true, text: 'Đã xuất file JSON.' })
  }

  const importJson = async (file: File) => {
    try {
      const data = JSON.parse(await file.text())
      if (!REQUIRED.every(k => Array.isArray(data[k]))) throw new Error('File thiếu dữ liệu, cần đủ: ' + REQUIRED.join(', '))
      if (!confirm('Nhập file sẽ thay toàn bộ dữ liệu hiện tại. Tiếp tục?')) return
      useAppStore.getState().update(() => migrate(Object.fromEntries(KEYS.map(k => [k, data[k] ?? []])) as unknown as DB))
      setMsg({ ok: true, text: `Đã nhập ${data.schools.length} trường, ${data.registrations.length} đăng ký.` })
    } catch (e) {
      setMsg({ ok: false, text: 'Không nhập được: ' + (e instanceof Error ? e.message : 'file không phải JSON hợp lệ') })
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  const btn = 'rounded px-4 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'
  return (
    <div className="max-w-xl">
      <h2 className="text-2xl font-semibold mb-4">Cài đặt dữ liệu</h2>
      <div className="bg-white border border-slate-200 rounded p-4 space-y-4">
        <div>
          <div className="font-medium mb-1">Sao lưu</div>
          <p className="text-sm text-slate-600 mb-2">Xuất toàn bộ trường, đăng ký, kế hoạch và tiến độ ra file JSON. Dữ liệu chỉ nằm trong trình duyệt này, nên nên sao lưu định kỳ.</p>
          <button className={`${btn} bg-brand text-white`} onClick={exportJson}>Xuất file JSON</button>
        </div>
        <div>
          <div className="font-medium mb-1">Khôi phục</div>
          <p className="text-sm text-slate-600 mb-2">Chọn file JSON đã xuất trước đó. Dữ liệu hiện tại sẽ bị thay thế.</p>
          <input ref={fileRef} type="file" accept="application/json,.json" className="text-sm" onChange={e => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
        <div>
          <div className="font-medium mb-1">Đặt lại</div>
          <button className={`${btn} border border-red-300 text-red-700`} onClick={() => { if (confirm('Đặt lại toàn bộ về dữ liệu mẫu?')) { reset(); setMsg({ ok: true, text: 'Đã đặt lại dữ liệu mẫu.' }) } }}>Đặt lại dữ liệu mẫu</button>
        </div>
        {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-brand' : 'text-red-600'}`}>{msg.text}</p>}
      </div>
    </div>
  )
}
