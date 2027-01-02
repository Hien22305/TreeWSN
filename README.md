# EE4552 · TreeWSN v2.4

Xem [hướng dẫn thực nghiệm T1–T8](THUC_NGHIEM.md). Mở web/web1.html bằng Chrome hoặc Edge, chọn ngưỡng nhiệt độ và kết nối Gateway. Xem [giao thức Serial](GATEWAY_SERIAL_PROTOCOL.md) và [JSONL mô phỏng](gateway_example.jsonl). Nạp cả 4 board để có địa chỉ nguồn, RSSI và bộ đếm từ nguồn. Dùng DEBUG ON để xem chẩn đoán, DEBUG OFF để tắt.

Một thư mục PlatformIO, bốn môi trường độc lập. Bản thử USB cho 4 ESP32-C6 N16. Gateway là Coordinator. Cả ba thiết bị đo là Zigbee Router luôn thức. Chỉ Node 3 chuyển tiếp dữ liệu ứng dụng. Đây là cây logic trên Zigbee, không ép quan hệ cha con ở lớp mạng. Chưa dùng để đánh giá pin của Sleepy End Device.

## Nạp trên Windows

**Giữ mạng hiện tại.** Firmware không yêu cầu xóa zb_storage. Nạp cả bốn board. Giữ TREE_STRICT, kênh 20, radius 1, khung RF v3 48 byte. Node 1/2 tiếp tục đo khi thiếu tuyến nhưng không gửi thẳng. Lệnh STAR bị từ chối.

Giải nén, mở thư mục chứa platformio.ini trong VSCode. Giữ native_zigbee.py để loại cờ thư viện remote không phù hợp C6. Nối SHT30 cả ba board đo với 3V3, GND, SDA 23, SCL 22. LED WS2812 GPIO8. Dùng USB native, tránh cấp thêm nguồn ngoài. Ghi số cổng từng board bằng pio device list. Đóng monitor khi nạp. Nên build trước để tránh hết thời gian cho gia nhập.

```powershell
pio run -e gateway -e node3 -e node1 -e node2
pio run -e gateway -t upload --upload-port COM10
pio run -e node3 -t upload --upload-port COM8
pio run -e node2 -t upload --upload-port COM11
pio run -e node1 -t upload --upload-port COM12
pio device monitor -p COM10 -b 115200
```

Đổi COM theo máy. Không chỉ nhấn Upload mặc định vì mặc định là gateway. V1 không tương thích v2.

## Kiểm tra tuyến v2.4

Nạp đồng bộ cả 4 board. Không trộn với bản cũ dùng khung 44 byte. Khi chưa có phản hồi, mỗi node thử lại sau 1 giây nếu có địa chỉ đích và tuyến chưa hết hạn. Sau 3 lần mất ACK DATA liên tiếp hoặc lỗi xếp gửi DATA, node kiểm tra lại chặng của mình. Node 3 tạm dừng beacon và chuyển tiếp DATA khi kiểm tra lại. Giữ APS ACK tắt như 2.2.

Đối chiếu LINK_PROBE, PROBE_BACK (ở Node 3), LINK_READY và ACK đầu tiên. LINK_READY chỉ xác nhận một chặng. Tính thời gian phục hồi từ khi cấp nguồn lại Node 3 đến ACK của từng node vì beacon có thể đến muộn hơn trước. So sánh cả skipped_samples và độ đầy đủ dữ liệu vì các mẫu bỏ qua khi chờ tuyến không tính vào PDR truyền.

## Lượt thử

1. Reset Gateway, chờ bản tin network mỗi 5 giây. Trong 120 giây cho phép gia nhập, bật Node 3 rồi hai node khác. Reset Gateway để mở lại nếu cần. Kiểm tra JOIN cùng PAN và kênh. Node 3 chỉ phát BEACON sau khi Gateway trả lời PROBE, mỗi giây trong 6 giây đầu sau LINK_READY rồi mỗi 5 giây. Node 1/2 kiểm tra hai chiều với Node 3 trước khi gửi DATA.
2. Tìm online=3 và các sample có sensor_error=0. Node 3 phải có relay=null, hops=1. Node 1/2 khi qua Node 3 phải có relay=3, hops=2. Kiểm tra log TX của nguồn, FORWARD và ACK_BACK ở Node 3, sample tại Gateway, ACK tại nguồn. Ghép id/session/seq. Đừng kết luận từ mode hoặc LED. Log phản ánh chuyển tiếp ứng dụng với bán kính yêu cầu 1 từng lần gửi. Cần sniffer nếu muốn xác minh từng khung vật lý.
3. Tắt Node 3 lần lượt 10, 60 và 300 giây. Sau 11,5 giây thiếu BEACON, node lá báo ROUTER_TIMEOUT. Thử 10 lần với Router, thử tắt Gateway 30–60 giây và tắt riêng từng node lá. Chờ online=3 và đủ ACK mới trước mỗi lượt.
4. Gateway báo offline sau khoảng 3 chu kỳ + 1,5 giây. Theo dõi session mới và ghi thời điểm khôi phục theo đồng hồ PC.
5. Mục tiêu tại bàn với 500 mẫu mỗi nguồn là PDR ít nhất 99%, RTT trung bình trực tiếp dưới 50 ms và qua relay dưới 100 ms. Đo thời gian phục hồi đến ACK mới tại nguồn kể từ BEACON trở lại, mục tiêu dưới 5 giây.

