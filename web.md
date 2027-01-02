# Web TreeWSN 2.2 — cấu trúc và hợp đồng triển khai

[Mở website trong thư mục dự án](web/index.html)

Đường dẫn hiện tại trên máy phát triển là [D:/MCB_TREE/TreeWSN/web/index.html](D:/MCB_TREE/TreeWSN/web/index.html).
Link tương đối ở dòng đầu dùng cùng cấu trúc thư mục khi chuyển dự án sang máy khác.
Đường dẫn tuyệt đối D:/... chỉ đúng trên máy có đúng vị trí đó, không phải link chia sẻ Internet.

### Quy trình mở web trên máy tính

1. **Bước 1 — Mở trình duyệt Chrome hoặc Edge.**
2. **Bước 2 — Nhấn Ctrl + O** để mở hộp thoại chọn file.
3. **Bước 3 — Trỏ đến file index.html trong folder web** của dự án trên máy, chọn file rồi nhấn Open/Mở.

Nếu dùng Git chung, người nhận pull dự án về máy trước khi thực hiện ba bước trên.
Nếu nhận ZIP, giải nén nguyên thư mục trước khi mở. Giữ các file CSS và thư mục js đi cùng index.html.
Đường dẫn được chọn là vị trí dự án trên máy người nhận; không bắt buộc giống ổ D: trên máy phát triển.

### Mở trên máy khác

1. Gửi nguyên thư mục web, gồm index.html, styles.css và các thư mục js, tests. Không chỉ gửi một file HTML.
2. Nếu muốn dùng link đầu tài liệu, đặt web.md cùng cấp với thư mục web, giữ đúng cấu trúc dự án.
3. Người nhận mở web/index.html bằng Chrome/Edge hỗ trợ Web Serial; không cần cài PlatformIO để xem web.
4. Muốn nhận phần cứng, cắm gateway vào máy người nhận và chọn đúng cổng COM được cấp trên máy đó.
   COM10 không cố định. Lịch sử IndexedDB không tự chuyển máy; dùng Xuất dữ liệu và mở lại JSON đầy đủ.
5. Khi triển khai trên máy chủ, link trở thành URL của nơi triển khai, ví dụ https://ten-mien-cua-ban/.
   Web Serial yêu cầu ngữ cảnh an toàn; không giả định HTTP qua IP mạng LAN sẽ mở được COM.
   Trang được host vẫn chỉ truy cập cổng serial trên máy đang mở trình duyệt đã cấp quyền, không đọc từ xa COM máy khác.

Tham khảo yêu cầu trình duyệt tại [MDN Web Serial API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API).

Phiên bản 1.5, ngày 28/12/2026. Web dùng topology động; đồ thị mượt và đường trung bình realtime; chọn node tại Tổng quan giữ nguyên trang.
Thông tin cốt lõi từ đặc tả trước triển khai đã được gộp và đối chiếu mã hiện tại.
Đặc tả phía firmware tiếp tục là GATEWAY_SERIAL_PROTOCOL.md.

Mục 2–3 mô tả file và thông số. Mục 4–7 mô tả dữ liệu và trạng thái. Mục 8–10 mô tả công thức và lưu trữ.
Mục 14–17 mô tả luồng, từ điển trường dữ liệu, bài thử và bảo trì.


## 1. Phạm vi thực tế

Web giám sát một chiều qua USB Serial, mở được trực tiếp bằng Chrome/Edge có Web Serial.
Không có backend, thư viện ngoài, npm, Python hoặc bước build để chạy trang.
Web không gửi SET, DEBUG hay ACK, không chỉnh cấu hình hoặc định tuyến trên ESP32.

```text
Node 1 ──┐
         ├─► Node 3 ─► Gateway ─► USB Serial ─► protocol ─► store
Node 2 ──┘                                                 ├─► IndexedDB
                                                          ├─► topology / bảng
                                                          ├─► biểu đồ
                                                          └─► đo kiểm / xuất file
```

Sơ đồ trên là ví dụ firmware hiện có. Web không cố định các ID hoặc relay này.
Mỗi ID nguồn/relay quan sát được chỉ có một thiết bị. Node có thể vừa đo vừa chuyển tiếp.
Các node hiện là Zigbee Router luôn thức theo cấu hình dự án. Không gọi mô hình này là sleepy mesh.

## 2. Danh sách file và ranh giới trách nhiệm

```text
web/
├── index.html
├── styles.css
├── README.md
├── LOG_REVIEW.md
├── js/
│   ├── protocol.js
│   ├── store.js
│   ├── storage.js
│   ├── measurements.js
│   ├── serial.js
│   ├── charts.js
│   ├── topology.js
│   ├── simulation.js
│   ├── example-data.js
│   └── app.js
└── tests/
    └── logic.cjs
```

| Thành phần | Đầu vào | Đầu ra/trách nhiệm |
|---|---|---|
| index.html | Thao tác người dùng | Bốn trang Tổng quan, Chi tiết node, Đo kiểm, Nhật ký |
| styles.css | Kích thước màn hình | Giao diện desktop/mobile, màu và bố cục |
| protocol.js | Một dòng UTF-8 | message, control, ignore hoặc error; kiểm tra schema |
| store.js | Kết quả parser + thời điểm nhận | Capture, node state, lịch sử DATA/RTT/STATS, sự kiện và cảnh báo |
| serial.js | Cổng đã chọn | Chunk → dòng; trạng thái COM; reconnect, không có writer |
| storage.js | Capture/preferences | IndexedDB, đọc lại lịch sử và xử lý lỗi lưu |
| topology.js | Store + trạng thái kết nối | SVG theo các ID/tuyến quan sát, tự xếp cây, kéo thả, zoom/pan |
| charts.js | Các điểm trong node/session | Đường cong SVG không chấm, trung bình cửa sổ, giữ các đoạn ngắt |
| measurements.js | Hai STATS + capture | Chênh lệch, N, PDR/ACK/độ đầy đủ, RTT tổng hợp |
| simulation.js | Kịch bản chọn tại web | Luồng giả lập theo schema 2.2 qua cùng parser/store |
| example-data.js | Bản nhúng gateway_example.jsonl | Fixture kiểm thử mở được khi dùng file trực tiếp |
| app.js | Store và thao tác UI | Điều phối nguồn, render, lưu, xuất, form tham chiếu/năng lượng |
| tests/logic.cjs | Fixture hoặc log người dùng | Kiểm tra bộ xử lý, không build firmware |

