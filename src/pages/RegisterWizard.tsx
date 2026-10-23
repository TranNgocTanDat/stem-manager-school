import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { registrationActions } from '../stores/actions'
import { STEM_PROGRAMS, DIGITAL_PROGRAMS, PROGRAM_LABEL, gradesOfLevel, levelLabel } from '../data/catalog'
import GradePicker from '../components/GradePicker'
import ScheduleForm from '../components/ScheduleForm'
import { normTerms, weekStartOf, fmtDMY } from '../utils/dates'
import type { StemProgram, DigitalProgram, Schedule } from '../types'
import { BackLink } from '../components/ui/back-link'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { PageHeader } from '../components/ui/page-header'
import { Input } from '../components/ui/input'
import { Badge } from '../components/ui/badge'
import { Checkbox, Radio } from '../components/ui/checkbox'

const steps = ['Chọn dịch vụ', 'Chọn chương trình', 'Chọn khối lớp', 'Lịch học', 'Xác nhận']

export default function RegisterWizard() {
  const { id } = useParams()
  const nav = useNavigate()
  const { schools, registrations } = useAppStore()
  const school = schools.find(s => s.id === id)
  const [step, setStep] = useState(0)
  const [year, setYear] = useState('2026-2027')
  const [useStem, setUseStem] = useState(false)
  const [useDigital, setUseDigital] = useState(false)
  const [stem, setStem] = useState<StemProgram>('KDI')
  const [digital, setDigital] = useState<DigitalProgram>('KDC')
  const [stemGrades, setStemGrades] = useState<number[]>([])
  const [digitalGrades, setDigitalGrades] = useState<number[]>([])
  const [sched, setSched] = useState<Schedule>({ termStarts: {}, startDate: '', stemStudyDay: 'MONDAY', digitalStudyDay: 'MONDAY' })
  const [err, setErr] = useState('')
  if (!school) return <p>Không tìm thấy trường.</p>
  const levelGrades = gradesOfLevel(school.level)

  const next = () => {
    setErr('')
    if (step === 0) {
      if (!useStem && !useDigital) return setErr('Chọn ít nhất một dịch vụ.')
      if (!year.trim()) return setErr('Nhập năm học.')
      if (registrations.some(r => r.schoolId === school.id && r.academicYear === year.trim()))
        return setErr(`Trường đã có đăng ký năm học ${year}. Xóa đăng ký cũ trong trang chi tiết nếu muốn tạo lại.`)
    }
    if (step === 2) {
      if (useStem && stemGrades.length === 0) return setErr('Chọn ít nhất một khối lớp học STEM.')
      if (useDigital && digitalGrades.length === 0) return setErr('Chọn ít nhất một khối lớp học Công dân số.')
    }
    setStep(step + 1)
  }
  const save = async () => {
    const registrationId = await registrationActions.add({
      schoolId: school.id, academicYear: year.trim(),
      ...(useStem && { stem: { program: stem, grades: stemGrades, termStarts: normTerms(sched.termStarts), studyDay: sched.stemStudyDay ?? 'MONDAY' } }),
      ...(useDigital && { digital: { program: digital, grades: digitalGrades, startDate: sched.startDate ? weekStartOf(sched.startDate) : undefined, studyDay: sched.digitalStudyDay ?? 'MONDAY' } }),
    })
    if (registrationId) nav(`/schools/${school.id}`)
  }
  const radio = (name: string, opts: readonly string[], val: string, set: (v: never) => void) => (
    <div className="flex gap-3">
      {opts.map(o => (
        <label key={o} className={`border rounded px-4 py-2 cursor-pointer ${val === o ? 'border-brand bg-brand-soft' : 'border-slate-300 bg-white'}`}>
          <Radio className="mr-2" name={name} checked={val === o} onChange={() => set(o as never)} />{PROGRAM_LABEL[o]}
        </label>
      ))}
    </div>
  )

  return (
    <div className="max-w-xl">
      <BackLink to={`/schools/${school.id}`} label={`Trở về ${school.name}`} />
      <PageHeader className="mb-4 mt-2" title="Đăng ký chương trình" />
      <ol className="mb-6 flex flex-wrap gap-2 text-sm">
        {steps.map((s, i) => <li key={s}><Badge variant={i === step ? 'default' : i < step ? 'secondary' : 'outline'} className={i === step ? 'rounded-md px-3 py-1.5' : 'rounded-md px-3 py-1.5 text-slate-500'}>{i + 1}. {s}</Badge></li>)}
      </ol>
      <Card className="max-w-2xl"><CardContent className="p-5">
        {step === 0 && (
          <div className="space-y-3">
            <label className="block text-sm">Năm học<Input className="mt-1" value={year} onChange={e => setYear(e.target.value)} /></label>
            <label className="flex items-center gap-2"><Checkbox checked={useStem} onChange={e => setUseStem(e.target.checked)} />STEM</label>
            <label className="flex items-center gap-2"><Checkbox checked={useDigital} onChange={e => setUseDigital(e.target.checked)} />Công dân số</label>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            {useStem && <div><div className="font-medium mb-2">Chương trình STEM</div>{radio('stem', STEM_PROGRAMS, stem, setStem as (v: never) => void)}</div>}
            {useDigital && <div><div className="font-medium mb-2">Chương trình Công dân số</div>{radio('digital', DIGITAL_PROGRAMS, digital, setDigital as (v: never) => void)}</div>}
          </div>
        )}
        {step === 2 && (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">{school.name} là trường {levelLabel(school.level)}, chọn các khối trường sẽ học.</p>
            {useStem && <div><div className="font-medium mb-2">Khối học STEM</div><GradePicker grades={levelGrades} value={stemGrades} onChange={setStemGrades} /></div>}
            {useDigital && <div><div className="font-medium mb-2">Khối học Công dân số</div><GradePicker grades={levelGrades} value={digitalGrades} onChange={setDigitalGrades} /></div>}
          </div>
        )}
        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Chọn ngày bắt đầu để tính lịch học từ thứ 2 đến thứ 6. Có thể bỏ trống và thiết lập sau.</p>
            <ScheduleForm stem={useStem} digital={useDigital} value={sched} onChange={setSched} />
          </div>
        )}
        {step === 4 && (
          <ul className="text-sm space-y-1">
            <li>Trường: <b>{school.name}</b> ({levelLabel(school.level)})</li><li>Năm học: <b>{year}</b></li>
            {useStem && <li>STEM: <b>{PROGRAM_LABEL[stem]}</b>, lớp {stemGrades.join(', ')}</li>}
            {useDigital && <li>Công dân số: <b>{PROGRAM_LABEL[digital]}</b>, lớp {digitalGrades.join(', ')}</li>}
            {useStem && <li>Bắt đầu STEM: <b>{sched.termStarts[1] ? fmtDMY(weekStartOf(sched.termStarts[1])) : 'chưa chọn'}</b></li>}
            {useDigital && <li>Bắt đầu Công dân số: <b>{sched.startDate ? fmtDMY(weekStartOf(sched.startDate)) : 'chưa chọn'}</b></li>}
          </ul>
        )}
        {err && <p className="text-sm text-red-600 mt-3" role="alert">{err}</p>}
      </CardContent></Card>
      <div className="mt-4 flex max-w-2xl justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Quay lại</Button>
        {step < 4 ? <Button onClick={next}>Tiếp tục</Button>
          : <Button onClick={() => void save()}>Lưu đăng ký</Button>}
      </div>
    </div>
  )
}
