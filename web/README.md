# TreeWSN Web

## Mở website

1. **Bước 1 — Mở trình duyệt Chrome hoặc Edge.**
2. **Bước 2 — Nhấn Ctrl + O** để mở hộp thoại chọn file.
3. **Bước 3 — Trỏ đến file index.html trong folder web** của dự án trên máy, chọn file rồi nhấn Open/Mở.

Nếu dùng Git chung, pull dự án về máy trước. Nếu nhận ZIP, giải nén nguyên thư mục trước.
Giữ index.html, styles.css và thư mục js cùng cấu trúc đã gửi.
Không cần build ESP32, npm hay Python để dùng web.

## Nhận dữ liệu phần cứng

1. Đóng Serial Monitor và Ghi_log.bat đang giữ COM gateway.
2. Nhấn Kết nối COM, chọn cổng gateway. Thông số 115200, 8N1.
3. Chờ network/node_status. Mở cổng thành công chưa đồng nghĩa đã nhận gateway.
4. Bấm node tại Tổng quan để chọn và tô sáng. Mở tab Chi tiết node để xem biểu đồ và nhật ký theo session.
5. Xuất dữ liệu khi kết thúc. Nhấn Ngắt COM để kết thúc lần ghi.

Web chỉ đọc. Không gửi SET, DEBUG hoặc ACK; không thay đổi cấu hình ESP32.
Quyền COM do trình duyệt quản lý. Nếu trình duyệt không cung cấp Web Serial,
thử Chrome/Edge hỗ trợ hoặc chạy trang từ một web server cục bộ có sẵn.

## Xem lại và mô phỏng

- Mở log nhận file gateway.log từ recorder, JSONL hoặc dạng Serial Monitor.
- Dữ liệu mẫu sử dụng gateway_example.jsonl của dự án, được nhúng sẵn vào JS để mở trực tiếp.
- Mô phỏng chọn 3/8/16/32/64/128 node, mặc định 32 node. Có cây/sao/mesh theo tuyến quan sát, mất relay/gateway và lỗi cảm biến.
- Lịch sử đã lưu lấy dữ liệu IndexedDB trong cùng trình duyệt/profile.
- Bản xuất JSON đầy đủ có thể mở lại bằng Mở log, phục hồi cả ghi chú và kết quả đã lưu.
- Mô phỏng và fixture được đánh dấu SYNTHETIC khi xuất.

## Xuất dữ liệu

Nút Xuất dữ liệu tải ba file:

- JSON đầy đủ gồm raw, samples, RTT, statistics, events, ghi chú và tham chiếu/năng lượng.
- CSV mẫu đo, có metadata nhận và session.
- Log thô giữ tiền tố recorder khi đã có.

Trình duyệt có thể yêu cầu cho phép tải nhiều file. JSON đầy đủ vẫn chứa toàn bộ dữ liệu.
Lưu tự động mỗi 2 giây, trước khi đổi nguồn và khi rời trang theo khả năng trình duyệt.
Đóng cưỡng bức trình duyệt có thể mất phần cuối chưa lưu. Kiểm tra trạng thái lưu hoặc xuất trước.

## Đo kiểm

Chọn nguồn/session ở Chi tiết node. Trong Đo kiểm, chọn hai mốc STATS cùng phiên và bấm Tính.
Kết quả PDR truyền, đầy đủ dữ liệu và ACK tách biệt với PDR cửa sổ của gateway.
Lưu ghi chú để gắn kết quả với bài T1–T8. Thay đổi dữ liệu/mốc cần tính lại kết quả.
Các cặp tham chiếu và trạng thái năng lượng được nhập thủ công và lưu trong JSON đầy đủ.

Ghi ngưỡng mặc định 10–35 °C là lựa chọn giao diện ban đầu, có thể thay ở Chi tiết node.
Không dùng ngưỡng này như tiêu chí nghiệm thu cảm biến khi chưa xác định yêu cầu phép đo.

## Kiểm tra mã web

```powershell
node web/tests/logic.cjs
node web/tests/logic.cjs "C:\Users\5510\Desktop\gateway.log"
```

Lệnh thứ hai đọc log tùy chọn và báo số lượng thực tế, không đòi log mới phải có cùng số mẫu như log tham khảo.
Không chạy script Python hay build firmware trong các kiểm tra này.

Đọc `../web.md` cho sơ đồ module, schema, luồng và giới hạn triển khai.

## Thêm node và tuyến

Web tự thêm ID từ dữ liệu, chưa có node chỉ hiện gateway. Sơ đồ mặc định xếp cây nhưng cạnh nối theo bản tin.
Hai chặng dùng relay là ID thật. Nhiều relay cần gateway cung cấp path đầy đủ, ví dụ [7,5,3,0].
network.nodes là danh sách khai báo tùy chọn, total_nodes đơn lẻ không xác định được các ID.
Phóng to/thu nhỏ hoặc kéo nền để xem mạng lớn. Xếp dạng cây chỉ đổi tọa độ hiển thị.
Firmware hiện có vẫn giới hạn ba node; web mở rộng không tự làm firmware hỗ trợ thêm thiết bị.

Chọn bố cục Cây gọn, Tầng ngang hoặc Vòng tròn ở góc sơ đồ. Đường nối vẫn theo dữ liệu thật.
Tiêu đề Chi tiết node ghi thêm tuyến về gateway, theo session đang chọn.
Bốn đồ thị dùng đường cong không có chấm. Đường đứt ngang là trung bình cập nhật realtime
trong tối đa 500 bản ghi đang hiển thị, LQI đầu/cuối có trung bình riêng.
Làm mượt chỉ thay cách vẽ, không sửa dữ liệu đo và không nối qua đoạn mất dữ liệu.
