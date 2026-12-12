# Bootstrap và recovery MFA — task 3.7

Runtime trên nhánh phase 3 bổ sung migration 008–009. Enrollment đầu tiên cho customer vẫn theo [luồng hiện có](passkey-enrollment.md). Tài khoản đặc quyền chưa có passkey hoặc bị mất MFA dùng capability giới hạn; không có phiên password-only để mở admin.

## Bootstrap admin đầu tiên

Vận hành xác minh một tài khoản customer đã active và đã xác minh email, chưa bật MFA và chưa có lịch sử credential. CLI không tự tạo tài khoản, đặt mật khẩu, xác minh email hoặc seed passkey. Muốn có tài khoản thật cần hoàn thành register/verify-email với email gateway đã cấu hình.

Chuẩn bị JSON trong thư mục được Git bỏ qua, ví dụ .docker-local/bootstrap-input.json:

```json
{
  "user_id": "00000000-0000-4000-8000-000000000001",
  "purpose": "bootstrap",
  "operator_reference": "ops-approved",
  "ticket": "BOOTSTRAP-001",
  "reason": "initial_admin",
  "origin": "http://localhost:5173"
}
```

UUID phải lấy từ tài khoản đã được xác minh qua nguồn vận hành tin cậy. operator_reference/ticket là mã tham chiếu hồ sơ xác minh, không phải bằng chứng tự động xác minh danh tính. Không nhận bootstrap từ API công khai.

Cấu hình môi trường riêng cho người vận hành: MFA_OPERATIONS_DATABASE_URL hoặc MFA_OPERATIONS_DATABASE_URL_FILE, DATABASE_CA_CERT_PATH, APP_ENV, AUTH_ALLOWED_ORIGINS và WEBAUTHN_RP_ID. Tài khoản DB vận hành tách khỏi API/worker; không đưa credential vận hành vào compose.yaml hoặc env của API. CLI không cần JWT signing key. Origin phải khớp chính xác allowlist/RP; HTTPS ngoài local/test.

```sh
npm run build
node --env-file=.env.operations scripts/mfa-setup.mjs --input .docker-local/bootstrap-input.json --output .docker-local/bootstrap-capability.json
```

.env.operations là file riêng do vận hành quản lý, được gitignore; không tạo hoặc điền credential thật từ tài liệu. Có thể inject env rồi dùng npm run mfa:setup -- --input ... --output ...; script npm tự build nên chỉ dùng khi có dependency dev. Production chạy artifact đã build với node và env vận hành được bảo vệ.

CLI giữ advisory lock để hai bootstrap đồng thời không tạo hai admin. Chỉ chạy khi chưa tồn tại bất kỳ admin nào. Trong một transaction: đổi target sang admin/bootstrap_pending, bật yêu cầu MFA, thu hồi phiên/proof cũ, tạo capability và audit. Chưa có quyền business trước WebAuthn. Output được tạo bằng wx, mode 0600 trên Linux, không ghi đè file cũ và không in token. Trên Windows phải giới hạn NTFS ACL cho người vận hành. Không truyền token trong command line hoặc commit output.

Output được ghi/fsync trước commit; ghi output lỗi làm rollback. Nếu lần chạy lỗi trước khi ghi nội dung (DB lỗi, account hoặc trạng thái bị từ chối), CLI xóa file rỗng do chính nó vừa tạo để có thể chạy lại; file đã tồn tại từ trước vẫn không bị chạm tới. Nếu commit/kết nối trả lỗi sau khi đã ghi, file có thể tồn tại nhưng chưa dùng được: kiểm tra trạng thái qua endpoint giới hạn và hồ sơ vận hành, không tự ghi đè hoặc lặp bootstrap mù. Trường hợp admin cuối mất MFA dùng purpose=recovery/reason=lost_device với một hồ sơ xác minh mới; CLI từ chối nếu còn admin khác active có credential phù hợp RP, khi đó dùng hỗ trợ trong admin. Không tự tạo phiên hoặc hạ yêu cầu MFA.

