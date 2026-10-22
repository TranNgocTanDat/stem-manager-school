import type { ReactNode } from 'react'

export function Spinner({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} />
}

export function SectionLoading({ label = 'Đang tải dữ liệu…' }: { label?: string }) {
  return <div role="status" aria-live="polite" className="flex min-h-32 items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
    <Spinner className="text-red-700" />{label}
  </div>
}

export function TableSkeleton({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return <div role="status" aria-label="Đang tải danh sách" aria-busy="true" className="overflow-hidden rounded-lg border border-slate-200 bg-white">
    <div className="grid gap-4 bg-slate-50 px-4 py-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {Array.from({ length: columns }, (_, index) => <SkeletonBlock key={index} className="h-3 w-3/4" />)}
    </div>
    {Array.from({ length: rows }, (_, row) => <div key={row} className="grid gap-4 border-t border-slate-100 px-4 py-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {Array.from({ length: columns }, (_, column) => <SkeletonBlock key={column} className={`h-4 ${column === 0 ? 'w-4/5' : 'w-2/3'}`} />)}
    </div>)}
  </div>
}

function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-slate-200/80 ${className}`} />
}

export function SchoolsListSkeleton() {
  return <div role="status" aria-label="Đang tải danh sách trường" aria-busy="true" className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
    {Array.from({ length: 6 }, (_, index) => <div key={index} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-red-100 bg-red-50 p-4"><SkeletonBlock className="h-5 w-2/3 bg-red-200/70" /><SkeletonBlock className="mt-2 h-3 w-1/2 bg-red-100" /></div>
      <div className="space-y-4 p-4"><SkeletonBlock className="h-6 w-28" /><SkeletonBlock className="h-3 w-full" /><SkeletonBlock className="h-3 w-4/5" /><SkeletonBlock className="h-12 w-full" /><div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><SkeletonBlock className="h-8 w-16" /><SkeletonBlock className="h-8 w-14" /></div></div>
    </div>)}
  </div>
}

export function DashboardSkeleton() {
  return <div role="status" aria-label="Đang tải tổng quan" aria-busy="true" className="space-y-6">
    <div><SkeletonBlock className="h-8 w-40" /><SkeletonBlock className="mt-2 h-4 w-80 max-w-full" /></div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <SkeletonBlock key={i} className="h-28 rounded-xl" />)}</div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{Array.from({ length: 2 }, (_, i) => <SkeletonBlock key={i} className="h-64 rounded-xl" />)}</div>
    <div><SkeletonBlock className="mb-3 h-6 w-48" /><div className="grid grid-cols-1 gap-4 md:grid-cols-2"><SkeletonBlock className="h-48 rounded-xl" /><SkeletonBlock className="h-48 rounded-xl" /></div></div>
    <SkeletonBlock className="h-64 rounded-xl" />
  </div>
}

export function AppLoadingScreen({ children }: { children?: ReactNode }) {
  return <main role="status" aria-live="polite" aria-label="Đang mở ứng dụng" className="min-h-screen bg-slate-50 p-4 sm:p-8">
    <div className="mx-auto flex max-w-7xl items-center gap-3 border-b border-slate-200 pb-5">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-red-700 font-bold text-white">S</span>
      <span><b className="block text-sm text-slate-900">STEM &amp; Công dân số</b><span className="mt-0.5 block text-xs text-slate-500">Đang tải dữ liệu hệ thống…</span></span>
      <Spinner className="ml-auto text-red-700" />
    </div>
    <div className="mx-auto mt-6 max-w-7xl">{children}</div>
  </main>
}
