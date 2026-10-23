import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { regionActions } from '../stores/actions'
import { useAppStore } from '../stores/useAppStore'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Card, CardContent } from './ui/card'
import { PageHeader } from './ui/page-header'
import { Dialog } from './ui/dialog'
import { confirmDialog } from './ui/confirm-dialog'

export default function RegionManager() {
  const { regions, schools } = useAppStore()
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const unique = (value: string, exceptId?: string) => !regions.some(r => r.id !== exceptId && r.name.trim().toLocaleLowerCase('vi') === value.trim().toLocaleLowerCase('vi'))

  const openCreate = () => { setEditingId(null); setName(''); setError(''); setModalOpen(true) }
  const openEdit = (id: string, currentName: string) => { setEditingId(id); setName(currentName); setError(''); setModalOpen(true) }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const value = name.trim()
    if (!value) return setError('Nhập tên khu vực.')
    if (!unique(value, editingId ?? undefined)) return setError('Tên khu vực này đã tồn tại.')
    const actionId = editingId ? `rename:${editingId}` : 'add'
    setBusyAction(actionId)
    try {
      if (editingId) await regionActions.rename(editingId, value)
      else await regionActions.add(value)
      const saved = useAppStore.getState().regions.some(region => region.name.trim().toLocaleLowerCase('vi') === value.toLocaleLowerCase('vi'))
      if (!saved) { setError('Không lưu được khu vực. Vui lòng kiểm tra thông báo và thử lại.'); return }
      setModalOpen(false); setName(''); setEditingId(null); setError('')
    } finally { setBusyAction(null) }
  }
  const remove = async (id: string, regionName: string) => {
    if (!await confirmDialog({ title: 'Xóa khu vực?', description: `Khu vực “${regionName}” sẽ bị xóa khỏi danh sách.`, confirmLabel: 'Xóa khu vực' })) return
    setBusyAction(`delete:${id}`)
    try { await regionActions.remove(id) } finally { setBusyAction(null) }
  }

  return <div className="space-y-5">
    <PageHeader title="Khu vực" description="Tạo khu vực và quản lý danh sách trường thuộc từng khu vực." actions={<>
      <Link className="text-sm text-brand hover:underline" to="/schools">Đi đến danh sách trường →</Link>
      <Button onClick={openCreate}>Thêm khu vực</Button>
    </>} />
    {regions.length === 0 ? <Card><CardContent className="p-8 text-center">
      <p className="font-semibold text-slate-800">Chưa có khu vực</p><p className="mt-1 text-sm text-slate-500">Tạo khu vực để nhóm các trường và lọc danh sách dễ hơn.</p>
      <Button className="mt-4" onClick={openCreate}>Thêm khu vực</Button>
    </CardContent></Card> : <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
      {regions.map(region => {
        const members = schools.filter(s => s.regionId === region.id)
        return <Card key={region.id} className="flex h-full flex-col overflow-hidden">
          <CardContent className="flex flex-1 flex-col p-4 sm:p-5">
            <div className="flex min-h-12 items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-slate-900">{region.name}</h3>
                <p className="mt-1 text-xs text-slate-500">{members.length} trường</p>
              </div>
              {region.id !== 'region-unassigned' && <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="outline" disabled={!!busyAction} onClick={() => openEdit(region.id, region.name)}>Sửa</Button>
                <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800" loading={busyAction === `delete:${region.id}`} loadingText="Đang xóa…" disabled={members.length > 0 || !!busyAction} title={members.length > 0 ? 'Chuyển các trường ra khỏi khu vực trước khi xóa' : undefined} onClick={() => void remove(region.id, region.name)}>Xóa</Button>
              </div>}
            </div>
            <div className="mt-4 min-h-36 flex-1 rounded-lg border border-slate-100 bg-slate-50/60 p-3">
              {members.length > 0 ? <ul className="grid max-h-36 grid-cols-1 gap-x-4 gap-y-2 overflow-y-auto text-sm sm:grid-cols-2">
                {members.map(s => <li key={s.id} className="min-w-0 truncate"><Link className="text-brand hover:underline" to={`/schools/${s.id}`}>{s.name}</Link><span className="ml-2 text-xs text-slate-500">{s.code}</span></li>)}
              </ul> : <p className="text-sm text-slate-400">Chưa có trường trong khu vực này.</p>}
            </div>
          </CardContent>
        </Card>
      })}
    </div>}
    <p className="text-xs text-slate-500">Chỉ xóa được khu vực chưa có trường. Nhóm “Chưa phân khu” giữ các trường cũ chưa được gán.</p>
    <Dialog open={modalOpen} title={editingId ? 'Sửa khu vực' : 'Thêm khu vực'} description={editingId ? 'Cập nhật tên khu vực đang quản lý.' : 'Đặt tên để nhóm trường theo khu vực.'} onOpenChange={open => { if (!busyAction) { setModalOpen(open); if (!open) setError('') } }}>
      <form className="space-y-4" onSubmit={event => void save(event)}>
        <label className="block text-sm font-medium text-slate-700" htmlFor="region-name">Tên khu vực
          <Input id="region-name" autoFocus required maxLength={120} className="mt-1.5" placeholder="Ví dụ: Thuận An" value={name} onChange={event => setName(event.target.value)} />
        </label>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={!!busyAction} onClick={() => setModalOpen(false)}>Hủy</Button>
          <Button type="submit" loading={!!busyAction} loadingText="Đang lưu…">{editingId ? 'Lưu thay đổi' : 'Thêm khu vực'}</Button>
        </div>
      </form>
    </Dialog>
  </div>
}
