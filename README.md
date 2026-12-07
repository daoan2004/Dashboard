# Dasella — POC Dashboard vận hành MKT

Bản chạy thử dựa trên đặc tả `Khung-Dashboard-Van-hanh-MKT (2).md` và dữ liệu giả lập của `Dasella-Dashboard-MKT-demo (2).html`. Hai file gốc được giữ nguyên. Facebook có workspace dữ liệu thật trên backend, cần cấu hình app/token Meta. Không có chatbot hoặc kết nối AI.

## Chạy

Cần Node.js 22 trở lên, không cần cài thư viện:

```powershell
npm start
```

Mở http://127.0.0.1:3080 hoặc nhấp đúp `start-poc.cmd` để chạy máy chủ. Backend yêu cầu đăng nhập; lần đầu tạo Admin tại `/login.html` bằng khóa thiết lập trong `.env`. Dừng bằng Ctrl+C. Xem [AUTH.md](./AUTH.md) để quản lý tài khoản và quyền.

## Chuẩn bị kết nối API thật

Đã có backend Facebook/Meta Ads và TikTok Ads với OAuth, token mã hóa, API đọc tài khoản/campaign/nhóm/ad/báo cáo ngày và trang quản trị tại `/connections.html`. Mở **Kết nối API** trên giao diện để xem cách thiết lập. Hướng dẫn và danh sách endpoint trong [API-CONNECTIONS.md](./API-CONNECTIONS.md).

Backend kết nối cần khóa và ứng dụng thật trong `.env`; chưa được xác minh với tài khoản thực nếu chưa cấu hình. GitHub Pages vẫn chạy POC dữ liệu mẫu. Không tự trộn dữ liệu quảng cáo thật với CRM/doanh thu mẫu.

**Facebook thật:** mở `/#facebook` → Dữ liệu thật. Có đồng bộ Ads/Fanpage, Page/post insights, phân bổ tài sản, lịch nội dung, import CRM, breakdown và CSV theo quyền. Đọc [FACEBOOK.md](./FACEBOOK.md); hướng dẫn tạo Meta App tại `/facebook-setup.html`. Tổng quan/TikTok/tài chính tổng hợp vẫn dùng mẫu.

## Đưa lên GitHub Pages cho khách xem

Đã có workflow `.github/workflows/pages.yml`. Bản Pages chạy hoàn toàn tĩnh, dùng cùng dữ liệu giả lập và công thức với bản Node; không cần duy trì máy chủ.

1. Push mã nguồn lên nhánh `main` của repo `daoan2004/Dashboard`.
2. Trong repo, mở **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Mở tab **Actions**, chờ workflow **Deploy POC to GitHub Pages** hoàn tất. Nếu cần, bấm **Run workflow**.
4. Khi deploy thành công, link dự kiến là https://daoan2004.github.io/Dashboard/ . Dùng URL mà job deploy trả về nếu cấu hình domain khác.

Build thủ công: `npm run build`. Thư mục `dist/` chứa toàn bộ website và bản demo gốc tại `demo.html`. Để kiểm tra: `python -m http.server 3081 --bind 127.0.0.1`, rồi mở http://127.0.0.1:3081/dist/ . Không mở `dist/index.html` bằng `file://` vì trình duyệt cần tải JavaScript module qua HTTP.

Bản Pages chỉ chứa dữ liệu giả lập; lựa chọn vai trò mô phỏng giao diện, không phải cơ chế bảo vệ dữ liệu. Chỉnh sửa ở bản demo gốc không phải dữ liệu dùng chung giữa các khách xem. Build không đưa `.env` hoặc khóa truy cập lên website.

## Phạm vi đã thực hiện

- Tổng quan: thực chi, khách chốt, CAC, ROAS tạm tính, so kỳ trước và xu hướng theo ngày.
- Sản phẩm: xếp hạng theo ROAS tạm tính, bộ lọc sản phẩm trên toàn báo cáo.
- Social vs Ads: cùng bộ chỉ số; kết quả được tách theo loại, không gộp CPR khác loại.
- Phễu: kiểu, trạng thái, kết quả, CPR/mục tiêu, khách chốt và ROAS.
- Cảnh báo: CPR vượt mục tiêu ở phễu Proven, vượt thời gian/ngân sách test, đủ ngưỡng đề xuất Proven, tài khoản còn dưới ba ngày chạy. Mỗi tín hiệu có bằng chứng và người phụ trách.
- Tài chính: số dư/hạn mức, tốc độ tiêu, ngày còn chạy, doanh thu và ROAS tạm tính/đã đối soát, lãi sau MKT tạm tính.
- Bộ lọc ngày, sản phẩm, luồng; backend lấy vai trò từ tài khoản đăng nhập. Chế độ chọn vai trò trải nghiệm chỉ còn trên bản Pages tĩnh. Xuất báo cáo theo quyền.
- Link **Mở dashboard gốc** dẫn đến bản demo đủ 8 nhóm, 27 màn hình, 74 tab để tham khảo toàn bộ bố cục đặc tả. Các bộ lọc của bản gốc độc lập với giao diện mới.

