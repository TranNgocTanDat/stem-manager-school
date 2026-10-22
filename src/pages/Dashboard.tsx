import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { registrationStats, sum, type Count } from '../stores/stats'
import ProgressBar from '../components/ProgressBar'
import { annKey, reportableWeeks } from '../stores/schedule'
import { mondayOf, todayISO, addDays, fmtDM, fmtDMY } from '../utils/dates'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import { Badge } from '../components/ui/badge'
import { Button, buttonVariants } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { Progress } from '../components/ui/progress'

const PAGE_SIZE = 10

function SystemProgressCard({ title, count, accent }: { title: string; count: Count; accent: 'red' | 'slate' }) {
  const percent = count.total ? Math.round(count.done / count.total * 100) : 0
  const remaining = Math.max(0, count.total - count.done - count.doing)
  const accentText = accent === 'red' ? 'text-red-700' : 'text-slate-700'

  return (
    <Card className="h-full overflow-hidden">
      <CardContent className="p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <span className={`shrink-0 text-2xl font-bold tabular-nums ${accentText}`}>
            {count.total ? `${percent}%` : '—'}
          </span>
        </div>
        <Progress value={percent} className="h-3" aria-label={`Tiến độ ${title}`} />
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-emerald-50 px-2 py-2">
            <div className="text-base font-semibold tabular-nums text-emerald-700">{count.done}</div>
            <div className="text-xs text-slate-600">Đã xong</div>
          </div>
          <div className="rounded-lg bg-amber-50 px-2 py-2">
            <div className="text-base font-semibold tabular-nums text-amber-700">{count.doing}</div>
            <div className="text-xs text-slate-600">Đang học</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-2">
            <div className="text-base font-semibold tabular-nums text-slate-700">{remaining}</div>
            <div className="text-xs text-slate-600">Chưa học</div>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">{count.done} / {count.total} bài đã hoàn thành</p>
      </CardContent>
    </Card>
  )
}

