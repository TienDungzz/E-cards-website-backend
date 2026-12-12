# Quản lý phiên, audit và thông báo bảo mật — task 3.9

Task 3.9 mở danh sách phiên và thu hồi từng phiên của chính người dùng, đồng thời bổ sung audit/notification cho các luồng auth/session hiện có. Dùng JWT/session theo [JWT runtime](jwt-sessions.md), MFA theo [MFA login](webauthn-login.md) và fresh proof cho các thao tác [reauth](reauthentication.md). Không có quyền đọc/thu hồi phiên của người khác chỉ vì là admin/staff.

## API

`GET /api/v1/me/sessions` yêu cầu JWT Bearer. Query duy nhất: `limit` mặc định 20, từ 1 đến 100; `cursor` lấy nguyên từ response trước. Response:

```json
{
  "data": [{"id":"session-uuid","current_session":true,"created_at":"ISO-8601","expires_at":"ISO-8601"}],
  "meta": {"next_cursor":null}
}
```

Chỉ liệt kê phiên còn hạn, chưa bị thu hồi, cùng user, đúng role và mức MFA hiện tại; credential chứng minh MFA phải còn active. Không trả refresh token/hash, JWT, IP, raw User-Agent, email hay credential ID. Chưa thu thập device label; không suy đoán thiết bị từ dữ liệu không có. Phiên hiện tại được đánh dấu, không bắt buộc nằm ở trang đầu.

Thứ tự `(created_at DESC,id DESC)`. Cursor opaque mã hóa ID của hàng mốc; backend đọc thời gian PostgreSQL chính xác, không cắt microsecond qua JavaScript Date. Cursor không phải secret/auth token: luôn kiểm tra owner khi dùng. Cursor sai định dạng, không tồn tại hoặc thuộc user khác trả 400; hàng mốc đã bị thu hồi vẫn dùng để phân trang vì lịch sử được giữ. Không là snapshot: phiên mới tạo có thể xuất hiện khi refresh từ trang đầu, phiên bị thu hồi biến mất ở trang tiếp theo.

`DELETE /api/v1/me/sessions/:id` yêu cầu JWT, origin allowlist, `Content-Type: application/json`, `X-CSRF-Protection: 1` và JSON `{}`. Không cần reauth grant cho việc thu hồi phiên của chính mình. Thành công trả 204, không body. Nếu thu hồi sid hiện tại, backend xóa refresh cookie, access/refresh cũ lập tức bị chặn; phải login lại. Nếu thu hồi sid khác thì không sửa cookie phiên hiện tại. UUID viết hoa được chuẩn hóa trước khi so sánh sid.

ID không tồn tại hoặc không thuộc chủ đều trả 404, kể cả admin/staff. Thu hồi lại phiên đã bị thu hồi trả 204 nếu actor sid vẫn hợp lệ, không thêm audit/email lần nữa. Retry bằng sid vừa tự thu hồi trả 401. Gửi refresh cookie đơn thuần không đủ quyền cho GET/DELETE. Redis outage chặn DELETE bằng 503; GET giữ read fallback có giới hạn hiện có và vẫn cần DB/JWT hợp lệ. Không ghi dữ liệu auth vào cache để vượt qua trạng thái DB.

## Transaction và SQL

Migration `012_session_management.sql` thêm index cho danh sách owner còn active, bảo vệ revoked_at không thể mở lại/đổi sau thu hồi và trigger thu hồi refresh family, consume MFA enrollment/support challenge cùng sid. Reauth challenge/grant tiếp tục được vô hiệu hóa bởi migration 010. Trigger chạy trong transaction gọi nó, không thay quy trình audit/authorization của ứng dụng. Không sửa migration cũ.

Repository khóa user trước actor session rồi target session; kiểm tra lại trạng thái tài khoản, role, MFA và thời hạn sau middleware. Các thao tác login/refresh/revoke trên cùng user dùng thứ tự khóa tương thích. UPDATE chỉ chuyển sid chưa thu hồi sang revoked; audit và notification intent/outbox cùng transaction. Hai request cùng thu hồi một target chỉ tạo một effect/audit/email; refresh đang chạy song song không để lại refresh token sống sau revoke.

Thu hồi một sid không đổi mfa_version, không thu hồi các sid khác, không vô hiệu hóa standalone bootstrap/recovery capability chưa gắn sid. Logout-all/reset password/passkey mutation vẫn thu hồi toàn bộ phiên theo policy riêng. Login challenge chưa có sid không phải một phiên đã đăng nhập.

