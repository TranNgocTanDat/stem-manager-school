import { useMemo, useState, type ReactNode } from 'react'
import { apiErrorMessage } from '../../api/client'
import { REPORT_STATUSES, type Goal, type Kpi, type ReportCollection, type ReportItem, type ReportState, type Work } from '../../api/reportWork'
import { useReportWork } from './ReportWorkContext'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Card, CardContent } from '../ui/card'
import { Dialog } from '../ui/dialog'
import { Input } from '../ui/input'
import { PageHeader } from '../ui/page-header'
import { Select } from '../ui/select'
import { TableSkeleton } from '../ui/loading'
import { Textarea } from '../ui/textarea'
import { confirmDialog } from '../ui/confirm-dialog'
import { toast } from '../ui/toast'
import { filterByPeriod } from '../../utils/reportWork'
import { createReportPeriod, parseReportPeriod, type ReportPeriod } from '../../utils/reportPeriods'
import { ReportPeriodPicker } from './ReportPeriodPicker'

export type Field = { key: string; label: string; type?: 'text' | 'number' | 'textarea' | 'select' | 'date' | 'period'; optional?: boolean; wide?: boolean; min?: number; max?: number; options?: { value: string; label: string }[] }
export type Column = { label: string; render: (item: ReportItem, state: ReportState) => ReactNode }

const periodKey = (value: Pick<ReportPeriod, 'type' | 'year' | 'index'>) => createReportPeriod(value.type, value.year, value.index).key

