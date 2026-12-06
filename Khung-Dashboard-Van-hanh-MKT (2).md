# Khung Dashboard Vận hành MKT (bản tổng hợp, 01/12/2026)

## 0. Nguyên tắc chung

**Bố cục**
- Sidebar: tầng 1 + tầng 2. Tab ngang trong màn: tầng 3.
- Header cố định: Khoảng thời gian (GMT+7) · Sản phẩm · Luồng [Tất cả / Social / Ads] · Tiền hiển thị (VND/USD theo tỷ giá ngày) · Chuông thông báo.
- Người dùng chỉ thấy các mục mình có quyền; mục không có quyền bị ẩn hẳn.

**Tách luồng**
- Social và Ads không dùng chung tài sản: mỗi Page, LP, TKQC, nhóm/bot Telegram gắn sẵn nhãn `Social` hoặc `Ads` + sản phẩm. Data tự chia luồng theo tài sản.
- Cả hai luồng đều đo bằng chuyển đổi, dùng chung bộ chỉ số. Follower/view chỉ là chỉ số phụ.

**Quy tắc bảng dữ liệu (áp dụng mọi bảng)**
- Hàng tổng ghim ngay dưới tiêu đề, luôn hiện khi cuộn, tính trên toàn bộ kết quả đang lọc (không chỉ trang hiện tại), có trong file xuất.
- Cách tính hàng tổng:

| Loại cột | Hàng tổng |
|---|---|
| Số cộng được (chi, khách, doanh thu, tiền nạp) | Cộng dồn |
| Tỷ lệ / đơn giá (CPL, CPR, CR, CTR, CPM, ROAS) | Tính lại từ tổng, không lấy trung bình các dòng |
| Số dư tại thời điểm | Cộng số dư cuối kỳ |
| Số ngày còn chạy | Tổng số dư / Tổng tốc độ tiêu |
| Tiền khác loại | Quy về tiền hiển thị trên header |
| Cột chữ | Đếm số dòng ("52 TKQC") |
| Số kết quả & CPR khi có nhiều loại kết quả đầu ra | Hiện theo từng loại ("320 lead · 140 vào nhóm"), để trống CPR tổng. Chỉ cộng khi lọc về một loại |

- Sort: mọi cột số đo lường bấm tiêu đề để sort tăng/giảm; hàng tổng không tham gia sort; ô trống luôn xếp cuối; bảng cha–con sort trong cấp đang xem.

**Thời gian (áp dụng mọi bảng và biểu đồ)**
- Bộ chọn thời gian:
  - Mốc nhanh: Hôm nay, Hôm qua, 7 ngày, 14 ngày, 30 ngày, Tuần này, Tháng này, Tháng trước, Quý này, Từ đầu năm
  - **Tùy chọn:** chọn ngày bắt đầu – ngày kết thúc bất kỳ trên lịch
- Bộ chọn trên header áp dụng cho cả màn. Từng bảng có thể đổi riêng; khi đổi, trên bảng hiện nhãn "Đang dùng thời gian riêng" và nút quay về thời gian chung.
- **So sánh:** tắt / kỳ trước liền kề / cùng kỳ tháng trước / cùng kỳ năm trước / chọn tay một khoảng. Mỗi cột số hiện thêm giá trị kỳ so sánh và % chênh lệch.
- **Xem theo chu kỳ:** Tổng cả kỳ / Ngày / Tuần / Tháng / Quý.
  - Chọn chu kỳ thì bảng tách thành nhiều cột thời gian, mỗi chu kỳ một cột.
  - Có thêm cột tổng ở cuối và hàng tổng ở trên.
  - Biểu đồ đổi bước thời gian theo chu kỳ đã chọn.
- **Số được lấy theo ngày nào:**

| Loại số | Lấy theo ngày |
|---|---|
| Chi tiêu, kết quả, khách | Ngày phát sinh |
| Số dư, số ngày còn chạy | Thời điểm cuối kỳ đã chọn |
| Doanh thu đã đối soát | Mặc định theo tháng khách vào (cohort); có nút xem theo ngày đối soát (dùng cho kế toán) |
| Trạng thái phễu | Trạng thái tại cuối kỳ; số ngày test tính đến cuối kỳ |

