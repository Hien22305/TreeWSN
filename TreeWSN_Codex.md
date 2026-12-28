# TreeWSN | Bàn giao cho Codex · EE4552

**Hiện trạng ngày 28/12/2026** · Firmware v2 đã chạy trên 4 ESP32-C6. Bản 2.1 dưới đây là yêu cầu phát triển, chưa triển khai.

Đặt file này cùng cấp với `platformio.ini`. Đọc toàn bộ mã nguồn thực tế, kiểm tra thay đổi chưa commit và sửa trực tiếp project TreeWSN. Nếu mô tả khác với mã đang mở, ưu tiên mã hiện tại và nêu rõ khác biệt. Không ghi đè công việc khác của người dùng.

**Ưu tiên trước mắt** là xử lý lỗi cả ba node đều gửi thẳng dù đang chọn TREE. Phải chứng minh chuyển tiếp bằng log thật ở nguồn, Node 3 và Gateway. Chưa làm web, chưa tự nạp hoặc xóa flash.

## 1. Mục tiêu môn học

Bài tập lớn Mạng cảm biến không dây EE4552. Giám sát nhiệt độ môi trường bằng Zigbee, đo thêm độ ẩm. Tối thiểu ba node đo và một Gateway riêng. Ít nhất một node đo kiêm chuyển tiếp, chứng minh tuyến từ hai chặng. Chọn Tree làm mô hình chính, Star để đối chứng. Khảo sát ít nhất hai phương án RF hoặc kiến trúc, giải thích lựa chọn. Xác nhận ứng dụng và chỉ tiêu định lượng của nhóm với giảng viên.

Cần quản lý từng nguồn, lịch sử, cảnh báo, xuất dữ liệu, đo độ tin cậy, độ trễ, mất gói, lỗi và phục hồi, so sánh năng lượng. Tự chuyển tuyến là mục tiêu nhóm bổ sung. Đề không bắt buộc cây tự định tuyến lại. Chuẩn bị sơ đồ khối, BOM, sơ đồ tuyến, giao thức, hướng dẫn chạy, dữ liệu thô, đồ thị, video, tiến độ và phân công.

Tài liệu đối chiếu nếu có quyền truy cập:

- EE4552_De_bai_WSN_Tree_Mesh_Giam_sat_Nhiet_do 1.docx
- Template_Bao_cao_EE4552_WSN_Nhiet_do_Tree_Mesh_Cap_nhat 1.docx

## 2. Phần cứng

4 board phát triển ESP32-C6 N16, flash 16 MB. Ba node đo giống nhau, Gateway không gắn SHT30. Board profile esp32-c6-devkitc-1. Dùng USB Native Serial/JTAG với monitor 115200. Có thể cắm cả bốn cáp USB để debug. Khi đo không dây dùng pin Li-ion 1S và boost 5 V vào chân 5V của board phát triển. Kiểm tra điện áp trước khi nối. Tránh đồng thời cấp USB và boost nếu chưa xác minh cách ly nguồn.

| Thiết bị | Kết nối |
|---|---|
| SHT30 VIN, GND | 3V3, GND |
| SDA / SCL | GPIO23 / GPIO22 |
| I2C | Wire 100 kHz, thử 0x44 rồi 0x45, kiểm tra CRC |
| AL, AD | Đang để trống trên module hiện dùng |
| WS2812 tích hợp | GPIO8 |

## 3. Công cụ, ID và cổng nạp

Windows, VSCode, PlatformIO, Arduino Framework, C++, FreeRTOS. Arduino-ESP32 3.3.5, pioarduino 55.03.35. Một project chung, chọn firmware qua environment và DEVICE_ID.

| Board | ID | Environment | COM | Zigbee | Ứng dụng |
|---|---:|---|---|---|---|
| Gateway | 0 | gateway | COM10 | Coordinator | Nhận dữ liệu, quản lý mạng |
| Node 1 | 1 | node1 | COM12 | Router | Đo |
| Node 2 | 2 | node2 | COM11 | Router | Đo |
| Node 3 | 3 | node3 | COM8 | Router | Đo và chuyển tiếp |

Build toàn bộ:

```powershell
pio run -e gateway -e node3 -e node2 -e node1
```

Lệnh nạp dành cho người dùng. Đóng monitor chiếm cổng và kiểm tra bằng `pio device list` nếu Windows đổi số COM. Không dùng Upload mặc định cho cả bốn board.

