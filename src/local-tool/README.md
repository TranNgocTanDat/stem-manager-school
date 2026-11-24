# Tool soạn báo bài trên Zalo PC

## Dùng ứng dụng Windows

Người dùng cài STEM Manager Tool Zalo, mở ứng dụng, bấm Chạy tool và để ứng dụng chạy trong lúc dùng website. Python được đóng gói bên trong bản cài; người dùng không cần cài Python. Zalo PC vẫn cần được cài và đăng nhập riêng.

Ứng dụng mở dịch vụ local tại http://127.0.0.1:17381. Website STEM Manager trên cùng máy gửi bản nháp và tên nhóm đã lưu ở hồ sơ trường đến dịch vụ này. Trước khi tìm, tool đưa Zalo về cửa sổ chuẩn khoảng 1200 × 780 px, tự giới hạn theo vùng làm việc của màn hình và căn giữa; tool không phóng to toàn màn hình. Tool chụp vùng kết quả một lần, dùng Tesseract OCR tiếng Việt để so tên từng liên hệ với tên đã lưu, rồi bấm đúng dòng duy nhất khớp chính xác. Các kết quả gần giống không cản việc chọn đúng nhóm. Nếu không có kết quả khớp, có nhiều dòng trùng tên hoặc OCR không đủ chắc, tool dừng trước khi dán để người dùng chọn thủ công. Sau khi mở dòng khớp, tool không chạy OCR lần hai; tool dán nội dung và ảnh nhưng không tự gửi tin.

Bản cài Windows đóng gói Tesseract cùng dữ liệu nhận diện tiếng Việt và tiếng Anh, vì vậy người dùng cuối không cần cài riêng. Nên dùng model `vie.traineddata` từ `tessdata_best` để giảm lỗi mất dấu/nhầm dấu gạch dưới. Khi chạy mã nguồn trực tiếp, cần cài Tesseract OCR có `vie.traineddata` và `eng.traineddata`, hoặc đặt `STEM_TESSERACT_PATH` tới `tesseract.exe` hay `STEM_TESSERACT_HOME` tới thư mục cài đặt. Máy dùng để build cần cài Tesseract; đặt `STEM_TESSERACT_VIE_DATA` tới model tiếng Việt tốt hơn nếu không dùng model mặc định. Script build chép engine và hai model vào installer.

## Chạy trực tiếp khi phát triển

Có thể chạy trực tiếp trước khi đóng gói ứng dụng Windows. Cài Python 3.10 trở lên và chạy từ thư mục gốc dự án:

    py -3 .\src\local-tool\zalo_draft_tool.py

Nếu lệnh `py` không có trên máy, dùng:

    python .\src\local-tool\zalo_draft_tool.py

Tool Windows chỉ dùng thư viện chuẩn của Python và thành phần có sẵn của Windows; không cần `pip install`. `requirements-build.txt` chỉ dùng khi đóng gói file `.exe` bằng PyInstaller.

Nếu dùng website đã triển khai, script đã cho phép origin https://stem-manager-school.vercel.app. Origin Vite localhost:5173 cũng được cho phép mặc định. Có thể thêm origin khác bằng biến STEM_ZALO_TOOL_ALLOWED_ORIGINS.

## Đóng gói ứng dụng Windows

Xem electron/README.md. Máy phát triển cần Node.js, npm, Python 3 và mạng để lấy thư viện build. Sau đóng gói, người cài ứng dụng không cần Python.

Tên nhóm và bản nháp lưu cục bộ trong %LOCALAPPDATA%\STEMManagerZaloTool. Tool không lưu mật khẩu Zalo, không tự gửi tin, cũng không tự đánh dấu đã báo.
