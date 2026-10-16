import { Link } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { registrationStats, sum } from '../stores/stats'
import ProgressBar from '../components/ProgressBar'
import { annKey, reportableWeeks } from '../stores/schedule'
import { mondayOf, todayISO, addDays, fmtDM, fmtDMY } from '../utils/dates'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'

export default function Dashboard() {
  const { schools, registrations, stemPlans, digitalPlans, progress, announcements, schoolClosures } = useAppStore()
  const stats = registrations.map(r => ({ r, ...registrationStats(r, stemPlans, digitalPlans, progress) }))
  const zero = { done: 0, doing: 0, total: 0 }
  const stemAll = stats.reduce((a, s) => sum(a, s.stem), zero)
  const digitalAll = stats.reduce((a, s) => sum(a, s.digital), zero)

  const schoolServices = schools.map(s => {
    const regs = registrations.filter(r => r.schoolId === s.id)
    return { school: s, stem: regs.some(r => !!r.stem), digital: regs.some(r => !!r.digital) }
  })
  const cards: [string, number][] = [
    ['Tổng số trường', schools.length],
    ['Chỉ STEM', schoolServices.filter(s => s.stem && !s.digital).length],
    ['Chỉ Công dân số', schoolServices.filter(s => s.digital && !s.stem).length],
    ['Cả hai', schoolServices.filter(s => s.stem && s.digital).length],
  ]
  const today = todayISO()
  const currentWeek = mondayOf(today)
  const nextWeek = addDays(currentWeek, 7)
  const unannounced = registrations.flatMap(r => {
    const school = schools.find(s => s.id === r.schoolId)
    if (!school) return []
    return (['stem', 'digital'] as const).flatMap(service => r[service]
      ? reportableWeeks(r, service, stemPlans, digitalPlans, announcements, schoolClosures)
        .filter(w => w.items.length > 0 && !announcements.some(a => a.key === annKey(r.id, service, w.weekStart)))
        .map(week => ({ r, school, service, week, program: service === 'stem' ? stemProgramLabels(r.stem!) : PROGRAM_LABEL[r.digital!.program] }))
      : [])
  }).sort((a, b) => a.week.weekStart.localeCompare(b.week.weekStart))
  const nextWeekTasks = unannounced.filter(task => task.week.weekStart === nextWeek && today <= addDays(task.week.weekStart, -4))
  const urgentTasks = unannounced.filter(task => today > addDays(task.week.weekStart, -4))
  const nextWeekHasUrgent = urgentTasks.some(task => task.week.weekStart === nextWeek)

  return (
    <div>
      <h2 className="text-2xl font-semibold mb-4">Tổng quan</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {cards.map(([label, n]) => (
          <div key={label} className="bg-white border border-slate-200 rounded p-4">
            <div className="text-3xl font-semibold text-brand">{n}</div><div className="text-sm text-slate-600">{label}</div>
          </div>
        ))}
      </div>

      <section className="bg-white border border-slate-200 rounded p-4 mb-6">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <div><h3 className="font-semibold">Việc cần xử lý</h3><p className="text-sm text-slate-600">Chỉ hiển thị bài của tuần kế tiếp; hạn báo là hết thứ Năm tuần này.</p></div>
          <Link className="text-sm text-brand hover:underline" to="/announcements">Mở lịch &amp; báo bài →</Link>
        </div>
        {nextWeekTasks.length ? <>
          <p className="text-sm mb-2"><b>{nextWeekTasks.length}</b> mục cần báo cho tuần {fmtDM(nextWeek)} – {fmtDMY(addDays(nextWeek, 4))}</p>
          <ul className="divide-y divide-slate-100">
            {nextWeekTasks.slice(0, 4).map(({ r, school, service, week, program }) => <li key={`${r.id}:${service}:${week.weekStart}`} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span><b>{school.name}</b> · {service === 'stem' ? 'STEM' : 'Công dân số'} · {program} · {week.label}</span>
              <Link className="text-brand whitespace-nowrap" to="/announcements?view=NEXT_WEEK">Báo bài</Link>
            </li>)}
          </ul>
          {nextWeekTasks.length > 4 && <p className="text-xs text-slate-500 mt-2">Còn {nextWeekTasks.length - 4} mục khác trong tuần này.</p>}
        </> : <p className="text-sm text-slate-500">{nextWeekHasUrgent ? 'Đã qua hạn thứ Năm; mục chưa báo của tuần kế tiếp đã chuyển sang cảnh báo cần hoàn thành gấp.' : 'Không có mục cần báo cho tuần kế tiếp theo các lịch hiện tại.'}</p>}
      </section>

      <section className="bg-red-50 border border-red-200 rounded p-4 mb-6">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
          <div><h3 className="font-semibold text-red-800">Cảnh báo cần hoàn thành gấp</h3><p className="text-sm text-red-700">Các mục chưa báo sau hạn thứ Năm.</p></div>
          <Link className="text-sm text-red-800 hover:underline" to="/announcements?view=URGENT">Xem cảnh báo →</Link>
        </div>
        {urgentTasks.length ? <ul className="divide-y divide-red-200">
          {urgentTasks.slice(0, 4).map(({ r, school, service, week }) => <li key={`${r.id}:${service}:${week.weekStart}`} className="py-2 flex items-center justify-between gap-3 text-sm text-red-900">
            <span><b>{school.name}</b> · {service === 'stem' ? 'STEM' : 'Công dân số'} · Tuần {fmtDM(week.weekStart)}–{fmtDMY(week.weekEnd)}</span>
            <Link className="font-medium whitespace-nowrap" to="/announcements?view=URGENT">Báo gấp</Link>
          </li>)}
        </ul> : <p className="text-sm text-red-700">Chưa có mục nào quá hạn.</p>}
        {urgentTasks.length > 4 && <p className="text-xs text-red-700 mt-2">Còn {urgentTasks.length - 4} mục cần xử lý gấp.</p>}
      </section>

      <div className="flex gap-2 flex-wrap mb-6">
        <Link className="px-4 py-2 rounded bg-brand text-white text-sm" to="/schools">Quản lý trường</Link>
        <Link className="px-4 py-2 rounded border border-slate-300 bg-white text-sm" to="/announcements">Lịch &amp; báo bài</Link>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded p-4"><div className="font-medium mb-2">Tiến độ STEM toàn hệ thống</div><ProgressBar c={stemAll} /></div>
        <div className="bg-white border border-slate-200 rounded p-4"><div className="font-medium mb-2">Tiến độ Công dân số toàn hệ thống</div><ProgressBar c={digitalAll} /></div>
      </div>

      <h3 className="text-lg font-semibold mb-2">Tiến độ theo trường</h3>
      <div className="overflow-x-auto">
        <table className="w-full bg-white border border-slate-200 text-sm text-left">
          <thead className="bg-slate-100"><tr><th className="p-2">Trường</th><th className="p-2">Năm học</th><th className="p-2">STEM</th><th className="p-2">Công dân số</th></tr></thead>
          <tbody>
            {stats.map(({ r, stem, digital }) => {
              const school = schools.find(s => s.id === r.schoolId)
              return (
                <tr key={r.id} className="border-t border-slate-200 align-top">
                  <td className="p-2"><Link className="text-brand hover:underline" to={`/schools/${r.schoolId}`}>{school?.name}</Link></td>
                  <td className="p-2">{r.academicYear}</td>
                  <td className="p-2">{r.stem ? <ProgressBar c={stem} /> : <span className="text-slate-400">Không đăng ký</span>}</td>
                  <td className="p-2">{r.digital ? <ProgressBar c={digital} /> : <span className="text-slate-400">Không đăng ký</span>}</td>
                </tr>
              )
            })}
            {stats.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={4}>Chưa có đăng ký nào. Vào Trường học để đăng ký chương trình.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