## Reset từ hỗ trợ

Người dùng liên hệ hỗ trợ và được xác minh ngoài hệ thống theo hồ sơ/ticket. Một session MFA cũ chưa đủ để reset; người xử lý phải đưa WebAuthn assertion mới cho đúng request.

| Endpoint | Request và kết quả |
| --- | --- |
| POST /api/v1/admin/users/:id/mfa-recovery-options | JWT MFA + CSRF; body ticket và reason lost_device/device_replacement; trả challenge_id, reset_token và public_key |
| POST /api/v1/admin/users/:id/mfa-recoveries | Cùng JWT session, ticket/reason, challenge_id/reset_token và response WebAuthn; 201 capability setup |

Staff xử lý customer/staff nhưng không được reset admin. Admin xử lý tài khoản khác gồm admin; không ai tự duyệt reset của mình. Target phải active, đã xác minh email và đã bật yêu cầu MFA. Nâng quyền bằng reset không tồn tại: role target được giữ nguyên. Các request thừa role/user_id/session_id bị schema từ chối.

Proof có hạn 5 phút, tối đa 5 lần thử, bind actor, sid, target, phiên bản danh tính hai bên, action mfa.reset, ticket/reason, RP và origin. Credential của actor phải còn active, đúng user/RP và có UV/chữ ký hợp lệ. Consume proof, tăng counter credential, thu hồi target, cấp capability, ghi audit và outbox thông báo cùng transaction. Lỗi audit/outbox không để lại reset một phần. Đây là xác thực mới gắn riêng thao tác reset; không cấp grant reauth dùng cho API khác. Generic X-Reauth-Token đã có riêng ở [task 3.8](reauthentication.md) cho ba consumer, không thay proof hỗ trợ này.

Target chuyển recovery_pending với mfa_enabled=true. Mọi session/refresh/challenge cũ bị thu hồi; passkey cũ được revoke vĩnh viễn. Người xử lý nhận capability một lần để chuyển qua kênh đã xác minh; không ghi vào log/ticket, URL query hoặc đưa cho người chưa xác minh. FE chỉ giữ capability cho luồng giới hạn, không dùng làm access token.

## Đăng ký passkey bằng capability

| Endpoint | Request và kết quả |
| --- | --- |
| POST /api/v1/auth/mfa/setup/status | request_id/setup_token + origin/CSRF; 200 registration_required, purpose và expires_at khi capability còn hợp lệ |
| POST /api/v1/auth/mfa/setup/registration-options | Thêm password hiện tại và label tùy chọn; trả creation options, challenge_id/enrollment_token |
| POST /api/v1/auth/mfa/setup/registration-verifications | request_id/setup_token, challenge_id/enrollment_token và attestation response; 201 credential metadata, reauthentication_required=true |

Frontend chỉ hiển thị form khi status trả registration_required; quyết định bảo mật vẫn được kiểm tra lại trên từng request. Response không lộ email hoặc role qua việc dò user. Capability có 256 bit ngẫu nhiên, DB chỉ lưu SHA-256, hạn 15 phút. Có tối đa 5 lần password/attestation thất bại trên capability, kể cả tạo lại challenge; creation challenge có hạn 5 phút. RP/origin cố định, UV bắt buộc. Không nhận public key/RP/verified=true tùy ý từ client.

Verification khóa user → capability → challenge, kiểm tra lại trạng thái/phiên bản và deadline sau xác minh. Một attestation chỉ hoàn tất một lần dù gửi đồng thời; credential_id unique toàn hệ thống, không tái sử dụng credential cũ đã revoke. Conflict credential làm capability không còn dùng được, target vẫn pending và cần hỗ trợ cấp lại. Thành công ghi credential mới và audit, consume capability, chuyển active, thu hồi phiên/proof cũ và xóa cookie; không trả JWT. Người dùng phải login lại bằng password rồi assertion MFA thật.

