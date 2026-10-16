import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { schoolActions } from '../stores/actions'
import SchoolForm from '../components/SchoolForm'
import type { School } from '../types'
import { levelLabel } from '../data/catalog'

type Filter = 'ALL' | 'STEM' | 'DIGITAL' | 'BOTH' | 'NONE'

export default function Schools() {
  const { schools, registrations, regions } = useAppStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [regionFilter, setRegionFilter] = useState('ALL')
  const [form, setForm] = useState<{ school?: School } | null>(null)

  const rows = schools.map(s => {
    const r = registrations.filter(x => x.schoolId === s.id)
    return { s, stem: r.some(x => x.stem), digital: r.some(x => x.digital), region: regions.find(area => area.id === s.regionId) }
  }).filter(({ s, stem, digital }) => {
    const text = (s.name + s.code).toLowerCase().includes(q.toLowerCase())
    const f = filter === 'ALL' || (filter === 'STEM' && stem) || (filter === 'DIGITAL' && digital) || (filter === 'BOTH' && stem && digital) || (filter === 'NONE' && !stem && !digital)
    return text && f && (regionFilter === 'ALL' || s.regionId === regionFilter)
  })

  const remove = (s: School) => { if (confirm(`Xóa "${s.name}" cùng toàn bộ đăng ký và kế hoạch của trường?`)) schoolActions.remove(s.id) }

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 className="text-2xl font-semibold">Trường học</h2>
        <button className="bg-brand text-white rounded px-4 py-2" onClick={() => setForm({})}>Thêm trường</button>
      </div>
      <div className="flex gap-3 mb-4 flex-wrap">
        <input className="border border-slate-300 rounded px-2 py-1.5 bg-white" placeholder="Tìm theo tên hoặc mã" value={q} onChange={e => setQ(e.target.value)} />
        <select aria-label="Lọc theo khu vực" className="border border-slate-300 rounded px-2 py-1.5 bg-white" value={regionFilter} onChange={e => setRegionFilter(e.target.value)}>
          <option value="ALL">Tất cả khu vực</option>{regions.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select className="border border-slate-300 rounded px-2 py-1.5 bg-white" value={filter} onChange={e => setFilter(e.target.value as Filter)}>
          <option value="ALL">Tất cả dịch vụ</option><option value="STEM">Có STEM</option><option value="DIGITAL">Có Công dân số</option>
          <option value="BOTH">Cả hai</option><option value="NONE">Chưa đăng ký</option>
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full bg-white border border-slate-200 text-sm text-left">
          <thead className="bg-slate-100"><tr><th className="p-2">Tên trường</th><th className="p-2">Mã</th><th className="p-2">Khu vực</th><th className="p-2">Cấp học</th><th className="p-2">Liên hệ</th><th className="p-2">Dịch vụ</th><th className="p-2"></th></tr></thead>
          <tbody>
            {rows.map(({ s, stem, digital, region }) => (
              <tr key={s.id} className="border-t border-slate-200">
                <td className="p-2"><Link className="text-brand font-medium hover:underline" to={`/schools/${s.id}`}>{s.name}</Link></td>
                <td className="p-2">{s.code}</td><td className="p-2">{region?.name ?? 'Chưa phân khu'}</td><td className="p-2">{levelLabel(s.level)}</td><td className="p-2">{s.contactName} {s.phone}</td>
                <td className="p-2">{[stem && 'STEM', digital && 'Công dân số'].filter(Boolean).join(', ') || 'Chưa đăng ký'}</td>
                <td className="p-2 text-right whitespace-nowrap">
                  <button className="px-2 text-brand" onClick={() => setForm({ school: s })}>Sửa</button>
                  <button className="px-2 text-red-600" onClick={() => remove(s)}>Xóa</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>Không có trường phù hợp. Thử bỏ bộ lọc hoặc thêm trường mới.</td></tr>}
          </tbody>
        </table>
      </div>
      {form && <SchoolForm school={form.school} regions={regions} levelLocked={!!form.school && registrations.some(r => r.schoolId === form.school!.id)} onClose={() => setForm(null)} onSave={d => {
        if (form.school) { schoolActions.edit(form.school.id, d); setForm(null) }
        else { const id = schoolActions.add(d); setForm(null); nav(`/schools/${id}`) }
      }} />}
    </div>
  )
}
