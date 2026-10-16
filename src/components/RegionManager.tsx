import { useState } from 'react'
import { Link } from 'react-router-dom'
import { regionActions } from '../stores/actions'
import { useAppStore } from '../stores/useAppStore'

export default function RegionManager() {
  const { regions, schools } = useAppStore()
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [error, setError] = useState('')
  const unique = (value: string, exceptId?: string) => !regions.some(r => r.id !== exceptId && r.name.trim().toLocaleLowerCase('vi') === value.trim().toLocaleLowerCase('vi'))

  const add = () => {
    const value = name.trim()
    if (!value) return setError('Nhập tên khu vực.')
    if (!unique(value)) return setError('Tên khu vực này đã tồn tại.')
    regionActions.add(value); setName(''); setError('')
  }
  const rename = () => {
    if (!editingId) return
    const value = editingName.trim()
    if (!value) return setError('Nhập tên khu vực.')
    if (!unique(value, editingId)) return setError('Tên khu vực này đã tồn tại.')
    regionActions.rename(editingId, value); setEditingId(null); setEditingName(''); setError('')
  }

  return <div className="max-w-4xl">
    <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
      <div><h2 className="text-2xl font-semibold">Khu vực</h2><p className="text-sm text-slate-600 mt-1">Tạo khu vực và quản lý danh sách trường thuộc từng khu vực.</p></div>
      <Link className="text-sm text-brand hover:underline" to="/schools">Đi đến danh sách trường →</Link>
    </div>
    <section className="bg-white border border-slate-200 rounded p-4 mb-5">
      <h3 className="font-medium mb-3">Thêm khu vực</h3>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); add() }}>
        <input className="flex-1 border border-slate-300 rounded px-2 py-1.5" placeholder="Ví dụ: Khu vực A" value={name} onChange={e => setName(e.target.value)} />
        <button className="px-4 py-1.5 rounded bg-brand text-white">Thêm khu vực</button>
      </form>
      {error && <p className="text-sm text-red-600 mt-2" role="alert">{error}</p>}
    </section>
    <div className="space-y-3">
      {regions.map(region => {
        const members = schools.filter(s => s.regionId === region.id)
        const editing = editingId === region.id
        return <section key={region.id} className="bg-white border border-slate-200 rounded p-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            {editing ? <div className="flex flex-1 gap-2">
              <input className="flex-1 border border-slate-300 rounded px-2 py-1.5 text-sm" value={editingName} onChange={e => setEditingName(e.target.value)} />
              <button className="text-sm text-brand" onClick={rename}>Lưu</button>
              <button className="text-sm text-slate-600" onClick={() => { setEditingId(null); setError('') }}>Hủy</button>
            </div> : <>
              <div><h3 className="font-semibold">{region.name}</h3><p className="text-xs text-slate-500 mt-1">{members.length} trường</p></div>
              <div className="flex gap-3 text-sm">
                {region.id !== 'region-unassigned' && <button className="text-brand" onClick={() => { setEditingId(region.id); setEditingName(region.name); setError('') }}>Đổi tên</button>}
                <button className="text-red-600 disabled:text-slate-300" disabled={members.length > 0 || region.id === 'region-unassigned'} title={members.length > 0 ? 'Chuyển các trường ra khỏi khu vực trước khi xóa' : ''}
                  onClick={() => { regionActions.remove(region.id); setError('') }}>Xóa</button>
              </div>
            </>}
          </div>
          {members.length > 0 && <ul className="mt-3 pt-3 border-t border-slate-100 grid sm:grid-cols-2 gap-2 text-sm">
            {members.map(s => <li key={s.id}><Link className="text-brand hover:underline" to={`/schools/${s.id}`}>{s.name}</Link><span className="text-slate-500 ml-2">{s.code}</span></li>)}
          </ul>}
        </section>
      })}
    </div>
    <p className="text-xs text-slate-500 mt-4">Chỉ xóa được khu vực chưa có trường. Nhóm “Chưa phân khu” giữ các trường cũ chưa được gán.</p>
  </div>
}
