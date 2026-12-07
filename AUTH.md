# Đăng nhập và phân quyền workspace

Backend hiện có tài khoản riêng, session cookie và quyền truy cập được kiểm tra tại API. Bộ chọn vai trò trên GitHub Pages chỉ là trải nghiệm với dữ liệu mẫu, không phải đăng nhập thật.

## Khởi tạo Admin đầu tiên

1. Chạy `npm start` và mở http://127.0.0.1:3080/login.html.
2. Nếu chưa có tài khoản, trang hiển thị **Thiết lập workspace**.
3. Tự chọn tên, email và mật khẩu Admin (12–128 ký tự).
4. Nhập `AUTH_BOOTSTRAP_KEY` trong `.env`; nếu để trống thì dùng `CONNECTOR_ADMIN_KEY` đã có. Không chia sẻ khóa này cho thành viên thông thường.
5. Tài khoản đầu tiên được tạo một lần. Sau đó chỉ Admin đã đăng nhập mới tạo được thành viên.

Không có email/mật khẩu mặc định. Không có đăng ký công khai. Nếu chưa có khóa, chạy `node scripts/generate-connector-keys.mjs` và lưu kết quả vào `.env` theo hướng dẫn API.

## Các vai trò trong giao diện hiện tại

| Vai trò | Quyền |
|---|---|
| Admin | Toàn bộ màn hiện có, quản lý thành viên/phạm vi, API thật và xuất báo cáo |
| Leader MKT | Báo cáo MKT, nền tảng, phễu, cảnh báo, tài chính và xuất; không quản trị tài khoản/kết nối API |
| Media Buyer | Luồng Ads, dữ liệu tài sản được giao, phễu tương ứng; tài chính chỉ số dư; không xuất báo cáo |
| Social | Luồng Social, tài sản được giao, nội dung và phễu tương ứng; tài chính chỉ số dư; không xuất báo cáo |
| Sale / CSKH | Không được đọc báo cáo MKT/tài chính. Màn thông báo riêng vì module khách liên hệ chưa có trong giao diện mới |
| Kế toán | Tổng quan và tài chính; không đọc chi tiết campaign/ad/phễu; được xuất khu vực có quyền |
| BOD | Báo cáo tổng hợp, kênh, sản phẩm; không nhận chi tiết campaign/adset/ad/creative, tài khoản quảng cáo hoặc ID phễu; ưu tiên ROAS đã đối soát |

Ma trận bám đặc tả ở phạm vi màn đã triển khai. Đây chưa phải việc bổ sung toàn bộ module còn thiếu trong file MD (CRM, duyệt phễu, ngân sách chỉnh sửa, tài nguyên...). Quyền ghi cho các module chưa có chưa được triển khai.

## Quản lý thành viên

Admin vào **Người dùng & quyền**:

- Tạo tài khoản với email, vai trò, mật khẩu tạm thời và phạm vi.
- Chọn sản phẩm, tài khoản quảng cáo và Page/kênh được giao. `Tất cả` có nghĩa toàn bộ phạm vi của nhóm; không chọn tài sản nào nghĩa là chưa được giao tài sản.
- Với Media Buyer/Social, tài khoản và kênh mặc định chưa được giao; Admin chọn cụ thể trước khi sử dụng. Luồng Ads/Social vẫn bị ràng buộc theo vai trò.
- Đặt lại mật khẩu bằng cách điền mật khẩu tạm thời mới; để trống khi chỉ sửa quyền.
- Bỏ chọn **Tài khoản đang hoạt động** để khóa.
- Tài khoản mới/đặt lại mật khẩu phải đổi mật khẩu trước khi đọc dữ liệu.
- Đổi quyền, phạm vi, mật khẩu hoặc khóa tài khoản sẽ thu hồi phiên của tài khoản đó; thay đổi có hiệu lực ở yêu cầu tiếp theo.
- Không được khóa hoặc hạ quyền Admin đang hoạt động cuối cùng.

Phạm vi tài sản gồm dữ liệu mẫu và TKQC/Page Facebook thật sau khi Admin phát hiện tài sản. Có thể gán các ID thật trong Người dùng & quyền; backend lọc đồng thời sản phẩm, tài sản và luồng. Admin quản trị kết nối/đồng bộ/import; thành viên chỉ xem dữ liệu Facebook đã đồng bộ trong phạm vi được giao. Xem [FACEBOOK.md](./FACEBOOK.md).