Các file JS là script truyền thống có `defer`, dùng namespace `globalThis.TW`.
Cách này mở được bằng file trực tiếp, không phụ thuộc ES module import/fetch qua file URL.
Mỗi module có comment đầu file nêu trách nhiệm và các điều kiện quan trọng.

## 3. Cấu hình kết nối và lịch làm mới

| Thông số | Giá trị mã đang dùng |
|---|---|
| Baud rate | 115200 |
| Data/parity/stop/flow | 8 / none / 1 / none |
| Mã hóa | UTF-8 qua TextDecoder stream |
| Kết thúc dòng | LF, chấp nhận CRLF |
| Cổng | Người dùng chọn, không hardcode COM10 |
| Mảnh dòng tối đa | 65 536 ký tự chưa có LF; vượt giới hạn ghi lỗi parser |
| Retry mở lại cổng đã được cấp | 2000 ms |
| Network heartbeat firmware | 5000 ms |
| Nhãn gateway chờ/gián đoạn | Không có network quá 10 000 ms hoặc COM chưa connected |
| Render topology/kiểm tra trạng thái | Mỗi 400 ms khi tab đang hiển thị |
| Render sau dữ liệu | Gom bằng requestAnimationFrame |
| Tự lưu IndexedDB | Mỗi 2000 ms khi có thay đổi |
| Số điểm biểu đồ hiển thị | Tối đa 500 bản ghi của series |
| Số hàng mẫu hiển thị | 200 mẫu mới nhất của node/session |
| Số hàng event hiển thị | 300 sự kiện mới nhất |

Giới hạn hiển thị không xóa dữ liệu dùng để tính chỉ số. Capture trong bộ nhớ và bản lưu giữ dữ liệu đầy đủ.
Các giới hạn trên là lựa chọn web, không thay ngưỡng ONLINE/OFFLINE của gateway.

COM chỉ dùng readable reader. Không gọi writable/getWriter/write, không tự reset board hoặc bật DTR/RTS.
Khi reader kết thúc, bỏ phần dòng dở và tạo gap. Nếu phiên COM vẫn được yêu cầu chạy,
thử lại cùng cổng sau 2 giây. Ngắt thủ công hủy vòng lặp và retry.

## 4. Chuẩn đầu vào

### Đầu vào được hỗ trợ

- JSONL trực tiếp từ gateway.
- Recorder `ISO_TIMESTAMP RX {...}`, như log người dùng gửi.
- Serial Monitor `HH:mm:ss.SSS -> {...}`.
- Dòng `PORT` và `PARTIAL` được lưu như control, không biến thành DATA.
- Dòng ngoài JSON/loại chưa hỗ trợ được phân loại ignore; dòng gốc có thể lưu để chẩn đoán.
- Bản xuất JSON của web có `format=treewsn-web-1` được mở lại bằng nút Mở log.

### Sáu type

| type | Điều kiện chính | Hành động |
|---|---|---|
| network | gw_ms và các số tổng, channel/PAN, mode hợp lệ | Cập nhật gateway/chính sách; log_drop tăng tạo dấu gián đoạn |
| node_status | id uint32 dương, status thuộc bốn trạng thái, online boolean | Tạo/cập nhật ảnh chụp node, không tạo điểm lịch sử |
| sample | v=2, id uint32 dương, dst=0, session/seq uint32, đủ ba cờ, tuyến hợp lệ | Tự thêm ID, lưu DATA; nhánh live và RTT xử lý riêng |
| statistics | Các bộ đếm nguồn, received/max_seq và uptime hợp lệ | Lưu STATS, không tăng sample hoặc đánh dấu ONLINE |
| event | Có tên event | Lưu nhật ký; NODE_OFFLINE/NODE_ONLINE cập nhật trạng thái đã được gateway báo |
| config | Có status | Chỉ lưu và hiển thị, không phát sinh lệnh PC |

INIT_ERROR không có gw_ms/id vẫn được nhận. REJECTED thiếu id/revision vẫn được nhận.
Unknown type không làm dừng đọc COM.

Giữ uint32 nguyên dương, bao gồm session lớn hơn 2³¹.
Các phép đo nhận number hoặc null. Không chuyển null thành 0.
Mã cảm biến 0/1/2/3 tương ứng OK/I2C_ERROR/SHORT_READ/CRC_ERROR.

### Khác với web MCB trước

- TreeWSN dùng radio Frame 44 byte. Web đọc JSON và không giải mã Frame trực tiếp.
- Không dùng Packet 86 byte, runId/sampleIndex, ESP-NOW/BFS hoặc lệnh run_test của MCB.
- Tên topology chính lấy từ network.mode, thường TREE_STRICT. sample.mode=TREE ghi riêng.
- Relay là ID logic được bản tin báo. Log TreeWSN 2.2 hiện báo ID 3. source_addr là nguồn, addr/last_hop_addr là chặng cuối.
- Không đoán relay bằng addr. Node 1/2 có thể cùng addr của Node 3.

