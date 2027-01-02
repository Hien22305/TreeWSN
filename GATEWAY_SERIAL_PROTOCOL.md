# TreeWSN 2.4 · Giao tiếp Gateway và web

Web chỉ mở USB Serial của Gateway (mặc định COM10, 115200, 8N1). Đóng Serial Monitor và Ghi_log.bat trước khi mở cổng. Tự kết nối lại khi cổng mất, loại phần dòng chưa đủ ở ranh giới mất kết nối. Mỗi dòng JSON là một bản tin, kết thúc bằng LF hoặc CRLF. Bỏ qua dòng khởi động của ROM, dòng lỗi định dạng và loại bản tin chưa hỗ trợ. Không giả định một lần đọc USB tương ứng đúng một dòng.

## Quy tắc hiển thị

- ID 0 là Gateway, 1 và 2 là node đo, 3 vừa đo vừa chuyển tiếp. Dùng ID để đặt tên phòng. Địa chỉ Zigbee có thể thay đổi khi tạo mạng mới.
- Lưu lịch sử `sample` theo bộ khóa `(id, session, seq)`. Session là số ngẫu nhiên mỗi lần khởi động nguồn. Không so sánh số thứ tự giữa hai session. Giữ số nguyên không dấu 32 bit, kể cả khi giá trị lớn hơn 2147483647.
- Chỉ dùng mẫu có `is_latest=true` và `online=true` để cập nhật giá trị trực tiếp. Với `sensor_error` khác 0, xóa số đo hiện tại, báo lỗi cảm biến và ngừng so sánh với ngưỡng. Không thay null bằng 0. Mã 1 là lỗi I²C, 2 là đọc thiếu byte, 3 là CRC sai.
- Lưu thời gian nhận của máy chủ kèm múi giờ. `sample_ms` là thời điểm đo tính từ lúc khởi động nguồn, `gw_ms` do Gateway đo. Cả hai quay vòng sau 2^32 ms. Không trừ hai đồng hồ này để tính trễ. Chỉ tính RTT mới khi `rtt_new=true`, khóa theo `(id, session, rtt_seq)`. `ack_queued` chỉ xác nhận Gateway đã xếp yêu cầu gửi ACK.
- `NEVER_SEEN` nghĩa là chưa có DATA từ nguồn trong phiên Gateway hiện tại. `OFFLINE` là đã thấy nhưng quá hạn. `RECOVERING` là đã nhận lại DATA và đang chờ bằng chứng ACK mới. `ONLINE` là Gateway đang ghi nhận nguồn hoạt động. Mất cổng COM là lỗi kết nối với Gateway, không suy ra cả ba cảm biến đều hỏng.
- Lưu ngưỡng, cảnh báo nhiệt độ, lịch sử và xuất CSV ở web. Không nối đường biểu đồ qua khoảng mất nguồn hay mất COM.

## Sáu loại JSON mặc định

File [gateway_example.jsonl](gateway_example.jsonl) là dữ liệu mô phỏng từ bộ kiểm thử PC chạy mã định dạng của Gateway, gồm ba nguồn, một lỗi CRC, đổi LED và hai mốc thống kê. Có thể đọc tuần tự từng dòng để thử parser trước khi có board. Không dùng file này làm kết quả đo. Cổng COM xuất JSON trực tiếp. Nếu đọc lại gateway.log của Ghi_log.bat, bỏ phần thời gian và chuỗi ` RX ` phía trước JSON.

| type | Khi nào nhận | Cách dùng |
|---|---|---|
| network | Mỗi 5 giây | Phiên bản firmware, mode, channel, pan, join_open, tổng số node, số online, offline, never_seen, recovering, rx_drop, log_drop và debug |
| node_status | Mỗi 5 giây, một dòng mỗi ID kể cả chưa thấy | Khởi tạo giao diện khi mới kết nối. Số đo hiện tại là null nếu không online hoặc lỗi. Không ghi thêm một mẫu lịch sử từ bản tin này |
| sample | Mỗi DATA duy nhất trong cửa sổ nhận | Lưu lịch sử, kiểm tra ngưỡng và vẽ tuyến. Trường v=2 là phiên bản JSON, khung RF v3 dài 48 byte |
| statistics | Nguồn gửi khoảng 10 giây/lần khi có tuyến, sau DATA đầu tiên và khi không chờ ACK | Bộ đếm tích lũy của nguồn cùng phiên. Nếu mất một bản tin, dùng bản sau để tính chênh lệch |
| event | Khi đổi trạng thái hoặc phát hiện bất thường | Xem trường event. NODE_ONLINE, NODE_OFFLINE, RECOVERY_COMPLETE, OUT_OF_ORDER, duplicate, stale, DEBUG, INIT_ERROR |
| config | Khi Gateway tiếp nhận lệnh SET hoặc kết quả thay đổi | Xem status, id, revision và giá trị. Lỗi sai cú pháp có thể thiếu id và revision |