export default function Dashboard() {
  const [page, setPage] = useState(1)
  const { schools, registrations, stemPlans, digitalPlans, progress, announcements, schoolClosures, holidays } = useAppStore()
  const stats = useMemo(() => registrations.map(r => ({ r, ...registrationStats(r, stemPlans, digitalPlans, progress) })), [registrations, stemPlans, digitalPlans, progress])
  const zero = { done: 0, doing: 0, total: 0 }
  const stemAll = stats.reduce((a, s) => sum(a, s.stem), zero)
  const digitalAll = stats.reduce((a, s) => sum(a, s.digital), zero)

  const schoolServices = useMemo(() => {
    const bySchool = new Map<string, { stem: boolean; digital: boolean }>()
    registrations.forEach(reg => {
      const flags = bySchool.get(reg.schoolId) ?? { stem: false, digital: false }
      flags.stem ||= !!reg.stem
      flags.digital ||= !!reg.digital
      bySchool.set(reg.schoolId, flags)
    })
    return schools.map(school => ({ school, ...(bySchool.get(school.id) ?? { stem: false, digital: false }) }))
  }, [schools, registrations])
  const cards: [string, number][] = [
    ['Tổng số trường', schools.length],
    ['Chỉ STEM', schoolServices.filter(s => s.stem && !s.digital).length],
    ['Chỉ Công dân số', schoolServices.filter(s => s.digital && !s.stem).length],
    ['Cả hai chương trình', schoolServices.filter(s => s.stem && s.digital).length],
  ]
  const today = todayISO()
  const currentWeek = mondayOf(today)
  const nextWeek = addDays(currentWeek, 7)
  const unannounced = useMemo(() => {
    const schoolById = new Map(schools.map(school => [school.id, school]))
    const announcementKeys = new Set(announcements.map(announcement => announcement.key))
    return registrations.flatMap(r => {
      const school = schoolById.get(r.schoolId)
      if (!school) return []
      return (['stem', 'digital'] as const).flatMap(service => r[service]
        ? reportableWeeks(r, service, stemPlans, digitalPlans, announcements, schoolClosures, holidays)
          .filter(w => w.items.length > 0 && !announcementKeys.has(annKey(r.id, service, w.weekStart)))
          .map(week => ({ r, school, service, week, program: service === 'stem' ? stemProgramLabels(r.stem!) : PROGRAM_LABEL[r.digital!.program] }))
        : [])
    }).sort((a, b) => a.week.weekStart.localeCompare(b.week.weekStart))
  }, [registrations, schools, stemPlans, digitalPlans, announcements, schoolClosures, holidays])
  const nextWeekTasks = unannounced.filter(task => task.week.weekStart === nextWeek && today <= addDays(task.week.weekStart, -4))
  const urgentTasks = unannounced.filter(task => today > addDays(task.week.weekStart, -4))
  const nextWeekHasUrgent = urgentTasks.some(task => task.week.weekStart === nextWeek)
  const pageCount = Math.max(1, Math.ceil(stats.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visibleStats = stats.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const firstVisible = stats.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0
  const lastVisible = Math.min(currentPage * PAGE_SIZE, stats.length)

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Tổng quan</h2>
        <p className="mt-1 text-sm text-slate-600">Tình hình trường học, công việc cần báo và tiến độ chương trình.</p>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
        {cards.map(([label, n]) => (
          <Card key={label} className="h-full">
            <CardContent className="flex min-h-28 h-full flex-col justify-between p-4 sm:p-5">
              <div className="text-3xl font-bold leading-none tabular-nums text-red-700">{n}</div>
              <div className="mt-3 text-sm font-medium leading-5 text-slate-600">{label}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <section aria-label="Công việc cần xử lý" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
        <Card className="h-full">
          <CardContent className="flex h-full flex-col p-4 sm:p-5">
            <div className="mb-3 flex min-h-14 items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">Việc cần xử lý</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">Bài của tuần kế tiếp, hoàn thành trước thứ Năm.</p>
              </div>
              <Badge variant="secondary" className="shrink-0">{nextWeekTasks.length}</Badge>
            </div>
            <p className="mb-2 text-sm text-slate-600">Tuần {fmtDM(nextWeek)} – {fmtDMY(addDays(nextWeek, 4))}</p>
            {nextWeekTasks.length ? <>
              <ul className="divide-y divide-slate-100">
                {nextWeekTasks.slice(0, 4).map(({ r, school, service, week, program }) => <li key={`${r.id}:${service}:${week.weekStart}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 leading-5"><b>{school.name}</b><span className="text-slate-600"> · {service === 'stem' ? 'STEM' : 'Công dân số'} · {program}</span></span>
                  <Link className="shrink-0 font-medium text-red-700 hover:underline" to="/announcements?view=NEXT_WEEK">Báo bài</Link>
                </li>)}
              </ul>
              {nextWeekTasks.length > 4 && <p className="mt-2 text-xs text-slate-500">Còn {nextWeekTasks.length - 4} mục khác trong tuần.</p>}
            </> : <p className="py-3 text-sm leading-5 text-slate-500">{nextWeekHasUrgent ? 'Đã quá hạn thứ Năm; mục chưa báo đã chuyển sang cảnh báo cần hoàn thành gấp.' : 'Không có mục cần báo cho tuần kế tiếp.'}</p>}
            <div className="mt-auto border-t border-slate-100 pt-3">
              <Link className="text-sm font-medium text-red-700 hover:underline" to="/announcements">Mở lịch &amp; báo bài →</Link>
            </div>
          </CardContent>
        </Card>

        <Card className="h-full border-red-200 bg-red-50/70">
          <CardContent className="flex h-full flex-col p-4 sm:p-5">
            <div className="mb-3 flex min-h-14 items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-red-900">Cảnh báo cần hoàn thành gấp</h3>
                <p className="mt-1 text-sm leading-5 text-red-800">Các mục chưa báo sau hạn thứ Năm.</p>
              </div>
              <Badge variant="destructive" className="shrink-0">{urgentTasks.length}</Badge>
            </div>
            {urgentTasks.length ? <>
              <ul className="divide-y divide-red-200">
                {urgentTasks.slice(0, 4).map(({ r, school, service, week }) => <li key={`${r.id}:${service}:${week.weekStart}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm text-red-950">
                  <span className="min-w-0 leading-5"><b>{school.name}</b><span className="text-red-800"> · {service === 'stem' ? 'STEM' : 'Công dân số'} · {fmtDM(week.weekStart)}–{fmtDMY(week.weekEnd)}</span></span>
                  <Link className="shrink-0 font-medium text-red-800 hover:underline" to="/announcements?view=URGENT">Báo gấp</Link>
                </li>)}
              </ul>
              {urgentTasks.length > 4 && <p className="mt-2 text-xs text-red-800">Còn {urgentTasks.length - 4} mục cần xử lý gấp.</p>}
            </> : <p className="py-3 text-sm leading-5 text-red-800">Chưa có mục nào quá hạn.</p>}
            <div className="mt-auto border-t border-red-200 pt-3">
              <Link className="text-sm font-medium text-red-800 hover:underline" to="/announcements?view=URGENT">Xem tất cả cảnh báo →</Link>
            </div>
          </CardContent>
        </Card>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link className={buttonVariants()} to="/schools">Quản lý trường</Link>
        <Link className={buttonVariants({ variant: 'outline' })} to="/announcements">Lịch &amp; báo bài</Link>
      </div>

      <section aria-labelledby="system-progress-title">
        <div className="mb-3">
          <h3 id="system-progress-title" className="text-lg font-semibold text-slate-900">Tiến độ toàn hệ thống</h3>
          <p className="mt-1 text-sm text-slate-600">Tổng hợp số bài đã hoàn thành, đang học và chưa bắt đầu.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SystemProgressCard title="STEM" count={stemAll} accent="red" />
          <SystemProgressCard title="Công dân số" count={digitalAll} accent="slate" />
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Tiến độ theo trường</h3>
            <p className="mt-1 text-sm text-slate-600">Mỗi trang hiển thị tối đa {PAGE_SIZE} trường.</p>
          </div>
          <Badge variant="outline">{stats.length} đăng ký</Badge>
        </div>
        <Card className="overflow-hidden">
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[720px] bg-white text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Trường</th>
                  <th className="px-4 py-3 font-semibold">Năm học</th>
                  <th className="px-4 py-3 font-semibold">STEM</th>
                  <th className="px-4 py-3 font-semibold">Công dân số</th>
                </tr>
              </thead>
              <tbody>
                {visibleStats.map(({ r, stem, digital }) => {
                  const school = schools.find(s => s.id === r.schoolId)
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-middle hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium"><Link className="text-red-700 hover:underline" to={`/schools/${r.schoolId}`}>{school?.name ?? 'Trường không còn trong danh sách'}</Link></td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{r.academicYear}</td>
                      <td className="px-4 py-3">{r.stem ? <ProgressBar c={stem} /> : <span className="text-slate-400">Không đăng ký</span>}</td>
                      <td className="px-4 py-3">{r.digital ? <ProgressBar c={digital} /> : <span className="text-slate-400">Không đăng ký</span>}</td>
                    </tr>
                  )
                })}
                {stats.length === 0 && <tr><td className="p-6 text-center text-slate-500" colSpan={4}>Chưa có đăng ký nào. Vào Trường học để đăng ký chương trình.</td></tr>}
              </tbody>
            </table>
          </CardContent>
          {stats.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
            <p className="text-sm text-slate-600">Hiển thị {firstVisible}–{lastVisible} / {stats.length} đăng ký</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Trước</Button>
              <span className="min-w-20 text-center text-sm tabular-nums text-slate-600">Trang {currentPage} / {pageCount}</span>
              <Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))}>Sau</Button>
            </div>
          </div>}
        </Card>
      </section>
    </div>
  )
}
