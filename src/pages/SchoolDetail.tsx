import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { schoolActions, registrationActions } from '../stores/actions'
import { PROGRAM_LABEL, gradesOfLevel, levelLabel, stemProgramLabels } from '../data/catalog'
import GradePicker from '../components/GradePicker'
import SchoolForm from '../components/SchoolForm'

type Svc = 'stem' | 'digital'

export default function SchoolDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { schools, registrations, regions } = useAppStore()
  const [editing, setEditing] = useState(false)
  const [gradeEdit, setGradeEdit] = useState<{ regId: string; svc: Svc; value: number[] } | null>(null)
  const [yearFilter, setYearFilter] = useState('ALL')
  const school = schools.find(s => s.id === id)
  if (!school) return <p>Không tìm thấy trường. <Link className="text-brand underline" to="/schools">Về danh sách</Link></p>
  const allRegs = registrations.filter(r => r.schoolId === school.id).sort((a, b) => b.academicYear.localeCompare(a.academicYear))
  const regs = allRegs.filter(r => yearFilter === 'ALL' || r.academicYear === yearFilter)

  const saveGrades = () => {
    if (!gradeEdit) return
    const reg = regs.find(r => r.id === gradeEdit.regId)!
    const removed = (reg[gradeEdit.svc]?.grades ?? []).filter(g => !gradeEdit.value.includes(g))
    if (removed.length && !confirm(`Bỏ lớp ${removed.join(', ')} sẽ xóa kế hoạch và tiến độ của các lớp này. Tiếp tục?`)) return
    registrationActions.setGrades(gradeEdit.regId, gradeEdit.svc, gradeEdit.value)
    setGradeEdit(null)
  }

  return (
    <div>
      <Link className="text-sm text-brand hover:underline" to="/schools">Danh sách trường</Link>
      <div className="flex items-center justify-between mt-2 mb-4 flex-wrap gap-2">
        <h2 className="text-2xl font-semibold">{school.name}</h2>
        <div className="flex gap-2">
          <button className="px-3 py-2 rounded border border-slate-300" onClick={() => setEditing(true)}>Sửa thông tin</button>
          <button className="px-3 py-2 rounded bg-brand text-white" onClick={() => nav(`/schools/${school.id}/register`)}>Đăng ký chương trình</button>
        </div>
      </div>
      <dl className="bg-white border border-slate-200 rounded p-4 grid sm:grid-cols-2 gap-2 text-sm mb-6">
        <div><dt className="text-slate-500">Mã trường</dt><dd>{school.code}</dd></div>
        <div><dt className="text-slate-500">Khu vực</dt><dd>{regions.find(r => r.id === school.regionId)?.name ?? 'Chưa phân khu'}</dd></div>
        <div><dt className="text-slate-500">Cấp học</dt><dd>{levelLabel(school.level)} (lớp {gradesOfLevel(school.level)[0]}-{gradesOfLevel(school.level).slice(-1)[0]})</dd></div>
        <div><dt className="text-slate-500">Địa chỉ</dt><dd>{school.address || '-'}</dd></div>
        <div><dt className="text-slate-500">Người liên hệ</dt><dd>{school.contactName || '-'} {school.phone}</dd></div>
      </dl>
      <h3 className="text-lg font-semibold mb-2">Đăng ký</h3>
      {allRegs.length > 0 && <label className="inline-flex items-center gap-2 text-sm mb-3">Năm học
        <select className="border border-slate-300 rounded px-2 py-1.5 bg-white" value={yearFilter} onChange={e => setYearFilter(e.target.value)}>
          <option value="ALL">Tất cả năm học</option>
          {[...new Set(allRegs.map(r => r.academicYear))].sort().reverse().map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>}
      {allRegs.length === 0 && <p className="text-slate-500 text-sm">Trường chưa đăng ký chương trình nào. Chọn "Đăng ký chương trình" để bắt đầu.</p>}
      {allRegs.length > 0 && regs.length === 0 && <p className="text-slate-500 text-sm">Không có đăng ký trong năm học này.</p>}
      <div className="space-y-3">
        {regs.map(r => (
          <div key={r.id} className="bg-white border border-slate-200 rounded p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-medium">Năm học {r.academicYear}</div>
              <div className="flex gap-3 text-sm">
                <Link className="text-brand hover:underline" to={`/schools/${school.id}/announce/${r.id}`}>Lịch học &amp; báo bài</Link>
                <button className="text-red-600" onClick={() => { if (confirm('Xóa đăng ký này và kế hoạch đi kèm?')) registrationActions.remove(r.id) }}>Xóa đăng ký</button>
              </div>
            </div>
            {(['stem', 'digital'] as const).map(svc => {
              const x = r[svc]
              if (!x) return null
              return (
                <div key={svc} className="flex items-center justify-between flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <div className="text-sm">
                    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium mr-2 ${svc === 'stem' ? 'bg-brand-soft text-brand' : 'bg-amber-100 text-amber-800'}`}>
                      {svc === 'stem' ? 'STEM' : 'Công dân số'} · {svc === 'stem' ? stemProgramLabels(r.stem!) : PROGRAM_LABEL[r.digital!.program]}
                    </span>
                    {x.grades.length ? `Lớp ${x.grades.join(', ')}` : 'Chưa chọn khối lớp'}
                  </div>
                  <div className="flex gap-3 text-sm">
                    <button className="text-brand" onClick={() => setGradeEdit({ regId: r.id, svc, value: x.grades })}>Sửa khối</button>
                    <Link className="text-brand hover:underline" to={`/schools/${school.id}/${svc}/${r.id}`}>{svc === 'stem' ? 'Kế hoạch STEM' : 'Kế hoạch Công dân số'}</Link>
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {editing && <SchoolForm school={school} regions={regions} levelLocked={regs.length > 0} onClose={() => setEditing(false)} onSave={d => { schoolActions.edit(school.id, d); setEditing(false) }} />}
      {gradeEdit && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" role="dialog" aria-modal="true">
          <div className="bg-white rounded p-5 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-3">Khối lớp {gradeEdit.svc === 'stem' ? 'học STEM' : 'học Công dân số'}</h3>
            <GradePicker grades={gradesOfLevel(school.level)} value={gradeEdit.value} onChange={v => setGradeEdit({ ...gradeEdit, value: v })} />
            <div className="flex justify-end gap-2 mt-4">
              <button className="px-4 py-2 rounded border border-slate-300" onClick={() => setGradeEdit(null)}>Hủy</button>
              <button className="px-4 py-2 rounded bg-brand text-white" onClick={saveGrades}>Lưu khối lớp</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