- Múi giờ chuẩn GMT+7. TKQC chạy múi giờ khác thì quy đổi số liệu về GMT+7, kèm ghi chú.
- Mỗi bảng ghi "Cập nhật lúc …" để biết số đang mới đến đâu.

**Doanh thu (bán sản phẩm của đối tác, đối soát sau)**
- Ba lớp số: **Vận hành** (hằng ngày: chi, kết quả, CPR) · **Tạm tính** (khách chốt × giá trị/hoa hồng ước tính) · **Đã đối soát** (theo báo cáo đối tác).
- Mọi ô doanh thu/ROAS ghi nhãn "Tạm tính" hoặc "Đã đối soát" + ngày đối soát gần nhất.
- Doanh thu gán về tháng khách vào (cohort), không gán theo tháng đối soát. Tháng chỉ "đã chốt số" khi đối tác gửi đủ báo cáo.

---

## 1. Tổng quan

| Tầng 2 | Tầng 3 | Nội dung |
|---|---|---|
| **1.1 Dashboard điều hành** | Chỉ số tổng | Thực chi, Kết quả đầu ra, Khách đủ điều kiện, Khách chốt, Doanh thu (tạm tính / đã đối soát), CPR, CAC, ROAS; so kỳ trước và so kế hoạch |
| | Social vs Ads | Hai luồng cạnh nhau trên cùng bộ chỉ số |
| | Theo kiểu phễu | Inbox / Form / Telegram: chi, kết quả, CR, CPR, CAC |
| | Xu hướng | Biểu đồ theo ngày: chi tiêu vs kết quả vs khách chốt |
| | Top / Bottom | 5 Creative, LP, Campaign, Bài đăng tốt nhất / kém nhất |
| **1.2 Trung tâm sự cố** | Tài khoản & tiền | TKQC die/hạn chế, còn dưới X ngày chạy, thẻ thanh toán lỗi, công nợ đối tác quá hạn |
| | Tracking | Pixel không bắn sự kiện 24h, bot Tele mất quyền admin, link mời hết hạn, token API lỗi |
| | Hiệu suất | CPR vượt mục tiêu, CR một bước rớt quá X%, chi quá Y chưa có kết quả, phễu proven đang suy giảm, phễu test quá hạn |
| | Tài nguyên | LP lỗi 404/500, SSL/domain sắp hết hạn, page bị hạn chế |

Mỗi sự cố có: mức độ, người phụ trách, trạng thái (Mới / Đang xử lý / Xong).

## 1A. Sản phẩm (xem sản phẩm trước, rồi mới xem kênh)

| Tầng 2 | Tầng 3 | Nội dung |
|---|---|---|
| **1A.1 Danh mục sản phẩm** | Hiệu quả sản phẩm | Mỗi sản phẩm 1 thẻ: ROAS tạm tính, chi, khách chốt, CAC, số phễu, số kênh. Bảng: đối tác, giai đoạn (Đang scale / Đang test / Đang build / Dừng), giá trị/khách chốt, số phễu theo trạng thái, số kênh đang chạy, ngân sách kỳ, thực chi, % dùng ngân sách, tỷ trọng chi, kết quả, khách chốt, % đạt CPR, CAC, DT tạm tính, tỷ trọng DT, ROAS, lãi sau MKT (tạm tính / đã đối soát). Bấm 1 sản phẩm → sang tab Sản phẩm × Kênh, lọc sẵn sản phẩm đó |
| | Sơ đồ luồng đi | Sơ đồ cây của sản phẩm: click tổng → tách theo phễu → luồng của phễu đang mở đến khách chốt (xem mục "Sơ đồ luồng đi theo sản phẩm") |
| | Sản phẩm × Kênh | Biểu đồ cơ cấu: mỗi sản phẩm chia chi và khách chốt theo kênh/page. Bảng sản phẩm × luồng × kênh (số phễu đang chạy, chi, KQ, CPR, CAC, DT, ROAS). Bảng sản phẩm × kiểu phễu |
| | Xu hướng | Chi và ROAS tạm tính của từng sản phẩm theo ngày/tuần/tháng/quý |

