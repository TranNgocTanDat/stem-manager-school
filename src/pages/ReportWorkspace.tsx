import { Outlet } from 'react-router-dom'
import { ReportWorkProvider, useReportWork } from '../components/reports/ReportWorkContext'
import { Button } from '../components/ui/button'

function ReportWorkspaceContent(){const {loadError,refresh}=useReportWork();return <div className="space-y-5">{loadError&&<div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><span>Không tải được dữ liệu báo cáo từ API `/report-work`: {loadError}</span><Button size="sm" variant="outline" onClick={()=>void refresh()}>Thử lại</Button></div>}<Outlet/></div>}
export default function ReportWorkspace(){return <ReportWorkProvider><ReportWorkspaceContent/></ReportWorkProvider>}