## 5. Kho trạng thái và quy tắc cập nhật

Một capture có các trường chính:

```text
id, source, label, startedAt, endedAt
entries[]                       tất cả quan sát, kể cả control/error
samples[]                       DATA duy nhất theo id/session/seq
rtt[]                           RTT mới theo id/session/rtt_seq
statistics[], events[]
nodes: Map(id → NodeView)
network, lastNetworkAt, lastAt
connectionEpoch, gatewayEpoch, lastGw
gaps[], errors, ignored
seen: Set, rttSeen: Set, alarms: Map
experiments[], references[], energy[]  được thêm khi người dùng lưu form
```

NodeView giữ id, role, status, session, current, snapshot, latest, routeSnapshot,
observedAt, updatedGw, segment và lastSampleAt.

Mỗi entry giữ raw, message/control, at, receivedAt ISO UTC, utcOffsetMinutes, timezone,
recordedAt nếu có, captureId, connectionEpoch, gatewayEpoch và index.
Khi nhập log recorder, at lấy từ timestamp recorder, đồng thời giữ nguyên recordedAt có offset.
JSONL không có timestamp được ghi theo thời điểm nhập; không gọi đó là thời điểm đo nguồn.

### DATA lịch sử và trực tiếp

1. Khóa DATA `id/session/seq` chỉ thêm một lần vào samples của capture.
2. is_latest=false vẫn được lưu lịch sử nhưng không thay current/tuyến hiện tại.
3. is_latest=true và online=true mới cho cập nhật current.
4. Nếu lỗi cảm biến, current=null và báo mã lỗi.
5. Khi node RECOVERING/OFFLINE, current không dùng làm số đo hợp lệ.
6. Mẫu có gw_ms cũ hơn ảnh chụp node đã nhận không kéo ngược giá trị trực tiếp.
7. node_status online/OK có thể bổ sung current ngay khi mới mở web mà không tạo sample.

Khi session đổi, tách bộ seq và biểu đồ. Mất COM tạo connectionEpoch mới và segment mới.
Đồng hồ gateway giảm lớn làm tạo gatewayEpoch nghi reset và dấu gap.
Wrap gần uint32 được nhận diện riêng. Không có boot ID chính thức nên không khẳng định reset tuyệt đối.

### RTT

Nguồn ESP32 đã đo RTT, gateway đánh dấu rtt_new. Web chỉ nhận:

```text
rtt_new = true
rtt_seq là uint32
rtt_ms là số hữu hạn
khóa id/session/rtt_seq chưa tồn tại
```

Không lấy gw_ms-sample_ms, không chia RTT/2 để gọi là trễ một chiều.
Biểu đồ RTT tooltip ghi rtt_seq và seq của bản tin mang kết quả.

## 6. Trách nhiệm ESP32 và web

| ESP32 đã làm | Web sử dụng |
|---|---|
| CRC cảm biến, mã lỗi | Hiển thị lỗi, ngừng đánh giá ngưỡng khi không có số đo |
| Kiểm tra Frame và chống trùng 64 gói | Kiểm tra JSON và bảo vệ lịch sử khỏi nhập/cập nhật lặp |
| Chọn relay, chuyển tiếp, ACK | Vẽ tuyến đã báo, không chạy giao thức radio |
| ONLINE/OFFLINE/RECOVERING/NEVER_SEEN | Hiển thị trạng thái, không tự áp ngưỡng MCB cũ |
| RTT tại nguồn, rtt_new tại gateway | Lưu duy nhất và tính mean/min/p95/max |
| PDR cửa sổ, unique, gaps | Hiển thị nguyên giá trị firmware |
| Bộ đếm nguồn và phục hồi | Tính chênh lệch hai mốc, giữ rõ nguồn phép đo |
| So sánh desired/applied | Hiển thị config/applied thụ động |

Web tự xử lý kết nối PC, lưu lịch sử, tên phòng, cảnh báo nhiệt độ và phép đo theo khoảng.
Chống trùng ở web không cộng vào duplicates của gateway. Số hàng web đọc không thay unique của gateway.

## 7. Topology, bảng và biểu đồ

- Khởi động chỉ có Gateway 0, bố cục và tiêu đề mặc định TREE. ID được thêm khi gateway khai báo/quan sát, không dựng các ID 1/2/3 giả.
- Tuyến DIRECT vẽ nguồn → Gateway. Một relay vẽ nguồn → relay được báo → Gateway. path đầy đủ vẽ từng cạnh theo thứ tự.
- Bố cục cây là cách xếp hình. Không sửa dữ liệu, chạy định tuyến radio hoặc loại cạnh mesh khỏi sơ đồ.
- Có nút phóng to, thu nhỏ, vừa khung và sắp xếp lại; kéo nền để di chuyển khung nhìn.
- Chọn bố cục Cây gọn, Tầng ngang hoặc Vòng tròn. Bố cục chỉ đổi tọa độ; cạnh và mũi tên vẫn theo dữ liệu gateway.
- Đường nối cong nhẹ, tuyến của node đang chọn được làm nổi bật; không thay đổi cơ chế flash theo dữ liệu nhận.
- ONLINE xanh, RECOVERING vàng, chưa rõ/OFFLINE xám.
- Không coi mất COM là NODE_OFFLINE; giữ status cuối và nhãn chưa xác minh.
- Đường đỏ ngắn khi web nhận DATA, không phải thời gian phát RF tại mỗi node.
- Kéo vòng tròn chỉ lưu tọa độ hiển thị, có giới hạn trong khung.
- Bấm node ở Tổng quan chỉ chọn ID, tô sáng vòng tròn và đồng bộ lựa chọn; không tự chuyển trang.
- Người dùng bấm tab Chi tiết node để mở số liệu. Sau tên node trong tiêu đề là tuyến về gateway theo session đã chọn.
- Ví dụ tiêu đề Node 2 · 2 → 3 → Gateway. Session cũ dùng tuyến quan sát của session đó, không lấy nhầm tuyến hiện tại.
- Tiêu đề nhật ký mẫu luôn ghi rõ Node X / Session Y.
- Nhật ký event/config đặt riêng khỏi bảng sample.
- LQI hiển thị hai series đầu/cuối. RSSI hiện trong JSON chi tiết và CSV,
  chưa có đồ thị RSSI riêng.
