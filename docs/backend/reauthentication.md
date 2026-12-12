# Xác thực lại và quản lý passkey — task 3.8

Phạm vi backend/dev trên nhánh phase 3: reauth một lần cho thêm passkey, thu hồi passkey và đổi mật khẩu khi đã đăng nhập. Đây là phần tiếp theo của [MFA bootstrap/recovery](mfa-bootstrap-recovery.md); [session management](session-management.md) đã có ở task 3.9, recovery codes và các hành động thương mại chưa được mở. Không suy ra một endpoint đã hoạt động chỉ vì có trong [thiết kế API](../product/api.md).

## Cấu hình

JWT/database/origin theo [JWT/session](jwt-sessions.md). WebAuthn dùng RP/origin theo [MFA login](webauthn-login.md). Thêm `REAUTH_BINDING_SECRET` hoặc `REAUTH_BINDING_SECRET_FILE`, tối thiểu 32 ký tự ngẫu nhiên độc lập với JWT và rate-limit key. Không cấu hình cả giá trị lẫn file. Thiếu secret thì reauth và các consumer trả 503; các chức năng auth khác không tự bị bật/tắt theo secret này.

`npm run dev` tự tạo `.docker-local/reauth-binding-key` nếu thiếu, giữ nguyên khi chạy lại và mount read-only chỉ vào API. Worker/migrate không được nhận secret này. Chạy Node trên host thì cấu hình trong `.env`; không đưa giá trị vào frontend, Git hoặc image. Xoay key làm challenge/grant cũ không sử dụng được; FE phải xin proof mới. Secret không phải tham số FE tự sinh hoặc che trong DevTools.

## Hợp đồng HTTP

Các POST/DELETE dưới đây yêu cầu JWT Bearer, origin trong allowlist, `Content-Type: application/json`, `X-CSRF-Protection: 1`; request nhạy cảm fail closed nếu Redis limiter không hoạt động. Access JWT được gửi trong header, refresh cookie vẫn HttpOnly theo cấu hình hiện có.

1. Gửi `POST /api/v1/auth/reauth/options` với `{action, resource_id, payload}`. Chỉ chấp nhận ba action trong bảng; field lạ bị từ chối. Backend đọc `mfa_version` hiện tại, trả `resource_version` dạng chuỗi số nguyên cùng `challenge_id`, `challenge_token`, `method` và `public_key` nếu cần WebAuthn.
2. Gửi `POST /api/v1/auth/reauth/verifications` với `challenge_id`, `challenge_token` và đúng một trong `password` hoặc `response` WebAuthn. Password ở bước này là mật khẩu hiện tại; mật khẩu trong intent là giá trị mới. Backend quyết định method, FE không được hạ xuống password. Response chứa `reauth_token`, action/resource/version và expires_at; không cấp JWT hoặc gia hạn sid.
3. Gửi token trong `X-Reauth-Token` tới consumer tương ứng, giữ đúng payload/version. Token không thay JWT/CSRF. Không lưu lâu trong localStorage hoặc đưa vào URL.

| Action | resource_id / payload khi xin reauth | Consumer |
| --- | --- | --- |
| `mfa.credentials.add` | UUID user hiện tại / `{label}` | POST `/api/v1/me/mfa/credentials/registration-options` với `{label,version}`, rồi POST `/registration-verifications` cùng prefix với `{challenge_id,enrollment_token,response}`; cả hai gửi cùng grant |
| `mfa.credentials.revoke` | UUID nội bộ của credential chính mình / `{}` | DELETE `/api/v1/me/mfa/credentials/:id` với JSON `{version}` |
| `account.password.change` | UUID user hiện tại / `{password}` mới, 15–128 ký tự | POST `/api/v1/me/password` với `{password,version}` |

Label được trim nhất quán; mật khẩu giữ nguyên byte, không trim. `version` lấy từ `resource_version`; không phải phiên bản template/cart. Danh sách `GET /api/v1/me/mfa/credentials` trả resource_version và credential metadata: id, label, created_at, last_used_at, current_session. Chỉ credential active thuộc RP và user hiện tại, không public key hoặc WebAuthn credential ID thô. Một tài khoản tối đa 20 passkey active; không thu hồi passkey cuối của bất kỳ role nào. Chưa có API tắt MFA.

Admin/staff và customer đã bật MFA luôn dùng WebAuthn fresh proof với UV, RP, origin, signature và counter hợp lệ. Customer chưa có MFA chỉ dùng password proof cho đổi mật khẩu; enrollment lần đầu giữ [luồng riêng](passkey-enrollment.md), không nhận grant password để thêm thiết bị vào tài khoản đã có MFA.

## Ràng buộc và transaction

