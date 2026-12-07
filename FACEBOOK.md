# Facebook: Ads, Fanpage, nội dung và số kinh doanh

Mở `http://127.0.0.1:3080/#facebook`, chọn **Dữ liệu thật**. Backend có workspace Facebook riêng; không lấy số mẫu để lấp dữ liệu thiếu. GitHub Pages vẫn là demo công khai. Tổng quan, TikTok và tài chính tổng hợp ở các màn cũ vẫn dùng dữ liệu mẫu, không trộn với Facebook thật.

**Chưa nghiệm thu trên tài khoản Meta thật** khi chưa có App/token. Test tự động dùng nguồn Meta giả lập để kiểm tra logic, quyền, lỗi và giao diện. Hướng dẫn tạo app từng bước có tại [trang thiết lập](./public/facebook-setup.html), khi chạy mở `/facebook-setup.html`.

## Dữ liệu đã triển khai

| Phần | Nguồn và xử lý |
|---|---|
| TKQC | Danh sách tài khoản được cấp quyền; tên, trạng thái, currency, timezone và các trường balance/spend cap nguồn. Balance giữ nguyên nhãn/đơn vị của Meta, không tự coi là hạn mức còn |
| Campaign / Adset / Ads | Tên, trạng thái, mục tiêu, ngân sách, lịch, giá thầu, tóm tắt đối tượng/vị trí, creative/post ID, link đích; drilldown và mở Ads Manager |
| Hiệu suất Ads | Chi, hiển thị, click, link click, action counts/values, video play/ThruPlay/25–100%; theo ngày và publisher |
| Reach / frequency | Đọc riêng theo đúng cấp, đúng khoảng đồng bộ và publisher; không cộng từ dòng ad hoặc ngày. Chọn khoảng khác: để trống cho đến khi có query đúng khoảng |
| Phân phối | Bộ lọc toàn Meta / Facebook / Instagram / Messenger / Audience Network / Threads; không dán nhãn toàn Meta thành Facebook-only |
| Chỉ số tính toán | Link CTR/CPC, CPM, CPR theo action cụ thể. Không cộng các action_type có thể trùng nhau; không lấy trung bình tỷ lệ của các dòng |
| Xu hướng / breakdown | Ngày, tuần bắt đầu thứ Hai, tháng, quý; chi theo từng currency; phân tích sản phẩm, nhân sự, creative, kiểu phễu, publisher. So kỳ liền trước khi dữ liệu phủ đủ hai kỳ |
| Fanpage | Page token chỉ dùng tạm trong bộ nhớ; follower snapshot hiện tại và mốc lấy số; follower lịch sử theo metric nếu có; media view, tăng/bỏ follow, tương tác/video view theo API |
| Nội dung đã đăng | Lấy published posts và lifetime post insights; thời điểm snapshot, reaction/comment/share, media view/click/unique viewers; giữ breakdown paid/organic nếu nền tảng trả |
| Chuyển đổi kênh | Nối Ads/boost với Page qua creative Post ID khi đúng sản phẩm/luồng và có quyền TKQC; giữ riêng kết quả post/CRM. Có inbox bắt đầu từ action Meta và số nội bộ khi nhập |
| Lịch nội dung | Ý tưởng → Sản xuất → Chờ duyệt → Đã đăng, hoặc lưu trữ; Page/ngày dự kiến/người tạo, kiểm tra phiên bản khi sửa. Đã đăng cần Post ID đã đồng bộ; không có tự đăng bài lên Facebook |
| Phân bổ | Gán TKQC, Page, campaign vào sản phẩm/luồng/nhân sự/phễu; campaign ghi đè cấu hình TKQC. Có cảnh báo sai tiền tố đặt tên khi đã khai báo quy ước |
| Số nội bộ | Import JSON/CSV aggregate theo ad/post/ngày/tiền tệ/publisher: kết quả, đủ điều kiện, chốt, DT tạm tính, DT đối soát; upsert không cộng lặp |
| Thực chi / CAC / ROAS | Thực chi = chi nền tảng × (1 + thuế + phí), sau khi Admin khai báo tỷ lệ. CAC/ROAS nội bộ chỉ xuất hiện khi đủ nguồn CRM; không thay bằng Meta purchase value |
| Đồng bộ | Thủ công và lịch tự động, full pagination, cập nhật lại cửa sổ ngày, khóa chống chạy trùng, tiến độ/hủy, cảnh báo một phần, lưu atomic từng tài sản; lỗi giữ snapshot cũ |

Page metric có thể bị Meta ngừng hỗ trợ hoặc hạn chế theo loại/quyền Page. Mỗi metric được đọc riêng: metric lỗi không làm mất những metric khác; cảnh báo được giữ cùng snapshot. Chưa có trường hợp thực tế nào được khẳng định luôn trả đủ các chỉ số trên. Page media view có thể gồm quảng cáo; không tự coi là organic-only.