- Đường cảm biến ngắt khi lỗi, offline/recovering, đổi session/epoch và khoảng mẫu quá dài.
- Biểu đồ dùng thời gian nhận của PC/recorder. Không diễn giải đó là thời điểm đo cảm biến tuyệt đối.

### Đường dữ liệu và trung bình realtime

- Bỏ marker hình tròn khỏi cả bốn biểu đồ nhiệt độ, độ ẩm, LQI và RTT.
- Nét liền là nội suy cubic monotone để hiển thị mượt, có giới hạn độ dốc tránh vượt biên giữa hai mẫu.
- Giá trị gốc, cảnh báo, PDR và thống kê vẫn dùng dữ liệu thô; không tạo mẫu đo mới từ đường cong.
- Nét đứt ngang là trung bình số học các giá trị hợp lệ trong tối đa 500 bản ghi đang hiển thị của series.
- Trung bình được tính lại khi có dữ liệu mới, đổi node hoặc session. Không dùng mẫu null/lỗi cảm biến cho nhiệt độ/độ ẩm.
- LQI có hai series đầu/cuối, mỗi series có trung bình riêng và số n riêng.
- Điểm lỗi/mất kết nối/session thay đổi vẫn ngắt cả đường dữ liệu và phần nét trung bình qua khoảng trống.
- Di chuột trên đồ thị hiện vạch thời gian và số liệu gốc gần nhất, gồm rtt_seq khi có. Không cần chấm trên đường.
- Thẻ RTT trung bình phía trên tính theo toàn bộ RTT của session đang chọn.
  Đường trung bình trong biểu đồ chỉ tính trên cửa sổ hiển thị; hai giá trị có thể khác khi vượt 500 bản ghi.

## 8. Đo kiểm

### Hai mốc statistics

Chọn node/session ở Chi tiết node, chọn A/B ở Đo kiểm.

```text
Δqueued = B.queued - A.queued
N = số DATA seq duy nhất trong (A.queued, B.queued], gồm gói tới muộn
PDR truyền = 100*N/Δqueued
Đầy đủ dữ liệu = 100*N/Δsample_total
ACK = 100*Δack_ok/Δqueued
```

Từ chối nếu khác nguồn/session/gatewayEpoch, A đứng sau B, counter giảm,
quan hệ bộ đếm sai, mẫu số 0 hoặc có gap giữa A và B.
N lấy từ raw observations cùng gatewayEpoch, không lấy từ số hàng bảng.
Mẫu lỗi cảm biến vẫn là DATA nhận hợp lệ cho PDR.
Gói muộn được tính đến thời điểm chốt quan sát ghi trong kết quả.
Cần tính lại khi có thêm dữ liệu muộn. Gián đoạn sau B có thể làm phần gói muộn chưa đầy đủ,
vì vậy kết quả phải kèm raw và mốc chốt; không khẳng định bao phủ dữ liệu ngoài thời gian quan sát.

RTT p95 dùng nearest-rank, ceil(0.95*n) trong dãy tăng dần.
ACK rate khác PDR truyền, và độ đầy đủ dữ liệu có mẫu số bao gồm skipped_samples.

### Những form đã có

- Ghi chú T1–T8: bài thử, điều kiện đo, phương pháp, node/session, network và kết quả A/B đang chọn.
- Đánh dấu thao tác vật lý: sự kiện WEB_MANUAL_HARDWARE_MARK theo đồng hồ PC.
- T1: cặp tham chiếu/đo, sai số trung bình, MAE và SD sai số. Nhập thiết bị/điều kiện thủ công.
- T7: trạng thái,tải mA,thời gian ms; yêu cầu tổng thời gian bằng chu kỳ.
  Tính dòng trung bình có trọng số và tuổi pin lý tưởng, lưu phương pháp và nhiều cấu hình.

T7 chưa tự đo dòng. Các cấu hình được lưu để xuất, chưa có biểu đồ so sánh năng lượng riêng.
Không có nút điều khiển firmware để tự phát 1/2/3 node hoặc đổi chu kỳ.
Người thử bố trí phần cứng/lượt thử rồi nhập điều kiện và chọn khoảng dữ liệu.
Video/log nguồn-relay và hồ sơ vật lý vẫn cần thu riêng theo đề bài.

## 9. Ngưỡng và cảnh báo

Ngưỡng khởi tạo giao diện 10–35 °C cho từng ID là lựa chọn ban đầu, người dùng được sửa.
Đây không phải tiêu chí nghiệm thu do đề bài quy định.

