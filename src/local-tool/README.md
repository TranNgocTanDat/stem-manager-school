# Tool soạn báo bài trên Zalo PC

## Dùng ứng dụng Windows

Người dùng cài STEM Manager Tool Zalo, mở ứng dụng, bấm Chạy tool và để ứng dụng chạy trong lúc dùng website. Python được đóng gói bên trong bản cài; người dùng không cần cài Python. Zalo PC vẫn cần được cài và đăng nhập riêng.

Ứng dụng mở dịch vụ local tại http://127.0.0.1:17381. Website STEM Manager trên cùng máy gửi bản nháp đến dịch vụ này. Trên Windows, tool tìm tên nhóm đã lưu, đọc kết quả qua Windows UI Automation và tự mở/dán khi có đúng một nhóm trùng tên, đồng thời xác minh tên ở phần tiêu đề cuộc trò chuyện. Nếu không đọc được, không có kết quả chính xác hoặc có nhiều kết quả trùng tên, tool dừng trước khi dán và yêu cầu chọn thủ công. Tool không bao giờ tự gửi tin; người dùng kiểm tra nội dung/ảnh rồi tự nhấn gửi.

## Chạy trực tiếp khi phát triển

Có thể chạy trực tiếp trước khi đóng gói ứng dụng Windows. Cài Python 3.10 trở lên và chạy từ thư mục gốc frontend:

    py -3 .\src\local-tool\zalo_draft_tool.py

Nếu lệnh `py` không có trên máy, dùng:

    python .\src\local-tool\zalo_draft_tool.py

Tool Windows chỉ dùng thư viện chuẩn của Python và thành phần có sẵn của Windows; không cần `pip install`. `requirements-build.txt` chỉ dùng khi đóng gói file `.exe` bằng PyInstaller.

Nếu dùng website đã triển khai, script đã cho phép origin https://stem-manager-school.vercel.app. Origin Vite localhost:5173 cũng được cho phép mặc định. Có thể thêm origin khác bằng biến STEM_ZALO_TOOL_ALLOWED_ORIGINS.

## Đóng gói ứng dụng Windows

Xem electron/README.md. Máy phát triển cần Node.js, npm, Python 3 và mạng để lấy thư viện build. Sau đóng gói, người cài ứng dụng không cần Python.

Tên nhóm và bản nháp lưu cục bộ trong %LOCALAPPDATA%\STEMManagerZaloTool. Tool không lưu mật khẩu Zalo, không tự gửi tin, cũng không tự đánh dấu đã báo.
