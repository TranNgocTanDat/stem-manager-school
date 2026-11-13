import { useState } from 'react'
import { ReportEntityManager, statusBadge, type Column, type Field } from '../../components/reports/ReportEntityManager'
import { Dialog } from '../../components/ui/dialog'
import type { Staff } from '../../api/reportWork'

const fields: Field[] = [
  { key: 'name', label: 'Họ và tên' },
  { key: 'role', label: 'Vai trò chính' },
  { key: 'scope', label: 'Phạm vi phụ trách', type: 'textarea', wide: true },
  { key: 'output', label: 'Đầu ra kỳ vọng', type: 'textarea', wide: true },
  { key: 'status', label: 'Trạng thái', type: 'select', options: [
    { value: 'Đang làm', label: 'Đang làm' },
    { value: 'Tạm nghỉ', label: 'Tạm nghỉ' },
  ] },
]

export default function ReportStaffPage() {
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null)
  const columns: Column[] = [
    {
      label: 'Họ tên',
      render: item => {
        const staff = item as Staff
        return <div className="min-w-36">
          <button
            type="button"
            className="text-left font-semibold text-slate-900 decoration-indigo-600 underline-offset-4 hover:text-indigo-700 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            onClick={() => setSelectedStaff(staff)}
            aria-label={`Xem chi tiết nhân sự ${staff.name}`}
          >{staff.name}</button>
          <div className="mt-0.5 text-xs text-slate-500">{staff.role || 'Chưa cập nhật vai trò'}</div>
        </div>
      },
    },
    {
      label: 'Phạm vi phụ trách',
      render: item => {
        const value = (item as Staff).scope?.trim() || 'Chưa cập nhật'
        return <span className="block max-w-[260px] truncate text-slate-700" title={value}>{value}</span>
      },
    },
    {
      label: 'Đầu ra kỳ vọng',
      render: item => {
        const value = (item as Staff).output?.trim() || 'Chưa cập nhật'
        return <span className="block max-w-[260px] truncate text-slate-700" title={value}>{value}</span>
      },
    },
    { label: 'Trạng thái', render: item => statusBadge((item as Staff).status) },
  ]

  return <>
    <ReportEntityManager
      collection="staff"
      title="Nhân sự"
      noun="nhân sự"
      description="Quản lý vai trò, phạm vi phụ trách và đầu ra kỳ vọng. Bấm vào tên để xem hồ sơ đầy đủ."
      fields={fields}
      columns={columns}
      responsiveCards
    />
    <Dialog
      open={!!selectedStaff}
      title={selectedStaff?.name ?? 'Chi tiết nhân sự'}
      description={selectedStaff?.role || 'Thông tin hồ sơ nhân sự'}
      onOpenChange={open => { if (!open) setSelectedStaff(null) }}
    >
      {selectedStaff && <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Mã nhân sự</p>
            <p className="mt-1 break-all text-sm font-semibold text-slate-800">{selectedStaff.id}</p>
          </div>
          {statusBadge(selectedStaff.status)}
        </div>
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Phạm vi phụ trách</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{selectedStaff.scope?.trim() || 'Chưa cập nhật phạm vi phụ trách.'}</p>
        </section>
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Đầu ra kỳ vọng</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{selectedStaff.output?.trim() || 'Chưa cập nhật đầu ra kỳ vọng.'}</p>
        </section>
      </div>}
    </Dialog>
  </>
}