- **Giai đoạn sản phẩm** lấy từ phễu của sản phẩm tại cuối kỳ. Có phễu proven thì là Đang scale, có phễu testing thì là Đang test, chỉ có phễu đang build thì là Đang build, còn lại là Dừng.
- **Lãi sau MKT** = doanh thu − thực chi, chưa trừ chi phí khác. Bản tạm tính dùng làm số vận hành. Bản đã đối soát chỉ tính phần thời gian đối tác đã gửi báo cáo.
- Bộ lọc "Sản phẩm" trên thanh trên cùng áp dụng cho mọi màn hình. Chọn sản phẩm ở đây thì các cụm Social, Ads, Chuyển đổi, Tài chính đều lọc theo sản phẩm đó.

## 2. Social

| Tầng 2 | Tầng 3 | Nội dung |
|---|---|---|
| **2.1 Kênh** | Sức khỏe kênh | Follower, reach, view, tỷ lệ tương tác, tăng trưởng ngày/tuần/tháng |
| | Hiệu quả chuyển đổi theo kênh | Kết quả đầu ra, khách chốt, CPR, CAC theo từng page/kênh |
| **2.2 Content** | Lịch đăng bài | Ý tưởng → Sản xuất → Chờ duyệt → Đã đăng (đồng bộ nếu đã dùng Lark/Notion) |
| | Hiệu suất bài | Reach, view, tương tác, click link, inbox bắt đầu, kết quả, khách chốt; tách tự nhiên / boost |
| **2.3 Boost Social** | Campaign / Adset / Ads | Dùng chung màn 3.1, lọc sẵn TKQC luồng Social |

## 3. Ads

| Tầng 2 | Tầng 3 | Nội dung |
|---|---|---|
| **3.1 Ads Manager** (chỉ đọc) | Campaign | Trạng thái, TKQC, phễu đích (kiểu A–D + LP/nhóm), ngân sách, chi, kết quả, CPR, CAC, ROAS |
| | Adset | Tệp đối tượng, vị trí, giá thầu, lịch chạy + bộ chỉ số trên |
| | Ads | Creative ID, link đích, CPM, CTR, CPC, kết quả nền tảng báo, kết quả & khách chốt theo số nội bộ |
| **3.2 Breakdown** | Theo nhân sự / sản phẩm / nền tảng / creative / kiểu phễu | Chi, kết quả, CR, CPR, CAC, ROAS |

Màn 3.1 có nút mở trình quản lý gốc và cảnh báo campaign sai quy ước đặt tên.

## 4. Chuyển đổi

**Các kiểu phễu**

| Kiểu | Các bước | Nguồn dữ liệu |
|---|---|---|
| A. Inbox nền tảng | Ad/Post → bắt đầu chat → để lại SĐT → chốt | API nền tảng + công cụ inbox + Sale/CSKH |
| B. LP → Form | Ad/Post → LP → submit form → chốt | Pixel/CAPI + form + Sale/CSKH |
| C. LP → Telegram | Ad/Post → LP → bấm nút Tele → vào nhóm / chat CSKH → chốt | Pixel + bot Telegram (link mời riêng theo nguồn) + CSKH |
| D. Thẳng Telegram | Ad/Post → Telegram → chốt | Bot Telegram |

Mọi phễu kết thúc ở thực thể chung **Khách liên hệ** (gộp theo SĐT hoặc ID chat), trạng thái: Mới → Đủ điều kiện → Chốt → Có doanh thu / Loại.

| Tầng 2 | Tầng 3 | Nội dung |
|---|---|---|
| **4.1 Phễu** | Báo cáo phễu | Số phễu theo trạng thái (Đang build / Testing / Proven / Dừng), tỷ lệ proven = Proven / (Proven + Dừng), tổng chi test, chi phí test TB/phễu, chi phí để có 1 phễu proven (tổng chi test kể cả phễu dừng / số proven), số ngày test TB, số ngày TB đến proven, số phễu sắp proven / đang suy giảm / test quá hạn, hiệu quả nhóm proven, xu hướng theo tháng. Bảng theo phễu: tên, kiểu, luồng, sản phẩm, trạng thái, ngày bắt đầu test, số ngày test, chi phí, kết quả đầu ra, số kết quả, CPR thực tế vs mục tiêu, % đạt CPR, tiến độ đến proven |
| | Biểu đồ phễu | Chọn 1 phễu → số lượng từng bước, CR giữa các bước, điểm rớt khách |
| | So theo nguồn | Cùng phễu, so giữa campaign / bài / creative |
| | Xu hướng CR | CR từng bước theo ngày |
| **4.2 Khách liên hệ** | Danh sách | Tên, SĐT (che theo quyền), kênh liên hệ, luồng, tài sản, campaign/ad/bài, creative, thời điểm, người xử lý, trạng thái, giá trị, mã ref |
| | Chống trùng | Gộp theo SĐT/ID chat, lịch sử các lần chạm |
| | Báo cáo khách | Số khách theo trạng thái, tỷ lệ đủ điều kiện / chốt theo luồng, sản phẩm, kiểu phễu, cơ cấu lý do loại |
| **4.3 A/B Test** | Đang chạy | Giả thuyết, biến thể, cách chia traffic, chỉ số chính, mẫu tối thiểu, tiến độ |
| | Lịch sử | Bên thắng, kết quả, bài học |

