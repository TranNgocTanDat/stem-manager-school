import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { schoolActions } from '../stores/actions'
import { digitalLessonsOf, lessonsOfCourse, stemEvents, stemProgramLabels, levelLabel } from '../data/catalog'
import SchoolForm from '../components/SchoolForm'
import type { LessonProgress, School, StemPlanItem, TermNo } from '../types'
import { assignedLessonsForTerm } from '../stores/stats'
import { weeksForTerm } from '../utils/dates'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Progress } from '../components/ui/progress'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Select } from '../components/ui/select'
import { confirmDialog } from '../components/ui/confirm-dialog'

type Filter = 'ALL' | 'STEM' | 'DIGITAL' | 'BOTH' | 'NONE'
type LessonCount = { done: number; total: number }

const TERMS: TermNo[] = [1, 2, 3, 4]
const PAGE_SIZE = 12

function countStemTerm(plans: StemPlanItem[], term: TermNo, progress: LessonProgress[], termLength = 9): LessonCount {
  let done = 0, total = 0
  for (const assignment of assignedLessonsForTerm(plans, term, termLength, stemEvents)) {
    for (const lesson of assignment.lessons) {
      total++
      if (progress.some(item => item.key === assignment.plan.id + ':' + lesson.id && item.status === 'DONE')) done++
    }
  }
  return { done, total }
}


function countDigital(registrationId: string, program: 'KDC' | 'ETECH', grade: number, plans: ReturnType<typeof useAppStore.getState>['digitalPlans'], progress: LessonProgress[]): LessonCount {
  const plan = plans.find(item => item.registrationId === registrationId && item.grade === grade)
  const lessons = digitalLessonsOf(program, grade)
  return {
    total: lessons.length,
    done: plan ? lessons.filter(lesson => progress.some(item => item.key === `${plan.id}:${lesson.id}` && item.status === 'DONE')).length : 0,
  }
}

function TermProgressGrid({ terms }: { terms: LessonCount[] }) {
  return <div className="mt-3 grid grid-cols-4 gap-1.5">
    {terms.map((count, index) =>
      <div key={index} className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2">
        <div className="text-[11px] font-semibold text-slate-600">HP{index + 1}</div>
        <div className="mt-1 whitespace-nowrap text-xs font-semibold tabular-nums text-slate-800">{count.total ? `${count.done}/${count.total} bài` : 'Chưa lập'}</div>
      </div>
    )}
  </div>
}