Chỉ mẫu hiện tại ONLINE, hợp lệ và cảm biến OK mới được đánh giá.
Trạng thái HIGH/LOW/NORMAL được lưu riêng với event WEB_TEMP_*, không nhầm event firmware.
Lỗi cảm biến/offline làm hiện không có dữ liệu hợp lệ, không tự tạo TEMP_NORMAL.
Sửa ngưỡng có hiệu lực với mẫu mới tiếp theo, không viết lại lịch sử cảnh báo.

## 10. Lưu trữ, xuất và xem lại

IndexedDB `treewsn-web-1`, version 1:

- Object store captures, keyPath id. Một object chứa capture được serialize từ Map/Set.
- Object store preferences, khóa settings chứa rooms, limits và positions.

Bản đầu dùng một object/capture để đơn giản và dễ xuất/đối chiếu.
Mỗi lần lưu ghi lại capture đầy đủ. Đây chưa phải thiết kế tối ưu cho nhiều ngày thu liên tục.
Quá dung lượng hoặc lỗi ghi được hiển thị; không thông báo đã lưu khi ghi thất bại.

Nút Xuất dữ liệu tải:

1. JSON `format=treewsn-web-1`, đủ capture/preferences/selectedResult và timestamp xuất.
2. samples.csv với metadata và trường sample gốc.
3. raw.log với dòng recorder nguyên gốc hoặc thêm timestamp RX cho dữ liệu nhận trực tiếp.

STATS, RTT mới, events, references, energy và experiments nằm trong JSON đầy đủ.
Bản này chưa tạo các CSV riêng cho từng nhóm.
CSV là UTF-8 BOM, escape ô và chuỗi đầu có thể bị spreadsheet hiểu là công thức.
Nhiều tải file có thể cần người dùng chấp nhận theo thiết lập trình duyệt.

Lưu theo nhịp 2 giây và khi đổi nguồn. pagehide chỉ cố gắng lưu, không đảm bảo khi trình duyệt bị đóng cưỡng bức.
Xuất trước khi chuyển máy/profile trình duyệt. Lịch sử không tự đồng bộ qua Git hoặc Internet.

## 11. Mô phỏng và fixture

- Fixture nhúng từ gateway_example.jsonl hiện có, không sửa file gốc.
- Mô phỏng chọn 3/8/16/32/64/128 node, mặc định 32. Chọn TREE/STAR/MESH theo tuyến quan sát. Mẫu khoảng 2 giây, network/node_status khoảng 5 giây.
- Có tình huống mất liên lạc relay, gateway ngừng báo và cảm biến Node 1 lỗi CRC.
- RECOVERING sau OFFLINE chờ mẫu tiếp theo có ACK mới trước khi ONLINE.
- Tất cả sự kiện giả lập qua parser/store chung, capture source=simulation.
- File xuất mô phỏng/fixture có tiền tố SYNTHETIC và source rõ ràng.
- Mô phỏng phục vụ giao diện, không đánh giá RF, nhiễu, năng lượng hoặc radio stack.

## 12. Log thực tế và kiểm tra

Chi tiết nằm ở `web/LOG_REVIEW.md`.

- Log người dùng có 849 JSON hợp lệ, 441 DATA, 438 RTT mới.
- Có 75 network, 225 node_status, 89 statistics, 19 event; không có config.
- Toàn bộ bộ đếm STATS và PDR cửa sổ kiểm tra đều nhất quán.
- Node 3 có ba session. Sáu DATA online=false được giữ lịch sử và không thay current.
- Cuối log có PARTIAL `{`, được lưu thành dấu gián đoạn.

Đã chạy tests/logic.cjs trên fixture, dữ liệu tình huống và log thực tế.
Đã kiểm tra bằng Edge với log thực tế, topology bốn thiết bị/ba đường, biểu đồ,
phép đo hai mốc, đọc lại IndexedDB và bố cục rộng 1440/420 pixel.
Chưa kiểm tra cổng COM vật lý trong lượt triển khai này.

## 13. Các giới hạn cần giữ rõ

- Không thêm hoặc sửa firmware, platformio.ini hay script thu log.
- Không gửi lệnh từ web, không commit/push Git.
- Không tạo server MQTT/HTTP.
- Chưa có gateway boot ID trong giao thức; reset/wrap được đánh dấu thận trọng.
- Lịch sử lâu ngày cần cân nhắc tách kho theo record và phân trang nếu kích thước tăng.
- Đo nhiệt độ tham chiếu, dòng điện, khoảng cách và sự kiện vật lý vẫn là thao tác thực nghiệm.
- Kiểm tra hợp đồng JSON không chứng minh độ chính xác cảm biến hoặc hop RF vật lý.

## 14. Luồng hoạt động chi tiết

COM, file và mô phỏng đi qua cùng đường xử lý. capture.source giữ nguồn dữ liệu rõ ràng.

~~~mermaid
flowchart TD
  A[Mở index.html] --> B[Nạp preferences và danh sách captures]
  B --> C{Nguồn người dùng chọn}
  C -->|COM| D[serial đọc chunk và ghép dòng]
  C -->|File hoặc fixture| E[Đọc dòng và timestamp recorder]
  C -->|Mô phỏng| F[Tạo JSON theo giao thức 2.2]
  D --> G[protocol kiểm tra theo type]
  E --> G
  F --> G
  G --> H[store giữ raw và metadata]
  H --> I{Loại bản tin}
  I -->|network| J[Gateway và chính sách mạng]
  I -->|node_status| K[Ảnh chụp node, không thêm sample]
  I -->|sample| L[Lưu DATA duy nhất]
  L --> M{is_latest và online}
  M -->|đúng và không cũ hơn state| N[Số đo hiện tại và cảnh báo]
  L --> O{rtt_new và khóa RTT chưa có}
  O -->|đúng| P[Lưu RTT riêng]
  I -->|statistics| Q[Mốc bộ đếm nguồn]
  I -->|event hoặc config| R[Nhật ký và trạng thái được báo]
  J --> S[Kho trạng thái chung]
  K --> S
  N --> S
  P --> S
  Q --> S
  R --> S
  S --> T[Topology, bảng và biểu đồ]
  S --> U[Đo kiểm theo khoảng]
  H --> V[storage lưu capture]
