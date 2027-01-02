# TreeWSN v2.4 · Hướng dẫn thực nghiệm EE4552

Các mốc thời lượng và số lần lặp dưới đây là đề xuất. Đề khuyến nghị ít nhất 100 bản tin nguồn mỗi cấu hình đo độ tin cậy. Chốt chỉ tiêu với giảng viên trước khi đánh giá. Ghi cả kết quả không đạt.

## Chuẩn bị

1. Nạp đồng bộ bốn board theo README. Đối chiếu cổng trong Device Manager với capture_serial.py (Gateway COM10, Node 3 COM8, Node 2 COM11, Node 1 COM12). Mở Gateway trước, sau đó Node 3, rồi các node lá cần đo. Đây là thứ tự gợi ý để dễ kiểm tra. Không xóa mạng. Giữ kênh 20 và chu kỳ 2000 ms cho T1–T6, T8.
2. Sao chép PHIEU_DO.csv cho mỗi buổi. Ghi tên bài, ngày giờ và múi giờ, phiên bản, nguồn cấp, kênh, công suất RF nếu biết, anten, phòng, khoảng cách từng chặng, vật cản, chỉ tiêu, thiết bị tham chiếu. Chụp ảnh vị trí và vẽ tuyến. Đồng bộ đồng hồ PC và thiết bị quay hoặc quay cả đồng hồ PC trong khung hình.
3. Chọn đúng một chương trình cho COM10. Đo tuyến bằng Ghi_log.bat, chờ PORT OPEN ở các cổng đang dùng, Enter để đóng và tạo ZIP trong logs. Cổng node cố ý tắt có thể báo không mở được. Dùng web/web1.html cho giao diện, xuất cả CSV và JSON trước khi ngắt COM hoặc tải lại trang. CSV chính chỉ gồm DATA. JSON giữ cả statistics và sự kiện. Đo lại riêng nếu cần video web và bốn log.
4. Mỗi lượt ghi cả giai đoạn ổn định 60 s, đánh dấu đầu/cuối cửa sổ đo trên phiếu, ghi dư 15 s cuối để nhận thống kê và RTT. Kiểm tra số gói thực tế trước khi tháo mô hình. Không trộn phiên bản, session, mô phỏng và dữ liệu thật.

## Trình tự đề xuất

### T2, T3, T4 · Dùng chung ba lượt độc lập

Giữ nguyên vị trí và nguồn. Mỗi lượt chạy Ghi_log.bat riêng, đo ổn định 5 phút sau phần khởi động. Ba node phát theo lịch so le trong cùng khoảng thử tải.

| Lượt | Node hoạt động ngoài Gateway | Dùng cho |
|---|---|---|
| A | 3 | T2 và tải 1 nguồn |
| B | 3 + 1 | T3 và tải 2 nguồn |
| C | 3 + 1 + 2 | T3 và tải 3 nguồn |

T2 lấy DATA của Node 3. T3 ghép TX tại Node 1/2, FORWARD tại Node 3 và sample tại Gateway theo id + session + seq, kiểm tra relay=3 và hops=2. Quay video minh chứng tuyến. T4 so sánh cùng Node 3 giữa A/B/C và cùng Node 1 giữa B/C. Nêu giới hạn do vai trò và đường truyền khác nhau. Nếu cần tách ảnh hưởng của hop, thêm lượt cùng vị trí và tải, đổi vai trò thiết bị có kiểm soát.

### T5 · Khoảng cách và vật cản

Giữ Node 3 và Gateway cố định. Chỉ di chuyển Node 1. Dùng cấu hình B. Đề xuất 1 m, 5 m, 10 m thông thoáng và 5 m qua một tường. Đo khoảng cách thực tế, vật liệu tường, hướng anten, chiều cao. Mỗi vị trí 5 phút. So PDR, RTT, rssi_source_router, first_hop_lqi với rssi_last_hop, lqi_last_hop. RSSI lấy từ bảng láng giềng là giá trị tham khảo. Nếu mất hẳn tuyến, lưu log nguồn và ghi mất liên lạc, không điền RTT bằng 0.

### T6 · Lỗi và khôi phục

Chạy đủ ba node, ghi ổn định 2 phút. Ngắt nguồn Node 2 khoảng 30 s rồi cấp lại, chờ đủ 3 online liên tục 60 s. Làm tương tự Node 3. Lặp 3 lần mỗi loại nếu có thể. Giữ Gateway và các node khác có nguồn liên tục. Quay video thao tác và đồng hồ PC. Dùng web lấy JSON + CSV + video cảnh báo. Chạy thêm Ghi_log.bat kiểm tra lỗi đo chồng khi phục hồi, nhất là Node 1. Khi USB là nguồn duy nhất, dùng mốc mất/mở cổng làm tham khảo vì hệ điều hành có độ trễ.

- Ghi tắt, bật, NODE_OFFLINE, DATA đầu tiên, NODE_ONLINE hoặc RECOVERY_COMPLETE của từng node bị ảnh hưởng trên cùng trục giờ PC. JSON web dùng receivedAt, đối chiếu video. Không trừ trực tiếp giờ PC với gw_ms.
- Phát hiện = offline − tắt. Phục hồi dịch vụ = online − bật. Báo riêng thời gian tới DATA đầu tiên và khoảng trống giữa hai mẫu. recovery_ms ở Gateway tính từ offline, gồm cả thời gian còn mất nguồn.
- Kiểm tra sau phục hồi có hai sample_ms liên tiếp cách nhau vài chục ms trong cùng id/session hay không. Giữ cả log bất thường. Khi mất Node 3, không được có DATA trực tiếp từ Node 1/2.