### Facebook và TikTok

Hai mục riêng trên sidebar, cùng dùng bộ lọc sản phẩm/luồng/ngày/vai trò:

- KPI quảng cáo trả phí và bảng Campaign → Adset (Meta) / Adgroup (TikTok) → Ads.
- Bấm tên campaign để xem nhóm, bấm nhóm để xem quảng cáo; bỏ chip để mở lại phạm vi cấp cha.
- Tài khoản quảng cáo, kênh/follower và hiệu suất bài đăng.
- Tìm kiếm, sắp xếp, hàng tổng ghim và CSV cho từng bảng. Tỷ lệ tính lại từ tổng; kết quả khác loại không gộp CPR.
- BOD chỉ xem tổng hợp sản phẩm và kênh; Media Buyer/Social chỉ xem luồng và nhân sự được gán trong POC.

Chế độ **Dữ liệu mẫu** và GitHub Pages dùng dữ liệu giả lập; Meta trong mẫu chưa tách Facebook/Instagram, post metrics là lũy kế mô phỏng. Facebook trên Node mặc định mở **Dữ liệu thật**, có kho đồng bộ, bộ lọc publisher, Page/post metrics và import kết quả CRM theo phạm vi. Xem [FACEBOOK.md](./FACEBOOK.md).

## Giới hạn POC

- Giao diện mới tập trung vào các phần kể trên, chưa triển khai đầy đủ mọi chức năng trong đặc tả.
- Dữ liệu mẫu 01/08–01/12/2026; đối soát đến 31/10/2026; GMT+7, VND. Không đồng bộ API thật, không phải số liệu hiện tại.
- Backend đã có đăng nhập và phân quyền API theo vai trò/phạm vi. Pages vẫn là demo công khai. Bản HTML gốc chỉ Admin được mở trên backend, nhưng vẫn công khai trong bản Pages chứa dữ liệu mẫu.
- Số liệu tổng và danh sách khách trong demo gốc chưa có chung nguồn CRM/chống trùng thật. Số đếm có phần lẻ được làm tròn khi hiển thị.
- Kỳ so sánh là kỳ liền kề cùng số ngày; thiếu trọn kỳ thì không so sánh.
- Đánh giá phễu dùng N ngày đến cuối kỳ. CPR vượt ngưỡng là tín hiệu kiểm tra, chưa kết luận suy giảm liên tục N ngày. Chi test chỉ gồm thực chi quảng cáo, chưa cộng chi phí build.
- Số dư thuộc toàn tài khoản gắn với sản phẩm được chọn, chưa phân bổ riêng giữa các sản phẩm dùng chung.
- Facebook có kho đồng bộ, lịch nội dung và import số nội bộ/đối soát tổng hợp. Chưa tự nối một hệ thống CRM/đối tác chưa xác định, chưa có workflow nghiệp vụ đầy đủ cho các module khác hoặc triển khai backend lên internet. Khuyến nghị chưa được thực thi. Mặc định máy chủ chỉ lắng nghe trên `127.0.0.1`.

## Kiểm tra

```powershell
npm test
python test/browser_smoke.py
```

Kiểm tra trình duyệt cần Python Playwright và Microsoft Edge. Bao gồm báo cáo, bằng chứng, tài chính, bộ lọc, vai trò, bố cục desktop/mobile và tải báo cáo. Ảnh xem trước được lưu vào thư mục `screenshots/`, đã loại khỏi Git bằng `.gitignore`.

## Mã nguồn

- `analytics.mjs`: dữ liệu demo, tính toán báo cáo và luật cảnh báo.
- `server.mjs`: HTTP server và API báo cáo.
- `public/`: giao diện responsive.
- `test/`: kiểm tra tự động.
