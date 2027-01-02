# Đối chiếu gateway.log thực tế với giao thức 2.2

Nguồn được đọc từ `C:\Users\5510\Desktop\gateway.log`, 468 005 byte.
Không sửa hoặc đưa bản sao toàn bộ log này vào firmware/web.
Thời gian recorder từ 28/12/2026 20:23:08.686 đến 20:29:27.611, UTC+07:00.

## Kết quả kiểm tra

| Loại | Số lượng |
|---|---:|
| sample | 441 |
| network | 75 |
| node_status | 225 |
| statistics | 89 |
| event | 19 |
| config | 0 |
| Tổng JSON hợp lệ | 849 |
| PORT | 2 |
| PARTIAL | 1 |
| JSON sai cú pháp trong các dòng RX | 0 |
| RTT mới duy nhất | 438 |

Log không có config. Khả năng đọc config được kiểm tra bằng fixture sẵn có và ví dụ REJECTED.
PARTIAL cuối file là ký tự `{`, không phải một JSON hoàn chỉnh. Nó được giữ như bằng chứng
thu bị dừng giữa dòng, không coi là sample, không ghép với file khác.

## Điều đã đối chiếu

- Các mẫu có đủ cờ is_latest, online và rtt_new theo giao thức 2.2.
- Không có mẫu is_latest=false trong log này. Tình huống đó được kiểm tra riêng bằng dữ liệu tổng hợp.
- Có 6 sample online=false trong quá trình phục hồi. Không cập nhật nhiệt độ trực tiếp từ chúng.
- Không có sensor_error khác 0 trong log thực tế. Fixture có lỗi CRC và bộ kiểm tra có trường hợp này.
- Kiểm tra toàn bộ network cho thấy online + offline + never_seen bằng total_nodes.
- Các network quan sát có firmware 2.2, mode TREE_STRICT, channel 20, PAN 15428.
- Toàn bộ STATS thỏa queued = ack_ok + ack_timeout + ack_abort.
- Toàn bộ STATS thỏa tx_total = queued + send_error.
- Toàn bộ STATS thỏa sample_total = tx_total + skipped_samples.
- Toàn bộ sample có pdr_window_pct khớp unique/(max_seq-first_seq+1), cho phép làm tròn 0,01%.
- Các lỗi kiểm tra quan hệ bộ đếm và PDR nêu trên đều bằng 0.
- Log có 7 NODE_ONLINE, 6 NODE_OFFLINE và 6 RECOVERY_COMPLETE.

## Phiên nguồn

| Node | session |
|---|---|
| 1 | 4236271923 |
| 2 | 1881001667 |
| 3 | 2883576223 |
| 3 | 3948825269 |
| 3 | 3841881149 |

Session được giữ dưới dạng số nguyên dương đầy đủ. Đổi session tạo lịch sử/bộ đếm độc lập.
Ba session Node 3 là bằng chứng ba phiên nguồn khác nhau; không diễn giải tất cả dữ liệu
của Node 3 thành một bộ seq liên tục.

Node 1 và Node 2 có source_addr khác nhau, nhưng addr/last_hop_addr có thể cùng là
địa chỉ Node 3. Vì vậy web dùng ID logic làm định danh, relay=3 làm đường chuyển tiếp.
Không gộp thiết bị dựa vào addr.

## Kết luận sử dụng

Log phù hợp hợp đồng JSON trong GATEWAY_SERIAL_PROTOCOL.md tại thời điểm đối chiếu.
Đây là kiểm tra định dạng và tính nhất quán, không tự xác nhận độ chính xác nhiệt độ,
số hop vô tuyến vật lý, mức tiêu thụ điện hoặc kết quả nghiệm thu T1–T8.
