// Dữ liệu STEM dùng chung (tạm thời cho cả KDI và ETech).
// Mỗi dòng có 8 bài học; bài Event tổng kết học phần được thêm tự động thành bài 9 khi đọc bảng.
// Có thể dán trực tiếp từ Excel (cột cách nhau bằng Tab) hoặc dùng dấu |.
// Mã khóa: Tink-G<khối>.<n> (theo khối), Rover-M<n>.<m>, Straw-M<n>.<m> (theo module), Rio-... (chưa có dữ liệu)
export const STEM_BASE = `
Tink-G1.1 | Chong chóng giấy | Tai động vật | Mắt kính | Mắt kính | Mini robot | Những chiếc răng xinh | Đồng hồ của em | Đồng hồ của em
Tink-G1.2 | Tiểu quái | Tiểu quái | Tên lửa | Mặt trời và Trái Đất | Mặt trời và Trái Đất | Thử thách xây tháp ly | Trò chơi bóng lăn | Trò chơi bóng lăn
Tink-G1.3 | Cột đèn giao thông xoay | Dụng cụ gấp áo | Ngôi nhà mơ ước | Ai nhanh hơn | Vòng quay số đếm | Quà tặng thầy cô | Dụng cụ dọn rác | Thực vật quanh em
Tink-G1.4 | Mô hình xe lửa | Gia đình yêu thương | Vật nuôi ngộ nghĩnh (BH) | Mắt kính (BH) | Những chiếc răng xinh (BH) | Tờ lịch ngày | Khung cửa sổ kể chuyện ngày đêm | Bóng rổ mini
Tink-G2.1 | Khung hình | Phương tiện giao thông đường bộ | Phương tiện giao thông đường bộ | Robot dọn dẹp | Người máy tinh nghịch | Người máy tinh nghịch | Bàn tay robot | Bàn tay robot
Tink-G2.2 | Mê cung | Mê cung | Thử thách xây cầu giấy chịu lực | Robot vẽ tranh | Robot vẽ tranh | Bay vào vũ trụ | Hệ Mặt Trời | Hệ Mặt Trời
Tink-G2.3 | Cây gia đình | Nghề nghiệp quanh em | Thước gấp | Trò chơi thẳng hàng | Phương tiện giao thông đường bộ (BH) | Gian hàng của em | Biểu đồ tranh | Mê cung toán học
Tink-G2.4 | Môi trường sống của động vật (BH G2) | Người máy tinh nghịch (BH) | Khẩu trang của em | Mô hình cơ quan bài tiết nước tiểu (BH) | Thùng rác nắp lật | Đồng hồ bốn mùa | Người máy dọn dẹp | Khung hình (BH)
Tink-G3.1 | Tàu du hành vũ trụ | Sự sống ngoài Trái Đất | Sự sống ngoài Trái Đất | Mũ phi hành gia | Mũ phi hành gia | Vệ tinh | Vệ tinh | Spinner
Tink-G3.2 | Robot thú cưng | Robot thú cưng | Vương miện | Vương miện | Xe nam châm | Xe nam châm | Trò chơi câu cá | Trò chơi câu cá
Tink-G3.3 | Thời gian biểu | Mô hình cứu hỏa mini (BH) | Đèn học sáng tạo (BH) | Quạt điện mini (G3) | Sổ tay tình bạn | Bảng nhân xoay (BH) | Chiếc cân thăng bằng | Trò chơi thời gian
Tink-G3.4 | Sổ tay thực vật quanh em | Lịch để bàn (BH) | Bộ đồ dùng học tập | Mô hình cơ quan tiêu hóa (BH) | Mô hình não bộ (BH) | Sáng chế đồ chơi | Hệ Mặt Trời (BH) | Các dạng địa hình trên Trái Đất
Tink-G4.1 | Ống nghe điện thoại | Nhạc cụ | Tai nghe chống ồn | Tai nghe chống ồn | Vòng tuần hoàn của nước | Vòng tuần hoàn của nước | Windmill | Windmill
Tink-G4.2 | Máy bay trực thăng | Máy bay trực thăng | Thử thách marshmallow | Người điện | Người điện | Người điện | Điều phối giao thông | Điều phối giao thông
Tink-G4.3 | Bình tưới nhỏ giọt tự động | Vòng tuần hoàn của nước (BH) | Windmill (BH) | Rạp chiếu bóng mini (BH) | Tai nghe chống ồn (BH) | Túi giữ nhiệt đa năng | Làm thiệp 3D | Hộp tiết kiệm
Tink-G4.4 | Chậu cây thân thiện với môi trường | Thế giới nấm | Trò chơi dinh dưỡng | Thực đơn cân bằng, lành mạnh cho em | Đồ chơi con quay (BH) | Làm diều giấy | Câu chuyện chuỗi thức ăn trong tự nhiên | Đèn ông sao (BH)
Tink-G5.1 | Xe phản lực | Xe phản lực | Quạt điện | Quạt điện | Trò chơi bắn bóng | Trò chơi bắn bóng | Xe với động cơ vàng | Xe với động cơ vàng
Tink-G5.2 | Thử thách đáp tàu | Thử thách đáp tàu | Thiết kế đèn | Thiết kế đèn | Tàu lượn siêu tốc | Tàu lượn siêu tốc | Wire Loop | Wire Loop
Tink-G5.3 | Bộ trò chơi chinh phục | Tinh thể lấp lánh | Nhà thiết kế tài năng (xe phản lực) | Bức tranh lung linh | Trò chơi mê cung điện | Đèn năng lượng mặt trời (BH) | Câu chuyện về sự sinh sản của thực vật có hoa | Con quay sắc màu
Tink-G5.4 | Vòng đời của bướm (BH) | Nhà kinh doanh nhí | Magic cube (BH) | Tuyên truyền phòng chống hoả hoạn | Chiếc hộp phân loại | Bộ trò chơi "Một vòng Việt Nam" | Mô hình lọc nước (BH) | Tangram 3D
Tink-G6.1 | Thử thách bàn giấy chịu lực | Thử thách bàn giấy chịu lực | Thử thách trứng rơi | Thử thách trứng rơi | Máy bắn đá | Game center | Game center | Game center
Tink-G6.2 | Crazy robot | Nhà an ninh | Nhà an ninh | Looks like - Works like Prototype | Đèn xoay | Đèn xoay | Sáng tạo vật dụng gia đình | Sáng tạo vật dụng gia đình
Tink-G6.3 | Trò chơi bi lắc | Trò chơi bi lắc | Trò chơi bi lắc | Bàn cờ lục giác | Bàn cờ lục giác | Bàn cờ lục giác | Hộp gấp gọn | Hộp gấp gọn
Tink-G7.1 | Rạp chiếu bóng | Rạp chiếu bóng | CAM toy | CAM toy | Trebuchet | Trebuchet | Cần cẩu điện | Cần cẩu điện
Tink-G7.2 | Hộp quà bí mật | Hộp quà bí mật | Máy hút bụi cầm tay | Máy hút bụi cầm tay | Máy hút bụi cầm tay | Thang máy | Thang máy | Thang máy
Tink-G7.3 | Hộp thức ăn cho Pet | Hộp thức ăn cho Pet | Xe đua vượt thử thách | Xe đua vượt thử thách | Xe đua vượt thử thách | Máy vẽ tranh tỉ lệ | Máy vẽ tranh tỉ lệ | Máy vẽ tranh tỉ lệ
Tink-G8.1 | Vật dụng tự cân bằng | Máy rót nước | Máy rót nước | Mái che di động | Mái che di động | Hệ thống thủy lực | Hệ thống thủy lực | Hệ thống thủy lực
Tink-G8.2 | Vòng LED biến hóa | Vòng LED biến hóa | Vòng LED biến hóa | Cù quay | Cù quay | Giải mã két sắt | Giải mã két sắt | Giải mã két sắt
Tink-G9.1 | Game bóng đá | Game bóng đá | Xe giảm tốc | Xe giảm tốc | Vòng quay hoạt hình | Thành phố ánh sáng | Thành phố ánh sáng | Thành phố ánh sáng
Tink-G9.2 | Mặt cong Hyperboloid | Mặt cong Hyperboloid | Con lăn tốc độ | Con lăn tốc độ | Floating table | Floating table | Hologram | Hologram
Tink-G10.1 | Đu quay Mặt Trời | Đu quay Mặt Trời | Đu quay Mặt Trời | Đèn ma thuật | Đèn ma thuật | Hệ thống báo động | Hệ thống báo động | Hệ thống báo động
Tink-G10.2 | Nhịp điệu cơ cấu cam | Nhịp điệu cơ cấu cam | Nhịp điệu cơ cấu cam | Nét đẹp Hyperbolic Paraboloid | Nét đẹp Hyperbolic Paraboloid | Máy phát bóng | Máy phát bóng | Máy phát bóng
Tink-G11.1 | Chinh phục Fansipan | Chinh phục Fansipan | Cầu xoay sông Hàn | Cầu xoay sông Hàn | Quầy nước 0 đồng | Quầy nước 0 đồng | Nhà xanh | Nhà xanh
Tink-G12.1 | Máy bán hàng | Máy bán hàng | Máy phát điện | Máy phát điện | Mô tô điện | Mô tô điện | Khởi nghiệp | Khởi nghiệp
Rover-M1.1 | Hạ cánh trên hành tinh đỏ | Kỹ sư điều khiển nhí | Kỹ sư điều khiển nhí | Vượt qua thung lũng | Vượt qua thung lũng | Liên lạc với Trái Đất | Liên lạc với Trái Đất | Khai thác tài nguyên
Rover-M2.1 | Hành trình khám phá Sao Hoả | Hành trình khám phá Sao Hoả | Giải mã bí ẩn thời tiết Sao Hoả | Thung lũng núi đá | Thử thách phiêu lưu: Vùng đất hoang sơ | Trở lại trạm cơ sở | Nhà thám hiểm vũ trụ | Nhà thám hiểm vũ trụ
Straw-M1.1 | Thế giới hình học | Tháp hợp tác | Máy công thành | Vòng đội đầu quyền năng | Thời tiết | Thời tiết | Khinh khí cầu | Sáng tạo đồ vật quanh em
Straw-M1.2 | Lễ hội lồng đèn | Sáng tạo mô hình robot | Bông hoa đẹp nhất | Tay gắp robot | Khu vui chơi | Thế giới động vật | Ngày hội Strawbees | Ngày hội Strawbees
`