Capability sai/hết hạn/đã dùng hoặc proof sai trả 401 MFA_SETUP_INVALID/MFA_VERIFICATION_FAILED. Password login của tài khoản pending trả 403 MFA_SETUP_REQUIRED. Sai policy trả 403; thiếu dependency/rate store chặn request ghi. Thay password/email/role/status hoặc revoke credential vô hiệu các proof/capability liên quan; cấp lại recovery làm capability cũ không dùng được. Không tự mở khóa khi hết hạn.

## Database, audit và thông báo

mfa_setup_requests có một request chưa consume/revoke trên mỗi user; FK kép ràng buộc setup challenge đúng user. mfa_support_challenges ràng buộc session đúng actor. Identity/hash/context không được sửa, deadline không kéo dài, attempts không giảm và trạng thái dùng/thu hồi không đảo ngược. mfa_version tăng theo thay đổi danh tính/reset và được kiểm tra trong transaction.

audit_logs append-only, chặn UPDATE/DELETE/TRUNCATE; metadata chỉ có mã ticket/reason/operator, request/credential ID và trạng thái thông báo. Không lưu password, email, capability, JWT hoặc assertion thô. Phân quyền DB production và retention/archive của audit còn theo release gates.

Thông báo mfa_reset/mfa_setup_completed dùng email gateway và durable outbox với lease/backoff hiện có. Recipient được mã hóa; thư chỉ thông báo thay đổi MFA và hướng dẫn liên hệ hỗ trợ, không chứa capability hoặc link reset. Notification không dùng auth_token_id; email xác minh/reset mật khẩu vẫn bắt buộc FK auth token. Thay đổi danh tính không làm mất thông báo MFA đang chờ.

Email chưa cấu hình: response/audit ghi notification_status=disabled, không giả lập gửi hoặc enqueue; khi có cấu hình ghi queued, không coi là delivered. Local hiện chưa có credential SendGrid thật. Cần cấu hình và kiểm thử sender/gửi thật trước release production.

## Phạm vi nghiệm thu

Kiểm tra unit và PostgreSQL/Redis integration dùng database test UUID, verifier WebAuthn thật với authenticator mô phỏng ký thật, gateway email giả lập. Không tạo admin hoặc áp dụng migration trên database người dùng khi test. [Task 3.8](reauthentication.md) bổ sung generic reauth/thêm-thu hồi passkey/đổi mật khẩu và [task 3.9](session-management.md) có owner session management/audit/notification. Recovery codes tùy chọn còn tiếp tục, chưa có UI hoặc kiểm thử hardware/browser thật.

Ngày 2026-12-06: check:config/check đạt với 42 unit tests; Docker target test đạt cùng gate. Toàn bộ 64 integration test/subtest đạt trong project ecards-mfa37-verify-20261206: migration 008–009, CLI output/rollback, bootstrap đồng thời, proof/capability replay/expiry/sid/cross-user/payload, thu hồi phiên, audit failure rollback và notification có/không có cấu hình. Database test UUID được dọn trong suite; không dùng volume dữ liệu dev.

Ngày 2026-12-07: image production build/khởi động thành công; smoke test HTTP thật qua status → registration options → attestation → login pending → assertion MFA → /me admin đạt. Capability không dùng được như JWT, enrollment không tạo business session. Worker process riêng xử lý durable probe; API/worker dừng SIGTERM với exit 0. Image có operations CLI/dist/, không chứa src/, TypeScript hoặc tsx. Project test và toàn bộ volume/network đã được dọn, dữ liệu dev chính không bị thay đổi. Chưa xác nhận CI remote hoặc gửi SendGrid thật.

Nguồn tham chiếu: [OWASP MFA recovery/factor replacement](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html), [SimpleWebAuthn server](https://simplewebauthn.dev/docs/packages/server). Tiến độ và kết quả tại [kế hoạch](../product/implementation-plan.md).
