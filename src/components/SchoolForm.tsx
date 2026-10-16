import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { School, SchoolLevel, Region } from '../types'
import { LEVELS } from '../data/catalog'

type Draft = Omit<School, 'id' | 'createdAt'>
const empty: Draft = { name: '', code: '', address: '', contactName: '', phone: '', level: 'PRIMARY', regionId: '' }

export default function SchoolForm({ school, regions, levelLocked, onSave, onClose }: { school?: School; regions: Region[]; levelLocked?: boolean; onSave: (d: Draft) => void; onClose: () => void }) {
  const [d, setD] = useState<Draft>(school ? { name: school.name, code: school.code, address: school.address, contactName: school.contactName, phone: school.phone, level: school.level, regionId: school.regionId } : { ...empty, regionId: regions.find(r => r.id !== 'region-unassigned')?.id ?? '' })
  const [err, setErr] = useState('')
  const field = (key: Exclude<keyof Draft, 'level' | 'regionId'>, label: string) => (
    <label className="block text-sm mb-3">{label}
      <input className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5" value={d[key]} onChange={e => setD({ ...d, [key]: e.target.value })} />
    </label>
  )
  const submit = () => {
    if (!d.name.trim() || !d.code.trim()) return setErr('Nhập tên trường và mã trường.')
    if (!school && (!d.regionId || d.regionId === 'region-unassigned')) return setErr('Chọn khu vực trước khi thêm trường. Hãy tạo khu vực nếu danh sách chưa có.')
    if (!regions.some(r => r.id === d.regionId)) return setErr('Chọn một khu vực hợp lệ.')
    onSave({ ...d, name: d.name.trim(), code: d.code.trim().toUpperCase() })
  }
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" role="dialog" aria-modal="true">
      <div className="bg-white rounded p-5 w-full max-w-md">
        <h3 className="text-lg font-semibold mb-3">{school ? 'Sửa thông tin trường' : 'Thêm trường mới'}</h3>
        {field('name', 'Tên trường')}{field('code', 'Mã trường')}
        <label className="block text-sm mb-3">Khu vực
          <select className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 bg-white" value={d.regionId} onChange={e => setD({ ...d, regionId: e.target.value })}>
            <option value="">Chọn khu vực</option>
            {regions.filter(r => school || r.id !== 'region-unassigned').map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          {!school && regions.every(r => r.id === 'region-unassigned') && <span className="text-xs text-slate-500">Chưa có khu vực để chọn. <Link className="text-brand underline" to="/regions">Tạo khu vực</Link> trước.</span>}
        </label>
        <label className="block text-sm mb-3">Cấp học
          <select className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100" value={d.level} disabled={levelLocked}
            onChange={e => setD({ ...d, level: e.target.value as SchoolLevel })}>
            {LEVELS.map(l => <option key={l.key} value={l.key}>{l.label} (lớp {l.grades[0]}-{l.grades[l.grades.length - 1]})</option>)}
          </select>
          {levelLocked && <span className="text-xs text-slate-500">Trường đã có đăng ký nên không đổi được cấp học. Xóa đăng ký nếu cần đổi.</span>}
        </label>{field('address', 'Địa chỉ')}{field('contactName', 'Người liên hệ')}{field('phone', 'Số điện thoại')}
        {err && <p className="text-sm text-red-600 mb-2" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <button className="px-4 py-2 rounded border border-slate-300" onClick={onClose}>Hủy</button>
          <button className="px-4 py-2 rounded bg-brand text-white" onClick={submit}>Lưu trường</button>
        </div>
      </div>
    </div>
  )
}