```powershell
pio run -e gateway -t upload --upload-port COM10
pio run -e node3 -t upload --upload-port COM8
pio run -e node2 -t upload --upload-port COM11
pio run -e node1 -t upload --upload-port COM12
```

Monitor từng cửa sổ riêng:

```powershell
pio device monitor -p COM10 -b 115200
pio device monitor -p COM8 -b 115200
pio device monitor -p COM11 -b 115200
pio device monitor -p COM12 -b 115200
```

## 4. Cấu trúc project

```text
checks/test.py
include/Config.h
include/Log.h
include/NodeManager.h
include/Protocol.h
include/Radio.h
include/Sensor.h
include/StatusLED.h
include/ZigbeeGateway.h
include/ZigbeeNode.h
src/Log.cpp
src/NodeManager.cpp
src/Radio.cpp
src/Sensor.cpp
src/StatusLED.cpp
src/ZigbeeGateway.cpp
src/ZigbeeNode.cpp
src/main.cpp
platformio.ini
native_zigbee.py
README.md
```

| Module | Trách nhiệm |
|---|---|
| main.cpp | Khởi tạo task theo DEVICE_ID |
| Config.h | ID, GPIO, chu kỳ, timeout |
| Protocol.h | Khung nhị phân Zigbee, kiểm tra hợp lệ, ACK |
| Radio | Khởi tạo Zigbee Arduino, gửi APS, callback nhận, queue |
| Sensor | Task đọc SHT30 theo thông báo, đo đơn và kiểm tra CRC |
| ZigbeeNode | Đo, chọn tuyến, chuyển tiếp, ACK, BEACON, căn thời điểm |
| ZigbeeGateway | Nhận, gửi ACK, lệnh COM, giám sát, xuất JSON |
| NodeManager | Session, thứ tự, cửa sổ 64 gói, trùng, thiếu, offline |
| Log | Queue và task Serial |
| StatusLED | Task WS2812 |
| checks/test.py | Kiểm tra logic trên PC bằng Python và g++ |

Giữ native_zigbee.py. Script xử lý cờ linker thừa -libzboss_port.remote của pioarduino trên C6. Giữ bảng phân vùng zigbee.csv và cấu hình USB native. Tham chiếu cấu hình hiện tại:

```ini
[platformio]
default_envs = gateway

[env]
platform = https://github.com/pioarduino/platform-espressif32/releases/download/55.03.35/platform-espressif32.zip
board = esp32-c6-devkitc-1
framework = arduino
extra_scripts = post:native_zigbee.py
board_upload.maximum_size = 16777216
monitor_speed = 115200
board_build.partitions = zigbee.csv
board_upload.flash_size = 16MB
board_build.flash_size = 16MB
build_flags =
    -DARDUINO_USB_CDC_ON_BOOT=1
    -DARDUINO_USB_MODE=1
    -DZIGBEE_MODE_ZCZR

[env:gateway]
build_flags = ${env.build_flags} -DDEVICE_ID=0

[env:node1]
build_flags = ${env.build_flags} -DDEVICE_ID=1

[env:node2]
build_flags = ${env.build_flags} -DDEVICE_ID=2

[env:node3]
build_flags = ${env.build_flags} -DDEVICE_ID=3
```

## 5. Kiến trúc mong muốn

```mermaid
flowchart BT
 N1["Node 1"] --> N3["Node 3 đo và chuyển tiếp"]
 N2["Node 2"] --> N3
 N3 --> GW["Gateway"]
 GW --> PC["Python Web Server"]
 N1 -.->|Fallback| GW
 N2 -.->|Fallback| GW
```

Cả ba node hiện dùng Zigbee Router luôn thức để thử nghiệm bằng USB, chỉ Node 3 chuyển tiếp ở tầng ứng dụng. Chưa tối ưu pin. Không gọi đây là quan hệ cha con Zigbee đã được ép cố định. Phân biệt đích ứng dụng, địa chỉ APS và chặng vô tuyến. Kiểm chứng bán kính truyền, bảng láng giềng hoặc sniffer nếu cần bằng chứng đường đi vật lý. Không sửa nhãn JSON để tạo kết quả giả.

## 6. Thông số v2

