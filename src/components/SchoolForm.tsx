import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { School, SchoolLevel, Region } from '../types'
import { LEVELS } from '../data/catalog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { ModalCloseButton } from './ui/modal-close-button'

type Draft = Omit<School, 'id' | 'createdAt'>
const empty: Draft = { name: '', code: '', address: '', contactName: '', phone: '', level: 'PRIMARY', regionId: '', zaloGroupStem: '', zaloGroupDigital: '' }

export default function SchoolForm({ school, regions, levelLocked, onSave, onClose }: { school?: School; regions: Region[]; levelLocked?: boolean; onSave: (d: Draft) => void | Promise<void>; onClose: () => void }) {
  const [d, setD] = useState<Draft>(school ? { name: school.name, code: school.code, address: school.address, contactName: school.contactName, phone: school.phone, level: school.level, regionId: school.regionId, zaloGroupStem: school.zaloGroupStem ?? '', zaloGroupDigital: school.zaloGroupDigital ?? '' } : { ...empty, regionId: regions.find(r => r.id !== 'region-unassigned')?.id ?? '' })
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const field = (key: Exclude<keyof Draft, 'level' | 'regionId'>, label: string) => (
    <label className="block text-sm mb-3">{label}
      <Input className="mt-1" value={d[key] ?? ''} onChange={e => setD({ ...d, [key]: e.target.value })} />
    </label>
  )
  const submit = async () => {
    if (!d.name.trim()) return setErr('Nhập tên trường.')
    if (!school && (!d.regionId || d.regionId === 'region-unassigned')) return setErr('Chọn khu vực trước khi thêm trường. Hãy tạo khu vực nếu danh sách chưa có.')
    if (!regions.some(r => r.id === d.regionId)) return setErr('Chọn một khu vực hợp lệ.')
    setSaving(true)
    try { await onSave({ ...d, name: d.name.trim(), code: school?.code ?? '' }) }
    finally { setSaving(false) }
  }
  return (
    <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
      <Card className="modal-scrollbar-hidden my-auto max-h-[92vh] w-full max-w-lg overflow-y-auto shadow-xl">
        <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="text-lg">{school ? 'Sửa thông tin trường' : 'Thêm trường mới'}</CardTitle><p className="text-sm text-slate-500">Cập nhật thông tin nhận diện, khu vực và liên hệ.</p></div><ModalCloseButton onClick={onClose} /></div></CardHeader>
        <CardContent className="pt-0 sm:pt-0">
        {field('name', 'Tên trường')}
        {school ? <label className="mb-3 block text-sm">Mã trường<Input className="mt-1 bg-slate-50 text-slate-500" value={school.code} readOnly disabled /><span className="mt-1 block text-xs text-slate-500">Mã trường được backend cấp và giữ cố định.</span></label> : <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Mã trường sẽ được hệ thống tự tạo sau khi lưu.</p>}
        <label className="block text-sm mb-3">Khu vực
          <Select className="mt-1" value={d.regionId} onChange={e => setD({ ...d, regionId: e.target.value })}>
            <option value="">Chọn khu vực</option>
            {regions.filter(r => school || r.id !== 'region-unassigned').map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          {!school && regions.every(r => r.id === 'region-unassigned') && <span className="text-xs text-slate-500">Chưa có khu vực để chọn. <Link className="text-brand underline" to="/regions">Tạo khu vực</Link> trước.</span>}
        </label>
        <label className="block text-sm mb-3">Cấp học
          <Select className="mt-1" value={d.level} disabled={levelLocked}
            onChange={e => setD({ ...d, level: e.target.value as SchoolLevel })}>
            {LEVELS.map(l => <option key={l.key} value={l.key}>{l.label} (lớp {l.grades[0]}-{l.grades[l.grades.length - 1]})</option>)}
          </Select>
          {levelLocked && <span className="text-xs text-slate-500">Trường đã có đăng ký nên không đổi được cấp học. Xóa đăng ký nếu cần đổi.</span>}
        </label>{field('address', 'Địa chỉ')}{field('contactName', 'Người liên hệ')}{field('phone', 'Số điện thoại')}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="mb-1 text-sm font-semibold text-slate-800">Nhóm Zalo của trường</h3>
          <p className="mb-3 text-xs text-slate-500">Nhập đúng tên nhóm đang hiển thị trong Zalo. Để trống nếu trường chưa có nhóm cho chương trình đó.</p>
          {field('zaloGroupStem', 'Tên nhóm Zalo STEM')}
          {field('zaloGroupDigital', 'Tên nhóm Zalo Công dân số')}
        </div>
        {err && <p className="text-sm text-red-600 mb-2" role="alert">{err}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="outline" disabled={saving} onClick={onClose}>Hủy</Button>
          <Button loading={saving} loadingText="Đang lưu…" onClick={() => void submit()}>{school ? 'Lưu thay đổi' : 'Thêm trường'}</Button>
        </div>
        </CardContent>
      </Card>
    </div>
  )
}
