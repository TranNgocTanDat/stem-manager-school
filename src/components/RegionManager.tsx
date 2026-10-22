import { useState } from 'react'
import { Link } from 'react-router-dom'
import { regionActions } from '../stores/actions'
import { useAppStore } from '../stores/useAppStore'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Card, CardContent } from './ui/card'

export default function RegionManager() {
  const { regions, schools } = useAppStore()
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const unique = (value: string, exceptId?: string) => !regions.some(r => r.id !== exceptId && r.name.trim().toLocaleLowerCase('vi') === value.trim().toLocaleLowerCase('vi'))

  const add = async () => {
    const value = name.trim()
    if (!value) return setError('Nhập tên khu vực.')
    if (!unique(value)) return setError('Tên khu vực này đã tồn tại.')
    setBusyAction('add')
    try { await regionActions.add(value); setName(''); setError('') }
    finally { setBusyAction(null) }
  }
  const rename = async () => {
    if (!editingId) return
    const value = editingName.trim()
    if (!value) return setError('Nhập tên khu vực.')
    if (!unique(value, editingId)) return setError('Tên khu vực này đã tồn tại.')
    setBusyAction(`rename:${editingId}`)
    try { await regionActions.rename(editingId, value); setEditingId(null); setEditingName(''); setError('') }
    finally { setBusyAction(null) }
  }

  return <div className="space-y-5">
    <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
      <div><h2 className="text-2xl font-semibold">Khu vực</h2><p className="text-sm text-slate-600 mt-1">Tạo khu vực và quản lý danh sách trường thuộc từng khu vực.</p></div>
      <Link className="text-sm text-brand hover:underline" to="/schools">Đi đến danh sách trường →</Link>
    </div>
    <Card><CardContent className="p-4 sm:p-5">
      <h3 className="mb-3 font-semibold text-slate-900">Thêm khu vực</h3>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); void add() }}>
        <Input className="min-w-0 flex-1" aria-label="Tên khu vực mới" placeholder="Ví dụ: Khu vực A" value={name} onChange={e => setName(e.target.value)} />
        <Button type="submit" loading={busyAction === 'add'} loadingText="Đang thêm…">Thêm khu vực</Button>
      </form>
      {error && <p className="text-sm text-red-600 mt-2" role="alert">{error}</p>}
    </CardContent></Card>
    <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
      {regions.map(region => {
        const members = schools.filter(s => s.regionId === region.id)
        const editing = editingId === region.id
        return <Card key={region.id} className="flex h-full flex-col overflow-hidden">
          <CardContent className="flex flex-1 flex-col p-4 sm:p-5">
            {editing ? <>
              <div className="mb-3">
                <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor={`region-name-${region.id}`}>Tên khu vực</label>
                <Input id={`region-name-${region.id}`} value={editingName} onChange={e => setEditingName(e.target.value)} />
              </div>
              <div className="mt-auto flex justify-end gap-2">
                <Button size="sm" variant="outline" disabled={!!busyAction} onClick={() => { setEditingId(null); setError('') }}>Hủy</Button>
                <Button size="sm" loading={busyAction === `rename:${region.id}`} loadingText="Đang lưu…" onClick={() => void rename()}>Lưu thay đổi</Button>
              </div>
            </> : <>
              <div className="flex min-h-12 items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-slate-900">{region.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{members.length} trường</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {region.id !== 'region-unassigned' && <Button size="sm" variant="outline" onClick={() => { setEditingId(region.id); setEditingName(region.name); setError('') }}>Đổi tên</Button>}
                  <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800" loading={busyAction === `delete:${region.id}`} loadingText="Đang xóa…" disabled={members.length > 0 || region.id === 'region-unassigned' || !!busyAction} title={members.length > 0 ? 'Chuyển các trường ra khỏi khu vực trước khi xóa' : ''}
                    onClick={() => { setBusyAction(`delete:${region.id}`); void regionActions.remove(region.id).finally(() => { setBusyAction(null); setError('') }) }}>Xóa</Button>
                </div>
              </div>
              <div className="mt-3 min-h-36 flex-1 rounded-lg border border-slate-100 bg-slate-50/60 p-3">
                {members.length > 0 ? <ul className="grid max-h-36 grid-cols-1 gap-x-4 gap-y-2 overflow-y-auto text-sm sm:grid-cols-2">
                  {members.map(s => <li key={s.id} className="min-w-0 truncate"><Link className="text-brand hover:underline" to={`/schools/${s.id}`}>{s.name}</Link><span className="ml-2 text-xs text-slate-500">{s.code}</span></li>)}
                </ul> : <p className="text-sm text-slate-400">Chưa có trường trong khu vực này.</p>}
              </div>
            </>}
          </CardContent>
        </Card>
      })}
    </div>
    <p className="text-xs text-slate-500 mt-4">Chỉ xóa được khu vực chưa có trường. Nhóm “Chưa phân khu” giữ các trường cũ chưa được gán.</p>
  </div>
}