| Tham số | Giá trị |
|---|---|
| Kênh ưu tiên, endpoint, cluster riêng | 20, 10, 0xFC11 |
| Giao thức | v2, khung 44 byte, little endian |
| Đo và truyền | 2000 ms, chỉnh chung 2000–60000 ms |
| BEACON Node 3 | 5000 ms, hết hạn 11500 ms |
| ACK ứng dụng | 1500 ms |
| Offline mặc định | 7500 ms, điều chỉnh theo chu kỳ |
| Thử đường thẳng | Sau 3 timeout qua relay hoặc khi BEACON hết hạn |
| Tạm bỏ relay | 15000 ms sau lỗi liên tiếp |
| Mở mạng sau khởi động Gateway | 120 giây |
| Heartbeat Gateway | 5 giây |
| Tự reset sau khi join và thiếu ACK | max(90 giây, 5 chu kỳ) |

Mỗi node căn pha theo clockMs trong ACK. Mục tiêu lần lượt 0, 200, 400 ms trong chu kỳ 2 giây. Ba thời điểm nhận thực tế ở Gateway là 32046, 32246, 32445 ms, lệch 200 và 199 ms. Giữ cơ chế này. Không coi là đồng bộ đồng hồ tuyệt đối.

LED trắng khởi động, xanh dương chờ, tím mở mạng, xanh lá khi nhận bản tin hoặc ACK, vàng lỗi cảm biến, đỏ mất liên lạc. Chẩn đoán theo log.

## 7. Trạng thái đã kiểm chứng

Người dùng đã build và nạp thành công 4 board. SHT30, Wire, USB, FreeRTOS, LED, tạo và gia nhập mạng, đọc cảm biến không báo lỗi CRC, nhận đủ ba ID, gửi trực tiếp, ACK, RTT, LQI, session, seq, JSON và căn pha hoạt động. Bộ đếm PDR, gaps, duplicates đã xuất được. Chưa thực nghiệm đủ với lỗi có chủ đích.

Chưa xác minh trên phần cứng việc chuyển tiếp, ACK qua hai chặng, đổi cấu hình, fallback, quay lại Tree và phục hồi sau mất nguồn. Bài test logic trước đây có giả lập đầu vào chuyển tiếp, không chứng minh BEACON hay RF hoạt động.

## 8. Sự cố và số liệu

31 dòng Gateway gồm 27 sample, mỗi ID 9 mẫu, cùng 4 heartbeat. Tất cả mẫu có mode TREE nhưng relay null, hops 1 và lqi_source_router null. Không thấy chuyển tiếp ứng dụng. Node 3 gửi dữ liệu riêng via=0 là đúng. Node 1 cũng chỉ có via=0, không thấy via=3, ACK_TIMEOUT hay SEND_ERROR trong đoạn cung cấp. Node 3 không có FORWARD và ACK_BACK. Các log lấy ở nhiều lần khởi động khác nhau, không ghép các session khác nhau thành một giao dịch.

| Chỉ số | Node 1 | Node 2 | Node 3 |
|---|---:|---:|---:|
| Nhiệt độ TB °C | 24,27 | 24,92 | 24,54 |
| Độ ẩm TB % | 47,17 | 45,11 | 51,84 |
| LQI TB | 67,56 | 30,78 | 59,67 |
| RTT TB trong log GW, ms | 20 | 20 | 20 |
| Unique cuối log | 13 | 12 | 16 |
| PDR cửa sổ | 100% | 100% | 100% |
| Gaps / duplicates | 0 / 0 | 0 / 0 | 0 / 0 |
| Short address quan sát | 38145 | 33902 | 53227 |

Không hardcode các địa chỉ trên. PAN 9002 là giá trị quan sát. Xem toàn bộ log tại phụ lục.

## 9. Điều tra lỗi trước khi sửa

Giả thuyết chính là Node 1/2 chưa nhận diện được Router. Chưa có bằng chứng kết luận broadcast hỏng. Trong ZigbeeNode.cpp, chọn Router khi tree bật, router khác 0, BEACON còn mới và retry đã hết. Nếu không, gửi thẳng. Kiểm tra cả trường hợp radio::send thất bại ngay khiến retry được đặt.

