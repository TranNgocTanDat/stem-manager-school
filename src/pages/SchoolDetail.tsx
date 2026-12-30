import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { schoolActions, registrationActions } from '../stores/actions'
import { PROGRAM_LABEL, gradesOfLevel, levelLabel, stemProgramLabels } from '../data/catalog'
import GradePicker from '../components/GradePicker'
import SchoolForm from '../components/SchoolForm'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { BackLink } from '../components/ui/back-link'
import { Button } from '../components/ui/button'
import { Badge } from '../components/ui/badge'
import { Select } from '../components/ui/select'
import { buttonVariants } from '../components/ui/button'
import { confirmDialog } from '../components/ui/confirm-dialog'
import { ModalCloseButton } from '../components/ui/modal-close-button'
import SchoolClassManagement from '../components/SchoolClassManagement'
import SchoolEquipment from '../components/SchoolEquipment'
import { todayISO } from '../utils/dates'

type Svc = 'stem' | 'digital'
const actionClass = buttonVariants({ variant: 'outline', size: 'sm' })
const primaryClass = buttonVariants({ className: 'px-3.5' })

export default function SchoolDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { schools, registrations, regions } = useAppStore()
  const [editing, setEditing] = useState(false)
  const [gradeEdit, setGradeEdit] = useState<{ regId: string; svc: Svc; value: number[] } | null>(null)
  const [yearFilter, setYearFilter] = useState('ALL')
  const [tab, setTab] = useState<'overview' | 'classes' | 'timetable' | 'equipment'>('overview')
  const [classYear, setClassYear] = useState(() => {
    const today = new Date()
    const start = today.getFullYear() - (today.getMonth() < 7 ? 1 : 0)
    return `${start}-${start + 1}`
  })
  const [timetableDirty, setTimetableDirty] = useState(false)
  const [referenceDate, setReferenceDate] = useState(todayISO)
  const changeTab = async (next: typeof tab) => {
    if (next === tab) return
    if (timetableDirty && !await confirmDialog({ title: 'Chuyển tab?', description: 'Thời khóa biểu chưa lưu sẽ bị bỏ.', confirmLabel: 'Chuyển tab' })) return
    setTimetableDirty(false)
    setTab(next)
  }
  const school = schools.find(s => s.id === id)
  if (!school) return <div className="space-y-3"><p className="text-sm text-slate-600">Không tìm thấy trường.</p><Link className="text-sm font-medium text-red-700 hover:underline" to="/schools">Quay lại danh sách trường</Link></div>
  const allRegs = registrations.filter(r => r.schoolId === school.id).sort((a, b) => b.academicYear.localeCompare(a.academicYear))
  const regs = allRegs.filter(r => yearFilter === 'ALL' || r.academicYear === yearFilter)
  const region = regions.find(r => r.id === school.regionId)?.name ?? 'Chưa phân khu'

  const saveGrades = async () => {
    if (!gradeEdit) return
    const reg = regs.find(r => r.id === gradeEdit.regId)
    if (!reg) return
    const removed = (reg[gradeEdit.svc]?.grades ?? []).filter(g => !gradeEdit.value.includes(g))
    if (removed.length && !await confirmDialog({ title: 'Bỏ khối lớp khỏi chương trình?', description: `Bỏ lớp ${removed.join(', ')} sẽ xóa kế hoạch và tiến độ của các lớp này.`, confirmLabel: 'Bỏ khối lớp' })) return
    registrationActions.setGrades(gradeEdit.regId, gradeEdit.svc, gradeEdit.value)
    setGradeEdit(null)
  }
  const removeRegistration = async (registrationId: string) => {
    if (!await confirmDialog({ title: 'Xóa đăng ký chương trình?', description: 'Đăng ký cùng kế hoạch và tiến độ đi kèm sẽ bị xóa khỏi năm học này.', confirmLabel: 'Xóa đăng ký' })) return
    registrationActions.remove(registrationId)
  }

  return (
    <div className="space-y-6">
      <BackLink to="/schools" label="Danh sách trường" />

      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-red-700 via-red-600 to-rose-500 p-6 text-white shadow-lg shadow-red-950/10 sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border-[36px] border-white/10" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-red-100">Hồ sơ trường học</p>
            <h2 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">{school.name}</h2>
            <p className="mt-2 text-sm text-red-50">{school.code} <span className="px-1 text-white/60">·</span> {region} <span className="px-1 text-white/60">·</span> {levelLabel(school.level)}</p>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <Button variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => setEditing(true)}>Sửa thông tin</Button>
            <Button variant="secondary" className="bg-white text-red-700 hover:bg-red-50" onClick={() => nav(`/schools/${school.id}/register`)}>+ Đăng ký chương trình</Button>
          </div>
        </div>
      </section>

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" aria-label="Chi tiết trường">
        {([['overview', 'Tổng quan'], ['classes', 'Lớp và sĩ số'], ['timetable', 'Thời khóa biểu'], ['equipment', 'Thiết bị']] as const).map(([key, label]) =>
          <Button key={key} size="sm" variant={tab === key ? 'default' : 'outline'} onClick={() => void changeTab(key)}>{label}</Button>)}
      </nav>
      {(tab === 'classes' || tab === 'timetable') && <SchoolClassManagement key={school.id} school={school} mode={tab} year={classYear} onYearChange={setClassYear} onDirtyChange={setTimetableDirty} referenceDate={referenceDate} onReferenceDateChange={setReferenceDate} />}
      {tab === 'equipment' && <SchoolEquipment schoolId={school.id} year={classYear} onYearChange={setClassYear} onDirtyChange={setTimetableDirty} referenceDate={referenceDate} onReferenceDateChange={setReferenceDate} />}
      {tab === 'overview' && <>
      <Card className="border-slate-200/80">
        <CardHeader className="pb-3"><CardTitle className="text-base">Thông tin trường</CardTitle></CardHeader>
        <CardContent className="pt-0 sm:pt-0">
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Mã trường</dt><dd className="mt-1 font-medium text-slate-900">{school.code}</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Khu vực</dt><dd className="mt-1 font-medium text-slate-900">{region}</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Cấp học</dt><dd className="mt-1 font-medium text-slate-900">{levelLabel(school.level)} <span className="font-normal text-slate-500">(lớp {gradesOfLevel(school.level)[0]}–{gradesOfLevel(school.level).slice(-1)[0]})</span></dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Địa chỉ</dt><dd className="mt-1 font-medium text-slate-900">{school.address || 'Chưa cập nhật'}</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Người liên hệ</dt><dd className="mt-1 font-medium text-slate-900">{school.contactName || 'Chưa cập nhật'}</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Điện thoại</dt><dd className="mt-1 font-medium text-slate-900">{school.phone || 'Chưa cập nhật'}</dd></div>
          </dl>
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h3 className="text-xl font-bold tracking-tight text-slate-900">Chương trình quản lý</h3><p className="mt-1 text-sm text-slate-500">STEM và Công dân số được quản lý độc lập theo từng năm học.</p></div>
          {allRegs.length > 0 && <label className="flex items-center gap-2 text-sm font-medium text-slate-700">Năm học
            <Select className="w-auto font-normal" value={yearFilter} onChange={e => setYearFilter(e.target.value)}>
              <option value="ALL">Tất cả năm học</option>
              {[...new Set(allRegs.map(r => r.academicYear))].sort().reverse().map(y => <option key={y} value={y}>{y}</option>)}
            </Select>
          </label>}
        </div>

        {allRegs.length === 0 && <Card className="border-dashed"><CardContent className="p-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-xl font-semibold text-red-700">+</div>
          <p className="font-semibold text-slate-900">Chưa có chương trình nào</p><p className="mt-1 text-sm text-slate-500">Đăng ký STEM hoặc Công dân số để bắt đầu quản lý kế hoạch.</p>
          <Button className="mt-4" onClick={() => nav(`/schools/${school.id}/register`)}>Đăng ký chương trình</Button>
        </CardContent></Card>}
        {allRegs.length > 0 && regs.length === 0 && <Card><CardContent className="p-8 text-center text-sm text-slate-500">Không có đăng ký trong năm học đã chọn.</CardContent></Card>}

        <div className="space-y-4">
          {regs.map(r => <Card key={r.id} className="overflow-hidden border-slate-200/80">
            <CardHeader className="flex-row items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 py-4">
              <div><CardTitle className="text-base">Năm học {r.academicYear}</CardTitle><p className="mt-1 text-xs text-slate-500">Quản lý đăng ký và kế hoạch theo chương trình</p></div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => nav('/schools/' + school.id + '/register?registrationId=' + r.id)}>Chỉnh sửa đăng ký</Button>
                <Link className={actionClass} to={`/schools/${school.id}/announce/${r.id}`}>Lịch &amp; báo bài</Link>
                <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => void removeRegistration(r.id)}>Xóa đăng ký</Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
              <div className="grid gap-4 lg:grid-cols-2">
                {r.stem && <Card className="flex h-full flex-col border-red-100 bg-gradient-to-b from-red-50/70 to-white shadow-none">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div><div className="mb-2 inline-flex rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-red-800">STEM</div><CardTitle className="text-lg">Chương trình STEM</CardTitle><p className="mt-1 text-sm text-slate-600">{stemProgramLabels(r.stem)}</p></div>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-lg text-red-700" aria-hidden="true">✦</span>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col pt-0 sm:pt-0">
                    <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Khối lớp</p>
                      {r.stem.grades.length ? <div className="flex flex-wrap gap-1.5">{r.stem.grades.map(g => <Badge key={g} variant="outline" className="border-red-100 bg-white text-red-800">Lớp {g}</Badge>)}</div> : <p className="text-sm text-slate-500">Chưa chọn khối lớp</p>}
                    </div>
                    <div className="mt-auto flex flex-wrap gap-2 border-t border-red-100 pt-3">
                      <Button variant="outline" onClick={() => setGradeEdit({ regId: r.id, svc: 'stem', value: r.stem!.grades })}>Sửa khối lớp</Button>
                      <Link className={primaryClass} to={`/schools/${school.id}/stem/${r.id}`}>Mở kế hoạch STEM <span aria-hidden="true">→</span></Link>
                    </div>
                  </CardContent>
                </Card>}

                {r.digital && <Card className="flex h-full flex-col border-rose-100 bg-gradient-to-b from-rose-50/70 to-white shadow-none">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div><div className="mb-2 inline-flex rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-rose-800">CDS</div><CardTitle className="text-lg">Công dân số</CardTitle><p className="mt-1 text-sm text-slate-600">{PROGRAM_LABEL[r.digital.program]}</p></div>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-lg text-rose-700" aria-hidden="true">◎</span>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col pt-0 sm:pt-0">
                    <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Khối lớp</p>
                      {r.digital.grades.length ? <div className="flex flex-wrap gap-1.5">{r.digital.grades.map(g => <Badge key={g} variant="outline" className="border-rose-100 bg-white text-rose-800">Lớp {g}</Badge>)}</div> : <p className="text-sm text-slate-500">Chưa chọn khối lớp</p>}
                    </div>
                    <div className="mt-auto flex flex-wrap gap-2 border-t border-rose-100 pt-3">
                      <Button variant="outline" onClick={() => setGradeEdit({ regId: r.id, svc: 'digital', value: r.digital!.grades })}>Sửa khối lớp</Button>
                      <Link className={primaryClass} to={`/schools/${school.id}/digital/${r.id}`}>Mở kế hoạch Công dân số <span aria-hidden="true">→</span></Link>
                    </div>
                  </CardContent>
                </Card>}

                {!r.stem && !r.digital && <div className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">Năm học này chưa đăng ký dịch vụ nào.</div>}
              </div>
            </CardContent>
          </Card>)}
        </div>
      </section>

      </>}
      {editing && <SchoolForm school={school} regions={regions} levelLocked={regs.length > 0} onClose={() => setEditing(false)} onSave={async d => { if (await schoolActions.edit(school.id, d)) setEditing(false) }} />}
      {gradeEdit && <div className="modal-scrollbar-hidden fixed inset-0 z-20 grid place-items-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true">
        <Card className="my-auto max-h-[92vh] w-full max-w-md overflow-y-auto shadow-xl">
          <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="text-lg">Chỉnh sửa khối lớp</CardTitle><p className="text-sm text-slate-500">Chọn các khối đang tham gia {gradeEdit.svc === 'stem' ? 'STEM' : 'Công dân số'}.</p></div><ModalCloseButton onClick={() => setGradeEdit(null)} /></div></CardHeader>
          <CardContent className="pt-0 sm:pt-0"><GradePicker grades={gradesOfLevel(school.level)} value={gradeEdit.value} onChange={v => setGradeEdit({ ...gradeEdit, value: v })} />
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button variant="outline" onClick={() => setGradeEdit(null)}>Hủy</Button><Button onClick={() => void saveGrades()}>Lưu khối lớp</Button>
            </div>
          </CardContent>
        </Card>
      </div>}
    </div>
  )
}
