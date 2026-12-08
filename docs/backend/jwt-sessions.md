# Login JWT và refresh session

Triển khai task 3.2–3.3 ngày 2026-12-04 trên nhánh `phase/03-authentication-and-security`. Task 3.6 đã bổ sung [MFA login](webauthn-login.md) cho credential đã enroll tin cậy: chỉ cấp token sau assertion hợp lệ. Chưa cấu hình/enroll thì tài khoản cần MFA vẫn trả 403. Enrollment/bootstrap/recovery còn ở task 3.7.

## Endpoint hiện có

| Endpoint | Điều kiện | Kết quả |
| --- | --- | --- |
| POST /api/v1/auth/login | Origin allowlist, JSON, X-CSRF-Protection: 1, email/password | Access JWT trong data và refresh cookie HttpOnly |
| GET /api/v1/auth/me | Authorization: Bearer token | Projection user từ DB, không tin role trong token |
| POST /api/v1/auth/refresh | Origin/CSRF/JSON và refresh cookie | Rotate token một lần, access mới; replay thu hồi session |
| POST /api/v1/auth/logout | Origin/CSRF/JSON và refresh cookie nếu có | 204, thu hồi session và xóa cookie; không cần access còn hạn |
| POST /api/v1/auth/logout-all | Bearer của session còn hợp lệ | 204, thu hồi mọi session của đúng user |

Login/refresh/logout gửi body JSON; refresh/logout dùng `{}` và không nhận refresh token trong body hoặc URL. Cookie không thay Bearer cho /me hoặc API nghiệp vụ. CORS chỉ allow GET/POST/OPTIONS và các header hiện cần; bổ sung method/header khác khi module tương ứng triển khai, không dùng wildcard.

## JWT và session

Dùng jose 6.2.19, pin lockfile theo [API chính thức](https://github.com/panva/jose). JWT RS256 có typ=ecards-access+jwt, kid cố định từ key cấu hình, sub/sid/jti UUID, issuer/audience/iat/exp bắt buộc. TTL tối đa 600 giây, không vượt session; chữ ký/alg/type/kid/claim/hạn được kiểm tra. Không lấy key từ jku/jwk/x5u hoặc URL trong token.

Mỗi request Bearer kiểm tra DB: session chưa revoke/chưa hết hạn, user active/verified, role khớp auth_role và policy MFA. DB lỗi trả 503, không bỏ qua kiểm tra quyền. Session tuyệt đối 7 ngày; refresh không kéo dài expires_at, password_verified_at hoặc MFA. Không lưu access token thô trong DB hoặc refresh token thô ngoài cookie/memory khi trả response.

Migration 004 thêm sessions/refresh_tokens; composite FK ràng buộc parent cùng session và refresh expiry bằng session expiry, partial unique giữ một token chưa used/revoked. Transaction rotation khóa user → session → token, consume parent rồi tạo đúng một successor. Khi phát hiện replay, ghi revoke trong transaction rồi mới trả 401; không throw làm rollback mất việc thu hồi. Refresh đồng thời có thể khiến cả session bị thu hồi theo policy strict; frontend phải single-flight và không retry token cũ sau khi mất response.

Trigger users thu hồi session/refresh khi đổi role, status, password hash, MFA hoặc email; cũng thu hồi khi bỏ xác minh email. Đổi giá trị về như cũ không phục hồi token đã revoke. [Reset mật khẩu](password-reset.md) và [quản lý phiên/audit/notification](session-management.md) đã triển khai; endpoint quản trị còn tiếp tục. Trigger này là cơ chế toàn vẹn bổ sung, không thay authorization.

## Cấu hình và Docker

Node trực tiếp mặc định AUTH_ENABLED=false; muốn bật cần AUTH_PRIVATE_KEY_FILE, AUTH_PUBLIC_KEY_FILE và AUTH_ALLOWED_ORIGINS. Hai key phải là RSA khớp nhau, ít nhất 2048 bit; cũng hỗ trợ AUTH_PRIVATE_KEY/AUTH_PUBLIC_KEY inline khi hạ tầng inject secret, không khai inline và file đồng thời. AUTH_ISSUER, AUTH_AUDIENCE, AUTH_KEY_ID có mặc định theo môi trường.

Docker local: chạy `node scripts/docker-local.mjs` tạo cặp RSA 3072 bit trong `.docker-local/` nếu chưa có, không ghi đè key hiện tại. Chỉ API mount key và bật auth; worker không được mount signing key. Private key không vào Git hoặc build context. Hiện hỗ trợ một key pair; thay key/kid sẽ vô hiệu token cũ, chưa có multi-key rotation.

Compose mặc định allowlist http://localhost:5173 và http://127.0.0.1:5173; đây là cấu hình dev có thể đổi bằng AUTH_ALLOWED_ORIGINS theo origin frontend thực tế. Dùng nhất quán hostname frontend/API. Cookie local tên ecards_refresh, HttpOnly/Path=/SameSite=Lax; staging/production dùng __Host-ecards_refresh và Secure, HTTPS origin bắt buộc. Cross-site SameSite=None chưa hỗ trợ.

Linux host có UID/GID khác 1000 đặt DOCKER_RUNTIME_UID/DOCKER_RUNTIME_GID bằng user sở hữu file secret để container không cần world-readable credential. Workflow CI đặt hai biến này từ runner; chưa xác nhận CI remote đạt. Quyền DB/bootstrap và Redis ACL production vẫn thuộc release gates.

## Kiểm thử và giới hạn

Kết quả ngày 2026-12-04: 35 unit tests và 26 integration test/subtest đạt trong Docker, check config/docs/structure/lint/schema đạt. Stack local đã áp dụng 4 migration; không tạo tài khoản mẫu hoặc để lại database test. SendGrid vẫn chưa gửi thư thật.

Unit: key/config/origin, signature/alg/issuer/audience/TTL/type/kid/ID, CSRF/preflight và DB outage. Integration: login, cookie privacy, tài khoản chưa verify/MFA bị chặn, rotation/replay/refresh đồng thời, logout/logout-all, session hết hạn và trigger revoke khi role/status/password/MFA đổi rồi đổi lại. Tất cả user/session fixture chỉ trong database test riêng, không tạo tài khoản mẫu trên ecards_local.

Sau mốc kiểm chứng trên đã bổ sung [password reset](password-reset.md), [WebAuthn](webauthn-login.md), [bootstrap/recovery](mfa-bootstrap-recovery.md), [reauth](reauthentication.md) và [session list/revoke/audit/notification](session-management.md); admin/staff chỉ nhận phiên sau MFA. Chưa có UI login/refresh/quản lý thiết bị, resend verification hoặc nghiệm thu SendGrid thật. Kiểm thử bảo mật tổng thể và các API quản trị tiếp tục theo [kế hoạch](../product/implementation-plan.md); chưa sẵn sàng production.