1. Đối chiếu đúng source Arduino-ESP32 3.3.5 và header SDK đang build. Kiểm tra APS broadcast 0xFFFF, address mode, radius, tx_options, endpoint, cluster, profile.
2. Kiểm tra radio::send, mã lỗi gốc, việc stack nhận yêu cầu và kết quả gửi thực tế. Hiện kết quả phát BEACON bị bỏ qua.
3. Rà đăng ký callback APS, thứ tự khởi tạo, bộ lọc nguồn/đích và việc chuyển tiếp cho handler mặc định.
4. Kiểm tra valid(), kích thước, version, src, dst, session, seq và các giá trị mặc định của BEACON. Ghi lý do loại gói và tràn queue.
5. Theo dõi router, seen, retry, fails, tuổi BEACON và địa chỉ ngắn Node 3. Kiểm tra trước và sau reset. Không kết luận dựa trên mode.
6. Ghi rõ lỗi nào tái hiện được và giả thuyết nào còn cần thử RF. Kiểm tra kịch bản khởi động khi cả hai node lá nằm ngoài tầm Gateway.

## 10. Yêu cầu nâng cấp 2.1

### Khám phá và quản lý Router

Gateway học địa chỉ từ DATA trực tiếp của Node 3, lưu ID, short address, session, lastSeen, online và phiên bản tuyến. Đề xuất phân phối địa chỉ Router cho Node 1/2 qua ACK. Tránh dùng địa chỉ relay làm địa chỉ gốc của lá. Làm mới khi Router đổi địa chỉ hoặc session, loại thông tin hết hạn. Giữ khám phá cục bộ để node ngoài tầm Gateway vẫn tìm được Node 3. Nếu đóng gói thay đổi, kiểm tra kích thước APS, cập nhật version và tài liệu tương thích.

```mermaid
sequenceDiagram
 participant N as Node 1 hoặc 2
 participant R as Node 3
 participant G as Gateway
 R->>G: DATA và đăng ký Router
 G->>R: ACK
 opt Có liên kết trực tiếp và chế độ cho phép
 N->>G: Khởi tạo
 G->>N: ACK kèm địa chỉ Router
 end
 R->>N: BEACON nhận diện
 N->>R: DATA nguồn
 R->>G: FORWARD giữ ID, session, seq
 G->>R: ACK đầu cuối và cấu hình
 R->>N: ACK đúng nguồn
```

Giữ timestamp, dữ liệu, ID nguồn, session, sequence. Ghép ACK theo đúng địa chỉ, ID, phiên và seq. Không dùng ACK từng chặng thay cho ACK đầu cuối. Chống trùng, vòng lặp và ACK cũ. Kiểm tra Node 3 đo đồng thời với hai luồng chuyển tiếp.

### Tách cấu hình và trạng thái thực

| mode | Chính sách |
|---|---|
| STAR | Gửi thẳng Gateway |
| TREE | Mặc định ưu tiên Node 3, cho phép fallback, tự quay lại khi phục hồi |
| TREE_STRICT | Bắt buộc dữ liệu cảm biến Node 1/2 qua Node 3. Mất Router thì không tự gửi thẳng |

| route | Ý nghĩa |
|---|---|
| DIRECT | Gửi trực tiếp theo thiết kế, gồm mẫu riêng Node 3 |
| RELAY | Qua Node 3 |
| FALLBACK | Chuyển thẳng do relay không khả dụng |
| DISCOVERING | Đang tìm relay |
| UNREACHABLE | Không có đường dùng được |

OFFLINE là trạng thái Gateway suy ra từ timeout. Khi không nhận được dữ liệu, không tạo sample giả để báo trạng thái. Xem xét cách khôi phục cấu hình TREE_STRICT khi relay mất và ACK không thể tới node. Tránh reset làm mất chính sách strict rồi gửi thẳng ngoài ý muốn.

### Log chẩn đoán

Bổ sung BEACON_TX, BEACON_RX, ROUTER_REGISTER, ROUTER_DISCOVERED, ROUTER_ADDRESS_UPDATE, ROUTER_TIMEOUT, ROUTE_CHANGED, FORWARD, ACK_BACK, ACK_TIMEOUT, SEND_ERROR, FALLBACK, TREE_RECOVERED. Kèm thời gian, ID, địa chỉ, session, seq, mã lỗi và lý do chuyển tuyến khi phù hợp. Giới hạn tần suất, không in dài trong callback. Gateway giữ JSON một dòng mỗi bản tin.

## 11. Giao thức JSON và thống kê

Giữ tương thích các trường hiện có:

```text
type v id dst session seq sample_ms gw_ms temp_c rh_pct sensor_error
addr lqi relay hops lqi_source_router mode interval_ms led revision applied
ack_queued rtt_seq rtt_ms first_seq max_seq unique gaps duplicates pdr_window_pct
```

