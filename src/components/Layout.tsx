import { useEffect, useRef, useState, type FormEvent } from 'react'
import { NavLink, Outlet, useLocation, useNavigation } from 'react-router-dom'
import { hasAccessToken, refreshAppData } from '../api/data'
import { api, apiErrorMessage, clearTokens, resultOf, saveTokens } from '../api/client'
import { useAppStore } from '../stores/useAppStore'
import { Button } from './ui/button'
import { Card, CardContent } from './ui/card'
import { Input } from './ui/input'
import { ToastViewport } from './ui/toast'
import { AppLoadingScreen, DashboardSkeleton, SchoolsListSkeleton } from './ui/loading'

const groups = [
  { label: '', links: [{ to: '/', label: 'Tổng quan', end: true }] },
  { label: 'Quản lý', links: [
    { to: '/schools', label: 'Trường học' },
    { to: '/regions', label: 'Khu vực' },
    { to: '/announcements', label: 'Lịch & báo bài' },
    { to: '/holidays', label: 'Ngày nghỉ lễ' },
  ] },
  { label: 'Chương trình học', links: [
    { to: '/curriculum/stem', label: 'Danh mục STEM' },
    { to: '/curriculum/digital', label: 'Danh mục Công dân số' },
  ] },
  { label: 'Hệ thống', links: [{ to: '/users', label: 'Người dùng' }] },
]
type CurrentUser = { username?: string; email?: string; firstName?: string; lastName?: string }
export default function Layout() {
  const location = useLocation()
  const navigation = useNavigation()
  const [routeLoading, setRouteLoading] = useState(false)
  const previousLocationKey = useRef(location.key)
  const [syncError, setSyncError] = useState('')
  const [authState, setAuthState] = useState<'checking'|'login'|'ready'>('checking')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [busy, setBusy] = useState(false)
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const loadCurrentUser = async () => {
    try {
      const response = await api.get('/users/myInfo')
      setCurrentUser(resultOf<CurrentUser>(response.data))
    } catch {
      setCurrentUser(null)
    }
  }
  useEffect(() => {
    const sync = () => {
      if (!hasAccessToken()) { setAuthState('login'); useAppStore.getState().reset(); return }
      setAuthState('checking')
      void refreshAppData().then(async () => { await loadCurrentUser(); setSyncError(''); setAuthState('ready') }).catch(e => { clearTokens(); useAppStore.getState().reset(); setCurrentUser(null); setAuthError(apiErrorMessage(e)); setAuthState('login') })
    }
    const logout = () => { clearTokens(); useAppStore.getState().reset(); setCurrentUser(null); setAuthState('login') }
    sync()
    window.addEventListener('stem-api-auth', sync)
    window.addEventListener('stem-api-logout', logout)
    return () => { window.removeEventListener('stem-api-auth', sync); window.removeEventListener('stem-api-logout', logout) }
  }, [])
  useEffect(() => {
    const onInternalNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target || anchor.origin !== window.location.origin || anchor.pathname === location.pathname) return
      setRouteLoading(true)
    }
    document.addEventListener('click', onInternalNavigation, true)
    return () => document.removeEventListener('click', onInternalNavigation, true)
  }, [location.pathname])
  useEffect(() => {
    if (previousLocationKey.current === location.key) return
    previousLocationKey.current = location.key
    setRouteLoading(true)
  }, [location.key])
  useEffect(() => {
    if (!routeLoading) return
    const timer = window.setTimeout(() => setRouteLoading(false), 260)
    return () => window.clearTimeout(timer)
  }, [location.key, routeLoading])
  const signIn = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setAuthError('')
    try {
      const response = await api.post('/auth/login', { email, password })
      const auth = resultOf<{token:string;refreshToken:string}>(response.data)
      saveTokens(auth.token, auth.refreshToken)
      await refreshAppData()
      await loadCurrentUser()
      setAuthState('ready'); setPassword('')
    } catch (e) { clearTokens(); setAuthError(apiErrorMessage(e)); setAuthState('login') }
    finally { setBusy(false) }
  }
  const displayName = [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ') || currentUser?.username || 'Người dùng'
  if (authState === 'checking') return <AppLoadingScreen>{location.pathname === '/' ? <DashboardSkeleton /> : location.pathname === '/schools' ? <SchoolsListSkeleton /> : null}</AppLoadingScreen>
  if (authState === 'login') return <div className="grid min-h-screen place-items-center bg-slate-50 p-4"><Card className="w-full max-w-md border-red-100"><CardContent className="p-6"><div className="mb-5"><div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-red-700 font-bold text-white">S</div><h1 className="text-xl font-bold text-slate-900">Đăng nhập hệ thống</h1><p className="mt-1 text-sm text-slate-600">Dữ liệu được tải và lưu trên backend.</p></div><form onSubmit={e => void signIn(e)} className="space-y-4"><label className="block text-sm font-medium">Email<Input className="mt-1" type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="block text-sm font-medium">Mật khẩu<Input className="mt-1" type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{authError&&<p role="alert" className="text-sm text-red-700">{authError}</p>}<Button type="submit" className="w-full" loading={busy} loadingText="Đang đăng nhập…">Đăng nhập</Button></form></CardContent></Card></div>
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      {(routeLoading || navigation.state !== 'idle') && <div role="progressbar" aria-label="Đang chuyển trang" className="fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-red-100"><div className="h-full w-2/5 animate-[page-loading_900ms_ease-in-out_infinite] rounded-full bg-red-700" /></div>}
      <aside className="flex max-h-screen flex-col overflow-y-auto overflow-x-hidden border-b border-red-900/10 bg-gradient-to-b from-red-800 to-red-700 text-white md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:overflow-hidden md:border-b-0 md:p-5">
        <div className="p-4 md:p-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-lg font-bold">S</div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold tracking-tight">STEM &amp; Công dân số</h1>
              <p className="mt-0.5 text-xs text-red-100">Quản lý chương trình học</p>
            </div>
          </div>
        </div>
        <nav className="flex flex-col gap-2 px-4 pb-4 md:mt-8 md:min-h-0 md:flex-1 md:gap-5 md:overflow-y-auto md:overflow-x-hidden md:px-0 md:pb-4">
          {groups.map(group => <div key={group.label || 'overview'} className="flex min-w-0 flex-col gap-1">
            {group.label && <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">{group.label}</div>}
            {group.links.map(l => <NavLink key={l.to} to={l.to} end={'end' in l ? l.end : undefined}
              className={({ isActive }) => `rounded-lg px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-white ${isActive ? 'bg-white text-red-800 font-semibold shadow-sm' : 'text-red-50 hover:bg-white/10 hover:text-white'}`}>
              {l.label}
            </NavLink>)}
          </div>)}
        </nav>
        <div className="relative border-t border-white/15 px-4 py-3 md:mt-auto md:px-0 md:pb-0">
          {accountMenuOpen && <div className="absolute bottom-full left-4 right-4 mb-2 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 shadow-xl md:left-0 md:right-0">
            <NavLink to="/settings" onClick={() => setAccountMenuOpen(false)} className={({ isActive }) => `block rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-red-50 font-semibold text-red-800' : 'hover:bg-slate-100'}`}>
              Dữ liệu · Nguồn dữ liệu backend
            </NavLink>
            <button className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50" onClick={() => { setAccountMenuOpen(false); window.dispatchEvent(new Event('stem-api-logout')) }}>
              Đăng xuất
            </button>
          </div>}
          <div className="flex min-w-0 items-center gap-2 rounded-full bg-slate-950/80 py-2 pl-2 pr-2 text-white shadow-sm">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-semibold" aria-hidden="true">{displayName.trim().charAt(0).toLocaleUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{displayName}</p>
              <p className="truncate text-[10px] text-slate-300">{currentUser?.email || 'Đang dùng dữ liệu backend'}</p>
            </div>
            <button type="button" aria-label="Mở menu tài khoản" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-slate-300 hover:bg-white/10 hover:text-white">
              …
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8"><div className="mx-auto w-full max-w-7xl">{syncError && <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{syncError}</div>}<Outlet /></div></main>
      <ToastViewport />
    </div>
  )
}
