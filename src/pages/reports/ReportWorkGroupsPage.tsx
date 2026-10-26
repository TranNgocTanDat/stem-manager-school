import { useState, type FormEvent } from 'react'
import { Layers, Plus } from 'lucide-react'
import { apiErrorMessage } from '../../api/client'
import { useReportWork } from '../../components/reports/ReportWorkContext'
import { Button } from '../../components/ui/button'
import { Card, CardContent } from '../../components/ui/card'
import { Dialog } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { PageHeader } from '../../components/ui/page-header'
import { TableSkeleton } from '../../components/ui/loading'
import { confirmDialog } from '../../components/ui/confirm-dialog'
import { toast } from '../../components/ui/toast'
import type { WorkGroup } from '../../api/reportWork'

export default function ReportWorkGroupsPage() {
  const data = useReportWork()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<WorkGroup | null>(null)
  const [name, setName] = useState('')
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const openForm = (group?: WorkGroup) => { setEditing(group ?? null); setName(group?.name ?? ''); setActive(group?.active ?? true); setError(''); setOpen(true) }
  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try { await data.saveGroup({ id: editing?.id, name: name.trim(), active }); setOpen(false); toast(editing ? 'Đã cập nhật nhóm công việc.' : 'Đã thêm nhóm công việc.') }
    catch (e) { setError(apiErrorMessage(e)); toast(apiErrorMessage(e), 'error') }
    finally { setBusy(false) }
  }
  const remove = async (group: WorkGroup) => {
    if (!await confirmDialog({ title: 'Xóa nhóm công việc?', description: `Xóa nhóm “${group.name}”? Nhóm đang được công việc sử dụng cần ngừng kích hoạt thay vì xóa.`, confirmLabel: 'Xóa nhóm' })) return
    try { await data.removeGroup(group); toast('Đã xóa nhóm công việc.') }
    catch (e) { toast(apiErrorMessage(e), 'error') }
  }
  return <div className="space-y-5">
    <PageHeader title="Nhóm công việc" description="Quản lý danh mục nhóm dùng để phân loại đầu việc trong báo cáo." actions={<Button onClick={() => openForm()}><Plus className="mr-2 h-4 w-4"/>Thêm nhóm</Button>} />
    <Card><CardContent className="p-0">{data.loading ? <TableSkeleton rows={5} columns={4}/> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Nhóm công việc</th><th className="px-4 py-3">Số công việc</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead><tbody className="divide-y">{data.workGroups.map(group => <tr key={group.id}><td className="px-4 py-3"><div className="flex items-center gap-2 font-medium"><span className="grid h-8 w-8 place-items-center rounded-lg bg-red-50 text-red-700"><Layers className="h-4 w-4"/></span>{group.name}</div></td><td className="px-4 py-3">{data.work.filter(work => work.groupId === group.id || work.group === group.name).length}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${group.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{group.active ? 'Đang sử dụng' : 'Đã ngừng'}</span></td><td className="space-x-1 px-4 py-3 text-right"><Button size="sm" variant="outline" onClick={() => openForm(group)}>Sửa</Button><Button size="sm" variant="ghost" className="text-red-700" onClick={() => void remove(group)}>Xóa</Button></td></tr>)}{data.workGroups.length === 0 && <tr><td colSpan={4} className="p-10 text-center text-slate-500">Chưa có nhóm công việc.</td></tr>}</tbody></table></div>}</CardContent></Card>
    <Dialog open={open} title={editing ? 'Sửa nhóm công việc' : 'Thêm nhóm công việc'} description="Nhóm đang được sử dụng không thể xóa; hãy ngừng kích hoạt để giữ lịch sử phân loại." onOpenChange={value => { if (!busy) setOpen(value) }}><form className="space-y-4" onSubmit={event => void save(event)}><label className="block text-sm font-medium">Tên nhóm *<Input className="mt-1" required maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)}/>Đang sử dụng và cho phép chọn khi tạo công việc</label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">{editing ? 'Lưu thay đổi' : 'Thêm nhóm'}</Button></div></form></Dialog>
  </div>
}