~~~

### Mở trang, chọn nguồn và xem dữ liệu

1. Mở trang, nạp cấu hình hiển thị và danh sách lần ghi. Lịch sử cũ không trở thành thiết bị đang online.
2. Chọn COM, file, fixture hoặc mô phỏng. Khi nguồn trực tiếp đang chạy, UI khóa chuyển nguồn xung đột.
3. Mở COM thành công mới xác nhận cổng đã mở; chờ network để xác minh gateway còn báo.
4. Network cập nhật chính sách và tổng số node. Node_status khởi tạo cả node chưa từng có DATA.
5. Chọn node tại Tổng quan để tô sáng và đồng bộ ID, mở tab Chi tiết node khi cần; chọn session để tách các lần khởi động nguồn.
6. Nhật ký mẫu thuộc node/session ghi ngay trên tiêu đề. Event/config nằm trong nhật ký riêng.
7. Chọn STATS A/B để tính khoảng đo. Render không tự tạo thêm sample hoặc RTT.
8. Lưu tự động khi có thay đổi. Xuất JSON đầy đủ để chuyển dữ liệu sang máy hoặc trình duyệt khác.

### Khi mất COM

- Reader kết thúc thì bỏ dòng dở, tạo gap và tăng connectionEpoch.
- Nếu người dùng chưa dừng, thử mở lại cùng cổng đã được cấp quyền sau 2 giây.
- Không ghép phần dòng trước mất kết nối với phần dòng sau khi mở lại.
- Mẫu lịch sử giữ nguyên. Số đo trực tiếp và đường đang hoạt động bị đánh dấu chưa xác minh.
- Không tạo NODE_OFFLINE giả. Trạng thái nguồn do gateway báo khi kết nối trở lại.
- Đường biểu đồ không nối xuyên đoạn mất COM.

## 15. Từ điển các trường cốt lõi

| Nhóm | Trường | Ý nghĩa và cách dùng |
|---|---|---|
| Nguồn logic | id, dst, role | ID 0 gateway, ID nguồn/relay động. Firmware gốc dùng 1/2/3. Không dùng addr thay ID |
| Phiên DATA | session, seq | Khóa lịch sử id/session/seq; không so seq giữa hai session |
| Thời gian nguồn | sample_ms | Đồng hồ nguồn tại lần đo, uint32 ms |
| Thời gian gateway | gw_ms | Đồng hồ gateway, uint32 ms; không lấy hiệu với sample_ms |
| PC/recorder | at, receivedAt, recordedAt | Metadata web/recorder, giữ riêng khỏi đồng hồ ESP32 |
| Cảm biến | temp_c, rh_pct | °C và %RH, null giữ nguyên |
| Lỗi cảm biến | sensor_error, sensor_status | 0/OK, 1/I2C_ERROR, 2/SHORT_READ, 3/CRC_ERROR |
| Giá trị trực tiếp | is_latest, online | Điều kiện cập nhật sample hiện tại; mẫu cũ vẫn có thể lưu lịch sử |
| Trạng thái nguồn | node_status.status | NEVER_SEEN/OFFLINE/RECOVERING/ONLINE |
| Tuyến ứng dụng | route, relay, hops, path tùy chọn | Nguồn → các relay → gateway; không chứng minh số hop Zigbee NWK vật lý |
| Địa chỉ nguồn | source_addr | Địa chỉ Zigbee của nguồn, có thể đổi khi tái lập mạng |
| Địa chỉ chặng cuối | addr, last_hop_addr | Có thể là Node 3 dù id mẫu là 1 hoặc 2 |
| LQI đầu | first_hop_lqi, lqi_source_router | Nguồn đến relay đầu; null với mẫu trực tiếp |
| LQI cuối | lqi_last_hop, lqi | Thiết bị chặng cuối đến gateway |
| RSSI | rssi_source_router, rssi_last_hop | dBm từ bảng láng giềng, không phải số đo tức thời của DATA |
| RTT | rtt_seq, rtt_ms, rtt_new | RTT do nguồn đo; rtt_seq có thể khác seq mang kết quả |
| ACK | ack_queued | Gateway xếp yêu cầu gửi ACK, chưa chứng minh nguồn đã nhận ACK |
| Cấu hình nguồn | interval_ms, led, revision, applied | Nguồn báo giá trị, gateway so với yêu cầu; web quan sát thụ động |
| Chính sách mạng | network.mode, sample.mode | TREE_STRICT là chính sách; TREE là cờ DATA |
| Thông tin RF | channel, pan, join_open | Kênh, PAN ID, cửa sổ gia nhập; PAN không phải mật khẩu |
| Cửa sổ nhận | first_seq, max_seq, unique, gaps | Gateway đã tính; gaps có thể giảm khi gói đến muộn |
| PDR cửa sổ | pdr_window_pct | Unique chia độ rộng seq tại gateway, khác PDR của bài thử |
| Chẩn đoán nhận | duplicates, out_of_order, late_packets | Không cộng số trùng phát hiện ở web vào bộ đếm gateway |
| Bộ đếm gửi | queued, ack_ok, ack_timeout, ack_abort | Giao radio, ACK thành công, hết hạn và bị hủy |
| Độ đầy đủ | sample_total, tx_total, send_error, skipped_samples | Có cả mẫu không gửi do thiếu tuyến, xem công thức mục 8 |
| STATS snapshot | uptime_ms, received, max_seq | Uptime nguồn khi chụp, received/max_seq trong phạm vi quan sát của gateway |
| Phục hồi nguồn | statistics.recovery_ms/recovery_count | Thời gian và số lần phục hồi do nguồn đo |
| Phục hồi gateway | event.RECOVERY_COMPLETE | Từ offline tại gateway đến bằng chứng ACK mới |
| Mất dữ liệu xử lý | rx_drop, log_drop | Theo firmware; log_drop tăng tạo gap tại web |