Đề xuất thêm route, route_reason, router_id, router_addr, router_online, source_addr, lqi_router_gateway, forward_delay_ms, fallback_count, timeout_count. Chỉ điền khi có dữ liệu. Khi không biết thì null hoặc bỏ trường có tài liệu.

- addr là bên gửi cuối tới GW. Bảo toàn source_addr riêng. LQI chặng cuối khác LQI từ nguồn tới Router. LQI không phải RSSI dBm.
- sample_ms và gw_ms ở hai đồng hồ riêng. Không lấy hiệu để tính trễ một chiều. Đo RTT tại nguồn, không tự chia đôi. Ghép rtt_ms với rtt_seq của ACK gần nhất, tránh đếm lại.
- ack_queued chỉ báo stack nhận lệnh gửi. sensor_error 1/2/3 là lỗi I2C, thiếu byte, CRC. Nhiệt độ và độ ẩm trả null khi lỗi.
- PDR cửa sổ = unique / (max_seq − first_seq + 1). PDR thực nghiệm phải đối chiếu số bộ (id, session, seq) nhận hợp lệ duy nhất với số bản tin nguồn đã gửi trong cùng lượt. Không đếm retry thành mẫu mới. Ghi lỗi gửi riêng. Tách thống kê theo tuyến và phiên.

## 12. Cấu hình hai chiều qua COM

Gửi ASCII có LF. Cú pháp v2 và ví dụ:

```text
SET id mode interval_ms led revision
SET 1 STAR 2000 1 1
SET 2 STAR 2000 1 2
SET 1 TREE 2000 1 3
SET 2 TREE 2000 1 4
SET 3 TREE 5000 0 5
```

Giữ lệnh cũ, thêm TREE_STRICT. ID 1–3, led 0/1, revision dương tăng dần. v2 lưu RAM, Gateway khởi động lại trở về mặc định. Gateway gửi cấu hình theo ACK. Phân biệt queued, pending, applied, failed hoặc expired. Chỉ xác nhận thành công khi node phản hồi đúng revision và giá trị. Kiểm tra cả ACK qua Router và timeout khi tăng chu kỳ. Đóng monitor Gateway trước khi server chiếm COM.

## 13. Web Server giai đoạn sau

Chưa code web trong lượt sửa này. Python FastAPI, PySerial, SQLite, WebSocket, HTML/CSS/JavaScript, Chart.js. Chạy localhost trên Windows, chưa cần truy cập điện thoại hay Internet. Dự kiến đăng nhập cơ bản.

Các trang Dashboard, Network Topology, Node Management, Network Configuration, Statistics, Experiments, History, Alerts, Settings. Cần biểu đồ trực tiếp, lịch sử lọc theo ID/thời gian, xuất CSV, ngưỡng và cảnh báo, sơ đồ tuyến có bằng chứng, cấu hình LED, chu kỳ và mode. Phân biệt mất COM, mất Gateway, mất Router, mất node và lỗi cảm biến. Không tự nối liền đoạn thiếu dữ liệu. Tự thu số liệu theo lượt thử 100/500/1000 gói nếu đủ bộ đếm nguồn. Chỉ hiển thị pin khi có mạch đo và hiệu chuẩn.

## 14. Kế hoạch thực nghiệm

| Mã | Kiểm tra |
|---|---|
| T1 | So sánh cảm biến với tham chiếu, sai số và độ lặp |
| T2 | Một chặng, độ tin cậy và RTT |
| T3 | Hai chặng, log nguồn/relay/GW và video |
| T4 | So sánh 1, 2, 3 nguồn cùng hoạt động |
| T5 | Khoảng cách, vị trí và vật cản |
| T6 | Mất node, Router, Gateway, thời gian phát hiện và phục hồi |
| T7 | Dòng và thời lượng pin với ít nhất hai chu kỳ |
| T8 | Ba node, Gateway, hai chặng, web, lịch sử, cảnh báo, xuất dữ liệu |

Khuyến nghị ít nhất 100 bản tin nguồn mỗi cấu hình độ tin cậy. Lưu log thô, thời điểm, phiên bản, kênh, công suất nếu biết, vị trí, vật cản, PDR, RTT trung bình, p95 và timeout. T7 đo tại pin bao gồm boost, board và LED, tách node lá và relay. So sánh cùng điều kiện, ví dụ 5 giây và 30 giây. Chế độ ngủ dành cho phát triển sau.

