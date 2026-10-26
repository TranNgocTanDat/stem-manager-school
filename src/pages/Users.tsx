import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, apiErrorMessage, resultOf, saveTokens } from '../api/client'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { toast } from '../components/ui/toast'
import { SectionLoading, TableSkeleton } from '../components/ui/loading'
import { PageHeader } from '../components/ui/page-header'
import { confirmDialog } from '../components/ui/confirm-dialog'
import { ModalCloseButton } from '../components/ui/modal-close-button'

type UserRow = {
  id: string
  username: string
  firstName?: string
  lastName?: string
  email: string
  enabled: boolean
  roles: string[]
  regionId?: string
  regionName?: string
  dob?: string
}
type Region = { id: string; name: string }
type UserForm = { username: string; firstName: string; lastName: string; email: string; dob: string; role: string; regionId: string }
const isAdmin = (user?: UserRow | null) => !!user?.roles?.some(role => role === 'ADMIN' || role === 'ROLE_ADMIN')
const primaryRole = (user: UserRow) => {
  const roles = new Set((user.roles ?? []).map(role => role.replace(/^ROLE_/i, '').toUpperCase()))
  if (roles.has('ADMIN')) return 'ADMIN'
  if (roles.has('ADMIN_SCHOOL')) return 'ADMIN_SCHOOL'
  if (roles.has('REPORT_WORK')) return 'REPORT_WORK'
  return 'USER'
}
const emptyForm: UserForm = { username: '', firstName: '', lastName: '', email: '', dob: '', role: 'USER', regionId: '' }

