# Đăng ký passkey đầu tiên — task 3.7

Ngày 2026-12-05 triển khai enrollment đầu tiên cho customer đã xác minh email, chưa bật MFA và chưa từng có credential. Task 3.7 bổ sung [bootstrap admin và recovery qua hỗ trợ](mfa-bootstrap-recovery.md); task 3.8 thêm [thiết bị bằng generic reauth](reauthentication.md) với luồng riêng gắn grant/sid và không fallback password-only.

## Contract runtime

Cả hai endpoint yêu cầu Bearer JWT của phiên còn hiệu lực, Origin nằm trong allowlist WebAuthn, Content-Type application/json và X-CSRF-Protection: 1. RP/origin/user ID lấy từ cấu hình và identity server, không từ payload client. Rate limit nhóm auth dùng Redis; dependency lỗi thì từ chối.

1. POST /api/v1/auth/mfa/registration-options nhận password và label tùy chọn (1–100 ký tự, mặc định Passkey). Backend xác thực lại password bằng scrypt, khóa user → session, kiểm tra lại password/role/status/email và lịch sử credential trước khi tạo challenge. Response 200 data gồm challenge_id, enrollment_token, public_key là WebAuthn creation options.
2. Frontend chuyển public_key sang WebAuthn browser API bằng cơ chế serialize/deserialize tương ứng; gửi RegistrationResponseJSON về POST /api/v1/auth/mfa/registration-verifications cùng challenge_id/enrollment_token và **đúng phiên đã tạo options**. Không gửi password lần nữa tại bước này.
3. Backend dùng @simplewebauthn/server 14.1.0 xác minh challenge/origin/RP, UP/UV và thuật toán ES256/RS256. ID credential phải canonical base64url, id/rawId khớp credential được parser xác minh. Attestation none; không tuyên bố xác minh nguồn gốc phần cứng.
4. Thành công trả 201 data gồm credential.id/label và reauthentication_required=true, xóa refresh cookie; không cấp JWT mới. Transaction ghi public key COSE, bật MFA và trigger thu hồi **mọi** session/refresh/challenge cũ. Frontend quay lại login; password chỉ đưa tới pending MFA, assertion hợp lệ mới cấp token.

Challenge có hạn 5 phút, tối đa 5 lần xác minh sai; challenge mới thay challenge pending cũ. enrollment_token ngẫu nhiên 256 bit, chỉ lưu SHA-256 trong DB; frontend giữ tạm trong memory, không log/lưu dài hạn. Token này nhìn thấy được trong browser và chỉ có quyền xác minh đúng challenge, không phải secret ẩn hoặc JWT.

## Toàn vẹn và từ chối bypass

Migration 007 thêm purpose enroll, session_id và credential_label vào mfa_challenges. Composite FK(session_id,user_id) ngăn challenge dùng session của user khác. CHECK bắt buộc enroll có session/label, login không có; login verifier chỉ nhận purpose login. Challenge giữ role/password fingerprint/origin/RP do server chốt.

Verification khóa user → session → challenge và kiểm tra lại policy trong transaction. Attempt sai được commit; hai request đồng thời chỉ tạo một credential. Unique credential_id toàn hệ thống ngăn gắn cùng credential sang tài khoản khác; conflict không bật MFA. Password/role/status thay đổi hoặc logout làm proof/phiên cũ không sử dụng được.

Account đã bật MFA hoặc có bất kỳ lịch sử credential, kể cả revoked, không được dùng enrollment đầu tiên. Admin/staff không được lấy phiên password-only để vào flow này. Với identity hợp lệ nhưng không thuộc policy, trả 403 MFA_ENROLLMENT_REQUIRES_RECOVERY; cấu hình WebAuthn không phù hợp trả 403 MFA_UNAVAILABLE. Proof sai/hết hạn/sai phiên/capability trả 401 MFA_VERIFICATION_FAILED; JWT đã bị thu hồi trả 401 theo session policy.

## Kiểm chứng và phần còn lại

Integration test chạy trong database Docker riêng, dùng attestation none chuẩn CBOR và khóa P-256 trong memory qua verifier thật; sau enrollment đăng nhập bằng assertion ký thật. Kiểm tra concurrent/replay, session/user/purpose/capability binding, password change, expiry, UV/origin/RP, attempt cap, lịch sử revoked, duplicate credential và composite FK. Không tạo user hoặc credential trong database local thật.

Chưa nghiệm thu trình duyệt/passkey hardware hoặc UI. [Bootstrap/recovery](mfa-bootstrap-recovery.md) hiện dùng capability vận hành/hỗ trợ một lần, WebAuthn và audit. [Thêm thiết bị/revoke](reauthentication.md) dùng generic WebAuthn reauth ở task 3.8; first enrollment không nhận challenge của luồng additional-device. Không sử dụng việc sửa DB thủ công như API recovery.

Nghiệm thu phần customer enrollment ngày 2026-12-05: check:config/check đạt, 39 unit tests và 50 integration test/subtest đạt; API/worker chạy local sau migration 007, PostgreSQL/Redis/API healthy. Đã generate schema và xuất lại ảnh; sơ đồ giữ các cột chính nên ảnh không đổi. Chưa chạy CI remote.

Trạng thái cập nhật ở [kế hoạch](../product/implementation-plan.md); luồng đăng nhập tiếp theo tại [WebAuthn MFA login](webauthn-login.md).
