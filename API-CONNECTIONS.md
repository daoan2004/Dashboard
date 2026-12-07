# Kết nối Facebook/Meta và TikTok Ads

Đã chuẩn bị backend đọc dữ liệu và trang quản trị tại `/connections.html`. Chưa kết nối tài khoản thật nếu chưa có App ID/Secret, token hoặc người cấp quyền. Không cần và không nên gửi các khóa này trong hội thoại.

## Phạm vi hiện có

| Nguồn | Đã chuẩn bị |
|---|---|
| Meta Marketing API | Facebook Login/OAuth, tùy chọn Facebook Login for Business config, token user dài hạn khi dùng luồng user thông thường, token system user từ môi trường, tài khoản quảng cáo, campaign, adset, ad, báo cáo ngày |
| Facebook Pages | Danh sách Page, Page token trong bộ nhớ, profile/follower, Page/Post Insights và bài đăng trong workspace Facebook; cần quyền Page tương ứng |
| TikTok API for Business | OAuth advertiser, tài khoản được cấp quyền, campaign, adgroup, ad, báo cáo BASIC theo ngày |
| Bảo vệ kết nối | Tài khoản Admin, session HttpOnly, CSRF, kiểm tra Origin/Host, OAuth state một lần gắn với trình duyệt, vault AES-256-GCM |
| Kiểm tra dữ liệu | API Explorer đọc từng trang dữ liệu thật, kiểm tra kết nối, thời gian kiểm tra và lỗi được phân loại |

**Facebook đã có workspace dữ liệu thật:** đồng bộ thủ công/định kỳ vào kho local bền vững, gán tài sản/sản phẩm/luồng/nhân sự, Campaign → Adset → Ads, Fanpage/bài đăng, lịch nội dung, breakdown, xuất CSV và import số CRM/đối soát tổng hợp. Đọc [FACEBOOK.md](./FACEBOOK.md), mở `/facebook-setup.html` để tạo app/cấp quyền. Chưa nghiệm thu số thật khi chưa có App/token.

**Chưa thực hiện:** dữ liệu thật ở Tổng quan/TikTok/tài chính tổng hợp; đồng bộ tự động với một hệ thống inbox/CRM/đối tác chưa xác định; webhook lead; ghi/chỉnh ngân sách hoặc đăng bài lên Facebook; TikTok organic/Display API. Không trộn số mẫu vào báo cáo Facebook thật.

## 1. Chuẩn bị backend

GitHub Pages chỉ phục vụ giao diện tĩnh. OAuth callback, secrets và token phải ở Node backend. Bản Pages có trang hướng dẫn kết nối, không nhận khóa quản trị và không gọi API riêng tư.

1. Cài Node.js 22 trở lên.
2. Sao chép `.env.example` thành `.env`.
3. Chạy `node scripts/generate-connector-keys.mjs`. Lệnh chỉ tạo hai khóa mới, không đọc khóa hiện tại.
4. Lưu kết quả vào `CONNECTOR_ADMIN_KEY` và `TOKEN_ENCRYPTION_KEY` trong `.env`. Giữ nguyên khóa mã hóa khi muốn đọc lại vault cũ; mất khóa thì phải cấp quyền lại.
5. Cấu hình URL backend, App ID và Secret ở các bước bên dưới.
6. Chạy `npm start`, tạo Admin đầu tiên tại `http://127.0.0.1:3080/login.html` bằng khóa thiết lập trong `.env`, rồi mở `/connections.html` bằng tài khoản Admin.

Ví dụ cấu hình, không chứa khóa thật:

```dotenv
PORT=3080
HOST=127.0.0.1
PUBLIC_BASE_URL=http://127.0.0.1:3080
CONNECTOR_ADMIN_KEY=YOUR_RANDOM_ADMIN_KEY
TOKEN_ENCRYPTION_KEY=YOUR_32_BYTE_BASE64_KEY
CONNECTOR_VAULT_PATH=.local-data/connections.enc

META_APP_ID=YOUR_META_APP_ID
META_APP_SECRET=YOUR_META_APP_SECRET
META_API_VERSION=v27.0
META_SCOPES=ads_read
META_LOGIN_CONFIG_ID=
META_ACCESS_TOKEN=

TIKTOK_APP_ID=YOUR_TIKTOK_BUSINESS_APP_ID
TIKTOK_APP_SECRET=YOUR_TIKTOK_BUSINESS_APP_SECRET
TIKTOK_API_VERSION=v1.3
TIKTOK_ACCESS_TOKEN=
```

Ví dụ URL công khai: `PUBLIC_BASE_URL=https://api.example.com`. Địa chỉ này phải là origin, không có subpath/query. HTTPS được yêu cầu ngoài localhost. Khi deploy container có thể đặt `HOST=0.0.0.0` phía sau reverse proxy HTTPS, giữ cổng Node riêng.

Mount private persistent volume cho `.local-data` và cấu hình secrets trong hosting. Không đặt vault trong `public/`/`dist/`. Đây là lưu trữ cho một workspace và một tiến trình Node; khi dùng nhiều instance cần chuyển kho token/session/state sang dịch vụ lưu trữ dùng chung.

Trang quản trị và API cùng origin; chưa mở CORS cho GitHub Pages. Muốn dùng giao diện dữ liệu thật, chạy giao diện trên cùng Node backend và đăng nhập tài khoản Admin. Bộ chọn vai trò trên bản Pages chỉ dùng xem trước dữ liệu mẫu, không cấp quyền gọi API thật.

## 2. Facebook / Meta

1. Tạo/chọn app trong Meta for Developers, cấu hình use case Marketing API và Facebook Login phù hợp với loại app.
2. Gán quyền tài khoản quảng cáo cho người/system user cấp quyền. Chọn quyền đọc `ads_read`; không yêu cầu quyền sửa quảng cáo.
3. Đăng ký chính xác Valid OAuth Redirect URI:

   `https://YOUR_BACKEND/api/connections/meta/callback`

4. Điền `META_APP_ID`, `META_APP_SECRET` và phiên bản API đang được Meta hỗ trợ cho app vào `.env`. Mã hiện pin mặc định `v27.0`; có thể chỉnh version bằng môi trường khi nâng cấp.
5. Nếu app dùng Facebook Login for Business với configuration, thêm `META_LOGIN_CONFIG_ID`. Luồng này dùng config được tạo trong Meta; backend không tự yêu cầu thêm scopes ngoài configuration.
6. Khởi động lại backend, bấm **Kết nối** ở thẻ Meta; cho phép đọc tài sản; callback sẽ lưu token mã hóa.
7. Bấm **Kiểm tra API**, rồi đọc danh sách tài khoản trong API Explorer.

Với app chỉ dùng nội bộ, có thể cấu hình `META_ACCESS_TOKEN` là token system user đã có quyền đọc tài sản thay cho OAuth. Không dùng token này ở trình duyệt. Nếu token còn ở môi trường, nút xóa token cục bộ sẽ yêu cầu gỡ biến môi trường trước.

Muốn đọc `pages`, cấu hình thêm quyền Page phù hợp, thường gồm `pages_show_list`, `pages_read_engagement` và cấp quyền lại; các báo cáo Insights về Page cần chuẩn bị thêm quyền/API tương ứng. Sản phẩm/quyền thực tế tùy loại app và quy trình xét duyệt. Cấp quyền thành công chưa đảm bảo được phép đọc mọi tài sản.

Tài khoản khách ngoài danh sách vai trò thử nghiệm có thể cần App Review/Advanced Access và xác minh doanh nghiệp theo yêu cầu của Meta. Đối chiếu trực tiếp màn hình app của bạn; backend không thể tự hoàn tất các thủ tục này.