## Lệnh COM cho server hoặc terminal

Gửi ASCII kết thúc bằng LF. Một chương trình giữ COM mỗi lần. Cú pháp SET id TREE interval_ms led revision. Dùng số dương tăng dần cho revision (1–999999999), led 0 hoặc 1, chu kỳ đo và gửi chung 2000–60000 ms.

```
SET 1 TREE 2000 1 3
SET 2 TREE 2000 1 4
SET 3 TREE 5000 0 5
```

Gateway báo PENDING, gửi cấu hình kèm ACK, báo APPLIED khi mẫu mới xác nhận đúng revision và giá trị. Cấu hình lưu RAM, Gateway khởi động lại trả về TREE, 2000 ms, LED bật. Node 3 gửi mẫu riêng trực tiếp. Khi cùng chu kỳ, mốc lấy mẫu mục tiêu theo đồng hồ Gateway lệch 0/200/400 ms, có sai số do độ trễ ACK.

## Log và mã nguồn

- JSON v2 giữ trường v1. addr là địa chỉ bên gửi cuối. lqi là chặng cuối, lqi_source_router là chặng đầu khi có relay. rtt_ms là RTT ứng dụng thành công gần nhất của rtt_seq. Không trừ sample_ms và gw_ms. ack_queued chỉ xác nhận xếp gửi. sensor_error 1/2/3 tương ứng lỗi I2C, thiếu byte, CRC. Giá trị cảm biến lỗi là null.
- Gateway xanh lá khi đủ nguồn, vàng khi thiếu một phần, đỏ khi mất toàn bộ nguồn từng thấy, cam khi chờ xác nhận phục hồi. Khi chưa thấy nguồn nào, tím là đang mở mạng và xanh dương là đang chờ. Xem join_open độc lập với màu. Node xanh dương nháy chậm khi tìm mạng, nhanh khi rejoin, cam khi tìm Router hoặc chờ phục hồi, đỏ khi mất ACK kéo dài dù còn tuyến, vàng khi lỗi cảm biến. Chớp xanh sáng chỉ khi nền xanh.
- Radio xử lý APS và queue. Sensor đọc theo thông báo từ task ZigbeeNode. ZigbeeNode xử lý định thời, ACK, beacon, chuyển tuyến. ZigbeeGateway xử lý COM, ACK cấu hình, JSON. NodeManager đếm riêng từng nguồn. Log và StatusLED có task riêng.
- Chạy python checks/test.py với g++ để kiểm thử logic trên PC. Cần đo RF trên board thật.

## Thu log và phân tích

Đóng monitor, chạy Ghi_log.bat. Nếu đổi COM, sửa PORTS trong capture_serial.py. Nhấn Enter để lưu ZIP gồm 4 log và summary.csv. Khi chỉ kết nối USB của Gateway, các cổng node sẽ báo RETRY và thiếu dữ liệu. Để kiểm tra đối chiếu từng chặng, ghi đồng thời cả 4 cổng. Kiểm tra PORT RETRY, rx_drop, diag_drop (khi bật debug) và log_drop.

- Sau offline, Gateway ghi mẫu trở lại ngay, chờ rtt_seq mới thuộc loạt DATA sau gián đoạn trước khi báo online. RECOVERY_COMPLETE tại Gateway tính từ offline đến mẫu mang bằng chứng ACK. Tại node tính từ giao dịch lỗi hoặc lúc phát hiện mất mạng/tuyến đến ACK hợp lệ. Hai mốc khác nhau.
- Chỉ cập nhật hiển thị khi is_latest và online đều true. Gói muộn trong cửa sổ 64 được lưu lịch sử, bù gaps và tăng out_of_order. late_packets tính cả gói cùng phiên nằm ngoài cửa sổ. Tổng hợp RTT khi rtt_new=true, ghép id/session/rtt_seq.
- cfg::ApsAck=false là thử nghiệm giảm gửi lại APS quá hạn. ACK ứng dụng vẫn có hạn 1500 ms. Đặt true trên cả bốn board để so sánh. Các sự kiện *_CONFIRM biểu thị kết quả từ stack, chưa chứng minh ACK ứng dụng.
- Node ghi STATS mỗi 5 giây. Nếu thiếu hai mốc STATS tại node, summary.csv dùng bản tin statistics từ Gateway (khoảng 10 giây/lần). Mỗi dòng ứng với một id và session. received_full_log đếm mẫu duy nhất trong toàn log Gateway. Tỷ lệ dùng chênh lệch giữa hai mốc đầu và cuối mỗi phiên. PDR tính theo số seq duy nhất nhận trong khoảng (queued đầu, queued cuối] chia số mẫu stack nhận gửi. Độ đầy đủ chia cho số mẫu thực đo, gồm cả mẫu bị bỏ vì thiếu tuyến, không tính lúc nguồn tắt. ACK tính theo ack_ok / (ack_ok + ack_timeout + ack_abort) cho giao dịch kết thúc trong khoảng. send_error tính riêng. Thiếu hai mốc hoặc mẫu số bằng 0 thì để trống tỷ lệ. Khi mất cổng Gateway, kết quả chỉ phản ánh phần ghi được.