export function ReportEntityManager({ collection, title, noun, description, fields, columns, periodFiltered = false, responsiveCards = false }: { collection: ReportCollection; title: string; noun: string; description: string; fields: Field[]; columns: Column[]; periodFiltered?: boolean; responsiveCards?: boolean }) {
  const data = useReportWork()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ReportItem | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const options = data.periods.map(value => ({
    value,
    label: value.includes('-Q') ? 'Quý ' + value.slice(-1) + '/' + value.slice(0, 4)
      : value.includes('-W') ? 'Tuần ' + Number(value.slice(-2)) + '/' + value.slice(0, 4)
        : value.length === 4 ? 'Năm ' + value : 'Tháng ' + Number(value.slice(5)) + '/' + value.slice(0, 4),
  }))
  const rows = useMemo(() => {
    const list = data[collection] as ReportItem[]
    const selectedPeriod = parseReportPeriod(data.period)
    const filtered: ReportItem[] = periodFiltered
      ? filterByPeriod(list as (Work | Goal | Kpi)[], data.period, selectedPeriod)
      : list
    const text = query.trim().toLocaleLowerCase('vi')
    return text ? filtered.filter(item => JSON.stringify(item).toLocaleLowerCase('vi').includes(text)) : filtered
  }, [data, collection, query, periodFiltered])

  const openForm = (item?: ReportItem) => {
    setEditing(item ?? null)
    setError('')
    setForm(Object.fromEntries(fields.map(field => [
      field.key,
      item ? String((item as unknown as Record<string, unknown>)[field.key] ?? '')
        : field.key === 'period' ? data.period
          : field.key === 'progress' || field.key === 'target' || field.key === 'actual' ? '0'
            : field.key === 'status' && collection !== 'issues' ? 'Chưa bắt đầu'
              : field.key === 'ownerId' ? data.staff[0]?.id ?? ''
                : field.type === 'select' ? field.options?.[0]?.value ?? '' : '',
    ])))
    setOpen(true)
  }

  const onSave = async (event: React.FormEvent) => {
    event.preventDefault()
    const missing = fields.find(field => !field.optional && !String(form[field.key] ?? '').trim())
    if (missing) {
      setError('Vui lòng nhập ' + missing.label.toLocaleLowerCase('vi') + '.')
      return
    }
    const body: Record<string, unknown> = { ...form, id: editing?.id ?? '' }
    fields.filter(field => field.type === 'number').forEach(field => { body[field.key] = Number(form[field.key]) })
    if (collection === 'issues' && !body.dueDate) body.dueDate = null
    if ((collection === 'work' || collection === 'goals') && body.progress === 100) body.status = 'Hoàn thành'
    if (collection === 'work' && body.status === 'Hoàn thành') body.progress = 100
    setSaving(true)
    setError('')
    try {
      await data.save(collection, body as unknown as ReportItem)
      setOpen(false)
      toast(editing ? 'Đã cập nhật ' + noun + '.' : 'Đã thêm ' + noun + '.')
    } catch (e) {
      setError(apiErrorMessage(e))
      toast('Không lưu được ' + noun + '.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (item: ReportItem) => {
    if (!await confirmDialog({ title: 'Xóa ' + noun + '?', description: 'Dữ liệu đã chọn sẽ bị xóa khỏi báo cáo.', confirmLabel: 'Xóa' })) return
    try {
      await data.remove(collection, item)
      toast('Đã xóa ' + noun + '.')
    } catch (e) {
      toast(apiErrorMessage(e), 'error')
    }
  }

  const periodFieldValue = (value: string) => {
    const selected = parseReportPeriod(value || data.period)
    return { type: selected.type, year: selected.year, index: selected.index }
  }

  return <div className="space-y-5">
    <PageHeader title={title} description={description} actions={<Button onClick={() => openForm()}>Thêm {noun}</Button>} />
    <Card>
      <CardContent className={'grid gap-3 p-4 sm:items-end ' + (periodFiltered ? 'sm:grid-cols-[minmax(0,1fr)_minmax(340px,auto)_auto]' : 'sm:grid-cols-[minmax(0,1fr)_auto]')}>
        <label className="text-sm font-medium">Tìm kiếm<Input className="mt-1" value={query} onChange={event => setQuery(event.target.value)} placeholder={'Tìm ' + noun + '...'} /></label>
        {periodFiltered && <ReportPeriodPicker value={periodFieldValue(data.period)} onChange={value => data.setPeriod(periodKey(value))} />}
        <Button variant="outline" onClick={() => void data.refresh()}>Tải lại</Button>
      </CardContent>
    </Card>
    {data.loading ? <TableSkeleton rows={5} columns={columns.length + 1} /> : <Card className="overflow-hidden">
      {rows.length ? <>
        <div className={responsiveCards ? 'hidden xl:block' : ''}>
        <div className="overflow-x-auto"><table className="w-full min-w-[740px] text-left text-sm">
        <thead className="bg-slate-50 text-slate-600"><tr>{columns.map(column => <th key={column.label} className="px-4 py-3">{column.label}</th>)}<th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map(item => <tr key={item.id} className="align-top hover:bg-indigo-50/60">
          {columns.map(column => <td key={column.label} className="px-4 py-3">{column.render(item, data)}</td>)}
          <td className="whitespace-nowrap px-4 py-3 text-right"><Button size="sm" variant="outline" onClick={() => openForm(item)}>Sửa</Button><Button size="sm" variant="ghost" className="ml-1 text-red-700" onClick={() => void remove(item)}>Xóa</Button></td>
        </tr>)}</tbody>
      </table></div>
        </div>
        {responsiveCards && <div className="divide-y divide-slate-100 xl:hidden">{rows.map(item => <article key={item.id} className="space-y-3 p-4">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0 flex-1">{columns[0]?.render(item, data)}</div>
            {columns.length > 1 && <div className="shrink-0">{columns[columns.length - 1].render(item, data)}</div>}
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {columns.slice(1, -1).map(column => <div key={column.label} className="min-w-0">
              <p className="text-xs font-medium text-slate-500">{column.label}</p>
              <div className="mt-1 min-w-0 break-words text-sm">{column.render(item, data)}</div>
            </div>)}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button size="sm" variant="outline" onClick={() => openForm(item)}>Sửa</Button>
            <Button size="sm" variant="ghost" className="text-red-700" onClick={() => void remove(item)}>Xóa</Button>
          </div>
        </article>)}</div>}
      </> : <div className="p-10 text-center"><b>{query ? 'Không có kết quả phù hợp' : 'Chưa có ' + noun + ' nào'}</b><p className="mt-1 text-sm text-slate-500">Dữ liệu sẽ được tải từ API backend khi có.</p></div>}
    </Card>}
    <Dialog open={open} title={(editing ? 'Sửa' : 'Thêm') + ' ' + noun} description="Thông tin được lưu qua API báo cáo." onOpenChange={value => { if (!saving) setOpen(value) }}>
      <form className="space-y-4" onSubmit={event => void onSave(event)}>
        <div className="grid gap-3 sm:grid-cols-2">{fields.map(field => {
          const value = form[field.key] ?? ''
          const choices = field.key === 'period' ? options : field.key === 'ownerId' ? data.staff.map(person => ({ value: person.id, label: person.name })) : field.options ?? []
          const requiredMark = !field.optional && <span className="ml-1 text-red-700">*</span>
          if (field.type === 'period') return <div key={field.key} className={'block text-sm font-medium ' + (field.wide ? 'sm:col-span-2' : '')}>
            <div className="mb-1.5">{field.label}{requiredMark}</div>
            <ReportPeriodPicker value={periodFieldValue(value)} onChange={selected => setForm(previous => ({ ...previous, [field.key]: periodKey(selected) }))} />
          </div>
          return <label key={field.key} className={'block text-sm font-medium ' + (field.wide || field.type === 'textarea' ? 'sm:col-span-2' : '')}>
            {field.label}{requiredMark}
            {field.type === 'select' ? <Select className="mt-1.5" required={!field.optional} value={value} onChange={event => setForm(previous => ({ ...previous, [field.key]: event.target.value }))}><option value="">Chọn...</option>{choices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select>
              : field.type === 'textarea' ? <Textarea className="mt-1.5" required={!field.optional} value={value} onChange={event => setForm(previous => ({ ...previous, [field.key]: event.target.value }))} />
                : <Input className="mt-1.5" type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'} min={field.min} max={field.max} required={!field.optional} value={value} onChange={event => setForm(previous => ({ ...previous, [field.key]: event.target.value }))} />}
          </label>
        })}</div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Hủy</Button><Button type="submit" loading={saving} loadingText="Đang lưu…">{editing ? 'Lưu thay đổi' : 'Thêm'}</Button></div>
      </form>
    </Dialog>
  </div>
}

export const statusOptions = REPORT_STATUSES.map(value => ({ value, label: value }))
export const periodLabel = (value: string) => value.includes('-Q') ? 'Quý ' + value.slice(-1) + '/' + value.slice(0, 4) : value.includes('-W') ? 'Tuần ' + Number(value.slice(-2)) + '/' + value.slice(0, 4) : value.length === 4 ? 'Năm ' + value : 'Tháng ' + Number(value.slice(5)) + '/' + value.slice(0, 4)
export const statusBadge = (value: string) => <Badge variant={value === 'Hoàn thành' || value === 'Đang làm' ? 'secondary' : 'outline'}>{value}</Badge>