Nguồn: [Meta Login flow](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow), [Ads Insights](https://developers.facebook.com/docs/marketing-api/insights/v9.0), [System users](https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens/).

## 3. TikTok Ads

1. Đăng ký developer/app tại **TikTok API for Business**, không dùng client key của TikTok Display/Login Kit để điền vào bộ Marketing API này.
2. Trong app, xin quyền đọc các nhóm Ad Account, Campaign/Adgroup/Ad và Reporting theo chức năng được TikTok cung cấp cho app.
3. Đăng ký Advertiser Redirect URL:

   `https://YOUR_BACKEND/api/connections/tiktok/callback`

4. Điền App ID và Secret vào `.env`, khởi động lại.
5. Bấm **Kết nối** ở thẻ TikTok, dùng tài khoản có quyền với advertiser/Business Center để cấp quyền.
6. Backend nhận `auth_code`, đổi token, lưu trong vault. Bấm **Kiểm tra API** để xác nhận danh sách advertiser thực sự đọc được.

Connector dùng Marketing API `v1.3`: `/oauth2/access_token/`, `/oauth2/advertiser/get/`, `/advertiser/info/`, `/campaign/get/`, `/adgroup/get/`, `/ad/get/`, `/report/integrated/get/`. TikTok đã có một số API `v2.0` với schema và phương thức khác; không đổi version hàng loạt mà chưa viết adapter.

Không giả định token luôn vô hạn: nếu nền tảng trả thời hạn thì backend lưu và kiểm tra thời hạn đó; token vẫn có thể bị thu hồi. Luồng organic TikTok sử dụng cơ chế/token khác và sẽ cần kết nối riêng khi triển khai chỉ số kênh/video thật.

Nguồn: [TikTok authorization](https://ads.tiktok.com/gateway/docs/index?doc_id=1738373141733378), [SDK chính thức](https://github.com/tiktok/tiktok-business-api-sdk), [So sánh reporting v1.3/v2.0](https://business-api.tiktok.com/portal/docs/run-a-synchronous-report/v2.0).

## 4. API của backend

Tất cả endpoint dưới `/api/connections` cần session của tài khoản Admin. Callback OAuth còn kiểm tra state, cookie và Admin khởi tạo. POST/DELETE cần cùng Origin và `X-CSRF-Token` lấy từ `/api/auth/me`. Khóa `CONNECTOR_ADMIN_KEY` không còn là Bearer token để bỏ qua đăng nhập. Xem [AUTH.md](./AUTH.md). OAuth state hết hạn sau 10 phút; restart backend xóa session/state nhưng không xóa token đã mã hóa.

| Method | Endpoint | Công dụng |
|---|---|---|
| GET | `/api/connections/status` | Cấu hình, tình trạng token, callback; không trả token/secret |
| POST | `/api/connections/{provider}/authorize` | Lấy URL cấp quyền và đặt cookie ràng buộc trình duyệt |
| GET | `/api/connections/{provider}/callback` | Callback xử lý state + code, lưu token và redirect |
| POST | `/api/connections/{provider}/test` | Kiểm tra đọc tài khoản thật |
| DELETE | `/api/connections/{provider}/disconnect` | Xóa token đã lưu cục bộ; không thu hồi grant trên nền tảng |
| GET | `/api/connections/{provider}/accounts` | Danh sách tài khoản quảng cáo |
| GET | `/api/connections/{provider}/campaigns?account_id=123` | Campaign |
| GET | `/api/connections/{provider}/adsets?account_id=123&campaign_id=456` | Adset/Adgroup, có thể lọc campaign |
| GET | `/api/connections/{provider}/ads?account_id=123&adset_id=789` | Ads, có thể lọc adset/adgroup |
| GET | `/api/connections/{provider}/insights?account_id=123&start=2026-11-01&end=2026-11-07&level=ad` | Báo cáo theo ngày, tối đa 31 ngày/lần |
| GET | `/api/connections/meta/pages` | Danh sách Page, cần quyền bổ sung |

`provider` là `meta` hoặc `tiktok`. ID luôn là chuỗi số, Meta bỏ tiền tố `act_` khi gửi `account_id`. `level`: `account`, `campaign`, `adset`, `ad`. Với TikTok, tên `adsets` của API nội bộ được chuyển thành `adgroup` của nền tảng.

Phân trang tại API Explorer: Meta trả `nextCursor`, gửi lại bằng `cursor`; TikTok trả `nextPage`, gửi lại bằng `page`. Các endpoint `/api/connections` chỉ đọc tối đa 100 dòng/trang; Explorer có nút **Trang tiếp**. Con số tài khoản ở nút kiểm tra là số trong trang đầu. Riêng tác vụ `/api/facebook/sync` đọc hết cursor trong giới hạn được mô tả ở FACEBOOK.md.

Dùng API Explorer sau khi đăng nhập Admin để đọc thử dữ liệu. Khi gọi bằng script, thực hiện `/api/auth/login`, giữ cookie session và dùng CSRF token cho thao tác ghi; không dùng ví dụ Bearer key cũ.

## 5. Quy ước dữ liệu thật

- `dataMode: live`, `provider`, `retrievedAt` luôn đi cùng kết quả API. API lỗi sẽ trả lỗi, không trả số mẫu.
- `account.currency` và `account.timezone` giữ nguyên nguồn. Chưa tự quy GMT+7/VND từ báo cáo ngày; không thể đổi ngày chính xác chỉ bằng sửa nhãn.
- `spend` là chi nền tảng báo, chưa cộng VAT/phí/tỷ giá. Ngân sách Meta giữ ở trường `dailyBudgetMinorUnits`/`lifetimeBudgetMinorUnits`; chưa chia 100 tùy tiện vì đơn vị tiền cần xử lý theo currency.
- `platformResults` giữ từng loại hành động/định nghĩa conversion của nền tảng; không cộng mọi action thành một số khách.
- `internalResults`, `closedCustomers`, `reconciledRevenue` là `null` cho đến khi nối CRM/đối tác, không coi là số 0.
- Attribution mặc định theo nền tảng. PMax/Smart+/loại chiến dịch ngoài cấu trúc cơ bản có thể cần endpoint hoặc trường bổ sung; chưa cam kết tương đương mọi màn hình trình quản lý gốc.

## 6. Lỗi và kiểm tra

| Mã lỗi | Xử lý |
|---|---|
| `ADMIN_NOT_CONFIGURED`, `VAULT_NOT_CONFIGURED` | Cấu hình khóa và khởi động lại |
| `APP_NOT_CONFIGURED` | Điền App ID/Secret |
| `NOT_CONNECTED` | Cấp quyền hoặc cấu hình token phía máy chủ |
| `INVALID_OAUTH_STATE` | Bắt đầu lại trên đúng trình duyệt; không copy callback sang trình duyệt khác |
| `REAUTHORIZE_REQUIRED` | Token hết hạn/bị vô hiệu hóa; cấp quyền lại |
| `PROVIDER_PERMISSION_DENIED`, `ACCOUNT_NOT_AUTHORIZED` | Kiểm tra quyền app và tài sản của người cấp quyền |
| `RATE_LIMITED` | Chờ và đọc lại; tránh gọi dồn nhiều tài khoản |
| `PROVIDER_ERROR` | Kiểm tra mã nền tảng trả về, version, loại chiến dịch và quyền app |
| `VAULT_DECRYPT_FAILED` | Khôi phục đúng khóa mã hóa; không ghi đè vault cũ |

Chạy `npm test`: kiểm tra vault, giả lập OAuth, chống replay/callback khác trình duyệt, đăng nhập, Origin/Host, lỗi token, phân trang và chuyển đổi schema. Các bài kiểm tra dùng upstream giả lập, không gọi API thật hoặc đọc khóa thật.

Sau khi có ứng dụng thật, nghiệm thu lần lượt: cấp quyền → danh sách tài khoản → campaign/adgroup/ad → báo cáo một ngày đối chiếu với trình quản lý → đọc trang tiếp → xử lý token bị thu hồi. Cần chuẩn bị thêm URL privacy policy, data deletion và thông tin xét duyệt theo yêu cầu từng nền tảng trước khi cấp quyền cho khách bên ngoài.
