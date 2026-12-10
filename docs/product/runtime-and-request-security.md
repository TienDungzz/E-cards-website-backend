# Rate limit, Redis worker, Supervisor và xác thực request

## Hiện trạng trên nhánh phase 3

Redis limiter dùng Lua nguyên tử, worker BullMQ/outbox và PostgreSQL đã có runtime và integration Docker local. API/worker là hai container riêng khi chạy `npm run dev`; Docker quản lý process. Supervisor có [cấu hình ví dụ](../../deploy/supervisor/ecards.conf.example) cho Linux, chưa nghiệm thu deployment. Không chạy Supervisor bên trong Docker local.

Routes/migration/scripts thực tế ở [bản kê tự sinh](../backend/runtime-inventory.md); tiến độ ở [kế hoạch](implementation-plan.md). Email gateway đã có nhưng mặc định disabled; SendGrid thật, Cloudinary, thanh toán và GA4 chưa nghiệm thu/tích hợp đầy đủ theo từng module.

## Browser và secret

JavaScript/browser request nằm trong môi trường người dùng kiểm soát: chủ trình duyệt có thể xem headers, body và token của mình trong DevTools. Obfuscation, biến VITE_, SHA256 hoặc mã hóa body phía browser không tạo secret ẩn với người dùng. Cookie HttpOnly ngăn JavaScript đọc cookie, không ẩn cookie khỏi chủ trình duyệt; HTTPS bảo vệ đường truyền. CORS/Origin không thay xác thực vì client ngoài browser có thể tự đặt header.

Backend dùng JWT Bearer, session/user/role hiện tại từ DB, ownership và validation. Refresh/logout dùng cookie HttpOnly + Origin/CSRF/JSON; các POST/DELETE MFA/reauth/quản lý credential/phiên có policy tương ứng trong [API](api.md). Không có X-Secret-Key/X-Signature browser hoặc timestamp client để thay authorization.

| Luồng | Frontend gửi theo contract runtime |
| --- | --- |
| Login | email/password JSON, Origin allowlist, X-CSRF-Protection: 1 |
| API bảo vệ | Authorization: Bearer access_token; JSON Content-Type khi có body |
| Refresh/logout | Cookie với credentials phù hợp, Origin, JSON `{}`, X-CSRF-Protection: 1 |
| MFA | Challenge/capability và response WebAuthn theo purpose; pending chưa có business JWT |
| Thêm/thu hồi passkey, đổi mật khẩu | JWT + fresh reauth grant ở X-Reauth-Token, Origin/CSRF và đúng payload/version |
| Thu hồi phiên của mình | JWT + Origin/CSRF, JSON `{}`; không yêu cầu reauth grant |

[Reauth](../backend/reauthentication.md) đã dùng HMAC-SHA256 với key riêng chỉ ở API để bind payload, không yêu cầu browser biết key hoặc tự ký request. Key đó khác chữ ký server-to-server/webhook. Chữ ký server-to-server tùy chọn vẫn chưa có endpoint/canonicalization/nonce contract; webhook tương lai phải dùng xác minh riêng của provider. Timestamp đơn lẻ không chống replay.

## Rate limit đang áp dụng

Nguồn policy: [rate-limit.ts](../../src/middlewares/rate-limit.ts). Redis counter chia sẻ theo APP_ENV + nhóm route + IP đã HMAC bằng secret server; tăng counter/TTL trong một Lua call. `trustProxy=false`, không tin X-Forwarded-For do client đặt. Hiện **chưa có** budget Redis theo user/email/session; không mô tả ngưỡng dự kiến như tính năng đã chạy.

| Nhóm policy | Ngưỡng hiện tại | Khi Redis lỗi |
| --- | --- | --- |
| `/api/v1/auth/*`, gồm login/refresh/MFA/reauth và GET auth/me | 10 request / 15 phút / IP | 503 |
| GET/HEAD/OPTIONS khác, gồm catalog và me/sessions | 60 request / phút / IP | Read fallback cục bộ 10/phút có giới hạn số key |
| POST/DELETE và request ghi khác, gồm me/password/credential/session revoke | 10 request / phút / IP | 503 |
| Webhook billing | Policy 300/phút/IP đã định nghĩa; chưa có route webhook runtime | 503 khi áp dụng |
| GET/HEAD `/health` | Bỏ qua limiter để giữ liveness | Vẫn có liveness |