## Tạo app và kết nối lần đầu

1. Mở [Meta App Dashboard](https://developers.facebook.com/apps/), tạo/chọn app với use case Marketing API và Facebook Login phù hợp. Người cấp quyền phải có quyền app/tài sản khi thử nội bộ.
2. Chuẩn bị origin backend HTTPS công khai và đăng ký redirect đúng `/api/connections/meta/callback`. Pages không thể nhận callback phía máy chủ.
3. Ads cần `ads_read`; Page chuẩn bị `pages_show_list`, `pages_read_engagement`, `read_insights`. Với Facebook Login for Business configuration, thêm quyền/tài sản trong configuration rồi điền Configuration ID.
4. Điền `META_APP_ID`, `META_APP_SECRET`, `META_SCOPES`, `PUBLIC_BASE_URL` trong `.env`; giữ nguyên khóa mã hóa đang dùng. System User token phía máy chủ là lựa chọn cho Ads nội bộ; không giả định token đó luôn liệt kê được Page/token Page.
5. Khởi động lại backend, đăng nhập Admin, mở Kết nối API → Meta → Kết nối → cấp quyền tài sản → Kiểm tra API.
6. Facebook → Dữ liệu thật → Quản trị dữ liệu → Phát hiện tài sản. Gán sản phẩm/luồng và bật đồng bộ từng TKQC/Page. Chọn một ngày hoàn tất để kiểm tra trước.
7. Sau đồng bộ, chọn `resultAction` đúng với loại kết quả thực tế trong các action Meta trả về. Gán campaign nếu cần; vào Người dùng & quyền để gán ID tài sản thật cho từng thành viên.
8. Đối chiếu Ads Manager trên cùng ngày, timezone, currency, publisher và attribution; kiểm tra trang tiếp, token hết hạn/thu hồi, metric Page thiếu. Sau đó bật lịch đọc lại 7–31 ngày để nhận conversion đến muộn.

App của khách ngoài vai trò thử nghiệm có thể cần App Review, Advanced Access, Business Verification và Tech Provider Verification tùy trường hợp. Code không thể thay việc cấp quyền hoặc xét duyệt của Meta. Không cần quyền sửa quảng cáo cho dashboard chỉ đọc.

## Quyền và phạm vi

- Admin: kết nối, phát hiện, phân bổ, đồng bộ, lịch, import số nội bộ, export và quản lý thành viên; có Audit Log cho thao tác.
- Leader: xem dữ liệu trong phạm vi, quản lý kế hoạch nội dung và export; không sửa kết nối hay import tài chính.
- Media Buyer: luồng Ads và TKQC được giao; không export, không quản trị đồng bộ. Sản phẩm vẫn được lọc ở máy chủ.
- Social: luồng Social, TKQC/Page được giao; quản lý kế hoạch trên Page có quyền, không export.
- BOD: sản phẩm/kênh tổng hợp; không nhận ID TKQC/campaign/adset/ad/post/creative hay nhật ký đồng bộ tài sản. Các đơn giá/doanh thu luôn ghi nguồn/đối soát.
- Sale và Kế toán không đọc workspace Facebook theo policy hiện có.

Nhãn **Người phụ trách** phục vụ báo cáo. Quyền truy cập vẫn lấy từ sản phẩm và ID TKQC/Page do Admin gán cho tài khoản; không cấp quyền chỉ bằng tên người. Không dùng `?role=` để tăng quyền. Tài sản chưa gán sản phẩm chỉ hiển thị cho tài khoản có phạm vi sản phẩm `Tất cả`.

## Import CRM / báo cáo đối tác

```json
{"rows":[{"kind":"ad","id":"ID_AD_DA_DONG_BO","date":"2026-12-01","currency":"VND","publisher":null,"internalResults":10,"qualified":6,"closed":2,"revenue":200000,"reconciledRevenue":null}]}
```

`kind` là `ad` hoặc `post`; `id` phải có trong nguồn đã đồng bộ. CSV dùng đúng tên cột JSON, UTF-8; ô trống tương ứng null. Mỗi lần tối đa 5.000 dòng và 1 MB. Khóa upsert: kind + ID + ngày + currency + publisher. Không trộn dòng gộp Meta (`publisher:null`) với dòng tách publisher cho cùng nguồn/ngày. Khi xem riêng Facebook, số CRM chỉ gộp Meta không được tùy tiện phân bổ sang Facebook.

Có thể thêm `inboxStarts` (số hội thoại bắt đầu theo nội bộ). Với `kind:post`, thêm `marketingCost` là chi phí nội bộ đã xác nhận để tính CPR/CAC/ROAS cho nguồn bài đăng; để trống nếu chưa biết, không tự coi organic miễn phí. Với Ads, thực chi vẫn tính từ Meta và tỷ lệ thuế/phí, không nhập chồng marketingCost. Hai nguồn ad và post luôn trình bày riêng, không tự gộp khách có thể trùng.

Ngày nhập phải theo cohort/nguồn được thống nhất với CRM. Chưa có báo cáo đối soát thì giữ `reconciledRevenue:null`. Nếu còn dòng thiếu số nội bộ trong tập Ads đang gộp, chỉ số nội bộ đó để trống; không khẳng định tổng đủ. Số liệu nhập là aggregate, không lưu SĐT/nội dung chat. Nối trực tiếp CRM/inbox/đối tác cần biết hệ thống thực tế và API riêng; hiện cung cấp cổng import, không giả lập một kết nối chưa có.

## Lưu trữ và vận hành

`FACEBOOK_STORE_PATH` mặc định `.local-data/facebook.json`, đã ignore khỏi Git. JSON này là kho dữ liệu bền vững cho một tiến trình Node: assets, mappings, daily Ads, range reach, Page snapshots/posts, kế hoạch nội dung, outcomes, jobs và lịch. Không lưu access token vào kho này; token OAuth ở vault mã hóa riêng. Không có file riêng tư nào được copy vào dist/.

Lịch chỉ chạy khi Node đang chạy. Mỗi phút kiểm tra lịch; chu kỳ 15–10.080 phút và đọc lại 1–31 ngày. Cấu hình giữ qua restart; job đang dở được đánh dấu interrupted, không giả báo hoàn tất. Lịch/job có lỗi được hiển thị; đã disconnect vẫn có thể xem snapshot cũ, không có số mới cho tới khi cấp quyền lại.

Đồng bộ tối đa 366 ngày/lần, chọn tối đa 50 tài khoản và 50 Page. Ads chia cửa sổ 31 ngày để đọc daily; exact-range reach là query riêng. Mỗi edge tối đa 500 trang × 100 dòng; quá giới hạn/timeout thì báo lỗi và giữ dữ liệu cũ. Với tài khoản lớn, đồng bộ theo tuần/tháng; chưa có adapter async Ads Insights/report-run hoặc database phân tán. Muốn nhiều instance phải chuyển kho/lịch/job sang database/queue dùng chung.

Số theo tiền tệ và ngày tài khoản nguồn. Chưa chuyển đổi tỷ giá hoặc phân chia lại ngày sang GMT+7. Các trường ngân sách/balance giữ đơn vị nhỏ Meta và nhãn riêng; không chia 100 cho mọi currency. Dữ liệu thuế/phí là tỷ lệ do Admin khai báo, không phải sao kê hóa đơn tự lấy từ Meta.

Các giới hạn ngoài workspace Facebook: chưa có CRM đầy đủ/Sale workflow, nhận SĐT Messenger/Lead Ads, webhook lead, Lark/Notion content sync, tự đăng/sửa bài, sửa ads/ngân sách, đối soát tự động với một đối tác chưa xác định, hoặc dữ liệu thật ở Tổng quan/TikTok/tài chính tổng hợp. Những phần đó cần nguồn và luồng nghiệp vụ riêng, không được gắn nhãn đã lấy từ Facebook.

## Endpoint

| Method | URL | Quyền |
|---|---|---|
| GET | `/api/facebook/status` | Vai trò được xem Facebook; chỉ Admin nhận cấu hình/assets/jobs |
| GET | `/api/facebook/report?start=YYYY-MM-DD&end=YYYY-MM-DD&product=all&stream=all&publisher=all&granularity=day` | Lọc phía máy chủ theo role/phạm vi |
| POST | `/api/facebook/export` | Quyền export + CSRF, cùng bộ lọc và `table`; xuất theo phạm vi và ghi audit |
| POST | `/api/facebook/discover` | Admin + CSRF |
| POST | `/api/facebook/mapping` | Admin + CSRF |
| POST | `/api/facebook/sync` | Admin + CSRF; trả job 202; start/end, tùy chọn accounts/pages IDs |
| POST | `/api/facebook/cancel` | Admin + CSRF; id tác vụ |
| POST | `/api/facebook/schedule` | Admin + CSRF; enabled/intervalMinutes/lookbackDays |
| POST | `/api/facebook/outcomes` | Admin + CSRF; rows JSON |
| POST | `/api/facebook/content` | Admin/Leader/Social trong phạm vi Page + CSRF; id/version khi sửa |

Chạy `npm test`, `python test/facebook_browser.py`; test browser dùng upstream riêng trong bộ nhớ, không gọi tài khoản thật. Ảnh ở screenshots/ được Git bỏ qua.

Nguồn: [Meta Ads Insights](https://developers.facebook.com/docs/marketing-api/insights/), [Ad Account Insights](https://developers.facebook.com/docs/graph-api/reference/adaccount/insights/), [Page/Post metrics](https://developers.facebook.com/docs/graph-api/reference/insights/), [Tech Providers](https://developers.facebook.com/docs/development/release/tech-providers/), [Rate limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting).