## Audit và email

| Luồng đã triển khai | Audit bổ sung | Notification |
| --- | --- | --- |
| Login password hoặc WebAuthn thành công | `auth.session_created`, sid/method/role | Không gửi email thường lệ |
| Thu hồi từng phiên qua owner API | `auth.session_revoked`, sid/reason=owner | `session_revoked` |
| Logout bằng refresh cookie | `auth.session_revoked`, reason=logout | `not_requested`, không gửi email thường lệ |
| Logout-all bằng JWT | `auth.sessions_revoked`, số sid vừa thu hồi | `sessions_revoked` |
| Refresh token bị dùng lại làm thu hồi family | `auth.session_revoked`, reason=refresh_replay | `refresh_replay`, một lần khi family chuyển trạng thái |
| Refresh gặp phiên hết hiệu lực và cần thu hồi | `auth.session_revoked`, reason=invalid_session | `not_requested` |
| Reset password bằng email token hợp lệ | `auth.password_reset` | `password_changed` |

Login audit commit cùng session/refresh; WebAuthn counter/challenge cũng rollback nếu audit lỗi, không phát JWT/cookie trước commit. Refresh rotation thông thường không tạo audit/email cho từng lần; retry token của family đã thu hồi không gây email lặp. API vẫn trả REFRESH_REPLAY/401 sau khi transaction thu hồi đã commit. Audit cho passkey/password change/bootstrap/recovery ở task trước vẫn giữ nguyên.

Notice qua [gateway email](../product/email-gateway.md), mặc định SendGrid nếu bật cấu hình. Service chỉ chuẩn bị recipient ciphertext; repository ghi intent/outbox, worker gửi ngoài transaction, giữ lease/backoff và unknown-delivery policy. Audit ghi `notification_status=queued` khi có intent hoặc `disabled` khi email chưa cấu hình; queued/accepted không đồng nghĩa delivered. Không làm mất audit hoặc pretend gửi thành công khi provider tắt. Không ghi password/token/hash/assertion/email/IP vào safe_metadata hoặc nội dung notice; chỉ actor/target/sid/method/reason/count và trạng thái cần thiết. Các notice không có link chứa token.

Reset password chỉ expire email verify/reset cũ; giữ thông báo bảo mật pending khác và tạo notice hoàn tất sau mutation. Security notice được phép gửi sau suspension, auth-action email vẫn cần user active. Lỗi audit hoặc ghi outbox rollback mutation, grant/challenge invalidation và intent. API trả lỗi dependency an toàn; caller có thể thử lại khi DB/queue intent hoạt động. Lỗi provider xảy ra sau commit do worker xử lý, không mở lại phiên.

Phạm vi audit là các luồng backend đã triển khai. CRUD role/status/giá/discount/refund và API đọc audit của admin chưa mở; kết quả kiểm thử nằm trong [ma trận 3.10](phase-3-authentication.md#ma-tran-310). Chưa nghiệm thu SendGrid thật, UI quản lý thiết bị hoặc passkey phần cứng.

## Kiểm chứng

Chạy `npm run check:config`, `npm run check` và bộ [Docker integration cô lập](docker.md). Test dùng PostgreSQL/Redis thật, WebAuthn verifier thật với passkey mô phỏng ký thật và gateway email giả. Có ca phân trang timestamp trùng/microsecond, owner/role/CSRF, concurrent revoke/refresh, self-cookie, permanent revocation, challenge/grant invalidation, login/reset/revoke/replay rollback và notification một lần/disabled/suspension. Không chạy test trên database người dùng hoặc production.

Ngày 2026-12-08: 46 unit và 94 integration test/subtest đạt trên project `ecards-session39-verify-20261208`, fixture tạo/drop database UUID. Smoke qua HTTP thật trên runtime dist: hai lần login → phân trang → revoke phiên khác giữ cookie → access/refresh phiên đó bị chặn → tự revoke bằng UUID viết hoa xóa cookie → sid cũ bị chặn. Audit ghi đúng và worker xử lý system.probe thành công; worker không có JWT signing/reauth secret. Không gửi SendGrid thật. API/worker dừng exit 0; project test/network/volume được dọn, dữ liệu dev được giữ nguyên.