export default function Schools() {
  const { schools, registrations, regions, stemPlans, digitalPlans, progress } = useAppStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [regionFilter, setRegionFilter] = useState('ALL')
  const [page, setPage] = useState(1)
  const [form, setForm] = useState<{ school?: School } | null>(null)
  const [deletingSchoolId, setDeletingSchoolId] = useState<string | null>(null)

  const rows = [...schools].sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true })).map(s => {
    const regs = registrations.filter(x => x.schoolId === s.id)
    return { s, regs, stem: regs.some(x => x.stem), digital: regs.some(x => x.digital), region: regions.find(area => area.id === s.regionId) }
  }).filter(({ s, stem, digital }) => {
    const text = (s.name + s.code).toLowerCase().includes(q.toLowerCase())
    const f = filter === 'ALL' || (filter === 'STEM' && stem) || (filter === 'DIGITAL' && digital) || (filter === 'BOTH' && stem && digital) || (filter === 'NONE' && !stem && !digital)
    return text && f && (regionFilter === 'ALL' || s.regionId === regionFilter)
  })
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visibleRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const firstVisible = rows.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0
  const lastVisible = Math.min(currentPage * PAGE_SIZE, rows.length)

  const remove = async (s: School) => {
    if (!await confirmDialog({ title: 'Xóa trường học?', description: `Trường “${s.name}” sẽ bị xóa. Hãy xóa các đăng ký của trường trước nếu hệ thống yêu cầu.`, confirmLabel: 'Xóa trường' })) return
    setDeletingSchoolId(s.id)
    try { await schoolActions.remove(s.id) } finally { setDeletingSchoolId(null) }
  }
  const schoolCount = schools.length
  const stemCount = schools.filter(s => registrations.some(r => r.schoolId === s.id && r.stem)).length
  const digitalCount = schools.filter(s => registrations.some(r => r.schoolId === s.id && r.digital)).length
  const hasActiveFilters = q.trim() !== '' || filter !== 'ALL' || regionFilter !== 'ALL'

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-red-700 via-red-600 to-rose-500 p-6 text-white shadow-lg shadow-red-900/10 sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border-[36px] border-white/10" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-red-100">Quản lý hệ thống</p>
            <h2 className="text-3xl font-bold tracking-tight">Trường học</h2>
            <p className="mt-2 max-w-xl text-sm text-red-50">Theo dõi chương trình và tiến độ bài học của từng trường.</p>
          </div>
          <Button variant="secondary" className="bg-white text-red-700 hover:bg-red-50" onClick={() => setForm({})}><span className="text-lg leading-none">+</span> Thêm trường</Button>
        </div>
        <div className="relative mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: 'Tổng số trường', value: schoolCount },
            { label: 'Đang học STEM', value: stemCount },
            { label: 'Đang học Công dân số', value: digitalCount },
          ].map(item => <div key={item.label} className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur-sm">
            <div className="text-xs text-red-100">{item.label}</div><div className="mt-1 text-2xl font-bold">{item.value}</div>
          </div>)}
        </div>
      </section>

      <Card className="border-slate-200/80 shadow-sm">
        <CardContent className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Tìm kiếm &amp; bộ lọc</h3>
              <p className="mt-0.5 text-xs text-slate-500">Danh sách xếp theo mã trường; trường mới sẽ nằm cuối. Thu hẹp theo tên, khu vực hoặc chương trình.</p>
            </div>
            {hasActiveFilters && <Button variant="ghost" size="sm" className="text-red-700" onClick={() => { setQ(''); setRegionFilter('ALL'); setFilter('ALL'); setPage(1) }}>Xóa bộ lọc</Button>}
          </div>
          <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(190px,1fr)_minmax(210px,1fr)]">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Tìm trường</span>
              <span className="relative block">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400">
                  <circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" />
                  <path d="m15.5 15.5 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <Input className="pl-10 pr-10" placeholder="Nhập tên hoặc mã trường" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
                {q && <button type="button" aria-label="Xóa từ khóa tìm kiếm" className="absolute right-3 top-1/2 -translate-y-1/2 text-lg leading-none text-slate-400 hover:text-slate-700" onClick={() => { setQ(''); setPage(1) }}>×</button>}
              </span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Khu vực</span>
              <span className="relative block">
                <Select aria-label="Lọc theo khu vực" className="pr-9" value={regionFilter} onChange={e => { setRegionFilter(e.target.value); setPage(1) }}>
                  <option value="ALL">Tất cả khu vực</option>{regions.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
                <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span>
              </span>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Chương trình</span>
              <span className="relative block">
                <Select aria-label="Lọc theo chương trình" className="pr-9" value={filter} onChange={e => { setFilter(e.target.value as Filter); setPage(1) }}>
                  <option value="ALL">Tất cả chương trình</option><option value="STEM">Có STEM</option><option value="DIGITAL">Có Công dân số</option>
                  <option value="BOTH">Cả hai chương trình</option><option value="NONE">Chưa đăng ký</option>
                </Select>
                <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▼</span>
              </span>
            </label>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <div><h3 className="text-lg font-semibold text-slate-900">Danh sách trường</h3><p className="mt-0.5 text-sm text-slate-500">{rows.length} trường phù hợp · {PAGE_SIZE} trường mỗi trang</p></div>
      </div>

      {rows.length ? <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {visibleRows.map(({ s, regs, stem, digital, region }) => {
          const stemReg = regs.filter(r => r.stem).sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0]
          const digitalReg = regs.filter(r => r.digital).sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0]
          const representativeGrade = stemReg?.stem?.grades[0]
          const plans = stemReg && representativeGrade !== undefined
            ? stemPlans.filter(plan => plan.registrationId === stemReg.id && plan.grade === representativeGrade)
            : []
          const stemTerms = TERMS.map(term => countStemTerm(plans, term, progress, weeksForTerm(term, stemReg?.stem?.termWeeks)))
          const totalStem = stemTerms.reduce((total, count) => ({ done: total.done + count.done, total: total.total + count.total }), { done: 0, total: 0 })
          const digitalGrade = digitalReg?.digital?.grades[0]
          const digitalTotal = digitalReg?.digital && digitalGrade !== undefined
            ? countDigital(digitalReg.id, digitalReg.digital.program, digitalGrade, digitalPlans, progress)
            : { done: 0, total: 0 }
          const pct = totalStem.total ? Math.round(totalStem.done / totalStem.total * 100) : 0
          const digitalPct = digitalTotal.total ? Math.round(digitalTotal.done / digitalTotal.total * 100) : 0
          return <Card key={s.id} className="group flex h-full flex-col overflow-hidden border-slate-200 transition duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-950/5">
            <CardHeader className="border-b border-red-800 bg-gradient-to-r from-red-700 via-red-600 to-rose-600 pb-4 text-white">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="truncate text-base"><Link className="text-white hover:text-red-100" to={`/schools/${s.id}`}>{s.name}</Link></CardTitle>
                  <p className="mt-1 text-xs text-red-100">{s.code} <span className="px-1 text-red-200">·</span> {region?.name ?? 'Chưa phân khu'} <span className="px-1 text-red-200">·</span> {levelLabel(s.level)}</p>
                </div>
                <Button aria-label={`Mở ${s.name}`} title="Mở chi tiết" variant="outline" size="icon" className="h-8 w-8 rounded-full border-white/70 bg-white text-red-700 px-0 py-0 hover:bg-red-50" onClick={() => nav(`/schools/${s.id}`)}>↗</Button>
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col pt-3">
              <div className="mb-4 flex flex-wrap gap-1.5">
                {stemReg?.stem && <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">STEM · {stemProgramLabels(stemReg.stem)}</span>}
                {digitalReg?.digital && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">CDS · {digitalReg.digital.program}</span>}
                {!stem && !digital && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">Chưa đăng ký</span>}
              </div>
              <div className="space-y-4">
              {stem && <section>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">STEM · khối {representativeGrade} đại diện</span><span className="font-medium text-slate-500">{totalStem.done}/{totalStem.total} bài · {pct}%</span>
                </div>
                <Progress value={pct} className="h-2" />
                <TermProgressGrid terms={stemTerms} />
              </section>}
              {digitalReg?.digital && <section>
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-rose-800">Công dân số · khối {digitalGrade} đại diện</span>
                  <span className="shrink-0 tabular-nums text-rose-700">{digitalTotal.done}/{digitalTotal.total} bài</span>
                </div>
                <Progress value={digitalPct} className="h-2 bg-rose-100" aria-label={`Công dân số: ${digitalTotal.done} trên ${digitalTotal.total} bài`} />
              </section>}
              {!stem && !digital && <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500">Trường chưa đăng ký chương trình.</p>}
              </div>
              <div className="mt-auto flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <Button variant="ghost" size="sm" onClick={() => setForm({ school: s })}>Chỉnh sửa</Button>
                <Button variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" loading={deletingSchoolId === s.id} loadingText="Đang xóa…" onClick={() => void remove(s)}>Xóa</Button>
              </div>
            </CardContent>
          </Card>
        })}
      </div> : <Card><CardContent className="p-10 text-center"><p className="font-semibold text-slate-700">Không có trường phù hợp</p><p className="mt-1 text-sm text-slate-500">Thử bỏ bộ lọc hoặc thay đổi từ khóa tìm kiếm.</p></CardContent></Card>}

      {rows.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <p className="text-sm text-slate-600">Hiển thị {firstVisible}–{lastVisible} / {rows.length} trường</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Trước</Button>
          <span className="min-w-20 text-center text-sm tabular-nums text-slate-600">Trang {currentPage} / {pageCount}</span>
          <Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))}>Sau</Button>
        </div>
      </div>}

      {form && <SchoolForm school={form.school} regions={regions} levelLocked={!!form.school && registrations.some(r => r.schoolId === form.school!.id)} onClose={() => setForm(null)} onSave={async d => {
        if (form.school) { if (await schoolActions.edit(form.school.id, d)) setForm(null) }
        else { const id = await schoolActions.add(d); if (id) { setForm(null); nav(`/schools/${id}`) } }
      }} />}
    </div>
  )
}