## 15. Việc cần làm và tiêu chí nghiệm thu

1. Đọc source, ghi nhận hiện trạng, xác định nguyên nhân bằng chứng cứ, kiểm tra API đúng phiên bản.
2. Sửa khám phá Router, phân phối địa chỉ qua ACK nếu phù hợp, giữ cơ chế nhận diện khi ngoài tầm GW.
3. Hoàn thiện chuyển tiếp, ACK đầu cuối, fallback, phục hồi, strict và log. Bảo toàn tính năng hiện hữu.
4. Mở rộng checks/test.py cho BEACON, timeout, mất và đổi Router, ACK sai phiên, gói trùng, cấu hình và đổi mode. Chạy kiểm tra logic và build cả 4 environment.
5. Cập nhật README và hướng dẫn chạy. Báo cáo file thay đổi, nguyên nhân, kết quả build/test, giới hạn và log thực tế cần người dùng cung cấp.

| Tình huống | Node 1 và 2 | Node 3 |
|---|---|---|
| TREE bình thường | relay=3, hops=2, RELAY | relay=null, hops=1, DIRECT |
| TREE, tắt 3, GW trong tầm | relay=null, hops=1, FALLBACK | OFFLINE |
| Bật lại 3 | Tự trở về RELAY | DIRECT |
| TREE_STRICT, tắt 3 | Không gửi thẳng mẫu, GW báo offline khi hết hạn | OFFLINE |
| STAR | relay=null, hops=1, DIRECT | DIRECT |

Thử tắt riêng Node 1 rồi Node 2, hai thiết bị còn lại phải tiếp tục hoạt động. Thử Gateway mất nguồn 15 giây. Khi kiểm tra, bật Gateway trước, Node 3 tiếp theo, cuối cùng Node 1/2. Nếu hết thời gian mở mạng thì reset Gateway. Ghi đồng thời TX, FORWARD, sample, ACK_BACK, ACK cùng bộ khóa. Không trộn log khác lượt.

## 16. Quy tắc làm việc

- Sửa trực tiếp project hiện có. Không tạo project mới, đổi framework, GPIO, tên environment hay quy ước COM. Không thay Zigbee bằng ESP-NOW hoặc Wi-Fi.
- Giữ thiết kế module và FreeRTOS. Không chặn callback, bảo vệ dữ liệu dùng chung và kiểm tra queue. Không thay đổi kiến trúc lớn khi chưa phân tích.
- Được sửa mã, chạy kiểm thử và build. Không tự nạp, xóa flash hoặc thao tác board thật. Không triển khai web ở bước này.
- Phân biệt kết quả mô phỏng, kiểm tra trên PC, biên dịch và đo thực tế. Không tuyên bố đã sửa thành công truyền RF khi chưa có log xác nhận. Trả lời bằng tiếng Việt.

## Phụ lục A · Gateway, 31 dòng nguyên bản

