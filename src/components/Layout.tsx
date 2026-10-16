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
    <div className="min-h-screen md:flex">
      <aside className="bg-brand text-white md:w-60 md:min-h-screen p-4">
        <h1 className="text-lg font-semibold mb-4">STEM &amp; Công dân số</h1>
        <nav className="flex md:flex-col gap-3 flex-wrap">
          {groups.map(group => <div key={group.label || 'overview'} className="flex md:flex-col gap-1">
            {group.label && <div className="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-white/65">{group.label}</div>}
            {group.links.map(l => <NavLink key={l.to} to={l.to} end={'end' in l ? l.end : undefined}
              className={({ isActive }) => `rounded px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-white ${isActive ? 'bg-white text-brand font-medium' : 'hover:bg-white/15'}`}>
              {l.label}
            </NavLink>)}
          </div>)}
        </nav>
      </aside>
      <main className="flex-1 p-6 max-w-6xl"><Outlet /></main>
    </div>
  )
}
