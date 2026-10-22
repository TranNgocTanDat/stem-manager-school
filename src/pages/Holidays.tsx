import { useEffect, useState, type FormEvent } from 'react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { apiMode } from '../api/data'
import { useAppStore } from '../stores/useAppStore'
import type { Holiday } from '../types'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { Input } from '../components/ui/input'
import { toast } from '../components/ui/toast'

export default function Holidays() {
  const holidays = useAppStore(s => s.holidays)
  const [draft, setDraft] = useState({ name: '', startDate: '', endDate: '' })
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    const loadRole = async () => {
      if (!apiMode()) { setIsAdmin(true); return }
      try { const response = await api.get('/users/myInfo'); const user = response.data?.result ?? response.data; setIsAdmin(!!user.roles?.some((role:string) => role === 'ADMIN' || role === 'ROLE_ADMIN')) }
      catch { setIsAdmin(false) }
    }
    void loadRole(); window.addEventListener('stem-api-auth', loadRole); return () => window.removeEventListener('stem-api-auth', loadRole)
  }, [])
  const save = async (event: FormEvent) => {
    event.preventDefault(); setError('')
    if (draft.endDate < draft.startDate) return setError('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.')
    setBusy(true)
    try {
      if (editing) {
        await api.put(`/holidays/${editing}`, draft)
        useAppStore.getState().update(db => ({ holidays: db.holidays.map(item => item.id === editing ? { ...item, ...draft } : item) }))
      } else {
        const response = await api.post('/holidays', draft)
        const created = resultOf<Partial<Holiday>>(response.data)
        if (created.id != null) {
          useAppStore.getState().update(db => ({ holidays: [...db.holidays, { ...draft, ...created, id: String(created.id) } as Holiday] }))
        } else {
          const list = await api.get('/holidays')
          useAppStore.getState().update(() => ({ holidays: (resultOf<Holiday[]>(list.data) ?? []).map(item => ({ ...item, id: String(item.id) })) }))
        }
      }
      toast(editing ? 'Đã cập nhật ngày nghỉ.' : 'Đã thêm ngày nghỉ.')
      setDraft({ name: '', startDate: '', endDate: '' }); setEditing(null)
    } catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const remove = async (item: Holiday) => {
    if (!confirm(`Xóa ngày nghỉ “${item.name}”?`)) return
    setBusy(true); setError('')
    try {
      await api.delete(`/holidays/${item.id}`)
      useAppStore.getState().update(db => ({ holidays: db.holidays.filter(holiday => holiday.id !== item.id) }))
      toast('Đã xóa ngày nghỉ.')
    } catch (e) { const message = apiErrorMessage(e); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  return <div className="space-y-5">
    <header><h2 className="text-2xl font-bold text-slate-900">Ngày nghỉ lễ</h2><p className="mt-1 text-sm text-slate-600">Khai báo ngày nghỉ chung. Lịch chỉ dời bài của chương trình có ngày học trùng ngày nghỉ.</p></header>
    {isAdmin && <Card><CardContent className="p-4 sm:p-5">
      <form onSubmit={e => void save(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto] lg:items-end">
        <label className="text-sm">Tên ngày nghỉ<Input required maxLength={150} className="mt-1" placeholder="Ví dụ: Nghỉ lễ" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
        <label className="text-sm">Từ ngày<Input required type="date" className="mt-1" value={draft.startDate} onChange={e => setDraft({ ...draft, startDate: e.target.value })}/></label>
        <label className="text-sm">Đến ngày<Input required type="date" className="mt-1" value={draft.endDate} onChange={e => setDraft({ ...draft, endDate: e.target.value })}/></label>
        <div className="flex gap-2"><Button disabled={busy}>{editing ? 'Lưu thay đổi' : 'Thêm ngày nghỉ'}</Button>{editing && <Button type="button" variant="outline" onClick={() => { setEditing(null); setDraft({ name: '', startDate: '', endDate: '' }) }}>Hủy</Button>}</div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </CardContent></Card>}
    {!isAdmin && apiMode() && <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">Chỉ ADMIN được thêm hoặc sửa ngày nghỉ. Bạn vẫn có thể xem lịch ngày nghỉ.</p>}
    <Card className="overflow-hidden"><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Ngày nghỉ</th><th className="px-4 py-3">Từ ngày</th><th className="px-4 py-3">Đến ngày</th>{isAdmin&&<th className="px-4 py-3 text-right">Thao tác</th>}</tr></thead><tbody className="divide-y">{[...holidays].sort((a,b)=>a.startDate.localeCompare(b.startDate)).map(h => <tr key={h.id}><td className="px-4 py-3 font-medium">{h.name}</td><td className="px-4 py-3">{h.startDate}</td><td className="px-4 py-3">{h.endDate}</td>{isAdmin&&<td className="space-x-1 px-4 py-3 text-right"><Button size="sm" variant="outline" onClick={() => { setEditing(h.id); setDraft({ name: h.name, startDate: h.startDate, endDate: h.endDate }) }}>Sửa</Button><Button size="sm" variant="ghost" disabled={busy} className="text-red-700" onClick={() => void remove(h)}>Xóa</Button></td>}</tr>)}{!holidays.length && <tr><td className="p-8 text-center text-slate-500" colSpan={isAdmin?4:3}>Chưa khai báo ngày nghỉ nào.</td></tr>}</tbody></table></CardContent></Card>
  </div>
}