Migration `010_reauthentication.sql` tạo reauth_challenges/reauth_grants và FK từ additional-enrollment challenge. Migration `011_account_security_notifications.sql` thêm hai purpose thông báo. Chỉ thêm migration; không sửa checksum các migration đã áp dụng.

Challenge/grant gắn user, sid, action, resource, identity version, method, origin và key ID. Payload chỉ lưu HMAC-SHA256 với domain riêng bằng secret backend; không lưu password mới hoặc SHA256 trần có thể bị dò ngoại tuyến. Capability/grant chứa 256 bit ngẫu nhiên; database chỉ lưu token hash. Composite FK bảo vệ cùng chủ/provenance, binding bất biến, không tăng TTL/hạ attempts hoặc mở lại consumed/revoked history. Các bảng này giữ lịch sử; việc dọn retention cần quy trình riêng có kiểm soát, chưa có cron xóa.

Challenge tối đa 5 phút/5 lần thử; tạo mới thay challenge chưa dùng của sid đó. Grant tối đa 5 phút kể từ fresh proof, không vượt sid; grant mới cho cùng sid/action/resource thu hồi grant cũ. Additional attestation tối đa 5 lần trên cả grant, không reset bằng cách xin lại creation challenge. Creation challenge không vượt hạn grant/sid. Xin creation options chưa consume grant; chỉ consume khi đăng ký credential thành công.

Các consumer khóa user/session/grant và kiểm tra lại live policy, binding, version, owner, credential chứng minh MFA trước mutation. Password được hash ngoài transaction sau preflight grant và được kiểm tra lại trước commit. Consume, credential/password mutation, safe audit và notification intent/outbox cùng transaction; lỗi audit/queue insert rollback toàn bộ. Không giữ transaction để chờ SendGrid.

Thành công thêm/thu hồi passkey hoặc đổi mật khẩu thu hồi mọi phiên, refresh token, challenge và grant chưa dùng, đồng thời xóa refresh cookie. Thêm passkey trả 201 với `reauthentication_required: true`; thu hồi/đổi password trả 204. Phải login lại bằng password và MFA hiện tại. Reauth không làm mới mfa_verified_at của phiên cũ.

Request đồng thời chỉ tạo hiệu ứng một lần. Retry bằng sid đã bị thu hồi nhận 401; không trả lại kết quả nhạy cảm chỉ dựa vào grant cũ. Nếu mất response, đăng nhập lại rồi đọc trạng thái tài khoản. Idempotency nghiệp vụ tương lai chỉ được trả receipt khi danh tính/quyền hiện tại còn hợp lệ.

Thay password/email/role/status/MFA version hoặc thu hồi session/passkey làm proof/grant cũ mất hiệu lực. Key HMAC xoay cũng bị từ chối khi dùng. Sai binding/grant trả 403 REAUTH_REQUIRED, proof sai/hết hạn trả 401 REAUTH_VERIFICATION_FAILED/MFA_VERIFICATION_FAILED; 404 cho credential không thuộc chủ, 403 LAST_MFA_CREDENTIAL khi còn một key. Validation 400, rate limit 429 và dependency 503 giữ envelope lỗi chung.

## Audit, thông báo và kiểm chứng

Audit gồm `auth.reauthenticated`, `mfa.credential_added`, `mfa.credential_revoked`, `auth.password_changed` với ID/thao tác/method/notification_status tối thiểu. Không ghi password, token, assertion, email hoặc secret vào metadata/log. Khi email bật, recipient được mã hóa trong intent, outbox chỉ mang ID; notice không chứa mật khẩu/capability. Thông báo bảo mật vẫn được gửi sau suspension, còn email verify/reset bị chặn khi tài khoản không active. Email disabled được ghi rõ, không giả vờ đã gửi.

Bộ kiểm tra bắt buộc: `npm run check:config`, `npm run check` và integration Docker cô lập theo [Docker](docker.md). Test dùng PostgreSQL/Redis thật và chữ ký/attestation ES256 với WebAuthn verifier thật; gateway email giả, không gửi SendGrid. Các ca bao gồm concurrency/replay, action/payload/version/sid/owner/origin, TTL/attempts, không fallback MFA, SQL immutability/provenance, invalidation và rollback audit/outbox. Chưa thay thế nghiệm thu trình duyệt/passkey phần cứng, email thật hay CI remote.

Ngày 2026-12-07: check:config/check đạt, 45 unit và 82 integration test/subtest đạt trên project `ecards-reauth38-verify-20261207`. Integration tạo database UUID rồi drop, không chạy trên database người dùng. Image runtime compile-only qua smoke HTTP thực: MFA login → WebAuthn reauth → additional attestation → phiên cũ bị chặn → login bằng passkey mới; worker hoàn tất system.probe. API có secret HMAC, worker không mount signing/HMAC key; không gửi email thật. Test stack và volume được dọn sau kiểm tra, dữ liệu dev được giữ nguyên.