**Vòng đời phễu**
- Testing → gợi ý **Proven** khi trong N ngày gần nhất đạt cả: số kết quả đầu ra ≥ X **và** CPR ≤ mục tiêu. Leader bấm xác nhận.
- Testing → gợi ý **Dừng** khi chạm thời gian hoặc ngân sách test tối đa mà chưa đạt.
- Proven → cảnh báo **suy giảm** khi CPR vượt mục tiêu N ngày liên tiếp; Leader quyết giữ hay dừng.
- Leader nên xem thêm tỷ lệ chốt trước khi xác nhận proven (tránh proven nhờ lead rẻ nhưng kém).

### Sơ đồ luồng đi (không phải tab riêng: bấm tên phễu hoặc landing ở bất kỳ bảng nào để mở)

Logic giống sơ đồ màn hình của app, áp cho landing / inbox / Telegram.

- **Tên phễu:** đặt tên thường, ví dụ "Landing đăng ký – SP A". Mã ngắn (F02…) chỉ dùng ngầm trong tên campaign, UTM và mã ref, không hiện ở báo cáo.
- **Khi up landing lên** (Tài nguyên › Landing Page › Thêm landing page):
  1. Kiểm tra mã theo dõi đã gắn chưa.
  2. Quét trang, tự nhận các phần tử đo được: mở trang, cuộn 50/100%, video, từng nút CTA, form (bắt đầu điền / gửi / lỗi), link Zalo/hotline, link t.me, trang cảm ơn.
  3. Mỗi phần tử có mã sự kiện gợi ý. Người dùng tự sửa cả **mã sự kiện** (chữ thường, số, gạch dưới; không trùng trong cùng landing) lẫn **tên hiển thị**, tick bước chính, và thêm sự kiện tay bằng CSS selector cho phần tử quét không ra.
  4. Lưu thì sơ đồ tự dựng từ dữ liệu thật. Sửa landing (phiên bản mới) thì quét lại, sơ đồ ghi theo phiên bản.
- **Bấm vào landing** (Landing Page › danh sách): mở chi tiết, sửa được URL, sản phẩm, luồng, phễu gắn, pixel, trạng thái; xem tình trạng mã theo dõi, phiên bản, lần quét gần nhất; bảng sự kiện sửa mã/tên; nút Quét lại trang, Thêm sự kiện tay; sơ đồ luồng đi ngay bên dưới, lưu xong sơ đồ đổi theo tên mới. Đổi mã sự kiện không mất dữ liệu cũ vì hệ thống nối theo phần tử trên trang, không theo tên.
- **Bấm tên phễu** (Báo cáo phễu, Ads Manager, Hiệu quả tài chính, Landing Page…): mở nhanh sơ đồ + chỉ số chính của phễu (chi, kết quả, CPR/mục tiêu, khách chốt, CAC), có nút sang chi tiết landing / sự kiện.
- **Nguồn bước:**
  - Bước đầu: click quảng cáo (API nền tảng).
  - Bước giữa: sự kiện landing, sự kiện công cụ inbox (mở chat, để lại SĐT) hoặc bot Telegram (mở link, vào nhóm).
  - Bước cuối: Khách đủ điều kiện, Khách chốt (từ Khách liên hệ / CRM).