RSSI theo hợp đồng firmware cập nhật khoảng 10 giây, bỏ quan sát quá khoảng 15 giây.
Web hiển thị dữ liệu được báo, không đổi LQI thành RSSI và không suy ra khoảng cách từ chúng.

### Ý nghĩa trạng thái và thời hạn

- NEVER_SEEN là chưa có DATA trong phiên gateway quan sát hiện tại.
- OFFLINE là đã thấy nguồn nhưng gateway xác định quá hạn.
- RECOVERING là DATA đã trở lại, đang chờ bằng chứng ACK mới.
- ONLINE là gateway ghi nhận nguồn đang hoạt động.
- Lỗi cảm biến là trạng thái riêng. ONLINE không đảm bảo cảm biến đang đo tốt.
- Thiếu DATA không đủ để phân biệt mất nguồn và mất tuyến.

Gateway tự quản lý hạn node. Sau DATA mới, hạn có thể là
3 × max(interval nguồn, interval gateway yêu cầu) + 1500 ms,
mặc định 7500 ms khi cả hai chu kỳ là 2000 ms. Web không tính lại hạn này để quyết định trạng thái node.

### Phạm vi bộ đếm và phục hồi

Counter nguồn có thể bao phủ nhiều thời gian hơn received của gateway.
Gateway reset không nhất thiết làm nguồn đổi session. Không cộng các phạm vi một cách mặc định.
statistics.recovery_ms và event.RECOVERY_COMPLETE.recovery_ms có mốc đầu/cuối khác nhau.
WEB_MANUAL_HARDWARE_MARK chỉ là thời điểm thao tác ghi tại PC, không thay phép đo ở firmware.

## 16. Quan hệ với các bài thử EE4552

Các ID 1/2/3 trong bảng sau là ví dụ ứng với firmware gốc. Web áp dụng cùng phép đo cho các ID khác được báo.

| Bài | Phần web hiện có | Phần thực hiện ngoài web |
|---|---|---|
| T1 | Cặp tham chiếu, sai số/MAE/SD, ghi điều kiện | Thiết bị tham chiếu, quy trình ghép cặp, môi trường ổn định |
| T2 | Node 3 DIRECT, đồ thị RTT/LQI, hai mốc STATS | Bố trí một chặng và log nguồn/gateway |
| T3 | Tuyến Node 1/2 qua Node 3, RTT và lịch sử | Log relay/nguồn, video, xác minh RF khi cần |
| T4 | Tách nguồn/session, ghi điều kiện và tính theo khoảng | Bố trí 1/2/3 nguồn phát theo từng lượt |
| T5 | Ghi vị trí/vật cản và các chỉ số truyền | Bố trí khoảng cách và vật cản thực tế |
| T6 | Event phục hồi, đánh dấu PC, lịch sử trạng thái | Ngắt relay/liên kết và ghi rõ thao tác vật lý |
| T7 | Nhập dòng/thời gian, tính dòng trung bình và pin lý tưởng | Đo hoặc ước lượng có phương pháp; không suy dòng từ LQI/RTT |
| T8 | Ba node, topology, lịch sử, ngưỡng và xuất dữ liệu | Demo phần cứng và hồ sơ minh chứng |

Nên có ít nhất 100 DATA nguồn cho mỗi cấu hình đo độ tin cậy.
Ghi RF, chu kỳ, thời lượng, số mẫu, phương pháp, vị trí và vật cản.
Không mặc định RTT/2 là độ trễ một chiều.
Kiến trúc Tree là lựa chọn hợp lệ của đề, không cần tự thêm mesh/BFS tại web.

## 17. Bảo trì tài liệu và comment

- web.md là nguồn ngữ cảnh web duy nhất ở gốc dự án.
- GATEWAY_SERIAL_PROTOCOL.md vẫn là hợp đồng firmware, không gộp/xóa file đó.
- web/README.md hướng dẫn sử dụng; web/LOG_REVIEW.md ghi đối chiếu log, không thay vai trò tài liệu này.
- Sửa schema cần cập nhật protocol.js, store.js, fixture/test và mục tương ứng tại đây.
- Sửa timer/giới hạn cần cập nhật bảng thông số mục 3.
- Sửa công thức phải ghi mẫu số, session, khoảng seq, mốc chốt và giới hạn của dữ liệu.
- Tính năng chưa làm phải ghi là đề xuất hoặc giới hạn, không mô tả như chức năng đã có.
- Comment đầu module nêu trách nhiệm, input/output và giới hạn.
- Comment tại nhánh is_latest, rtt_new, session/wrap và log gián đoạn phải giải thích lý do xử lý.
- Không khẳng định chức năng RF hoặc đo phần cứng chỉ dựa vào mô phỏng giao diện.

## 18. Node và topology động

Log người dùng chỉ dùng làm dữ liệu tham khảo/kiểm tra. Web không yêu cầu mọi lần chạy phải
có cùng số mẫu, session, seq, nhiệt độ, PAN, LQI, RTT hay thời gian như file đó.
Các giá trị này được đọc từ bản tin thực tế và thay đổi qua mỗi lần ghi.

