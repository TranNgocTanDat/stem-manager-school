# Ứng dụng desktop tool Zalo

Ứng dụng Electron có giao diện chạy/dừng dịch vụ Python local. PyInstaller đóng gói Python runtime và mã tool thành một file EXE bên trong installer Windows; người dùng cuối không phải cài Python.

## Tạo bộ cài Windows

Máy đóng gói cần Node.js LTS, npm, Python 3 và kết nối mạng để tải dependencies lần đầu:

1. Ở thư mục gốc project, chạy npm install.
2. Chạy npm run desktop:build:win.
3. Installer NSIS được tạo trong release/zalo-desktop-0.1.11.

Lệnh đóng gói chạy PyInstaller trước, sau đó electron-builder tạo installer Windows x64. Chữ ký số chưa được cấu hình; Windows SmartScreen có thể hiển thị cảnh báo cho bản cài chưa ký.

## Phát hành để tải từ website

Không đưa installer lớn vào Vercel static output. Đưa file installer trong release/zalo-desktop-0.1.11 lên GitHub Releases hoặc object storage/CDN, sau đó đặt biến build frontend:

VITE_ZALO_DESKTOP_DOWNLOAD_URL=https://github.com/TranNgocTanDat/stem-manager-school/releases/download/<release-tag>/STEM-Manager-Zalo-Setup-0.1.11.exe

Khi frontend build lại, mục Dữ liệu hệ thống hiển thị nút tải. Không deploy website hay upload bản phát hành tự động.

## Cách dùng

1. Cài và mở STEM Manager · Tool Zalo trên đúng máy đang mở Zalo Desktop.
2. Bấm Chạy tool.
3. Mở website STEM Manager bằng trình duyệt trên cùng máy, đăng nhập và tạo bản nháp báo bài.
4. Tool tự mở nhóm nếu tìm thấy đúng một dòng kết quả; nếu có nhiều dòng hoặc không đọc được danh sách, người dùng chọn nhóm thủ công. Tool lấy tên nhóm từ hồ sơ trường, không lưu một cấu hình nhóm riêng trên máy. Kiểm tra văn bản và ảnh trong Zalo rồi tự bấm gửi.

Ứng dụng Electron không nhúng trang website bên trong và không cấp Node.js cho nội dung web. Website tiếp tục giao tiếp với dịch vụ loopback hiện hữu. Tool chỉ dán nội dung, không tự gửi tin. Bản nháp lưu trong %LOCALAPPDATA%\STEMManagerZaloTool trên Windows.