- **Cách vẽ:**
  - Mỗi thẻ = 1 bước, ghi tên thường + mã sự kiện + số người (chống trùng theo người, trong kỳ đang chọn).
  - Đường thẳng giữa 2 bước ghi "% đi tiếp · −số người rơi". Chấm màu theo mức rơi: dưới 5% xanh, 5–20% vàng, 20–50% cam, trên 50% đỏ.
  - Bước có nhiều lối đi thì tách thành hàng nhánh. Mỗi nhánh ghi % người của bước trên có đi vào nhánh đó. Một người có thể vào nhiều nhánh nên tổng có thể vượt 100%.
  - Thẻ đỏ "Không đi tiếp" = người rời đi, không sang bước nào.
  - Bấm một nhánh để mở tiếp luồng của nhánh đó. Mặc định mở theo bước chính.
- **Quyền:** BOD không mở được sơ đồ phễu (tên phễu là chữ thường, không bấm được). Media Buyer / Social xem phễu thuộc luồng của mình.

### Sơ đồ luồng đi theo sản phẩm (Sản phẩm › Sơ đồ luồng đi)

- Bước đầu: tổng click vào quảng cáo / bài của sản phẩm. Tách nhánh theo các phễu của sản phẩm (tỷ trọng click, cộng đủ 100%).
- Mặc định mở phễu ra nhiều khách chốt nhất; bấm phễu khác để xem luồng của phễu đó đến tận khách chốt.
- Trên sơ đồ có chỉ số tổng sản phẩm: thực chi, kết quả, khách chốt, CAC, DT tạm tính, ROAS.
- Bấm tên sản phẩm ở tab Hiệu quả sản phẩm cũng mở sơ đồ này.
- BOD: chỉ thấy luồng tổng (click → kết quả đầu ra → đủ điều kiện → chốt), không thấy từng phễu.

## 5. Tài chính

| Tầng 2 | Tầng 3 | Nội dung |
|---|---|---|
| **5.1 Số dư & tốc độ tiêu** | Theo TKQC | Loại TK (trả trước / trả sau theo ngưỡng / agency), tiền tệ, chi hôm nay & lũy kế tháng, số dư hoặc nợ đến hạn, tốc độ tiêu TB 7 ngày, số ngày còn chạy |
| | Theo nguồn tiền | Thẻ, tài khoản ngân hàng, ví agency: số dư, đang nuôi TKQC nào |
| **5.2 Nạp tiền & đối soát chi** | Giao dịch | Ngày, số tiền, từ nguồn nào sang TKQC nào, phí, tỷ giá, hóa đơn. Nhập tay + import sao kê |
| | Đối soát chi | Chi nền tảng báo / số bị trừ thực tế / sao kê → chênh lệch và nguyên nhân (VAT, phí thẻ, tỷ giá) |
| **5.3 Dự báo dòng tiền** | 7 / 14 / 30 ngày | Tiền cần = tốc độ tiêu × số ngày + ngân sách đã duyệt; tiền về dự kiến từ đối tác theo lịch thanh toán; so với tiền đang có → thiếu bao nhiêu, cần tự ứng bao lâu |
| | Đề xuất nạp | TK nào, bao nhiêu, trước ngày nào, từ nguồn nào |
| **5.4 Ngân sách & hiệu quả** | Kế hoạch | Ngân sách tháng × luồng × sản phẩm; mục tiêu CPR/CAC |
| | Thực tế vs kế hoạch | % đã tiêu, pacing, dự báo cuối tháng |
| | Hiệu quả tài chính | CAC, ROAS (tạm tính / đã đối soát, theo cohort) theo luồng / phễu / TKQC / sản phẩm |
| **5.5 Doanh thu & đối soát đối tác** | Nhập báo cáo đối tác | Import file theo kỳ, theo đối tác/sản phẩm |
| | Ghép khách | Ghép từng dòng doanh thu với khách bên mình qua mã ref / SĐT / ID: khớp / không khớp / bên mình có mà đối tác không ghi nhận |
| | Chênh lệch | Tạm tính vs đối soát theo phễu, theo kỳ; danh sách khách tranh chấp |
| | Điều chỉnh | Hủy, hoàn tiền, trừ ngược kỳ sau |
| | Công nợ phải thu | Đối tác còn nợ bao nhiêu, kỳ nào, hạn thanh toán, tuổi nợ |

## 6. Tài nguyên (chỉ cấu hình, mọi tài sản gắn nhãn luồng + sản phẩm)