### Danh sách thiết bị

- Bỏ giới hạn ba node phía parser/store/UI. ID được chấp nhận trong miền số nguyên 1–4294967295; 0 dành cho gateway.
- Đây là miền định danh của web, không phải cam kết có thể render hàng tỷ node.
- Store ban đầu rỗng, tạo ID từ node_status/sample/statistics/event có ID hợp lệ.
- ID trung gian trong tuyến tạo node placeholder nếu chưa có dữ liệu riêng.
- network.nodes là trường tùy chọn mở rộng, nhận mảng ID hoặc object có id/role để khai báo các thiết bị chưa phát.
- network.total_nodes chỉ là số lượng; không suy ra danh sách ID liên tiếp từ con số này.
- Thứ tự chọn node, tên, tìm kiếm, ngưỡng và thống kê đều dùng ID thật, không dùng addr làm định danh.
- Kiểm tra log không còn buộc mọi file phải có 441 DATA hoặc 89 STATS.

Ví dụ khai báo thêm thiết bị chưa gửi DATA, trong JSON network đầy đủ:

~~~json
{"nodes":[1,4,{"id":7,"role":"RELAY"},{"id":93,"role":"SENSOR"}]}
~~~

Đây là ví dụ trường bổ sung, không phải một bản tin network hoàn chỉnh để gửi riêng.
Firmware hiện có không bắt buộc phát nodes, vì node_status đã khai báo các ID của nó.

### Chuẩn tuyến tương thích và mở rộng

1. hops=1, relay=null: nguồn → 0.
2. hops=2, relay=ID relay bất kỳ: nguồn → relay → 0.
3. Nhiều relay: gateway có thể thêm path là toàn bộ ID theo chiều nguồn đến gateway.

Ví dụ phần tuyến trong một sample đầy đủ:

~~~json
{"id":7,"relay":5,"hops":3,"path":[7,5,3,0]}
~~~

Web vẽ Node 7 → Node 5 → Node 3 → Gateway. path phải bắt đầu bằng id, kết thúc 0,
không lặp ID, không có 0 ở giữa. Nếu có hops thì phải bằng path.length-1.
path là trường bổ sung của đầu ra gateway cho tương lai; web không tự yêu cầu firmware hiện tại phát nó.

Nếu hops>2 nhưng chỉ có một relay và không có path, mẫu vẫn được lưu.
Sơ đồ thông báo tuyến chưa đầy đủ, không bịa thêm các relay còn lại.
Web giữ mọi cạnh trong hợp các tuyến mới nhất, kể cả khi tên chính sách là MESH.
Giao thức hiện tại chỉ cho biết tuyến đã dùng, không mô tả toàn bộ liên kết dự phòng.
Muốn hiện các cạnh dự phòng chưa từng dùng cần hợp đồng adjacency/link riêng từ gateway.

### Bố cục và trạng thái relay

- BFS trong treeLayout chỉ xếp lớp hình từ gateway, không điều khiển đường truyền.
- Bố cục Cây gọn xếp tối đa 8 vòng tròn trên một hàng rồi xuống hàng, không giới hạn tổng số node.
- Tầng ngang xoay cách xếp lớp và cắt khoảng trống để node dễ đọc; Vòng tròn xếp các vòng đồng tâm.
- Khi thêm node/đổi tuyến, các vị trí chưa ghim được xếp lại. Vị trí người dùng kéo được giữ.
- Chỉ có số liệu total_nodes thì chờ ID cụ thể; không dựng vòng tròn giả.
- Bằng chứng mẫu đi qua relay có thể tô sáng relay, kể cả khi DATA riêng của relay chưa online.
  Tooltip phân biệt việc chuyển tiếp và trạng thái nguồn. Không sửa bộ đếm online của gateway bằng suy luận đó.
- Title topology theo network.mode, trước khi có network là TREE mặc định.
- Các phép đo và ngưỡng tiếp tục tách theo id/session.

### Kiểm chứng và giới hạn thực tế

Đã kiểm tra tương thích log ba node cũ; mô phỏng 32 node với đổi STAR/MESH và zoom/fit;
kiểm tra thêm 64/128 node với đủ vòng tròn, đường nối, chọn node cuối, đồ thị nhiệt độ và RTT.
Đã kiểm tra ID không liên tiếp, ID lớn và path nhiều relay. Các số 32/64/128 là mức đã thử, không phải giới hạn cứng của bộ đọc.
Số node/tần suất/log lớn hơn còn phụ thuộc trình duyệt, kích thước capture và cách gateway phát dữ liệu.

Firmware ESP32 hiện vẫn MaxNodes=3 và relay=3 theo Config.h và các module liên quan.
Lượt này chỉ mở rộng web. Muốn thêm board thực tế cần mở rộng firmware và hợp đồng tương ứng,
không chỉ thay MaxNodes mà bỏ qua mảng/bộ kiểm tra/vai trò trong firmware.

### Kiểm tra giao diện bản 1.5

Đã đối chiếu lại bằng gateway.log: 441 DATA và 438 RTT mới giữ nguyên.
Kiểm tra bấm node tại Tổng quan không đổi trang, tiêu đề tuyến 2 → 3 → Gateway,
không có circle marker trong bốn đồ thị, trung bình khớp dữ liệu thô của cửa sổ,
ba bố cục vẫn giữ đủ bốn thiết bị và ba tuyến của log.
Kiểm tra các khoảng ngắt do lỗi và đổi kết nối trong bộ kiểm tra logic.