```jsonl
{"type":"gateway","gw_ms":15102,"channel":20,"pan":9002,"online":3,"rx_drop":0,"log_drop":0}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":5,"sample_ms":53189,"gw_ms":16048,"temp_c":24.38,"rh_pct":47.37,"sensor_error":0,"addr":38145,"lqi":81,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":4,"rtt_ms":20,"first_seq":1,"max_seq":5,"unique":5,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":4,"sample_ms":22004,"gw_ms":16243,"temp_c":24.98,"rh_pct":44.94,"sensor_error":0,"addr":33902,"lqi":20,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":3,"rtt_ms":20,"first_seq":1,"max_seq":4,"unique":4,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":8,"sample_ms":29009,"gw_ms":16446,"temp_c":24.54,"rh_pct":52.26,"sensor_error":0,"addr":53227,"lqi":56,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":7,"rtt_ms":20,"first_seq":1,"max_seq":8,"unique":8,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":6,"sample_ms":55185,"gw_ms":18044,"temp_c":24.31,"rh_pct":47.39,"sensor_error":0,"addr":38145,"lqi":81,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":5,"rtt_ms":20,"first_seq":1,"max_seq":6,"unique":6,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":5,"sample_ms":24005,"gw_ms":18244,"temp_c":24.98,"rh_pct":44.92,"sensor_error":0,"addr":33902,"lqi":15,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":4,"rtt_ms":20,"first_seq":1,"max_seq":5,"unique":5,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":9,"sample_ms":31010,"gw_ms":18447,"temp_c":24.56,"rh_pct":52.10,"sensor_error":0,"addr":53227,"lqi":71,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":8,"rtt_ms":20,"first_seq":1,"max_seq":9,"unique":9,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":7,"sample_ms":57186,"gw_ms":20045,"temp_c":24.31,"rh_pct":47.42,"sensor_error":0,"addr":38145,"lqi":61,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":6,"rtt_ms":20,"first_seq":1,"max_seq":7,"unique":7,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"gateway","gw_ms":20102,"channel":20,"pan":9002,"online":3,"rx_drop":0,"log_drop":0}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":6,"sample_ms":26006,"gw_ms":20245,"temp_c":24.98,"rh_pct":44.93,"sensor_error":0,"addr":33902,"lqi":15,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":5,"rtt_ms":20,"first_seq":1,"max_seq":6,"unique":6,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":10,"sample_ms":33011,"gw_ms":20448,"temp_c":24.58,"rh_pct":52.02,"sensor_error":0,"addr":53227,"lqi":76,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":9,"rtt_ms":20,"first_seq":1,"max_seq":10,"unique":10,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":8,"sample_ms":59187,"gw_ms":22046,"temp_c":24.31,"rh_pct":47.38,"sensor_error":0,"addr":38145,"lqi":86,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":7,"rtt_ms":20,"first_seq":1,"max_seq":8,"unique":8,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":7,"sample_ms":28007,"gw_ms":22246,"temp_c":24.91,"rh_pct":44.98,"sensor_error":0,"addr":33902,"lqi":25,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":6,"rtt_ms":20,"first_seq":1,"max_seq":7,"unique":7,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":11,"sample_ms":35007,"gw_ms":22444,"temp_c":24.59,"rh_pct":51.91,"sensor_error":0,"addr":53227,"lqi":71,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":10,"rtt_ms":20,"first_seq":1,"max_seq":11,"unique":11,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":9,"sample_ms":61188,"gw_ms":24047,"temp_c":24.23,"rh_pct":47.25,"sensor_error":0,"addr":38145,"lqi":61,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":8,"rtt_ms":20,"first_seq":1,"max_seq":9,"unique":9,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":8,"sample_ms":30008,"gw_ms":24247,"temp_c":24.91,"rh_pct":45.09,"sensor_error":0,"addr":33902,"lqi":35,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":7,"rtt_ms":20,"first_seq":1,"max_seq":8,"unique":8,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":12,"sample_ms":37008,"gw_ms":24445,"temp_c":24.59,"rh_pct":51.79,"sensor_error":0,"addr":53227,"lqi":51,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":11,"rtt_ms":20,"first_seq":1,"max_seq":12,"unique":12,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"gateway","gw_ms":25102,"channel":20,"pan":9002,"online":3,"rx_drop":0,"log_drop":0}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":10,"sample_ms":63189,"gw_ms":26048,"temp_c":24.27,"rh_pct":47.08,"sensor_error":0,"addr":38145,"lqi":61,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":9,"rtt_ms":20,"first_seq":1,"max_seq":10,"unique":10,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":9,"sample_ms":32004,"gw_ms":26243,"temp_c":24.91,"rh_pct":45.21,"sensor_error":0,"addr":33902,"lqi":30,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":8,"rtt_ms":20,"first_seq":1,"max_seq":9,"unique":9,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":13,"sample_ms":39009,"gw_ms":26446,"temp_c":24.55,"rh_pct":51.63,"sensor_error":0,"addr":53227,"lqi":76,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":12,"rtt_ms":20,"first_seq":1,"max_seq":13,"unique":13,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":11,"sample_ms":65185,"gw_ms":28044,"temp_c":24.23,"rh_pct":46.94,"sensor_error":0,"addr":38145,"lqi":81,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":10,"rtt_ms":20,"first_seq":1,"max_seq":11,"unique":11,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":10,"sample_ms":34005,"gw_ms":28244,"temp_c":24.91,"rh_pct":45.34,"sensor_error":0,"addr":33902,"lqi":25,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":9,"rtt_ms":20,"first_seq":1,"max_seq":10,"unique":10,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":14,"sample_ms":41010,"gw_ms":28447,"temp_c":24.52,"rh_pct":51.60,"sensor_error":0,"addr":53227,"lqi":76,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":13,"rtt_ms":20,"first_seq":1,"max_seq":14,"unique":14,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":12,"sample_ms":67186,"gw_ms":30045,"temp_c":24.23,"rh_pct":46.87,"sensor_error":0,"addr":38145,"lqi":56,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":11,"rtt_ms":20,"first_seq":1,"max_seq":12,"unique":12,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"gateway","gw_ms":30102,"channel":20,"pan":9002,"online":3,"rx_drop":0,"log_drop":0}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":11,"sample_ms":36006,"gw_ms":30245,"temp_c":24.84,"rh_pct":45.35,"sensor_error":0,"addr":33902,"lqi":56,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":10,"rtt_ms":20,"first_seq":1,"max_seq":11,"unique":11,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":15,"sample_ms":43011,"gw_ms":30448,"temp_c":24.49,"rh_pct":51.57,"sensor_error":0,"addr":53227,"lqi":30,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":14,"rtt_ms":20,"first_seq":1,"max_seq":15,"unique":15,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":1,"dst":0,"session":2384768507,"seq":13,"sample_ms":69188,"gw_ms":32046,"temp_c":24.20,"rh_pct":46.81,"sensor_error":0,"addr":38145,"lqi":40,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":12,"rtt_ms":20,"first_seq":1,"max_seq":13,"unique":13,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":2,"dst":0,"session":811289457,"seq":12,"sample_ms":38007,"gw_ms":32246,"temp_c":24.84,"rh_pct":45.27,"sensor_error":0,"addr":33902,"lqi":56,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":11,"rtt_ms":20,"first_seq":1,"max_seq":12,"unique":12,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}
{"type":"sample","v":2,"id":3,"dst":0,"session":1079560299,"seq":16,"sample_ms":45008,"gw_ms":32445,"temp_c":24.48,"rh_pct":51.68,"sensor_error":0,"addr":53227,"lqi":30,"relay":null,"hops":1,"lqi_source_router":null,"mode":"TREE","interval_ms":2000,"led":1,"revision":0,"applied":true,"ack_queued":true,"rtt_seq":15,"rtt_ms":20,"first_seq":1,"max_seq":16,"unique":16,"gaps":0,"duplicates":0,"pdr_window_pct":100.00}

```