| Tầng 2 | Tầng 3 | Trường thông tin |
|---|---|---|
| **6.1 Page & Kênh** | Danh sách | Nền tảng, ID, luồng, sản phẩm, người phụ trách, trạng thái, kết nối API |
| **6.2 Landing Page** | Danh sách LP | URL, domain, luồng, phễu, pixel, trạng thái, phiên bản, nhân bản. Nút **Thêm landing page**: quét trang → tự nhận phần tử đo được → đặt tên hiển thị + đánh dấu bước chính → lưu là có sơ đồ luồng đi |
| | Domain | DNS, SSL, ngày hết hạn, trạng thái bị chặn (nhập tay) |
| **6.3 Telegram** | Bot | Tên bot, token (che), quyền admin ở nhóm nào |
| | Nhóm / Kênh | ID, luồng, sản phẩm, bot đã là admin chưa |
| | Link mời theo nguồn | Mỗi campaign/LP một link riêng → số người vào |
| | Tài khoản CSKH | Người phụ trách, link bot có mã nguồn |
| **6.4 Phễu & Sự kiện** | Từ điển sự kiện | Tên, mô tả, nguồn dữ liệu (Web / Nền tảng / Inbox / Telegram / Sale / Đối tác), map sang sự kiện Meta/TikTok/GA4 |
| | Cấu hình phễu | Kiểu A–D, các bước, kết quả đầu ra (mục tiêu chính), đếm theo người/phiên, khung thời gian, trạng thái vòng đời (tự lưu ngày đổi), chi phí build (nhập tay) |
| | Công cụ tạo UTM / mã ref | Link chuẩn theo quy ước đặt tên, mã ref riêng theo luồng/phễu để đối soát với đối tác |
| **6.5 TKQC & Tracking** | TKQC | ID, nền tảng, BM, luồng, sản phẩm, loại thanh toán, tiền tệ, múi giờ, nguồn tiền, người phụ trách, trạng thái |
| | Pixel / CAPI | ID, token (che), LP đang gắn, tín hiệu sự kiện gần nhất |
| **6.6 Creative** | Thư viện | Creative ID, định dạng, hook, góc tiếp cận, người làm, luồng sử dụng (hiệu suất xem ở 3.2) |

## 7. Hệ thống

| Tầng 2 | Tầng 3 |
|---|---|
| **7.1 Cảnh báo** | Lịch sử · Luật cảnh báo (điều kiện, ngưỡng, kênh gửi Web/Telegram/Lark, người nhận) |
| **7.2 Người dùng & quyền** | Tài khoản · Vai trò · Gán tài sản / sản phẩm cho người |
| **7.3 Tích hợp** | Nền tảng ads · Social · Công cụ inbox · Bot Telegram · Sheets/CRM · Import sao kê · Import báo cáo đối tác · Trạng thái token |
| **7.4 Danh mục** | Sản phẩm · Đối tác (kỳ đối soát, hạn thanh toán, giá trị/hoa hồng ước tính mỗi khách) · Tiêu chí proven · Quy ước đặt tên · Tỷ giá · Trạng thái khách · Lý do loại |
| **7.5 Audit Log** | Sửa cấu hình, xuất dữ liệu khách, nạp tiền, sửa ngân sách, xác nhận trạng thái phễu, nhập/sửa báo cáo đối tác |

**Tiêu chí proven (7.4, theo sản phẩm × kiểu phễu)**

| Trường | Ý nghĩa |
|---|---|
| Kết quả đầu ra | Submit form / Vào nhóm Tele / SĐT qua inbox… |
| X | Số kết quả tối thiểu |
| CPR mục tiêu | Chi phí tối đa mỗi kết quả |
| N | Số ngày của kỳ đo (gợi ý 7) |
| Thời gian test tối đa | Hết hạn chưa đạt → đề xuất dừng |
| Ngân sách test tối đa | Tiêu hết chưa đạt → đề xuất dừng |

---

## Phụ lục A. Định nghĩa chỉ số