Vượt ngưỡng trả 429 + Retry-After; Redis lỗi không bị coi là 429. Read fallback không còn là giới hạn toàn hệ thống. `/ready` vẫn kiểm tra DB và Redis, nên dependency lỗi trả 503 dù read fallback cho phép request. Các ngưỡng đang hard-code trong policy, không có env tự chỉnh window/threshold.

Giới hạn bổ sung đã có: scrypt tối đa 2 tác vụ đồng thời/process; reset request cooldown 60 giây/user trong PostgreSQL; challenge/setup/grant có TTL/attempt cap theo purpose, không reset budget bằng renewal trái policy. Đây không phải per-user Redis rate limit. Tuning/ngưỡng riêng theo user/email/session, proxy tin cậy và load test còn cần chốt trước phát hành; xem task 3.10 và giai đoạn 9.

## Queue và worker

Runtime có dispatcher trong worker, lease outbox, job ID ổn định, kiểm tra idempotency và khôi phục job đã mất khỏi Redis. API ghi business intent/outbox cùng transaction; enqueue không đồng nghĩa completed. Worker đọc ID rồi xử lý trạng thái trong PostgreSQL, không nhận JWT/password/nội dung thiệp từ Redis để quyết định quyền. `WORKER_CONCURRENCY` mặc định 2; config giới hạn tối đa 10.

Handler hiện có: `system.probe` và `email.send` khi email được cấu hình. Handler thanh toán/fulfillment, Cloudinary, quota cleanup và analytics chưa có. BullMQ có retry/backoff hữu hạn; email có claim/finalize/lease riêng, không gọi SendGrid trong row-lock transaction. Kết quả không rõ là unknown, không tự gửi lại hoặc đổi provider. Chi tiết tại [email gateway](email-gateway.md) và [vận hành nền tảng](../backend/foundation-operations.md).

SIGTERM/SIGINT ngừng poll và đóng worker/queue/DB với deadline 30 giây; Compose cho worker 35 giây. Redis Docker dùng TLS, noeviction và AOF, không publish cổng. PostgreSQL giữ outbox bền vững; mất Redis không được làm mất sự thật nghiệp vụ. Production còn cần ACL/quyền DB tách riêng, backup ngoài host và diễn tập khôi phục.

## Cấu hình và kiểm chứng

`.env.example` có REDIS_URL, REDIS_CA_CERT_PATH, REDIS_TIMEOUT_MS, RATE_LIMIT_KEY_SECRET, QUEUE_PREFIX và WORKER_CONCURRENCY; Docker dùng environment/secrets tại [compose.yaml](../../compose.yaml), không tự inject mọi field từ `.env.dev`. Reauth có REAUTH_BINDING_SECRET hoặc biến _FILE riêng; worker không mount key reauth hoặc JWT signing key.

Đã có integration cho Lua counter đồng thời, 429/Retry-After, forwarded-IP spoof, Redis outage/reconnect, outbox/job recovery/idempotency, queue và SQL rollback; auth/MFA/reauth/session có replay, owner isolation và audit/notification tests. Bằng chứng gần nhất task 3.9: 46 unit/94 integration test/subtest ngày 2026-12-08. Việc rà soát docs không tự tạo một lần chạy integration mới.

SendGrid thật, browser/hardware MFA, duplicate webhook/provider crash recovery thương mại, tải thực tế, Supervisor deploy và backup restore vẫn chưa nghiệm thu. Notification runtime cho passkey/password/reset/revoke/replay dùng intent/outbox, email disabled ghi rõ; thay role qua admin API và notification tương ứng chưa mở. [Session management](../backend/session-management.md) và [security controls](security-controls.md) ghi phạm vi cụ thể.

Nguồn tham chiếu: [browser là public client](https://datatracker.ietf.org/doc/html/rfc6749#section-2.1), [BullMQ idempotent jobs](https://docs.bullmq.io/patterns/idempotent-jobs), [Supervisor](https://supervisord.org/introduction.html). Hướng dẫn deployment chi tiết nằm ở [Docker](../backend/docker.md) và [foundation operations](../backend/foundation-operations.md).