Trong network, `online + offline + never_seen = total_nodes`. recovering là một phần của offline. join_open phản ánh cửa sổ 120 giây sau khi khởi tạo. Nếu không có network trong hơn hai chu kỳ, kiểm tra kết nối USB. Khi Gateway khởi động lại, bắt đầu lại thống kê phía Gateway. Không cộng dồn các phiên chỉ theo ID.

### Mẫu đo và sơ đồ tuyến

- `temp_c` theo °C, `rh_pct` theo %RH. `sensor_status` nhận OK, I2C_ERROR, SHORT_READ, CRC_ERROR. `interval_ms`, `led` (0/1), `revision` là giá trị nguồn báo về. `applied` so sánh với cấu hình Gateway yêu cầu.
- `sample.mode=TREE` là cờ trong khung v2. Xem `network.mode=TREE_STRICT` để biết chính sách. Tuyến thực tế theo `route`, `relay`, `hops`. RELAY với relay=3 và hops=2 là nguồn → Node 3 → Gateway. DIRECT với relay=null và hops=1 là mẫu riêng Node 3. Đây là tuyến chuyển tiếp ứng dụng.
- `source_addr` là địa chỉ ngắn nguồn. `addr` trong sample và `last_hop_addr` đều chỉ thiết bị gửi chặng cuối. `lqi_source_router` trong sample tương ứng `first_hop_lqi`. `lqi` tương ứng `lqi_last_hop`. LQI là chỉ số liên kết của gói. `rssi_source_router` và `rssi_last_hop` theo dBm lấy từ bảng láng giềng ở bên nhận từng chặng, cập nhật khoảng 10 giây, bỏ bản chụp quá 15 giây. RSSI không phải số đo tức thời của chính gói. Thiếu thông tin hoặc không có chặng đầu thì nhận null.
- `node_status.role` là SENSOR hoặc RELAY. `last_seen_ms` là lúc Gateway nhận DATA mới nhất, `age_ms` là thời gian từ mốc này, `uptime_ms` là thời điểm đo trên đồng hồ nguồn. Khi offline, các thông tin tuyến và liên kết là lần quan sát cuối. Không vẽ chúng như đường đang hoạt động. Khi NEVER_SEEN chỉ có phần định danh, trạng thái và các mốc null. Không thể suy ra node đang tìm Router hay đã mất điện chỉ từ việc thiếu DATA.

### Đo độ tin cậy

Giữ riêng từng cặp id/session. Trong statistics, `uptime_ms` là lúc chụp bộ đếm tại nguồn. `received` và `max_seq` là số DATA duy nhất và seq cao nhất Gateway thấy trong phiên nguồn kể từ khi Gateway bắt đầu theo dõi. Chúng có thể khác phạm vi thời gian của nguồn. STATS dùng chung header 16 byte, loại 4, phần còn lại chứa 7 bộ đếm 32 bit. Node 3 chuyển tiếp STATS mà không ghi đè đường trả ACK. PROBE và PROBE_REPLY chỉ kiểm tra từng chặng, không tạo bản tin sample hay tăng bộ đếm DATA. Mẫu bỏ qua khi chờ kiểm tra tuyến được tính vào skipped_samples. STATS không tăng seq DATA, không tạo mẫu hoặc đánh dấu node online.

Chọn hai dòng statistics A, B của cùng nguồn và session, ghi log liên tục. Đếm N là số seq DATA hợp lệ duy nhất thỏa `A.queued < seq <= B.queued`, gồm gói về muộn. Δ là giá trị B trừ A.