## Phụ lục B · Node 1

```text
TX id=1 session=505525759 seq=8 via=0 T=24.38 RH=46.31 error=0
ACK id=1 seq=8 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=9 via=0 T=24.38 RH=46.32 error=0
ACK id=1 seq=9 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=10 via=0 T=24.38 RH=46.27 error=0
ACK id=1 seq=10 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=11 via=0 T=24.42 RH=46.17 error=0
ACK id=1 seq=11 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=12 via=0 T=24.42 RH=46.06 error=0
ACK id=1 seq=12 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=13 via=0 T=24.45 RH=45.94 error=0
ACK id=1 seq=13 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=14 via=0 T=24.45 RH=45.84 error=0
ACK id=1 seq=14 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=15 via=0 T=24.49 RH=45.74 error=0
ACK id=1 seq=15 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=16 via=0 T=24.49 RH=45.64 error=0
ACK id=1 seq=16 rtt_ms=20 via=0 rev=0
TX id=1 session=505525759 seq=17 via=0 T=24.52 RH=45.57 error=0
ACK id=1 seq=17 rtt_ms=26 via=0 rev=0
```

## Phụ lục C · Node 3

```text
TX id=3 session=3314918127 seq=7 via=0 T=24.75 RH=51.31 error=0
ACK id=3 seq=7 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=8 via=0 T=24.77 RH=51.09 error=0
ACK id=3 seq=8 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=9 via=0 T=24.76 RH=50.88 error=0
ACK id=3 seq=9 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=10 via=0 T=24.79 RH=50.58 error=0
ACK id=3 seq=10 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=11 via=0 T=24.77 RH=50.36 error=0
ACK id=3 seq=11 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=12 via=0 T=24.77 RH=50.07 error=0
ACK id=3 seq=12 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=13 via=0 T=24.76 RH=49.82 error=0
ACK id=3 seq=13 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=14 via=0 T=24.77 RH=49.68 error=0
ACK id=3 seq=14 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=15 via=0 T=24.75 RH=49.69 error=0
ACK id=3 seq=15 rtt_ms=20 via=0 rev=0
TX id=3 session=3314918127 seq=16 via=0 T=24.77 RH=50.34 error
```

Dòng TX cuối Node 3 bị cắt trong dữ liệu gốc. Không suy đoán ACK cho dòng này.
