import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { registrationActions, registrationStemEventActions } from '../stores/actions'
import { STEM_PROGRAMS, DIGITAL_PROGRAMS, PROGRAM_LABEL, gradesOfLevel, levelLabel, stemEventTemplates } from '../data/catalog'
import GradePicker from '../components/GradePicker'
import ScheduleForm from '../components/ScheduleForm'
import { normTerms, normalizeTermWeeks, weekStartOf, fmtDMY, weeksForTerm } from '../utils/dates'
import type { StemProgram, StemBrandIdentity, DigitalProgram, Schedule, RegistrationStemEvent } from '../types'
import { BackLink } from '../components/ui/back-link'
import { Button } from '../components/ui/button'
import { Card, CardContent } from '../components/ui/card'
import { PageHeader } from '../components/ui/page-header'
import { Input } from '../components/ui/input'
import { Badge } from '../components/ui/badge'
import { Select } from '../components/ui/select'
import { Checkbox, Radio } from '../components/ui/checkbox'
import { confirmDialog } from '../components/ui/confirm-dialog'
import type { Registration } from '../types'

const steps = ['Chọn dịch vụ', 'Chọn chương trình', 'Chọn khối lớp', 'Lịch học', 'Chọn Event', 'Xác nhận']

export default function RegisterWizard() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const editingId = searchParams.get('registrationId')
  const nav = useNavigate()
  const { schools, registrations, stemEventAssignments: savedEventAssignments } = useAppStore()
  const school = schools.find(s => s.id === id)
  const existingRegistration = registrations.find(registration => registration.id === editingId && registration.schoolId === id)
  const savedEventsForRegistration = useMemo(
    () => savedEventAssignments.filter(item => item.registrationId === existingRegistration?.id),
    [savedEventAssignments, existingRegistration?.id],
  )
  const [step, setStep] = useState(0)
  const [year, setYear] = useState(existingRegistration?.academicYear ?? '2026-2027')
  const [useStem, setUseStem] = useState(!!existingRegistration?.stem)
  const [useDigital, setUseDigital] = useState(!!existingRegistration?.digital)
  const [stem, setStem] = useState<StemProgram>(existingRegistration?.stem?.program ?? 'KDI')
  const [stemBrandIdentity, setStemBrandIdentity] = useState<StemBrandIdentity>(existingRegistration?.stem?.brandIdentity ?? 'AIG')
  const [digital, setDigital] = useState<DigitalProgram>(existingRegistration?.digital?.program ?? 'KDC')
  const [stemGrades, setStemGrades] = useState<number[]>(existingRegistration?.stem?.grades ?? [])
  const [digitalGrades, setDigitalGrades] = useState<number[]>(existingRegistration?.digital?.grades ?? [])
  const [sched, setSched] = useState<Schedule>({ termStarts: existingRegistration?.stem?.termStarts ?? {}, termWeeks: normalizeTermWeeks(existingRegistration?.stem?.termWeeks), startDate: existingRegistration?.digital?.startDate ?? '', stemStudyDay: existingRegistration?.stem?.studyDay ?? 'MONDAY', digitalStudyDay: existingRegistration?.digital?.studyDay ?? 'MONDAY' })
  const [eventAssignments, setEventAssignments] = useState<Pick<RegistrationStemEvent, 'eventId' | 'term' | 'eventDate'>[]>([])
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)
  const eventEnabledTerms = ([1, 2, 3, 4] as const).filter(term => weeksForTerm(term, sched.termWeeks) === 9)
  const activeEventAssignmentEntries = eventAssignments
    .map((assignment, index) => ({ assignment, index }))
    .filter(({ assignment }) => weeksForTerm(assignment.term, sched.termWeeks) === 9)
  const activeEventAssignments = activeEventAssignmentEntries.map(({ assignment }) => assignment)
  const hiddenEventAssignmentCount = eventAssignments.length - activeEventAssignments.length
  useEffect(() => {
    if (!existingRegistration) return
    setYear(existingRegistration.academicYear)
    setUseStem(!!existingRegistration.stem)
    setUseDigital(!!existingRegistration.digital)
    setStem(existingRegistration.stem?.program ?? 'KDI')
    setStemBrandIdentity(existingRegistration.stem?.brandIdentity ?? 'AIG')
    setDigital(existingRegistration.digital?.program ?? 'KDC')
    setStemGrades(existingRegistration.stem?.grades ?? [])
    setDigitalGrades(existingRegistration.digital?.grades ?? [])
    setSched({ termStarts: existingRegistration.stem?.termStarts ?? {}, termWeeks: normalizeTermWeeks(existingRegistration.stem?.termWeeks), startDate: existingRegistration.digital?.startDate ?? '', stemStudyDay: existingRegistration.stem?.studyDay ?? 'MONDAY', digitalStudyDay: existingRegistration.digital?.studyDay ?? 'MONDAY' })
  }, [existingRegistration])
  useEffect(() => {
    setEventAssignments(savedEventsForRegistration.map(({ eventId, term, eventDate }) => ({ eventId, term, eventDate })))
  }, [savedEventsForRegistration])
  if (!school) return <p>Không tìm thấy trường.</p>
  if (editingId && !existingRegistration) return <p>Không tìm thấy đăng ký của năm học này. <button className="text-brand underline" onClick={() => nav('/schools/' + id)}>Quay lại trường</button></p>
  const levelGrades = gradesOfLevel(school.level)

  const next = () => {
    setErr('')
    if (step === 0) {
      if (!useStem && !useDigital) return setErr('Chọn ít nhất một dịch vụ.')
      if (!year.trim()) return setErr('Nhập năm học.')
      if (registrations.some(r => r.schoolId === school.id && r.academicYear === year.trim() && r.id !== editingId))
        return setErr('Năm học này đã có đăng ký. Hãy mở đăng ký của năm học đó và chọn Chỉnh sửa đăng ký.')
    }
    if (step === 2) {
      if (useStem && stemGrades.length === 0) return setErr('Chọn ít nhất một khối lớp học STEM.')
      if (useDigital && digitalGrades.length === 0) return setErr('Chọn ít nhất một khối lớp học Công dân số.')
    }
    if (step === 4 && useStem) {
      if (activeEventAssignments.some(item => !item.eventId || !item.eventDate)) return setErr('Chọn Event và ngày diễn ra cho từng dòng.')
      for (const item of activeEventAssignments) {
        const start = sched.termStarts[item.term]
        if (!start) return setErr(`Thiết lập ngày bắt đầu Học phần ${item.term} trước khi xếp Event.`)
        if (item.eventDate < start) return setErr(`Ngày Event phải từ ngày bắt đầu Học phần ${item.term} trở đi.`)
      }
    }
    setStep(step + 1)
  }
  const save = async () => {
    if (saveLock.current || !school) return
    saveLock.current = true
    setSaving(true)
    setErr('')
    try {
      const registrationData: Omit<Registration, 'id'> = {
        schoolId: school.id,
        academicYear: year.trim(),
        ...(useStem && { stem: { program: stem, ...(stem === 'ETECH' && { brandIdentity: stemBrandIdentity }), grades: stemGrades, termStarts: normTerms(sched.termStarts), termWeeks: normalizeTermWeeks(sched.termWeeks), studyDay: sched.stemStudyDay ?? 'MONDAY' } }),
        ...(useDigital && { digital: { program: digital, grades: digitalGrades, startDate: sched.startDate ? weekStartOf(sched.startDate) : undefined, studyDay: sched.digitalStudyDay ?? 'MONDAY' } }),
      }
      if (editingId && existingRegistration) {
        const affected: string[] = []
        if (existingRegistration.stem) {
          if (!useStem) affected.push('toàn bộ STEM')
          else if (existingRegistration.stem.program !== stem) affected.push('kế hoạch STEM do đổi chương trình')
          else {
            const removedGrades = existingRegistration.stem.grades.filter(grade => !stemGrades.includes(grade))
            if (removedGrades.length) affected.push('STEM lớp ' + removedGrades.join(', '))
          }
        }
        if (existingRegistration.digital) {
          if (!useDigital) affected.push('toàn bộ Công dân số')
          else if (existingRegistration.digital.program !== digital) affected.push('kế hoạch Công dân số do đổi chương trình')
          else {
            const removedGrades = existingRegistration.digital.grades.filter(grade => !digitalGrades.includes(grade))
            if (removedGrades.length) affected.push('Công dân số lớp ' + removedGrades.join(', '))
          }
        }
        if (affected.length && !await confirmDialog({
          title: 'Xác nhận thay đổi đăng ký',
          description: 'Kế hoạch và tiến độ của ' + affected.join('; ') + ' sẽ bị xóa để tránh giữ dữ liệu thuộc chương trình/khối không còn đăng ký. Lịch báo bài đã gửi vẫn được giữ.',
          confirmLabel: 'Tiếp tục cập nhật',
        })) return
        const saved = await registrationActions.update({ ...registrationData, id: editingId })
        if (!saved) return
        const eventSave = await registrationStemEventActions.replace(editingId, useStem ? activeEventAssignments : [])
        if (!eventSave) { setErr('Đăng ký đã lưu nhưng danh sách Event chưa lưu được. Hãy thử lưu lại.'); return }
        nav('/schools/' + school.id)
        return
      }
      const registrationId = await registrationActions.add(registrationData)
      if (!registrationId) return
      const eventSave = activeEventAssignments.length ? await registrationStemEventActions.replace(registrationId, activeEventAssignments) : true
      if (!eventSave) { nav(`/schools/${school.id}/register?registrationId=${encodeURIComponent(registrationId)}`); return }
      nav('/schools/' + school.id)
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }
  const addEventAssignment = () => {
    const term = eventEnabledTerms[0]
    if (term) setEventAssignments(current => [...current, { eventId: '', term, eventDate: '' }])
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
      <PageHeader className="mb-4 mt-2" title={editingId ? "Chỉnh sửa đăng ký chương trình" : "Đăng ký chương trình"} />
      <ol className="mb-6 flex flex-wrap gap-2 text-sm">
        {steps.map((s, i) => <li key={s}><Badge variant={i === step ? 'default' : i < step ? 'secondary' : 'outline'} className={i === step ? 'rounded-md px-3 py-1.5' : 'rounded-md px-3 py-1.5 text-slate-500'}>{i + 1}. {s}</Badge></li>)}
      </ol>
      <Card className="max-w-2xl"><CardContent className="p-5">
        {step === 0 && (
          <div className="space-y-3">
            <label className="block text-sm">Năm học<Input className="mt-1" disabled={!!editingId} value={year} onChange={e => setYear(e.target.value)} /></label>
            <label className="flex items-center gap-2"><Checkbox checked={useStem} onChange={e => setUseStem(e.target.checked)} />STEM</label>
            <label className="flex items-center gap-2"><Checkbox checked={useDigital} onChange={e => setUseDigital(e.target.checked)} />Công dân số</label>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            {useStem && <div><div className="font-medium mb-2">Chương trình STEM</div>{radio('stem', STEM_PROGRAMS, stem, setStem as (v: never) => void)}
              {stem === 'ETECH' && <label className="mt-4 block text-sm">Bộ nhận diện thương hiệu STEM<Select className="mt-1" value={stemBrandIdentity} onChange={e => setStemBrandIdentity(e.target.value as StemBrandIdentity)}><option value="AIG">AIG</option><option value="ETECH">ETech</option></Select><span className="mt-1 block text-xs text-slate-500">Ảnh bài học trong báo bài sẽ lấy theo bộ nhận diện đã chọn.</span></label>}
            </div>}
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
        {step === 4 && useStem && (
          <div className="space-y-4">
            <div><h3 className="font-medium">Event trong từng học phần</h3><p className="mt-1 text-sm text-slate-600">Chọn dịp Event và ngày diễn ra. Event được đưa vào tuần chứa ngày đó; bài STEM được lùi và các học phần sau tự dời theo nếu lịch nghỉ hoặc Event làm học phần kéo dài.</p></div>
            {activeEventAssignmentEntries.map(({ assignment, index }) => <div key={`${assignment.eventId}-${assignment.term}-${index}`} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)_auto] sm:items-end">
              <label className="block text-sm">Event<Select className="mt-1" required value={assignment.eventId} onChange={e => setEventAssignments(current => current.map((item, i) => i === index ? { ...item, eventId: e.target.value } : item))}><option value="">Chọn Event</option>{stemEventTemplates.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</Select></label>
              <label className="block text-sm">Học phần<Select className="mt-1" value={assignment.term} onChange={e => setEventAssignments(current => current.map((item, i) => i === index && eventEnabledTerms.includes(Number(e.target.value) as RegistrationStemEvent['term']) ? { ...item, term: Number(e.target.value) as RegistrationStemEvent['term'] } : item))}>{eventEnabledTerms.map(term => <option key={term} value={term}>HP {term}</option>)}</Select></label>
              <label className="block text-sm">Ngày diễn ra<Input className="mt-1" type="date" required value={assignment.eventDate} onChange={e => setEventAssignments(current => current.map((item, i) => i === index ? { ...item, eventDate: e.target.value } : item))}/></label>
              <Button type="button" variant="ghost" className="text-red-700" aria-label="Bỏ Event" onClick={() => setEventAssignments(current => current.filter((_, i) => i !== index))}>Bỏ</Button>
            </div>)}
            {activeEventAssignments.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">Chưa chọn Event cho học phần nào.</p>}
            {hiddenEventAssignmentCount > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Event của học phần 8 tuần được tự động bỏ khỏi danh sách. Khi đăng ký cập nhật thành công, các Event đó sẽ được gỡ; đổi lại 9 tuần trước khi lưu để giữ lựa chọn.</p>}
            {eventEnabledTerms.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">Cả 4 học phần đang chọn 8 tuần nên không có học phần nào nhận Event.</p>}
            <Button type="button" variant="outline" disabled={!stemEventTemplates.length || !eventEnabledTerms.length} onClick={addEventAssignment}>+ Chọn Event cho học phần</Button>
          </div>
        )}
        {step === 4 && !useStem && <p className="text-sm text-slate-600">Đăng ký này không sử dụng STEM nên không có Event theo học phần.</p>}
        {step === 5 && (
          <ul className="text-sm space-y-1">
            <li>Trường: <b>{school.name}</b> ({levelLabel(school.level)})</li><li>Năm học: <b>{year}</b></li>
            {useStem && <li>STEM: <b>{PROGRAM_LABEL[stem]}</b>{stem === 'ETECH' && <> · Bộ nhận diện: <b>{stemBrandIdentity === 'ETECH' ? 'ETech' : 'AIG'}</b></>}, lớp {stemGrades.join(', ')}</li>}
            {useDigital && <li>Công dân số: <b>{PROGRAM_LABEL[digital]}</b>, lớp {digitalGrades.join(', ')}</li>}
            {useStem && <li>Bắt đầu STEM: <b>{sched.termStarts[1] ? fmtDMY(weekStartOf(sched.termStarts[1])) : 'chưa chọn'}</b></li>}
            {useDigital && <li>Bắt đầu Công dân số: <b>{sched.startDate ? fmtDMY(weekStartOf(sched.startDate)) : 'chưa chọn'}</b></li>}
            {useStem && activeEventAssignments.length > 0 && <li className="pt-2"><b>Event đã chọn:</b><ul className="ml-5 list-disc">{activeEventAssignments.map((item, index) => <li key={index}>{stemEventTemplates.find(event => event.id === item.eventId)?.name ?? 'Chưa chọn Event'} · HP {item.term} · {item.eventDate || 'chưa chọn ngày'}</li>)}</ul></li>}
            {useStem && hiddenEventAssignmentCount > 0 && <li className="pt-2 text-amber-800">Event của học phần 8 tuần sẽ được gỡ sau khi cập nhật đăng ký thành công. Muốn giữ lại, quay về Lịch học và đổi học phần đó thành 9 tuần.</li>}
          </ul>
        )}
        {err && <p className="text-sm text-red-600 mt-3" role="alert">{err}</p>}
      </CardContent></Card>
      <div className="mt-4 flex max-w-2xl justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Quay lại</Button>
        {step < 5 ? <Button onClick={next}>Tiếp tục</Button>
          : <Button disabled={saving} onClick={() => void save()}>{saving ? 'Đang lưu…' : editingId ? 'Lưu thay đổi' : 'Lưu đăng ký'}</Button>}
      </div>
    </div>
  )
}
