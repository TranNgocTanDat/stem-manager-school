# Ứng dụng desktop tool Zalo

Ứng dụng Electron có giao diện chạy/dừng dịch vụ Python local. PyInstaller đóng gói Python runtime và mã tool thành một file EXE bên trong installer Windows; người dùng cuối không phải cài Python.

## Tạo bộ cài Windows

Máy đóng gói cần Node.js LTS, npm, Python 3, Tesseract OCR có dữ liệu tiếng Anh `eng`, model tiếng Việt `vie`, và kết nối mạng để tải dependencies lần đầu. Script ưu tiên `build/ocr-models/vie.traineddata` nếu có, sau đó mới dùng `STEM_TESSERACT_VIE_DATA` hoặc model trong thư mục cài Tesseract. Nên dùng model `vie.traineddata` từ `tessdata_best` để đọc chính xác dấu tiếng Việt. Có thể đặt `STEM_TESSERACT_HOME` tới thư mục cài đặt nếu Tesseract không ở `Program Files\Tesseract-OCR`. Windows installer đóng gói engine OCR nên người dùng cuối không cần cài Tesseract.

1. Ở thư mục gốc project, chạy npm install.
2. Chạy npm run desktop:build:win.
3. Installer NSIS được tạo trong release/zalo-desktop-0.1.18.

Lệnh đóng gói chạy PyInstaller trước, sau đó electron-builder tạo installer Windows x64. Chữ ký số chưa được cấu hình; Windows SmartScreen có thể hiển thị cảnh báo cho bản cài chưa ký.

## Phát hành để tải từ website

Không đưa installer lớn vào Vercel static output. Đưa file installer trong release/zalo-desktop-0.1.18 lên GitHub Releases hoặc object storage/CDN, sau đó đặt biến build frontend:

VITE_ZALO_DESKTOP_DOWNLOAD_URL=https://github.com/TranNgocTanDat/stem-manager-school/releases/download/<release-tag>/STEM-Manager-Zalo-Setup-0.1.18.exe

Khi frontend build lại, mục Dữ liệu hệ thống hiển thị nút tải. Không deploy website hay upload bản phát hành tự động.

## Cách dùng

1. Cài và mở STEM Manager · Tool Zalo trên đúng máy đang mở Zalo Desktop.
2. Bấm Chạy tool.
3. Mở website STEM Manager bằng trình duyệt trên cùng máy, đăng nhập và tạo bản nháp báo bài.
4. Khi báo bài, tool đưa cửa sổ Zalo về cỡ thao tác chuẩn nếu Windows cho phép; nếu cửa sổ đã đúng cỡ và đang nằm gọn trên màn hình thì giữ nguyên. Tool chụp kết quả một lần, mở nhóm khớp chính xác duy nhất; nếu OCR không đọc được tên nhưng Zalo báo đúng một liên hệ, tool mở liên hệ duy nhất đó. Tool dán nội dung vào ô soạn tin và dừng lại; nếu kết quả mơ hồ thì yêu cầu chọn nhóm thủ công. Tool không tự gửi tin.

Ứng dụng Electron không nhúng trang website bên trong và không cấp Node.js cho nội dung web. Website tiếp tục giao tiếp với dịch vụ loopback hiện hữu. Tool chỉ dán nội dung, không tự gửi tin. Bản nháp lưu trong %LOCALAPPDATA%\STEMManagerZaloTool trên Windows.