- PDR truyền = 100 × N / Δqueued. Độ đầy đủ dữ liệu = 100 × N / Δsample_total.
- Tỷ lệ ACK = 100 × Δack_ok / Δqueued. Nguồn chỉ chụp khi đã kết thúc các giao dịch. queued = ack_ok + ack_timeout + ack_abort. ack_abort là giao dịch bị hủy khi mất mạng hoặc đổi relay.
- tx_total = queued + send_error. sample_total = tx_total + skipped_samples. skipped_samples là số mẫu đã đo nhưng bỏ qua vì không có tuyến hoặc chưa gia nhập mạng. recovery_count đếm lần phục hồi tại nguồn, recovery_ms là thời gian lần gần nhất, 0 nếu chưa có. RECOVERY_COMPLETE tại Gateway tính từ offline đến khi nhận bằng chứng ACK trên DATA mới.
- Nếu thiếu hai mốc, mất log hoặc mẫu số bằng 0, không báo tỷ lệ hợp lệ cho phép thử. `pdr_window_pct` chỉ dựa trên unique và khoảng first_seq…max_seq ở Gateway. gaps có thể giảm khi gói đến muộn. duplicates, out_of_order, late_packets là các bộ đếm tại Gateway.

## Lệnh từ PC

Gửi ASCII kết thúc LF, ví dụ `SET 1 TREE 5000 1 3` để đặt Node 1 đo mỗi 5 giây, bật LED, revision 3. Cú pháp `SET id TREE interval_ms led revision`. ID 1–3, chu kỳ 2000–60000 ms, LED 0/1, revision 1–999999999 tăng riêng từng ID. Gateway giữ cấu hình trong RAM và về mặc định TREE, 2000 ms, LED 1, revision 0 sau khởi động lại.

- PENDING khi nhận lệnh hợp lệ. Gateway gắn cấu hình vào ACK. Chỉ APPLIED khi DATA mới nhất phản hồi đúng revision và giá trị. Lệnh mới thay lệnh đang chờ tạo SUPERSEDED cho lệnh cũ.
- EXPIRED khi chờ quá 3 lần chu kỳ lớn nhất trong chu kỳ quan sát gần nhất, lệnh trước và lệnh mới, cộng 1500 ms. Gateway ngừng gửi yêu cầu hết hạn. Node có thể đã nhận lệnh trước khi mất liên lạc, nên kiểm tra node_status khi kết nối lại. Muốn thử lại dùng revision cao hơn.
- REJECTED đi kèm code bad_command, tree_strict hoặc old_revision. Với old_revision, dùng last_revision để chọn số mới. STAR bị khóa.
- `DEBUG ON` bật thêm log chẩn đoán APS, NETWORK và NEIGHBOR. `DEBUG OFF` trở lại sáu loại JSON. Phân biệt hoa thường. Khi mở cổng, dùng DEBUG OFF nếu phiên trước từng bật debug.

## Thời gian và cảnh báo v2.4

DATA thêm 4 byte cuối cho thời điểm bắt đầu đo quy về đồng hồ Gateway. ACK dùng 4 byte này cho thời điểm nhận, clockMs cho thời điểm trả lời. Chỉ dùng ACK có RTT trừ thời gian xử lý tại Gateway ≤80 ms để ước tính offset, giả thiết hai chiều đối xứng. Node 1/2/3 chờ lần lượt 50/250/450 ms từ khi bắt đầu đo để gửi. Đây là lịch ứng dụng, không bảo đảm khe RF.

- sample_ms là thời gian cục bộ, sample_gw_ms là ước tính theo Gateway, gw_ms là lúc nhận. cycle_id là số chu kỳ gần nhất theo interval_ms. phase_ms là chênh lệch giữa sample_gw_ms và cycle_id × interval_ms. Không ghép qua lần Gateway khởi động lại.
- sync_status là ESTIMATED khi |phase_ms| ≤ 50, LATE khi ngoài khoảng này, UNSYNCED nếu chưa có ước tính hợp lệ (ba trường chu kỳ, thời điểm quy đổi và pha là null). quality là BAD khi cảm biến lỗi, GOOD khi đo hợp lệ và ESTIMATED, còn lại UNCERTAIN. Độ lệch pha tính toán không chứng minh độ chính xác đồng hồ vật lý.
- web/web1.html gom điểm đo đồng bộ theo mốc chu kỳ, chờ tối đa khoảng 800 ms khi thiếu node. CSV giữ mẫu gốc. Chọn ngưỡng chung trên web. Mẫu online mới nhất hợp lệ dưới ngưỡng thấp hoặc trên ngưỡng cao tạo WEB_TEMP_LOW hoặc WEB_TEMP_HIGH khi đổi trạng thái. WEB_TEMP_NORMAL ghi nhận trở lại trong khoảng. Xuất JSON hoặc CSV sự kiện để giữ cảnh báo.
