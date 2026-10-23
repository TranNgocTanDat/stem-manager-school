import { Card, CardContent } from '../components/ui/card'
import { PageHeader } from '../components/ui/page-header'

export default function Settings() {
  return (
    <div className="max-w-xl space-y-5">
      <PageHeader title="Dữ liệu hệ thống" />
      <Card><CardContent className="space-y-3 p-5">
        <h3 className="font-medium">Backend là nguồn dữ liệu chính</h3>
        <p className="text-sm leading-6 text-slate-600">Danh sách trường, khu vực, đăng ký chương trình, kế hoạch, tiến độ, lịch báo bài và ngày nghỉ được tải từ API. Mọi thay đổi trong màn hình quản lý sẽ được lưu trực tiếp lên backend.</p>
        <p className="text-sm leading-6 text-slate-600">Dữ liệu lưu tạm trong trình duyệt cũ đã được xóa. Đăng nhập lại để tải dữ liệu mới nhất từ máy chủ.</p>
      </CardContent></Card>
    </div>
  )
}