### T1 · Cảm biến

Đặt ba cảm biến cạnh nhiệt kế tham chiếu cùng độ cao, tránh nguồn nhiệt cục bộ. Ghi model, độ chính xác và độ phân giải tham chiếu. Chờ ổn định, ghi ít nhất 10 cặp thời điểm cách nhau 30 s tại mỗi điều kiện, thử thêm điều kiện nhiệt độ khác nếu có. Giữ CSV web và bảng nhiệt kế theo giờ PC. Ghép mẫu gần nhất, ghi chênh thời gian. Tính sai lệch trung bình, MAE, max |sai số| và độ lệch chuẩn ở điều kiện ổn định từng node. Không lấy trung bình ba node làm chuẩn.

### T7 · Năng lượng

Giữ vị trí, LED, tải, nguồn giống nhau. Đo phía pin trước bộ chuyển đổi nếu ước lượng tuổi thọ pin, tránh đường cấp USB song song. Ghi điện áp, dung lượng khả dụng, thiết bị đo, băng thông, tần số lấy mẫu, độ lệch zero và kiểm tra bằng tải biết trước. Ghi riêng node lá và relay, tốt nhất cả ba. Giữ Gateway chạy liên tục.

Đo lượt mặc định 2 s. Để chuyển sang 10 s, dùng terminal COM10 115200 kết thúc LF, gửi từng dòng. Ví dụ khi revision hiện tại là 0.

```text
SET 1 TREE 10000 1 1
SET 2 TREE 10000 1 1
SET 3 TREE 10000 1 1
```

Chờ APPLIED từng node, kiểm tra interval_ms=10000 trong sample suốt lượt đo. Sau đo gửi lại ba dòng thay 10000 bằng 2000 và revision cuối bằng 2. Nếu đã cấu hình, chọn revision lớn hơn giá trị hiện tại. Gateway reset sẽ mất cấu hình RAM. Khi đổi chương trình mở cổng cần kiểm tra lại chu kỳ.

Đo ít nhất 10 phút mỗi chu kỳ sau ổn định. Nếu cần 100 gói ở 10 s thì đo 20 phút. Lưu chuỗi thời gian dòng điện. Phân loại trạng thái thực tế và tỷ lệ thời gian từng trạng thái nếu thiết bị phân giải được. Router luôn thức, không gán sleep giả. Không suy TX/RX riêng từ một số đo dòng trung bình. Nếu chỉ ước lượng phải dẫn nguồn, ghi giả thiết và sai số.

I_tb = tổng(I × Δt) / tổng Δt. Duty từng trạng thái = thời gian trạng thái / thời gian quan sát. Tuổi thọ (giờ) ≈ dung lượng khả dụng (mAh) / I_tb phía pin (mA). So sánh phần trăm thay đổi và đánh đổi với thời gian cập nhật, phát hiện mất node.

### T8 · Video nghiệm thu

Mở web/web1.html trong Chrome/Edge. Chọn ngưỡng thấp và cao theo chỉ tiêu. Quay 3 node online, nhiệt độ, sơ đồ 2 hop, đồ thị, lịch sử và xuất CSV + JSON. Để kiểm tra nhanh, đặt ngưỡng cao thấp hơn nhiệt độ hiện tại và ngưỡng thấp nhỏ hơn nữa. Chờ mẫu mới, xem WEB_TEMP_HIGH. Để kiểm tra trở lại bình thường, giữ nguyên ngưỡng và cho nhiệt độ thay đổi qua ngưỡng. Kiểm tra WEB_TEMP_NORMAL. Lặp với ngưỡng thấp. Ghi rõ khi thay đổi ngưỡng để demo. Xuất CSV sự kiện và khôi phục ngưỡng đã duyệt.

## Tính chỉ số và đóng gói

- Theo từng id/session, chọn hai bản statistics ổn định. Với queued đầu a, cuối b, đếm số seq DATA duy nhất nhận được trong (a,b]. PDR = 100 × số nhận / (b−a). Tỷ lệ ACK = 100 × Δack_ok / Δqueued. Độ đầy đủ = 100 × số nhận / Δsample_total. Mẫu số bằng 0 ghi không xác định. Chia đoạn khi reset. Đối chiếu TX nguồn nếu thiếu statistics. Xem GATEWAY_SERIAL_PROTOCOL.md.
- RTT tính từ ACK nguồn hoặc rtt_ms hợp lệ theo id/session/rtt_seq duy nhất, báo số mẫu, trung bình, trung vị và P95. Ghi riêng timeout. Không dùng RTT/2 làm trễ một chiều. Không coi phase_ms là sai số vật lý đã xác minh.
- Nộp log gốc, CSV, bảng tính, biểu đồ, ảnh/video, kết quả so với mục tiêu, nguyên nhân khi chưa đạt. Kèm BOM, sơ đồ khối, topology, định dạng bản tin, lưu đồ, hướng dẫn, khảo sát ít nhất hai phương án RF, kế hoạch, biên bản họp và phân công.
