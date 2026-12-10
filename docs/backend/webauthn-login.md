# WebAuthn MFA login — task 3.6

Ngày 2026-12-04 triển khai xác minh MFA bằng @simplewebauthn/server 14.1.0 theo [tài liệu chính thức](https://simplewebauthn.dev/docs/packages/server). Không tự viết thuật toán xác minh assertion. Đây là login cho account đã có passkey tin cậy; [enrollment/bootstrap/recovery](mfa-bootstrap-recovery.md) đã có ở task 3.7 và [thêm thiết bị qua reauth](reauthentication.md) ở 3.8. Không có luồng tự thêm credential admin bằng password-only.

## Luồng API

POST /api/v1/auth/login vẫn kiểm tra Origin/CSRF/JSON, password, user active và verified. Customer chưa bật MFA tiếp tục nhận token như trước. Với admin/staff hoặc customer đã bật MFA:

- Chỉ khi mfa_enabled=true, có credential active đúng RP và WebAuthn đã cấu hình mới trả 202 với data.status=mfa_required, challenge_id, login_token và public_key request options.
- Pending không có access JWT, refresh cookie hoặc session business. login_token là capability ngẫu nhiên 256 bit, DB chỉ giữ hash; frontend giữ tạm trong memory, không lưu/log như JWT.
- Challenge hết hạn sau 5 phút, tối đa 5 lần thử; challenge mới làm challenge pending cũ mất hiệu lực.
- POST /api/v1/auth/mfa/login-verifications nhận challenge_id/login_token và response WebAuthn của trình duyệt, có cùng Origin/CSRF/JSON policy.
- Backend khóa user → challenge → credential; kiểm tra deadline, purpose login, role/password snapshot, credential ownership, RP/origin, signature, UP/UV, userHandle nếu có, counter và device type. Thành công consume một lần, cập nhật counter và tạo session/refresh trong cùng transaction.

Session lưu mfa_verified_at và mfa_credential_id, password_verified_at giữ thời điểm password proof ban đầu. JWT/refresh chỉ được phát hành sau commit. Hai verification đồng thời chỉ một thành công. Refresh không làm mới mức MFA hoặc thời gian proof.

## Bảo vệ dữ liệu

Credential chỉ lưu public key COSE, không lưu private key. Identity credential/user/RP/public key/device type bất biến; counter không được giảm, revoked không được kích hoạt lại. User identity/password/MFA thay đổi vô hiệu challenge; revoke credential thu hồi session/refresh và challenge. Các bảng setup/support/reauth của task 3.7–3.8 đã nối identity/session/credential invalidation; task 3.9 bổ sung permanent session revocation và invalidation proof cùng sid.

Guard và refresh yêu cầu credential của session còn active. Role/assurance đọc từ DB, không từ response mfa=true, header hoặc JWT role tự khai. Staff sau MFA vào admin theo capability nhưng vẫn không được templates.release hoặc cấp quyền admin để lách release.

## Cấu hình dev

WEBAUTHN_RP_ID là hostname RP, không URL. Khi bỏ trống, MFA login bị chặn; không có fallback password-only cho account cần MFA. Origin WebAuthn lấy từ AUTH_ALLOWED_ORIGINS và lọc theo RP; không nhận RP/origin cấu hình tùy ý từ client.

Docker local mặc định WEBAUTHN_RP_ID=localhost, nên frontend WebAuthn cần dùng http://localhost:5173 (hoặc origin localhost thực tế đã allowlist). 127.0.0.1 là hostname khác, không tự được coi là localhost. Domain staging/production, secure context và khả năng WebAuthn của trình duyệt phải kiểm tra trước phát hành.

Không tự seed credential/user admin vào database dev. Test dùng database riêng, khóa P-256 sinh trong memory và authenticator mô phỏng ký assertion thật; verifier thư viện thật kiểm tra chữ ký, không fake kết quả verified=true. Chưa nghiệm thu trình duyệt/hardware passkey hay xây UI frontend. Có [enrollment đầu tiên cho customer](passkey-enrollment.md) và [bootstrap/recovery qua hỗ trợ](mfa-bootstrap-recovery.md). Tài khoản pending setup không được cấp business session trước khi đăng ký passkey và login lại.

Mốc nghiệm thu task 3.6 ngày 2026-12-04: 39 unit tests và 44 integration test/subtest đạt; API/worker local healthy với 6 migration. Credential userHandle nếu có dùng UUID user dạng UTF-8, encode base64url; registration phải dùng cùng user ID server này.
