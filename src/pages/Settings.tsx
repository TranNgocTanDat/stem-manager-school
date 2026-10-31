import { Card, CardContent } from '../components/ui/card'
import { PageHeader } from '../components/ui/page-header'

const WINDOWS_RELEASE_BASE = 'https://github.com/TranNgocTanDat/stem-manager-school/releases/download/v1.0.1/'
const MAC_RELEASE_BASE = 'https://github.com/TranNgocTanDat/stem-manager-school/releases/download/v1.0.0/'
const DEFAULT_WINDOWS_URL = `${WINDOWS_RELEASE_BASE}STEM-Manager-Zalo-Setup-0.1.4.exe`
const DEFAULT_MAC_ARM_URL = `${MAC_RELEASE_BASE}STEM-Manager-Zalo-Mac-0.1.0-arm64.dmg`
const DEFAULT_MAC_INTEL_URL = `${MAC_RELEASE_BASE}STEM-Manager-Zalo-Mac-0.1.0-x64.dmg`
function safeDownloadUrl(value: string | undefined, fallback: string) {
  try {
    const parsed = new URL(value?.trim() || fallback)
    return parsed.protocol === 'https:' ? parsed.toString() : ''
  } catch {
    return ''
  }
}
const isMacPlatform = typeof navigator !== 'undefined' && /Macintosh|Mac OS X/i.test(navigator.userAgent)
const downloadOptions = isMacPlatform
  ? [
      { label: 'Tải Mac · Apple Silicon', url: safeDownloadUrl(import.meta.env.VITE_ZALO_DESKTOP_MAC_ARM64_DOWNLOAD_URL as string | undefined, DEFAULT_MAC_ARM_URL) },
      { label: 'Tải Mac · Intel', url: safeDownloadUrl(import.meta.env.VITE_ZALO_DESKTOP_MAC_X64_DOWNLOAD_URL as string | undefined, DEFAULT_MAC_INTEL_URL) },
    ]
  : [{ label: 'Tải ứng dụng Windows', url: safeDownloadUrl(import.meta.env.VITE_ZALO_DESKTOP_DOWNLOAD_URL as string | undefined, DEFAULT_WINDOWS_URL) }]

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
          <h3 className="font-medium">Tool soạn báo bài trên Zalo Desktop</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">Ứng dụng chạy trên cùng máy với Zalo Desktop. Bản cài đã đóng gói Python nên người dùng không cần cài Python riêng.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {downloadOptions.map(option => option.url ? (
            <a key={option.label} href={option.url} target="_blank" rel="noopener noreferrer" download
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">
              {option.label}
            </a>
          ) : null)}
        </div>
        {isMacPlatform && <p className="text-sm leading-6 text-slate-600">Lần đầu dùng trên Mac, hãy cấp quyền Trợ năng và Automation cho STEM Manager Tool Zalo trong System Settings để tool điều khiển Zalo.</p>}
        <ol className="list-inside list-decimal space-y-1.5 text-sm leading-6 text-slate-600">
          <li>Cài và mở ứng dụng trên máy đang đăng nhập Zalo Desktop.</li>
          <li>Bấm <strong>Chạy tool</strong>, rồi dùng website trên cùng máy.</li>
          <li>Tool chỉ dán nội dung và ảnh vào khung soạn tin; bạn tự kiểm tra rồi gửi.</li>
        </ol>
        <p className="text-xs leading-5 text-slate-500">Bản nháp và tên nhóm được lưu cục bộ trong tài khoản máy tính đang sử dụng.</p>
      </CardContent></Card>
    </div>
  )
}
