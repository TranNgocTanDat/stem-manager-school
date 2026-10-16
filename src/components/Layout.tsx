import { NavLink, Outlet } from 'react-router-dom'

const groups = [
  { label: '', links: [{ to: '/', label: 'Tổng quan', end: true }] },
  { label: 'Quản lý', links: [
    { to: '/schools', label: 'Trường học' },
    { to: '/regions', label: 'Khu vực' },
    { to: '/announcements', label: 'Lịch & báo bài' },
  ] },
  { label: 'Chương trình học', links: [
    { to: '/curriculum/stem', label: 'Danh mục STEM' },
    { to: '/curriculum/digital', label: 'Danh mục Công dân số' },
  ] },
  { label: 'Dữ liệu', links: [{ to: '/settings', label: 'Sao lưu & khôi phục' }] },
]
export default function Layout() {
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="border-b border-red-900/10 bg-gradient-to-b from-red-800 to-red-700 text-white md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-b-0 md:p-5">
        <div className="p-4 md:p-0">
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-lg font-bold">S</div>
          <h1 className="text-base font-semibold tracking-tight">STEM &amp; Công dân số</h1>
          <p className="mt-1 text-xs text-red-100">Quản lý chương trình học</p>
        </div>
        <nav className="flex flex-wrap gap-2 px-4 pb-4 md:mt-8 md:flex-col md:gap-5 md:px-0 md:pb-0">
          {groups.map(group => <div key={group.label || 'overview'} className="flex md:flex-col gap-1">
            {group.label && <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">{group.label}</div>}
            {group.links.map(l => <NavLink key={l.to} to={l.to} end={'end' in l ? l.end : undefined}
              className={({ isActive }) => `rounded-lg px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-white ${isActive ? 'bg-white text-red-800 font-semibold shadow-sm' : 'text-red-50 hover:bg-white/10 hover:text-white'}`}>
              {l.label}
            </NavLink>)}
          </div>)}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8"><div className="mx-auto w-full max-w-7xl"><Outlet /></div></main>
    </div>
  )
}
