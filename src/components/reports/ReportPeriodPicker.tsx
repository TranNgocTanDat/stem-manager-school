import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { Input } from '../ui/input'
import { Button } from '../ui/button'
import { Select } from '../ui/select'
import { currentWorkPeriod, formatDate, localDateISO, workPeriodRange, type WorkPeriodType } from '../../utils/workPeriod'
import type { ReportPeriod } from '../../utils/reportPeriods'

export function ReportPeriodPicker({ value, onChange }: { value: Pick<ReportPeriod, 'type' | 'year' | 'index'>; onChange: (next: Pick<ReportPeriod, 'type' | 'year' | 'index'>) => void }) {
  const [selectedDate, setSelectedDate] = useState(() => localDateISO())
  const [open, setOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const current = currentWorkPeriod()
  const date = new Date(`${selectedDate}T00:00:00`)
  const yearOptions = [...new Set([...Array.from({ length: 11 }, (_, index) => current.year - 5 + index), value.year])].sort((a, b) => a - b)
  useEffect(() => {
    const range = workPeriodRange(value.type, value.year, value.index)
    const currentDate = localDateISO()
    const selected = value.type === 'year' ? String(value.year) + '-07-01'
      : value.type === 'quarter' ? String(value.year) + '-' + String((value.index - 1) * 3 + 2).padStart(2, '0') + '-15'
        : value.type === 'month' && currentDate.slice(0, 7) === range.startDate.slice(0, 7) ? currentDate
          : range.startDate
    setSelectedDate(selected)
  }, [value.type, value.year, value.index])
  const reportRange = workPeriodRange(value.type, value.year, value.index)
  const [startYear, startMonth, startDay] = reportRange.startDate.split('-')
  const [endYear, endMonth, endDay] = reportRange.endDate.split('-')
  const periodDisplay = value.type === 'week'
    ? `${reportRange.label} · ${startYear === endYear && startMonth === endMonth ? `${startDay}–${endDay}/${endMonth}/${endYear}` : `${formatDate(reportRange.startDate)}–${formatDate(reportRange.endDate)}`}`
    : reportRange.label
  useEffect(() => {
    if (!open) return
    const closeOnOutside = (event: MouseEvent) => { if (!pickerRef.current?.contains(event.target as Node)) setOpen(false) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => { document.removeEventListener('mousedown', closeOnOutside); document.removeEventListener('keydown', closeOnEscape) }
  }, [open])
  const setPeriodType = (type: WorkPeriodType) => {
    if (type === 'week') {
      const week = currentWorkPeriod(date)
      onChange({ type, year: week.year, index: week.week })
    } else if (type === 'month') onChange({ type, year: date.getFullYear(), index: date.getMonth() + 1 })
    else if (type === 'quarter') onChange({ type, year: date.getFullYear(), index: Math.floor(date.getMonth() / 3) + 1 })
    else onChange({ type, year: date.getFullYear(), index: 1 })
    setOpen(false)
  }
  const chooseDate = (nextDate: string) => {
    if (!nextDate) return
    setSelectedDate(nextDate)
    const chosen = new Date(`${nextDate}T00:00:00`)
    if (value.type === 'week') {
      const week = currentWorkPeriod(chosen)
      onChange({ type: 'week', year: week.year, index: week.week })
    } else if (value.type === 'month') onChange({ type: 'month', year: chosen.getFullYear(), index: chosen.getMonth() + 1 })
    else if (value.type === 'quarter') onChange({ type: 'quarter', year: chosen.getFullYear(), index: Math.floor(chosen.getMonth() / 3) + 1 })
    else onChange({ type: 'year', year: chosen.getFullYear(), index: 1 })
    setOpen(false)
  }
  const selectQuarter = (index: number) => {
    const startMonth = (index - 1) * 3
    setSelectedDate(`${value.year}-${String(startMonth + 1).padStart(2, '0')}-01`)
    onChange({ type: 'quarter', year: value.year, index })
  }
  return <div className="grid min-w-0 grid-cols-2 items-end gap-2 sm:flex sm:items-end" ref={pickerRef}>
    <label className="min-w-[120px] text-xs font-medium text-slate-600">Loại kỳ<Select className="mt-1" value={value.type} onChange={event => setPeriodType(event.target.value as WorkPeriodType)}><option value="week">Tuần</option><option value="month">Tháng</option><option value="quarter">Quý</option><option value="year">Năm</option></Select></label>
    <div className="relative col-span-1 min-w-0 sm:min-w-[210px]"><span className="mb-1 block text-xs font-medium text-slate-600">Kỳ báo cáo</span><Button type="button" variant="outline" className="h-10 w-full justify-between gap-2 px-3" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(value => !value)}><span className="flex min-w-0 items-center gap-2"><CalendarDays className="h-4 w-4 shrink-0 text-slate-500"/><span className="truncate text-left">{periodDisplay}</span></span><ChevronDown className="h-4 w-4 shrink-0 text-slate-500"/></Button>
      {open && <div role="dialog" aria-label="Chọn kỳ báo cáo" className="absolute right-0 top-[4.5rem] z-30 w-[min(19rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
        {value.type === 'week' && <label className="block text-sm font-medium text-slate-700">Chọn ngày thuộc tuần<Input autoFocus className="mt-1.5" type="date" value={selectedDate} onChange={event => chooseDate(event.target.value)}/><span className="mt-1 block text-xs font-normal text-slate-500">Hệ thống tự chọn tuần chứa ngày này.</span></label>}
        {value.type === 'month' && <label className="block text-sm font-medium text-slate-700">Chọn tháng<Input autoFocus className="mt-1.5" type="month" value={selectedDate.slice(0, 7)} onChange={event => chooseDate(`${event.target.value}-01`)}/></label>}
        {value.type === 'quarter' && <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium text-slate-700">Năm<Select className="mt-1.5" value={value.year} onChange={event => { const year = Number(event.target.value); const month = (value.index - 1) * 3 + 2; setSelectedDate(`${year}-${String(month).padStart(2, '0')}-15`); onChange({ type: 'quarter', year, index: value.index }) }}>{yearOptions.map(item => <option key={item} value={item}>{item}</option>)}</Select></label><label className="text-sm font-medium text-slate-700">Quý<Select className="mt-1.5" value={value.index} onChange={event => selectQuarter(Number(event.target.value))}>{[1, 2, 3, 4].map(item => <option key={item} value={item}>Quý {item}</option>)}</Select></label></div>}
        {value.type === 'year' && <label className="block text-sm font-medium text-slate-700">Chọn năm<Select className="mt-1.5" value={value.year} onChange={event => { const year = Number(event.target.value); setSelectedDate(`${year}-07-01`); onChange({ type: 'year', year, index: 1 }); setOpen(false) }}>{yearOptions.map(item => <option key={item} value={item}>{item}</option>)}</Select></label>}
      </div>}
    </div>
  </div>
}
