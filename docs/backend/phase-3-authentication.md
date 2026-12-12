# Giai đoạn 3 Đăng nhập, phân quyền và bảo vệ tài khoản

Nhánh `phase/03-authentication-and-security`, bắt đầu sau giai đoạn 2 ngày 2026-12-03. Trạng thái rà soát ngày 2026-12-10: cả 10 task đã hoàn thành trong phạm vi backend dev. Phase 3 đã merge vào main ngày 2026-12-12. [Kế hoạch](../product/implementation-plan.md) giữ checkbox/tiến độ; [bản kê code](runtime-inventory.md) giữ danh sách routes/migration/scripts thực tế.

## Tổng quan hiện tại

| Task | Phạm vi runtime | Hợp đồng và bằng chứng |
| --- | --- | --- |
| 3.1 | Register và xác minh email một lần | Phần đăng ký/email bên dưới |
| 3.2–3.3 | JWT, sid, refresh rotation/replay, logout/logout-all | [JWT/session](jwt-sessions.md) |
| 3.4 | Password reset, thu hồi phiên và giữ yêu cầu MFA | [Password reset](password-reset.md) |
| 3.5 | Role/capability/ownership guard, staff không release mẫu | [Authorization](authorization.md) |
| 3.6 | WebAuthn MFA login, pending không có business token | [MFA login](webauthn-login.md) |
| 3.7 | Customer enrollment, bootstrap admin và support recovery | [Enrollment](passkey-enrollment.md), [bootstrap/recovery](mfa-bootstrap-recovery.md) |
| 3.8 | One-use reauth, thêm/thu hồi passkey, đổi mật khẩu | [Reauth](reauthentication.md) |
| 3.9 | Owner session list/revoke, audit và notification outbox | [Session management](session-management.md) |
| 3.10 | Kiểm thử bảo mật và phân quyền trên backend dev | [Ma trận nghiệm thu](#ma-tran-310) |

Chưa có recovery codes, CRUD quản trị, card/media/billing/analytics. SendGrid thật, frontend/hardware passkey, staging/production chưa nghiệm thu. Có schema/API thiết kế không đồng nghĩa endpoint đã mở.

<a id="ma-tran-310"></a>

## Ma trận nghiệm thu task 3.10

| Điều kiện | Kết quả cần đạt | Bài kiểm thử |
| --- | --- | --- |
| JWT sai hoặc hết hạn | Từ chối chữ ký sai, issuer/audience sai và token ký đúng nhưng đã qua `exp`, kể cả khi tuổi token dưới 10 phút. | [JWT codec](../../tests/auth-session.test.mjs) |
| MFA bắt buộc và challenge dùng một lần | Trước MFA, admin/staff chưa nhận JWT hoặc refresh cookie. Hai lần xác minh cùng assertion chỉ một lần thành công. Challenge hết hạn và assertion sai origin/RP bị từ chối. | [WebAuthn login](../../tests/integration/mfa.test.mjs) |
| Refresh đồng thời và sid bị thu hồi | Hai request dùng cùng refresh cookie nhận 200 và 401. Sau khi phát hiện replay, access token vừa cấp bị từ chối và số refresh token còn dùng được của phiên bằng 0. | [Session rotation](../../tests/integration/sessions.test.mjs) |
| CSRF | Login từ origin ngoài allowlist bị từ chối. Logout chỉ có cookie trả 403 và phiên vẫn hoạt động. Logout hợp lệ thu hồi phiên. | [Browser auth](../../tests/auth-session.test.mjs), [logout](../../tests/integration/sessions.test.mjs) |
| Thay role | Sau khi chuyển customer sang staff rồi trả về customer trong DB, access token ban đầu vẫn nhận 401. Staff đã qua MFA được vào khu vực admin nhưng guard chặn quyền release mẫu. | [Identity change](../../tests/integration/sessions.test.mjs), [staff policy](../../tests/integration/mfa.test.mjs) |
| Quyền sở hữu | Guard cho phép chủ sở hữu, trả 404 cho người khác kể cả khi body khai ID của chủ sở hữu. API quản lý phiên cũng kiểm tra owner khi thu hồi. | [Ownership guard](../../tests/integration/authorization.test.mjs), [owner sessions](../../tests/integration/session-management.test.mjs) |

Ngày 2026-12-10, `npm run check:config` và `npm run check` đạt với 46 unit test. Suite integration đạt 94 test/subtest trên PostgreSQL và Redis trong Docker Compose riêng. MFA dùng passkey kiểm thử và xác minh chữ ký qua backend. Ca kiểm thử release mẫu dùng route kiểm thử gọi guard của ứng dụng.

## Đăng ký và xác minh email — task 3.1

- POST `/api/v1/auth/register`: email/password/display_name, từ chối role/status/field lạ. Server tạo customer, mật khẩu tối thiểu 15/tối đa 128 ký tự, không cắt ngắn. Response 201 chung `data.status=verification_pending`, kể cả email đã tồn tại; không trả user ID, token hoặc hash.
- POST `/api/v1/auth/verify-email`: token 256 bit ngẫu nhiên, dùng một lần trong 30 phút; thành công 204, sai/hết hạn/đã dùng 400 AUTH_TOKEN_INVALID. Hai request đồng thời chỉ một thành công; user suspended không được xác minh.
- Migration 002 tạo users/auth_tokens/email intents; 003 tách sending lease; 004 thêm sessions/refresh; 005–012 bổ sung reset/MFA/setup/reauth/session management. users.free_template_id và FK template vẫn thuộc module danh mục/quyền thương mại. Số file/bảng SQL hiện tại ở [bản kê](runtime-inventory.md), không suy từ toàn bộ schema thiết kế.
- Register ghi user, hash token, ciphertext email và outbox cùng transaction; failure rollback toàn bộ. Chưa có resend xác minh hoặc UI frontend; login/JWT hiện có cho customer verified. Đường dẫn `/auth/verify-email#token=...` là contract frontend cần tích hợp.

## Mật khẩu và email

Dùng scrypt built-in Node với N=131072, r=8, p=1, salt ngẫu nhiên 16 byte, output 64 byte. Lựa chọn này giữ runtime không phụ thuộc native addon; thông số theo [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Tối đa 2 tác vụ hash/verify đồng thời mỗi process, vượt tải trả 503; không xếp hàng password vô hạn. Không dùng SHA-256 làm password hash; SHA-256 chỉ dùng cho token entropy cao.

Payload email dùng AES-256-GCM, nonce mới mỗi intent, AAD gắn intent/user/purpose; token thô không vào Redis/outbox/log. Worker đọc payload mã hóa ngắn hạn từ PostgreSQL, xóa ciphertext khi terminal hoặc hết hạn; expired payload cleanup chạy mỗi tick kể cả provider đang disabled. Thay key phải drain/expire payload cũ trước; hiện chưa có keyring nhiều version, đổi key sớm làm intent cũ không giải mã được và fail closed.

Gateway email tách riêng factory (`src/gateways/email.ts`) và các adapter theo provider (`src/gateways/email/sendgrid.ts`, `src/gateways/email/resend.ts`, helper `http.ts`). Các adapter dùng fetch với timeout 5 giây và chặn redirect; SendGrid 202 và Resend 200/201 là accepted, chưa phải delivered. Resend gửi thêm `Idempotency-Key` theo message ID nội bộ. 429 retry có durable backoff 5–300 giây (mặc định 30 giây khi thiếu Retry-After), tối đa 5 lần; kết quả không rõ ghi unknown, không gửi lại hoặc failover tự động. Khi process chết sau khi đánh dấu sending, hết lease sẽ chuyển unknown thay vì gửi lại. Cần bổ sung luồng resend có kiểm soát ở phần auth tiếp theo; chưa có thao tác replay unknown công khai.

Network provider email luôn ngoài row-lock transaction. Worker chỉ nhận outbox ID; external handler tự claim/finalize bằng transaction ngắn và attempt ID. Không đưa provider I/O vào processOutbox SQL handler.

## Cấu hình local khi cần thử provider thật

`.env.example` chỉ có giá trị rỗng/an toàn; không đọc hoặc thay `.env` thật trong bước phát triển. Khi chủ dự án tự cấu hình, Node local hỗ trợ:

```dotenv
EMAIL_PROVIDER=sendgrid # hoặc resend
EMAIL_FROM_ADDRESS=
EMAIL_ACTION_BASE_URL=
SENDGRID_API_KEY=
RESEND_API_KEY=
EMAIL_PAYLOAD_KEY=
```

EMAIL_PAYLOAD_KEY là 32 byte ngẫu nhiên, base64 chuẩn. `SENDGRID_API_KEY_FILE`, `RESEND_API_KEY_FILE` và `EMAIL_PAYLOAD_KEY_FILE` cũng được hỗ trợ thay giá trị inline; không khai cả hai cách cho một secret và chỉ đọc key đúng theo `EMAIL_PROVIDER` đã chọn. EMAIL_ACTION_BASE_URL là origin frontend chính xác, không path/query/fragment; HTTPS ngoài local/test. From phải là sender/domain đã xác minh; API key chỉ có quyền gửi email theo [SendGrid](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send) hoặc [Resend](https://resend.com/docs/api-reference/emails/send-email).

Mặc định EMAIL_PROVIDER=disabled; register trả 503 khi thiếu email hoặc DB, không tạo account giả thành công. Compose không tự đọc .env thật và giữ email disabled; muốn thử thật trong Docker cần override môi trường/mount secret riêng cho cả API/worker. Chưa có credential, sender hoặc địa chỉ nhận test được chỉ định, nên chưa gửi thư thật.

## Kiểm thử và phạm vi tiếp theo

Mốc task 3.1 ban đầu có 31 unit tests và 14 integration test/subtest; task 3.2–3.3 ngày 2026-12-04 có 35 unit/26 integration theo [JWT/session](jwt-sessions.md). Đây là bằng chứng lịch sử. Mốc task 3.9 ngày 2026-12-08 có 46 unit/94 integration test/subtest trên Docker cô lập và smoke HTTP/worker. Gateway vẫn fake có kiểm soát, không gọi SendGrid thật; rà soát docs ngày 2026-12-10 không phải một lần chạy integration mới.

Chạy bộ kiểm tra theo [Docker](docker.md). Authorization, MFA, bootstrap/recovery, reauth và owner session management đã có đến 3.9; kết quả kiểm thử tổng thể ở [ma trận 3.10](#ma-tran-310). Admin/staff không được cấp token trước MFA. Chưa sẵn sàng phục vụ production.

Task 3.4 đã có [reset mật khẩu](password-reset.md); MFA vẫn bắt buộc theo policy.

Task 3.7 bổ sung [bootstrap admin đầu tiên và recovery qua hỗ trợ](mfa-bootstrap-recovery.md), capability setup một lần, trạng thái pending, audit và thông báo qua gateway. Task 3.8 nối [reauth một lần](reauthentication.md) với thêm/thu hồi passkey và đổi mật khẩu, bảo vệ payload bằng HMAC secret chỉ ở API, SQL provenance/TTL/attempts và invalidation. Task 3.9 bổ sung [owner session list/revoke, audit và notification](session-management.md) cho login/logout/logout-all/replay/reset; recovery codes và commerce action chưa mở.
