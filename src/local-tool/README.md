# Tool soạn báo bài trên Zalo PC

Tool chạy trên máy Windows bằng Python 3, chỉ dùng thư viện có sẵn. Khi bấm **Mở nhóm & dán vào Zalo PC** trên website, tool lấy nội dung báo bài, tìm tên nhóm đã ghép với trường, mở kết quả và điền nội dung vào ô soạn tin. Tool dừng ở đó; bạn kiểm tra nhóm/nội dung và tự gửi.

## Khởi động

Mở PowerShell tại thư mục gốc của dự án frontend và chạy:

```powershell
python .\src\local-tool\zalo_draft_tool.py
```

Tool mở ở `http://127.0.0.1:17381`. Giữ cửa sổ PowerShell chạy trong lúc sử dụng. Nếu lệnh `python` không nhận diện, cài Python 3 rồi mở lại terminal.

## Sử dụng

1. Khởi động tool và đăng nhập sẵn vào Zalo PC.
2. Mở báo bài của trường trên website và bấm **Mở nhóm & dán vào Zalo PC**.
3. Lần đầu với mỗi trường, website đưa bạn tới trang tool để nhập và lưu đúng tên nhóm. Bấm **Mở nhóm & dán vào Zalo PC** trong trang tool để tiếp tục.
4. Những lần sau, tool tự tìm nhóm theo tên đã lưu, mở kết quả đầu tiên và dán nội dung vào ô chat.
5. Kiểm tra tên nhóm, nội dung và hình ảnh trong Zalo PC rồi tự nhấn gửi. Sau khi gửi thành công, quay lại website và bấm **Đã báo**.

Tool không đọc/lưu mật khẩu Zalo, không tự nhấn nút gửi và không tự đánh dấu đã báo. Bản nháp nằm trong bộ nhớ của tool cho đến khi dừng tiến trình; tên nhóm được lưu riêng trong `%LOCALAPPDATA%\STEMManagerZaloTool\school-groups.json`. Thao tác điều khiển dựa trên vị trí giao diện Zalo PC nên nếu Zalo thay đổi bố cục, hãy kiểm tra nhóm và ô nhập trước khi gửi. Nếu có nhóm trùng tên, xác nhận nhóm được mở là đúng.

## Website production

Mặc định chỉ cho phép website Vite tại `localhost:5173` và `127.0.0.1:5173`. Để dùng từ website đã triển khai, trước khi khởi động tool hãy đặt biến môi trường `STEM_ZALO_TOOL_ALLOWED_ORIGINS` thành origin website, ví dụ:

```powershell
$env:STEM_ZALO_TOOL_ALLOWED_ORIGINS = "https://ten-mien-frontend-cua-ban"
python .\src\local-tool\zalo_draft_tool.py
```

Có thể đổi địa chỉ cổng bằng `STEM_ZALO_TOOL_PORT`; khi đổi cổng, đặt `VITE_ZALO_TOOL_URL` cho frontend thành `http://127.0.0.1:<cổng>` rồi khởi động lại Vite.