## Lưu trữ và phiên đăng nhập

- Mật khẩu lưu bằng scrypt với salt ngẫu nhiên; không ghi mật khẩu vào Audit Log.
- User, phạm vi và nhật ký ở `AUTH_STORE_PATH`, mặc định `.local-data/users.json`, đã ignore khỏi Git.
- Session là token ngẫu nhiên, cookie `HttpOnly`, `SameSite=Lax`, `Secure` khi PUBLIC_BASE_URL là HTTPS. Không dùng localStorage để lưu session hoặc mật khẩu.
- Session tối đa 8 giờ, hết hạn sau 30 phút không có request. Restart backend sẽ đăng xuất các session hiện có.
- API ghi yêu cầu đúng Origin và `X-CSRF-Token`; vai trò/phạm vi lấy từ tài khoản phía máy chủ, không lấy từ `?role=`.
- Giới hạn thử đăng nhập sai; không phân biệt lỗi email không tồn tại và mật khẩu sai.
- Nhật ký lưu tối đa 2.000 thao tác; giao diện Admin hiển thị 100 mục gần nhất, bao gồm tạo/sửa tài khoản, đăng nhập/đăng xuất, đổi mật khẩu và thao tác xuất được hỗ trợ.

Đây là lưu trữ cho một tiến trình/workspace. Khi dùng nhiều instance cần chuyển user/session/rate-limit/state sang kho dùng chung. Chưa có email khôi phục mật khẩu, SSO hoặc MFA; người dùng quên mật khẩu liên hệ Admin để đặt lại.

## API

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/api/auth/status` | Công khai; chỉ cho biết có cần tạo Admin đầu tiên không |
| POST | `/api/auth/bootstrap` | Chỉ lần đầu, cần khóa thiết lập và cùng Origin |
| POST | `/api/auth/login` | Email/mật khẩu, cùng Origin |
| GET | `/api/auth/me` | Session hợp lệ; trả profile, quyền và CSRF token |
| POST | `/api/auth/logout` | Session + CSRF |
| POST | `/api/auth/password` | Session + CSRF, mật khẩu hiện tại/mật khẩu mới |
| POST | `/api/auth/exports` | Session + CSRF + quyền xuất khu vực; ghi nhật ký |
| GET / POST | `/api/users` | Admin; POST cần CSRF |
| PATCH | `/api/users/{id}` | Admin + CSRF |
| GET | `/api/users/catalog` | Admin; danh mục vai trò/phạm vi |
| GET | `/api/users/audit` | Admin |
| GET | `/api/meta`, `/api/report` | Session, kiểm tra màn và lọc dữ liệu theo phạm vi |
| `/api/connections/*` | API Facebook/TikTok | Admin; thao tác ghi cần CSRF. Callback kiểm tra state và tài khoản Admin khởi tạo |

Khóa quản trị connector cũ không còn là Bearer token để bỏ qua đăng nhập. `/api/connections/session` không tạo session bằng khóa nữa. Đọc [API-CONNECTIONS.md](./API-CONNECTIONS.md) để cấu hình ứng dụng nền tảng.

## GitHub Pages

Trang `/login.html` trên Pages giải thích chế độ demo và dẫn về POC. Các vai trò có thể được chọn để xem trước bố cục/quyền, nhưng dữ liệu mẫu vẫn là công khai. User store, password hash, session và token thật không được đưa vào bản build.

Để cho khách/thành viên đăng nhập thật, triển khai Node backend trên HTTPS và mount private persistent volume; không chỉ dùng GitHub Pages.

## Kiểm tra

`npm test` kiểm tra đăng nhập, scrypt, CSRF/Origin, chống giả vai trò bằng query, phạm vi sản phẩm/tài sản, BOD, khóa/thu hồi phiên, đổi mật khẩu, Admin cuối cùng, rate limit và lưu dữ liệu. Test dùng store riêng trong bộ nhớ hoặc thư mục tạm, không tạo tài khoản trong workspace thật.

`python test/auth_browser.py` kiểm tra luồng thiết lập, tạo thành viên, đổi mật khẩu bắt buộc, phân quyền UI và khóa phiên qua trình duyệt. Cần Microsoft Edge và Python Playwright.

Nguồn thuật toán mật khẩu: [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [Node.js crypto.scrypt](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback).
