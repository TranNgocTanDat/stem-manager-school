import { Badge } from '../../components/ui/badge'
import type { Issue } from '../../api/reportWork'
import { ReportEntityManager, type Column, type Field } from '../../components/reports/ReportEntityManager'

const kinds = [{ value: 'ISSUE', label: 'Vướng mắc đang xảy ra' }, { value: 'RISK', label: 'Rủi ro có thể xảy ra' }, { value: 'ACTION', label: 'Việc cần hỗ trợ / hành động' }]
const levels = ['Theo dõi', 'Cần phối hợp', 'Cần hỗ trợ nguồn lực']
const statuses = [{ value: 'OPEN', label: 'Mới ghi nhận' }, { value: 'IN_PROGRESS', label: 'Đang xử lý' }, { value: 'RESOLVED', label: 'Đã giải quyết' }, { value: 'CLOSED', label: 'Đã đóng' }]
const fields: Field[] = [
  { key: 'kind', label: 'Loại mục', type: 'select', options: kinds },
  { key: 'title', label: 'Tiêu đề', type: 'textarea', wide: true },
  { key: 'level', label: 'Mức độ ảnh hưởng', type: 'select', options: levels.map(value => ({ value, label: value })) },
  { key: 'status', label: 'Trạng thái xử lý', type: 'select', options: statuses },
  { key: 'impact', label: 'Ảnh hưởng / bối cảnh', type: 'textarea', wide: true, optional: true },
  { key: 'proposal', label: 'Hành động hoặc phương án xử lý', type: 'textarea', wide: true },
  { key: 'owner', label: 'Người phụ trách', optional: true },
  { key: 'dueDate', label: 'Hạn xử lý', type: 'date', optional: true },
  { key: 'period', label: 'Kỳ báo cáo', type: 'select', optional: true },
]
const kindLabel = (value?: string) => kinds.find(item => item.value === value)?.label ?? 'Vướng mắc đang xảy ra'
const statusLabel = (value?: string) => statuses.find(item => item.value === value)?.label ?? 'Mới ghi nhận'
const columns: Column[] = [
  { label: 'Nội dung', render: item => { const row = item as Issue; return <><b>{row.title}</b><p className="mt-1 text-xs text-slate-500">{kindLabel(row.kind)}{row.impact ? ` · ${row.impact}` : ''}</p></> } },
  { label: 'Mức độ', render: item => { const row = item as Issue; return <Badge variant={row.level === 'Cần hỗ trợ nguồn lực' ? 'destructive' : 'outline'}>{row.level}</Badge> } },
  { label: 'Phụ trách / hạn', render: item => { const row = item as Issue; return <><span>{row.owner || 'Chưa phân công'}</span><p className="mt-1 text-xs text-slate-500">Hạn: {row.dueDate || 'Chưa đặt hạn'}</p></> } },
  { label: 'Trạng thái', render: item => { const row = item as Issue; return <Badge variant={row.status === 'RESOLVED' || row.status === 'CLOSED' ? 'secondary' : row.status === 'IN_PROGRESS' ? 'outline' : 'destructive'}>{statusLabel(row.status)}</Badge> } },
  { label: 'Hành động tiếp theo', render: item => (item as Issue).proposal },
]

export default function ReportIssuesPage() {
  return <ReportEntityManager collection="issues" title="Vướng mắc & hành động" noun="mục theo dõi" description="Tách vấn đề đang xảy ra, rủi ro sắp tới và yêu cầu hỗ trợ; mỗi mục có người phụ trách, hạn xử lý và trạng thái." fields={fields} columns={columns} />
}
