import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useNavigation } from 'react-router-dom'
import { AlertTriangle, BookOpen, CalendarDays, ChevronLeft, Cpu, FileBarChart2, Gauge, House, Layers, ListChecks, MapPin, Menu, MoreHorizontal, Moon, School, Sun, Target, Users, X, ClipboardList, PackageCheck, type LucideIcon } from 'lucide-react'
import { hasAccessToken, refreshAppData } from '../api/data'
import { api, apiErrorMessage, clearTokens, resultOf, saveTokens } from '../api/client'
import { useAppStore } from '../stores/useAppStore'
import { Button } from './ui/button'
import { Card, CardContent } from './ui/card'
import { Input } from './ui/input'
import { ToastViewport } from './ui/toast'
import { ConfirmDialogHost } from './ui/confirm-dialog'
import { AppLoadingScreen, DashboardSkeleton, SchoolsListSkeleton } from './ui/loading'

const groups = [
  { label: '', links: [{ to: '/', label: 'Tổng quan', end: true }] },
  { label: 'Quản lý', links: [
    { to: '/schools', label: 'Trường học' },
    { to: '/regions', label: 'Khu vực' },
    { to: '/announcements', label: 'Lịch & báo bài' },
    { to: '/materials', label: 'Quản lý học liệu' },
    { to: '/holidays', label: 'Ngày nghỉ lễ' },
  ] },
  { label: 'Chương trình học', links: [
    { to: '/curriculum/stem', label: 'Danh mục STEM' },
    { to: '/curriculum/digital', label: 'Danh mục Công dân số' },
    { to: '/curriculum/events', label: 'Danh mục Event' },
  ] },
  { label: 'Hệ thống', links: [{ to: '/users', label: 'Người dùng' }] },
]
const navIcons: Record<string, LucideIcon> = {
  'Tổng quan': House,
  'Trường học': School,
  'Khu vực': MapPin,
  'Lịch & báo bài': CalendarDays,
  'Quản lý học liệu': PackageCheck,
  'Ngày nghỉ lễ': CalendarDays,
  'Danh mục STEM': BookOpen,
  'Danh mục Công dân số': Cpu,
  'Danh mục Event': CalendarDays,
  'Người dùng': Users,
  'Tổng quan báo cáo': FileBarChart2,
  'Nhân sự': Users,
  'Công việc': ListChecks,
  'Nhóm công việc': Layers,
  'KPI': Gauge,
  'Mục tiêu': Target,
  'Vướng mắc': AlertTriangle,
  'Báo cáo': FileBarChart2,
  'Việc của tôi': ClipboardList,
}
function NavIcon({ label }: { label: string }) {
  const Icon = navIcons[label] ?? BookOpen
  return <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
}
type CurrentUser = { username?: string; email?: string; firstName?: string; lastName?: string }
type ReportTheme = 'light' | 'dark'
const getInitialReportTheme = (): ReportTheme => {
  try {
    const saved = localStorage.getItem('stem-manager-report-theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch { /* Use the device preference if storage is unavailable. */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
const normalizedRoles = (user: { roles?: string[] } | null) => (user?.roles ?? []).map(role => role.replace(/^ROLE_/i, '').trim().toUpperCase())
const hasRole = (user: { roles?: string[] } | null, role: string) => normalizedRoles(user).includes(role)
const reportWorkOnly = (user: { roles?: string[] } | null) => hasRole(user, 'REPORT_WORK') && !hasRole(user, 'ADMIN') && !hasRole(user, 'ADMIN_SCHOOL')
const reportMemberOnly = (user: { roles?: string[] } | null) => hasRole(user, 'REPORT_MEMBER') && !hasRole(user, 'ADMIN') && !hasRole(user, 'REPORT_WORK') && !hasRole(user, 'ADMIN_SCHOOL') && !hasRole(user, 'USER')
const memberNavigation = [{ label: 'Công việc cá nhân', links: [{ to: '/my-work', label: 'Việc của tôi', end: true }] }]
const reportNavigation = [{ label: 'Báo cáo công việc', links: [
  { to: '/reports', label: 'Tổng quan báo cáo', end: true }, { to: '/reports/staff', label: 'Nhân sự' },
  { to: '/reports/work', label: 'Công việc' }, { to: '/reports/groups', label: 'Nhóm công việc' }, { to: '/reports/kpi', label: 'KPI' },
  { to: '/reports/goals', label: 'Mục tiêu' }, { to: '/reports/issues', label: 'Vướng mắc' },
  { to: '/reports/report', label: 'Báo cáo' },
] }]
export default function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const navigation = useNavigation()
  const [routeLoading, setRouteLoading] = useState(false)
  const previousLocationKey = useRef(location.key)
  const [syncError, setSyncError] = useState('')
  const [authState, setAuthState] = useState<'checking'|'login'|'ready'>('checking')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [busy, setBusy] = useState(false)
  const [currentUser, setCurrentUser] = useState<(CurrentUser & { roles?: string[] }) | null>(null)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [reportTheme, setReportTheme] = useState<ReportTheme>(getInitialReportTheme)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.matchMedia('(max-width: 1535px)').matches)
  const [mobileOpen, setMobileOpen] = useState(false)
  useEffect(() => {
    const laptopViewport = window.matchMedia('(max-width: 1535px)')
    const syncSidebarToViewport = () => setSidebarCollapsed(laptopViewport.matches)
    laptopViewport.addEventListener('change', syncSidebarToViewport)
    return () => laptopViewport.removeEventListener('change', syncSidebarToViewport)
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.reportTheme = reportTheme
    try { localStorage.setItem('stem-manager-report-theme', reportTheme) } catch { /* Keep the in-memory choice. */ }
  }, [reportTheme])
  const loadCurrentUser = async (): Promise<(CurrentUser & { roles?: string[] }) | null> => {
    try {
      const response = await api.get('/users/myInfo')
      const user = resultOf<CurrentUser & { roles?: string[] }>(response.data)
      setCurrentUser(user)
      return user
    } catch {
      setCurrentUser(null)
      return null
    }
  }
  useEffect(() => {
    const sync = () => {
      if (!hasAccessToken()) { setAuthState('login'); useAppStore.getState().reset(); return }
      setAuthState('checking')
      void loadCurrentUser().then(async user => {
        if (!user) throw new Error('Không tải được hồ sơ và quyền tài khoản.')
        if (!reportWorkOnly(user) && !reportMemberOnly(user)) await refreshAppData()
        setSyncError(''); setAuthState('ready')
        if (reportMemberOnly(user)) navigate('/my-work', { replace: true })
        else if (reportWorkOnly(user)) navigate('/reports', { replace: true })
      }).catch(e => { clearTokens(); useAppStore.getState().reset(); setCurrentUser(null); setAuthError(apiErrorMessage(e)); setAuthState('login') })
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
      const auth = resultOf<{token:string;refreshToken:string;userResponse?:CurrentUser & {roles?:string[]}}>(response.data)
      saveTokens(auth.token, auth.refreshToken)
      const user = auth.userResponse ?? await loadCurrentUser()
      if (!user) throw new Error('Đăng nhập thành công nhưng không tải được hồ sơ và role tài khoản.')
      setCurrentUser(user)
      if (!reportWorkOnly(user) && !reportMemberOnly(user)) await refreshAppData()
      setAuthState('ready'); setPassword('')
      if (reportMemberOnly(user)) navigate('/my-work', { replace: true })
        else if (reportWorkOnly(user)) navigate('/reports', { replace: true })
    } catch (e) { clearTokens(); setAuthError(apiErrorMessage(e)); setAuthState('login') }
    finally { setBusy(false) }
  }
  const displayName = [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ') || currentUser?.username || 'Người dùng'
  const isAdmin = hasRole(currentUser, 'ADMIN')
  const isReportOnly = reportWorkOnly(currentUser)
  const isReportMember = reportMemberOnly(currentUser)
  const isSchoolAdminOnly = hasRole(currentUser, 'ADMIN_SCHOOL') && !isAdmin
  const inReportArea = location.pathname.startsWith('/reports') || location.pathname === '/my-work'
  const visibleGroups = isReportMember ? memberNavigation : inReportArea || isReportOnly
    ? reportNavigation
    : groups.map(group => ({ ...group, links: group.links.filter(link => link.to !== '/users' || isAdmin) })).filter(group => group.links.length > 0)
  if (authState === 'checking') return <AppLoadingScreen>{location.pathname === '/' ? <DashboardSkeleton /> : location.pathname === '/schools' ? <SchoolsListSkeleton /> : null}</AppLoadingScreen>
  if (authState === 'login') return <div className="grid min-h-screen place-items-center bg-slate-50 p-4"><Card className="w-full max-w-md border-red-100"><CardContent className="p-6"><div className="mb-5"><div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-red-700 font-bold text-white">S</div><h1 className="text-xl font-bold text-slate-900">Đăng nhập hệ thống</h1><p className="mt-1 text-sm text-slate-600">Dữ liệu được tải và lưu trên backend.</p></div><form onSubmit={e => void signIn(e)} className="space-y-4"><label className="block text-sm font-medium">Email<Input className="mt-1" type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="block text-sm font-medium">Mật khẩu<Input className="mt-1" type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{authError&&<p role="alert" className="text-sm text-red-700">{authError}</p>}<Button type="submit" className="w-full" loading={busy} loadingText="Đang đăng nhập…">Đăng nhập</Button></form></CardContent></Card></div>
  if (authState === 'ready' && ((isReportMember && location.pathname !== '/my-work') || (!isReportMember && location.pathname === '/my-work') || (isReportOnly && !inReportArea) || ((isSchoolAdminOnly || (!isAdmin && !isReportOnly && !isReportMember)) && inReportArea))) return <Navigate to={isReportMember ? '/my-work' : isReportOnly ? '/reports' : '/'} replace />
  return (
    <div className={inReportArea ? 'report-shell min-h-screen md:flex' : 'min-h-screen bg-slate-50 md:flex'}>
      {(routeLoading || navigation.state !== 'idle') && <div role="progressbar" aria-label="Đang chuyển trang" className={`fixed inset-x-0 top-0 z-50 h-1 overflow-hidden ${inReportArea ? 'bg-indigo-100' : 'bg-red-100'}`}><div className={`h-full w-2/5 animate-[page-loading_900ms_ease-in-out_infinite] rounded-full ${inReportArea ? 'bg-indigo-700' : 'bg-red-700'}`} /></div>}
      {mobileOpen && <button aria-label="Đóng thanh điều hướng" className="fixed inset-0 z-40 bg-slate-950/40 md:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`${inReportArea ? 'report-sidebar' : 'bg-gradient-to-b from-red-800 to-red-700'} fixed inset-y-0 left-0 z-50 flex w-[min(19rem,88vw)] flex-col overflow-visible text-white shadow-xl transition-[width,transform] duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:translate-x-0 md:shadow-none ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarCollapsed ? 'md:w-[5.25rem]' : 'md:w-64'}`}>
        <div className={`flex min-h-[5.25rem] items-center gap-3 px-4 py-4 ${sidebarCollapsed ? 'md:justify-center md:px-2' : ''}`}>
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold ${inReportArea ? 'report-brand-mark' : 'bg-white/15 text-white'}`}>S</div>
          <div className={`min-w-0 flex-1 ${sidebarCollapsed ? 'md:hidden' : ''}`}>
            <h1 className="text-sm font-semibold tracking-tight">{inReportArea || isReportOnly || isReportMember ? 'Báo cáo công việc' : 'STEM & Công dân số'}</h1>
            <p className={`mt-0.5 text-xs ${inReportArea ? 'text-indigo-200' : 'text-red-100'}`}>{inReportArea || isReportOnly || isReportMember ? (isReportMember ? 'Công việc được giao' : 'Chuyên môn – Vận hành') : 'Quản lý chương trình học'}</p>
          </div>
          <button type="button" title={sidebarCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'} aria-label={sidebarCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'} onClick={() => setSidebarCollapsed(value => !value)} className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white md:flex">
            <ChevronLeft aria-hidden="true" className={`h-4 w-4 transition-transform ${sidebarCollapsed ? 'rotate-180' : ''}`} />
          </button>
          <button type="button" aria-label="Đóng menu điều hướng" onClick={() => setMobileOpen(false)} className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white md:hidden"><X aria-hidden="true" className="h-5 w-5" /></button>
        </div>
        <nav className="sidebar-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden px-3 pb-4">
          {visibleGroups.map(group => <div key={group.label || 'overview'} className="flex min-w-0 flex-col gap-1">
            {group.label && <div className={`px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60 ${sidebarCollapsed ? 'md:hidden' : ''}`}>{group.label}</div>}
            {group.links.map(l => <NavLink key={l.to} to={l.to} end={'end' in l ? Boolean(l.end) : undefined} title={sidebarCollapsed ? l.label : undefined} onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-white ${sidebarCollapsed ? 'md:justify-center md:px-0' : ''} ${inReportArea ? (isActive ? 'bg-white text-indigo-900 font-semibold shadow-sm' : 'text-indigo-100 hover:bg-white/10 hover:text-white') : (isActive ? 'bg-white text-red-800 font-semibold shadow-sm' : 'text-red-50 hover:bg-white/10 hover:text-white')}`}>
              <NavIcon label={l.label} /><span className={sidebarCollapsed ? 'md:hidden' : ''}>{l.label}</span>
            </NavLink>)}
          </div>)}
        </nav>
        {inReportArea && <div className={`px-3 pb-2 ${sidebarCollapsed ? 'md:px-2' : ''}`}>
          <button type="button" title={`Chuyển sang giao diện ${reportTheme === 'dark' ? 'sáng' : 'tối'}`} aria-label={`Chuyển sang giao diện ${reportTheme === 'dark' ? 'sáng' : 'tối'}`} onClick={() => setReportTheme(theme => theme === 'dark' ? 'light' : 'dark')} className="flex min-h-10 w-full items-center justify-center rounded-lg px-3 py-2 text-indigo-100 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white">
            {reportTheme === 'dark' ? <Sun aria-hidden="true" className="h-[18px] w-[18px] shrink-0"/> : <Moon aria-hidden="true" className="h-[18px] w-[18px] shrink-0"/>}
          </button>
        </div>}
        <div className={`relative border-t border-white/15 px-3 py-3 ${sidebarCollapsed ? 'md:px-2' : ''}`}>
          {accountMenuOpen && <div className={`absolute bottom-full left-4 right-4 mb-2 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 shadow-xl ${sidebarCollapsed ? 'md:bottom-0 md:left-full md:right-auto md:mb-0 md:ml-2 md:w-60' : 'md:left-0 md:right-0'} ${inReportArea ? 'report-account-popover' : ''}`}>
            {isAdmin && <>
              <p className={`px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider ${inReportArea && reportTheme === 'dark' ? 'text-slate-300' : 'text-slate-500'}`}>Chuyển khu vực</p>
              <Link to="/" onClick={() => { setAccountMenuOpen(false); setMobileOpen(false) }} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${!inReportArea ? 'bg-red-50 font-semibold text-red-800' : inReportArea && reportTheme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}>
                <School aria-hidden="true" className="h-4 w-4 shrink-0"/>Trường học
              </Link>
              <NavLink to="/reports" onClick={() => { setAccountMenuOpen(false); setMobileOpen(false) }} className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-indigo-50 font-semibold text-indigo-800' : inReportArea && reportTheme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}>
                <FileBarChart2 aria-hidden="true" className="h-4 w-4 shrink-0"/>Báo cáo
              </NavLink>
              <div className={`my-1.5 border-t ${inReportArea && reportTheme === 'dark' ? 'border-white/10' : 'border-slate-200'}`} />
            </>}
            <NavLink to="/settings" onClick={() => setAccountMenuOpen(false)} className={({ isActive }) => `block rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-red-50 font-semibold text-red-800' : 'hover:bg-slate-100'}`}>
              Dữ liệu · Nguồn dữ liệu backend
            </NavLink>
            <button className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50" onClick={() => { setAccountMenuOpen(false); window.dispatchEvent(new Event('stem-api-logout')) }}>
              Đăng xuất
            </button>
          </div>}
          <div title={sidebarCollapsed ? displayName : undefined} className={`flex min-w-0 items-center gap-2 rounded-full py-2 pl-2 pr-2 shadow-sm ${inReportArea ? 'report-account-row' : 'bg-slate-950/80 text-white'} ${sidebarCollapsed ? 'md:justify-center md:rounded-2xl md:px-1' : ''}`}>
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-semibold ${sidebarCollapsed ? 'md:hidden' : ''}`} aria-hidden="true">{displayName.trim().charAt(0).toLocaleUpperCase()}</div>
            {sidebarCollapsed && <button type="button" title="Tài khoản, dữ liệu và đăng xuất" aria-label="Mở menu tài khoản" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)} className="relative hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white md:flex">
              {displayName.trim().charAt(0).toLocaleUpperCase()}
              <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-slate-900 bg-slate-700 text-slate-100"><MoreHorizontal className="h-3 w-3"/></span>
            </button>}
            <div className={`min-w-0 flex-1 ${sidebarCollapsed ? 'md:hidden' : ''}`}>
              <p className="truncate text-xs font-semibold">{displayName}</p>
              <p className="truncate text-[10px] text-slate-300">{currentUser?.email || 'Đang dùng dữ liệu backend'}</p>
            </div>
            <button type="button" title="Tài khoản, dữ liệu và đăng xuất" aria-label="Mở menu tài khoản" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-slate-300 hover:bg-white/10 hover:text-white ${sidebarCollapsed ? 'md:hidden' : ''}`}>
              <MoreHorizontal aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className={`sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:hidden ${inReportArea ? 'report-mobile-header' : ''}`}>
          <button type="button" aria-label="Mở menu điều hướng" onClick={() => setMobileOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"><Menu aria-hidden="true" className="h-5 w-5" /></button>
          <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{inReportArea || isReportOnly || isReportMember ? 'Báo cáo công việc' : 'STEM & Công dân số'}</p><p className="text-[11px] text-slate-500">{inReportArea || isReportOnly || isReportMember ? (isReportMember ? 'Công việc được giao' : 'Chuyên môn – Vận hành') : 'Quản lý chương trình học'}</p></div>
        </header>
        <main className={inReportArea ? 'report-theme min-w-0 p-4 sm:p-5 lg:p-6 2xl:p-8' : 'min-w-0 p-4 sm:p-5 lg:p-6 2xl:p-8'}><div className="mx-auto w-full max-w-7xl">{syncError && <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{syncError}</div>}<Outlet /></div></main>
      </div>
      <ToastViewport />
      <ConfirmDialogHost />
    </div>
  )
}