| Chỉ số | Công thức | Nguồn |
|---|---|---|
| Chi nền tảng | Chi tiêu nền tảng báo | API |
| Thực chi | Chi nền tảng + VAT + phí + chênh lệch tỷ giá | 5.2 |
| Kết quả đầu ra | Số lần đạt mục tiêu chính của phễu (sau chống trùng) | Nội bộ |
| CPR | Thực chi / Kết quả đầu ra | Nội bộ |
| % đạt CPR | CPR mục tiêu / CPR thực tế (chỉ số chi phí) | Nội bộ |
| CAC | Thực chi / Khách chốt | Nội bộ |
| Doanh thu tạm tính | Khách chốt × giá trị/hoa hồng ước tính | 7.4 |
| Doanh thu đã đối soát | Theo báo cáo đối tác, gán về tháng khách vào | 5.5 |
| ROAS | Doanh thu / Thực chi (ghi rõ tạm tính hay đã đối soát) | Nội bộ |
| CR bước | Số lượng bước n+1 / bước n | Nội bộ |
| Số ngày còn chạy | Số dư hoặc hạn mức còn lại / Tốc độ tiêu TB 7 ngày | 5.1 |

Tối ưu hằng ngày theo số nền tảng; báo cáo theo số nội bộ. Mỗi cột ghi rõ nguồn.

## Phụ lục B. Phân quyền

| Vai trò | Tổng quan | Sản phẩm | Social | Ads | Chuyển đổi | Tài chính | Tài nguyên | Hệ thống |
|---|---|---|---|---|---|---|---|---|
| Admin | Đủ | Đủ | Đủ | Đủ | Đủ | Đủ | Đủ | Đủ |
| Leader MKT | Xem | Xem | Xem | Xem | Xem + xuất, xác nhận trạng thái phễu | Xem | Sửa | Cảnh báo |
| Media Buyer | Luồng Ads | Luồng Ads | – | TK mình phụ trách | Xem, SĐT bị che | 5.1 của TK mình | Sửa LP, UTM | – |
| Social | Luồng Social | Luồng Social | Sửa | – | Xem, SĐT bị che | 5.1 của TK mình | Sửa page, Tele | – |
| Sale / CSKH | – | – | – | – | 4.2: cập nhật trạng thái khách | – | – | – |
| Kế toán | Xem | Xem | – | – | – | Đủ (gồm 5.5) | Xem TKQC | – |
| **BOD** | 1.1 (bỏ Top/Bottom) | Xem đủ 3 tab (không bấm đi sâu) | 2.1 tab Hiệu quả chuyển đổi | 3.2 theo sản phẩm / nền tảng / kiểu phễu / nhân sự | 4.1 tab Báo cáo phễu · 4.2 tab Báo cáo khách | 5.3, 5.4 | – | – |

**Quy tắc BOD:** chỉ xem tầng báo cáo kết quả, chỉ đọc; dữ liệu dừng ở cấp luồng / sản phẩm / nền tảng / kênh / kiểu phễu; không thấy campaign, adset, ad, creative, A/B test, chi tiết bước phễu, thông tin từng khách, token/ID; mặc định xem doanh thu đã đối soát (tạm tính là dòng riêng có nhãn); được xuất file số tổng hợp; mặc định xem tất cả sản phẩm (có thể gán theo sản phẩm).

## Phụ lục C. Lộ trình

- **MVP:** 1.1 · 3.1 · 4.1 (Báo cáo phễu) · 4.2 · 5.1–5.5 · 6.2 · 6.4 · 6.5 · 7.2 · 7.3 · 7.4 · đồng bộ chi tiêu từ API.
- **Phase 2:** 1.2 · 2.1–2.3 · 4.1 (biểu đồ & so nguồn) · 6.3 bot Telegram · 7.1.
- **Phase 3:** 4.3 · 6.6 · 3.2 đầy đủ · 7.5.

## Phụ lục D. Điểm cần chốt

1. Đối tác trả báo cáo chi tiết theo từng khách (mã ref/SĐT) hay chỉ tổng? Nên đưa mẫu báo cáo, hạn gửi, quyền khiếu nại vào hợp đồng/phụ lục.
2. Khách vào cả 2 luồng tính cho luồng nào (đề xuất: luồng tạo ra khách đầu tiên).
3. Ai cập nhật trạng thái chốt: CSKH bên mình hay theo báo cáo đối tác.
4. TKQC Social và Ads đã tách riêng chưa (chưa thì phải tag ở cấp campaign).
5. Công cụ inbox nào để lấy SĐT từ Messenger.
6. Số cụ thể cho tiêu chí proven (X, CPR mục tiêu, N, giới hạn test) theo từng sản phẩm × kiểu phễu.
