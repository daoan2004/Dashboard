# Dasella — POC Dashboard vận hành MKT

Bản chạy thử dựa trên đặc tả `Khung-Dashboard-Van-hanh-MKT (2).md` và dữ liệu giả lập của `Dasella-Dashboard-MKT-demo (2).html`. Hai file gốc được giữ nguyên. Không có chatbot, kết nối AI hoặc yêu cầu API key.

## Chạy

Cần Node.js 22 trở lên, không cần cài thư viện:

```powershell
npm start
```

Mở http://127.0.0.1:3080 hoặc nhấp đúp `start-poc.cmd` để chạy máy chủ. Dừng bằng Ctrl+C. `.env` là tùy chọn, chỉ cần `PORT` nếu muốn đổi cổng.

## Phạm vi đã thực hiện

- Tổng quan: thực chi, khách chốt, CAC, ROAS tạm tính, so kỳ trước và xu hướng theo ngày.
- Sản phẩm: xếp hạng theo ROAS tạm tính, bộ lọc sản phẩm trên toàn báo cáo.
- Social vs Ads: cùng bộ chỉ số; kết quả được tách theo loại, không gộp CPR khác loại.
- Phễu: kiểu, trạng thái, kết quả, CPR/mục tiêu, khách chốt và ROAS.
- Cảnh báo: CPR vượt mục tiêu ở phễu Proven, vượt thời gian/ngân sách test, đủ ngưỡng đề xuất Proven, tài khoản còn dưới ba ngày chạy. Mỗi tín hiệu có bằng chứng và người phụ trách.
- Tài chính: số dư/hạn mức, tốc độ tiêu, ngày còn chạy, doanh thu và ROAS tạm tính/đã đối soát, lãi sau MKT tạm tính.
- Bộ lọc ngày, sản phẩm, luồng và vai trò trải nghiệm; xuất báo cáo văn bản.
- Link **Mở dashboard gốc** dẫn đến bản demo đủ 8 nhóm, 27 màn hình, 74 tab để tham khảo toàn bộ bố cục đặc tả. Các bộ lọc của bản gốc độc lập với giao diện mới.

## Giới hạn POC

- Giao diện mới tập trung vào các phần kể trên, chưa triển khai đầy đủ mọi chức năng trong đặc tả.
- Dữ liệu mẫu 01/08–01/12/2026; đối soát đến 31/10/2026; GMT+7, VND. Không đồng bộ API thật, không phải số liệu hiện tại.
- Vai trò là lựa chọn trải nghiệm, chưa phải đăng nhập/phân quyền bảo mật. BOD nhận báo cáo tổng hợp, Media Buyer/Social giới hạn luồng và người phụ trách trong giao diện mới. Bản demo gốc vẫn có dữ liệu giả lập đầy đủ.
- Số liệu tổng và danh sách khách trong demo gốc chưa có chung nguồn CRM/chống trùng thật. Số đếm có phần lẻ được làm tròn khi hiển thị.
- Kỳ so sánh là kỳ liền kề cùng số ngày; thiếu trọn kỳ thì không so sánh.
- Đánh giá phễu dùng N ngày đến cuối kỳ. CPR vượt ngưỡng là tín hiệu kiểm tra, chưa kết luận suy giảm liên tục N ngày. Chi test chỉ gồm thực chi quảng cáo, chưa cộng chi phí build.
- Số dư thuộc toàn tài khoản gắn với sản phẩm được chọn, chưa phân bổ riêng giữa các sản phẩm dùng chung.
- Chưa có import/đối soát báo cáo thật, quy trình duyệt, lịch sử chỉnh sửa, lưu trạng thái hoặc triển khai internet. Khuyến nghị chưa được thực thi. Máy chủ chỉ lắng nghe trên `127.0.0.1`.

## Kiểm tra

```powershell
npm test
python test/browser_smoke.py
```

Kiểm tra trình duyệt cần Python Playwright và Microsoft Edge. Bao gồm báo cáo, bằng chứng, tài chính, bộ lọc, vai trò, bố cục desktop/mobile và tải báo cáo. Ảnh xem trước: `poc-desktop.png`, `poc-finance.png`, `poc-mobile.png`.

## Mã nguồn

- `analytics.mjs`: dữ liệu demo, tính toán báo cáo và luật cảnh báo.
- `server.mjs`: HTTP server và API báo cáo.
- `public/`: giao diện responsive.
- `test/`: kiểm tra tự động.
