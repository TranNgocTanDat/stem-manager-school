import { Card, CardContent } from '../components/ui/card'
import { PageHeader } from '../components/ui/page-header'

const DEFAULT_ZALO_DESKTOP_DOWNLOAD_URL = 'https://github.com/TranNgocTanDat/stem-manager-school/releases/download/v1.0.0/STEM-Manager-Zalo-Setup-0.1.0.exe'
const configuredDownloadUrl = (import.meta.env.VITE_ZALO_DESKTOP_DOWNLOAD_URL as string | undefined)?.trim() || DEFAULT_ZALO_DESKTOP_DOWNLOAD_URL
const downloadUrl = (() => {
  try {
    const parsed = new URL(configuredDownloadUrl)
    return parsed.protocol === 'https:' ? parsed.toString() : ''
  } catch {
    return ''
  }
})()

export default function Settings() {
  return (
    <div className="max-w-2xl space-y-5">
      <PageHeader title="Dữ liệu hệ thống" />
      <Card><CardContent className="space-y-3 p-5">
        <h3 className="font-medium">Backend là nguồn dữ liệu chính</h3>
        <p className="text-sm leading-6 text-slate-600">Danh sách trường, khu vực, đăng ký chương trình, kế hoạch, tiến độ, lịch báo bài và ngày nghỉ được tải từ API. Mọi thay đổi trong màn hình quản lý sẽ được lưu trực tiếp lên backend.</p>
        <p className="text-sm leading-6 text-slate-600">Dữ liệu lưu tạm trong trình duyệt cũ đã được xóa. Đăng nhập lại để tải dữ liệu mới nhất từ máy chủ.</p>
      </CardContent></Card>

      <Card><CardContent className="space-y-4 p-5">
        <div>
          <h3 className="font-medium">Tool soạn báo bài trên Zalo PC</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">Ứng dụng Windows chạy tool ngay trên máy đang mở Zalo. Bản cài đã đóng gói Python nên người dùng không cần cài Python riêng.</p>
        </div>
        {downloadUrl ? (
          <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">
            Tải ứng dụng Windows
          </a>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm leading-6 text-amber-900">
            Link tải chưa được cấu hình. Sau khi tạo bộ cài, đưa file lên GitHub Releases hoặc CDN rồi đặt biến <code className="rounded bg-white/70 px-1 py-0.5 text-xs">VITE_ZALO_DESKTOP_DOWNLOAD_URL</code> trước khi build frontend.
          </div>
        )}
        <ol className="list-inside list-decimal space-y-1.5 text-sm leading-6 text-slate-600">
          <li>Cài và mở ứng dụng trên máy đang đăng nhập Zalo PC.</li>
          <li>Bấm <strong>Chạy tool</strong>, rồi dùng website trên cùng máy.</li>
          <li>Tool chỉ dán nội dung và ảnh vào khung soạn tin; bạn tự kiểm tra rồi gửi.</li>
        </ol>
        <p className="text-xs leading-5 text-slate-500">Bản nháp và tên nhóm vẫn được lưu cục bộ trong tài khoản Windows đang sử dụng.</p>
      </CardContent></Card>
    </div>
  )
}