export default function Users() {
  const [me, setMe] = useState<UserRow | null>(null)
  const [users, setUsers] = useState<UserRow[]>([])
  const [regions, setRegions] = useState<Region[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [busy, setBusy] = useState(false)
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [form, setForm] = useState<UserForm>(emptyForm)
  const [showCreate, setShowCreate] = useState(false)
  const [draft, setDraft] = useState({ username: '', firstName: '', lastName: '', email: '', password: '', role: 'USER', regionId: '' })

  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const [meResponse, userResponse, regionResponse] = await Promise.all([
        api.get('/users/myInfo'), api.get('/users'), api.get('/regions'),
      ])
      const current = resultOf<UserRow>(meResponse.data)
      setMe(current)
      if (!isAdmin(current)) {
        setError('Tài khoản không có quyền ADMIN.')
        setUsers([])
        return
      }
      setUsers(resultOf<UserRow[]>(userResponse.data) ?? [])
      setRegions(resultOf<Region[]>(regionResponse.data) ?? [])
    } catch (e) {
      setError(apiErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (localStorage.getItem('stem-manager.access-token')) void load()
  }, [load])

  const signIn = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await api.post('/auth/login', { email, password })
      const auth = resultOf<{ token: string; refreshToken: string }>(response.data)
      saveTokens(auth.token, auth.refreshToken)
      window.dispatchEvent(new Event('stem-api-auth'))
      await load()
      setPassword('')
    } catch (e) {
      setError(apiErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const startEdit = (user: UserRow) => {
    setEditing(user)
    setForm({
      username: user.username,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      email: user.email,
      dob: user.dob ?? '',
      role: primaryRole(user),
      regionId: user.regionId ?? '',
    })
    setError('')
  }

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault()
    if (!editing) return
    if (form.role === 'USER' && !form.regionId) {
      setError('Tài khoản USER bắt buộc chọn khu vực.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await api.put(`/users/${editing.id}`, {
        ...form,
        dob: form.dob || null,
        regionId: form.role === 'USER' ? form.regionId : null,
      })
      const updated = resultOf<UserRow>(response.data)
      setUsers(current => current.map(user => user.id === updated.id ? updated : user))
      setEditing(null)
      toast('Đã cập nhật thông tin người dùng.')
    } catch (e) {
      const message = apiErrorMessage(e); setError(message); toast(message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const createUser = async (event: FormEvent) => {
    event.preventDefault()
    if (draft.role === 'USER' && !draft.regionId) {
      setError('Tài khoản USER bắt buộc chọn khu vực.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await api.post('/auth/signup', {
        username: draft.username.trim(), email: draft.email.trim(), password: draft.password,
      })
      const created = resultOf<UserRow>(response.data)
      await api.put(`/users/${created.id}`, {
        username: draft.username.trim(),
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        email: draft.email.trim(),
        dob: null,
        role: draft.role,
        regionId: draft.role === 'USER' ? draft.regionId : null,
      })
      setShowCreate(false)
      setDraft({ username: '', firstName: '', lastName: '', email: '', password: '', role: 'USER', regionId: '' })
      toast('Đã tạo tài khoản. Tài khoản đang chờ xác minh; admin có thể nhấn “Kích hoạt” ngay trong danh sách.', 'info')
      await load()
    } catch (e) {
      const message = apiErrorMessage(e); setError(message); toast(message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const activate = async (user: UserRow) => {
    if (!await confirmDialog({ title: 'Kích hoạt tài khoản?', description: `Tài khoản ${user.username} sẽ được kích hoạt và có thể đăng nhập.`, confirmLabel: 'Kích hoạt', tone: 'primary' })) return
    setBusy(true); setBusyUserId(user.id)
    setError('')
    try {
      const response = await api.post(`/users/${user.id}/activate`)
      const updated = resultOf<UserRow>(response.data)
      setUsers(current => current.map(item => item.id === updated.id ? updated : item))
      toast(`Đã kích hoạt tài khoản ${user.username}.`)
    } catch (e) {
      const message = apiErrorMessage(e); setError(message); toast(message, 'error')
    } finally {
      setBusy(false); setBusyUserId(null)
    }
  }

  const remove = async (user: UserRow) => {
    if (user.id === me?.id || !await confirmDialog({ title: 'Xóa tài khoản?', description: `Tài khoản ${user.username} sẽ bị xóa khỏi hệ thống.`, confirmLabel: 'Xóa tài khoản' })) return
    setBusy(true); setBusyUserId(user.id)
    setError('')
    try {
      await api.delete(`/users/${user.id}`)
      setUsers(current => current.filter(item => item.id !== user.id))
      toast(`Đã xóa tài khoản ${user.username}.`)
    } catch (e) {
      const message = apiErrorMessage(e); setError(message); toast(message, 'error')
    } finally {
      setBusy(false); setBusyUserId(null)
    }
  }

  if (!me && busy) return <SectionLoading label="Đang tải quyền truy cập…" />
  if (!me || !isAdmin(me)) return <div className="mx-auto max-w-lg space-y-4">
    <PageHeader title="Quản lý người dùng" description="Đăng nhập bằng tài khoản ADMIN để quản lý người dùng." />
    <Card className="p-5"><form onSubmit={event => void signIn(event)} className="space-y-3">
      <label className="block text-sm">Email<Input className="mt-1" type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label className="block text-sm">Mật khẩu<Input className="mt-1" type="password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button loading={busy} loadingText="Đang xử lý…">Đăng nhập</Button>
    </form></Card>
  </div>

  const filtered = users.filter(user => {
    const matchesQuery = `${user.username} ${user.firstName ?? ''} ${user.lastName ?? ''} ${user.email} ${user.regionName ?? ''}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))
    return matchesQuery && (statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? user.enabled : !user.enabled))
  })
  const fields = (value: UserForm, setValue: (next: UserForm) => void) => <>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className="block text-sm">Tên tài khoản<Input className="mt-1" minLength={3} required disabled={editing?.id === me?.id} value={value.username} onChange={event => setValue({ ...value, username: event.target.value })} />{editing?.id === me?.id && <span className="mt-1 block text-xs text-slate-500">Không đổi tên đăng nhập để giữ phiên admin hiện tại.</span>}</label>
      <label className="block text-sm">Email<Input className="mt-1" type="email" required value={value.email} onChange={event => setValue({ ...value, email: event.target.value })} /></label>
      <label className="block text-sm">Họ<Input className="mt-1" value={value.firstName} onChange={event => setValue({ ...value, firstName: event.target.value })} /></label>
      <label className="block text-sm">Tên<Input className="mt-1" value={value.lastName} onChange={event => setValue({ ...value, lastName: event.target.value })} /></label>
      <label className="block text-sm">Ngày sinh<Input className="mt-1" type="date" value={value.dob} onChange={event => setValue({ ...value, dob: event.target.value })} /></label>
      <label className="block text-sm">Quyền<Select disabled={editing?.id === me?.id} className="mt-1" value={value.role} onChange={event => setValue({ ...value, role: event.target.value, regionId: event.target.value === 'USER' ? value.regionId : '' })}><option value="USER">USER — theo khu vực</option><option value="ADMIN_SCHOOL">ADMIN_SCHOOL — quản lý trường học</option><option value="REPORT_WORK">REPORT_WORK — báo cáo</option><option value="ADMIN">ADMIN — toàn hệ thống</option></Select>{editing?.id === me?.id && <span className="mt-1 block text-xs text-slate-500">Không thể đổi quyền của tài khoản admin đang đăng nhập.</span>}</label>
    </div>
    {value.role === 'USER' && <label className="block text-sm">Khu vực<Select className="mt-1" required value={value.regionId} onChange={event => setValue({ ...value, regionId: event.target.value })}><option value="">Chọn khu vực</option>{regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}</Select></label>}
  </>

  return <div className="space-y-5">
    <PageHeader title="Quản lý người dùng" description="Thêm, cập nhật, xóa tài khoản và kích hoạt tài khoản chờ xác minh." actions={<><Button variant="outline" onClick={() => window.dispatchEvent(new Event('stem-api-logout'))}>Thoát</Button><Button onClick={() => { setError(''); setShowCreate(true) }}>Thêm người dùng</Button></>} />
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <Card className="p-4"><div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_220px_auto]"><Input placeholder="Tìm tên, email, khu vực…" value={query} onChange={event => setQuery(event.target.value)} /><Select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">Tất cả trạng thái</option><option value="PENDING">Chờ xác minh</option><option value="ACTIVE">Đã kích hoạt</option></Select><Button variant="outline" disabled={busy} onClick={() => void load()}>Tải lại</Button></div></Card>
    {busy && users.length === 0 ? <TableSkeleton rows={6} columns={6} /> : <Card className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50"><tr>{['Người dùng','Email','Quyền','Khu vực','Trạng thái','Thao tác'].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y">{filtered.map(user => <tr key={user.id}>
      <td className="px-4 py-3"><div className="font-medium">{[user.firstName, user.lastName].filter(Boolean).join(' ') || user.username}</div><div className="text-xs text-slate-500">@{user.username}</div></td>
      <td className="px-4 py-3">{user.email}</td><td className="px-4 py-3">{primaryRole(user)}</td><td className="px-4 py-3">{user.regionName || (primaryRole(user) !== 'USER' ? 'Toàn hệ thống' : 'Chưa gán')}</td>
      <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${user.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{user.enabled ? 'Đã kích hoạt' : 'Chờ xác minh'}</span></td>
      <td className="px-4 py-3"><div className="flex justify-end gap-1">{!user.enabled && <Button size="sm" loading={busyUserId === user.id} loadingText="Đang kích hoạt…" disabled={busy && busyUserId !== user.id} onClick={() => void activate(user)}>Kích hoạt</Button>}<Button size="sm" variant="outline" disabled={busy} onClick={() => startEdit(user)}>Sửa</Button>{user.id !== me.id && <Button size="sm" variant="ghost" className="text-red-700" loading={busyUserId === user.id} loadingText="Đang xóa…" disabled={busy && busyUserId !== user.id} onClick={() => void remove(user)}>Xóa</Button>}</div></td>
    </tr>)}{filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Không có người dùng phù hợp.</td></tr>}</tbody></table></Card>}

    {(editing || showCreate) && <div className="modal-scrollbar-hidden fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"><form onSubmit={editing ? event => void saveEdit(event) : event => void createUser(event)} className="modal-scrollbar-hidden my-auto max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
      <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">{editing ? `Sửa người dùng · ${editing.username}` : 'Thêm người dùng'}</h3><p className="text-sm text-slate-500">{editing ? 'Cập nhật hồ sơ, quyền và khu vực.' : 'Tài khoản mới sẽ ở trạng thái chờ xác minh đến khi admin kích hoạt.'}</p></div><ModalCloseButton onClick={() => { setEditing(null); setShowCreate(false) }} /></div>
      {editing ? fields(form, setForm) : <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-sm">Tên tài khoản<Input className="mt-1" minLength={3} required value={draft.username} onChange={event => setDraft({ ...draft, username: event.target.value })} /></label><label className="block text-sm">Email<Input className="mt-1" type="email" required value={draft.email} onChange={event => setDraft({ ...draft, email: event.target.value })} /></label><label className="block text-sm">Họ<Input className="mt-1" value={draft.firstName} onChange={event => setDraft({ ...draft, firstName: event.target.value })} /></label><label className="block text-sm">Tên<Input className="mt-1" value={draft.lastName} onChange={event => setDraft({ ...draft, lastName: event.target.value })} /></label></div>
        <label className="block text-sm">Mật khẩu ban đầu<Input className="mt-1" type="password" minLength={3} required value={draft.password} onChange={event => setDraft({ ...draft, password: event.target.value })} /></label>
        <label className="block text-sm">Quyền<Select className="mt-1" value={draft.role} onChange={event => setDraft({ ...draft, role: event.target.value, regionId: event.target.value === 'USER' ? draft.regionId : '' })}><option value="USER">USER — theo khu vực</option><option value="ADMIN_SCHOOL">ADMIN_SCHOOL — quản lý trường học</option><option value="REPORT_WORK">REPORT_WORK — báo cáo</option><option value="ADMIN">ADMIN — toàn hệ thống</option></Select></label>
        {draft.role === 'USER' && <label className="block text-sm">Khu vực<Select className="mt-1" required value={draft.regionId} onChange={event => setDraft({ ...draft, regionId: event.target.value })}><option value="">Chọn khu vực</option>{regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}</Select></label>}
      </>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => { setEditing(null); setShowCreate(false) }}>Hủy</Button><Button type="submit" loading={busy} loadingText="Đang lưu…">{editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}</Button></div>
    </form></div>}
  </div>
}
