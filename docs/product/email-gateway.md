# Email gateway

## Quyết định

Ngày 2026-12-03 chọn SendGrid là provider email đầu tiên, tích hợp qua gateway có thể thay adapter; ngày 2026-12-12 tách rõ lớp gateway/adapter (`src/gateways/email.ts` + `src/gateways/email/{http,sendgrid,resend}.ts`) và bổ sung adapter Resend dùng chung contract. Task 3.1 đã có register/verify và gateway/worker theo [trạng thái runtime](../backend/phase-3-authentication.md); JWT/MFA, recovery/reauth và session security notifications đã có đến task 3.9; chưa gửi email thật.

Gateway là lớp nội bộ backend, không phải dịch vụ proxy public hoặc endpoint cho phép client tự gửi email. Luồng nghiệp vụ không import SDK SendGrid/Resend hoặc biết payload/template ID riêng của provider.

## Ranh giới

`Auth/notification service → PostgreSQL email intent + outbox → worker → EmailGateway (src/gateways/email.ts) → SendGridAdapter | ResendAdapter → Provider REST API`.

- Nghiệp vụ chọn purpose, người nhận đã được kiểm tra, template key/version nội bộ và dữ liệu được allowlist. Không nhận tùy ý from, subject, HTML, callback URL hoặc provider URL từ frontend.
- Gateway nhận message ID nội bộ ổn định, recipient, nội dung đã render và metadata tối thiểu; trả kết quả chuẩn hóa `accepted`, `rejected` hoặc `unknown` cùng provider message ID nếu có. Không trả nguyên response/lỗi SDK lên API công khai.
- Template HTML/text và localization quản lý ở ứng dụng; adapter chỉ map payload. Nếu dùng template hosted trên provider, mapping key/version sang template ID nằm ở adapter/config, không xuất hiện trong auth service hoặc dữ liệu business job.
- Composition root chọn adapter theo cấu hình server allowlist. Đổi provider chỉ thay adapter/config và chạy bộ test contract; không đổi luồng xác minh/reset hoặc schema token. Message đang gửi phải giữ provider/attempt hiện tại, không tự chuyển provider sau timeout.
- Local/test dùng fake gateway được inject rõ ràng; fake không được báo email thật đã gửi hoặc ghi tài khoản đã xác minh.

## SendGrid adapter

Adapter dùng Mail Send v3 theo [tài liệu SendGrid](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send). Cần API key có quyền gửi tối thiểu, verified sender và địa chỉ from được cấu hình phía server. [API key](https://www.twilio.com/docs/sendgrid/ui/account-and-settings/api-keys) và [sender identity](https://www.twilio.com/docs/sendgrid/api-reference/senders) được thiết lập ngoài repository; chưa có credential thì email chưa sẵn sàng.

Runtime hỗ trợ `EMAIL_PROVIDER=sendgrid`, `EMAIL_FROM_ADDRESS`, `EMAIL_ACTION_BASE_URL`, `SENDGRID_API_KEY` hoặc `SENDGRID_API_KEY_FILE`, `EMAIL_PAYLOAD_KEY` hoặc `EMAIL_PAYLOAD_KEY_FILE`. EMAIL_FROM_NAME chưa hỗ trợ. Không đưa placeholder secret vào image hoặc yêu cầu frontend truyền key. Endpoint provider do adapter xác định, không nhận URL bất kỳ từ request.

HTTP 202 từ SendGrid chỉ là provider nhận yêu cầu, không chứng minh thư đã tới inbox. Không dùng kết quả gửi để đặt email_verified_at; chỉ token/challenge được xác minh mới đổi trạng thái tài khoản. Delivery/bounce/suppression cần trạng thái riêng khi triển khai; nếu nhận event webhook phải xác minh chữ ký và chống xử lý trùng.

## Resend adapter

Adapter gọi `POST https://api.resend.com/emails` theo [tài liệu Resend](https://resend.com/docs/api-reference/emails/send-email) với timeout 5 giây, chặn redirect (`redirect: 'error'`) và gửi header `Idempotency-Key` bằng `message.id` nội bộ (tối đa 256 ký tự) để tránh gửi trùng khi retry an toàn.

Runtime hỗ trợ `EMAIL_PROVIDER=resend`, `EMAIL_FROM_ADDRESS`, `EMAIL_ACTION_BASE_URL`, `RESEND_API_KEY` hoặc `RESEND_API_KEY_FILE`, `EMAIL_PAYLOAD_KEY` hoặc `EMAIL_PAYLOAD_KEY_FILE`. Key giữa SendGrid và Resend tách biệt, không tự fallback chéo provider.

HTTP 200/201 từ Resend đọc JSON có giới hạn kích thước (tối đa 4 KB) để lấy `id` làm `providerMessageId` và map sang `accepted` (không đồng nghĩa `delivered`). HTTP 429 map sang `retry` kèm `Retry-After` giới hạn 5–300 giây (mặc định 30 giây khi thiếu header); HTTP 409 map sang `unknown`; các lỗi 4xx khác map sang `rejected`; 5xx/lỗi mạng/timeout map sang `unknown` và không làm lộ nội dung phản hồi provider.

## Outbox, retry và secret

- Transaction nghiệp vụ ghi email intent cùng outbox; worker chỉ xử lý intent đã commit. Payload BullMQ/outbox chỉ chứa ID cần thiết, không chứa token thô, email body hoặc API key.
- Verification/reset token chỉ lưu hash trong bảng auth. Nội dung nhạy cảm cần worker gửi phải có cơ chế truy xuất payload mã hóa ngắn hạn riêng, khóa quản lý ngoài database, TTL không vượt token và xóa payload sau khi không còn cần; thiết kế/migration chi tiết phải hoàn thiện trước triển khai email thật. Không cố khôi phục token từ hash hoặc tạo token mới ở mỗi retry.
- Job claim/idempotency dùng message ID và trạng thái bền vững. HTTP provider ngoài row-lock transaction. Worker ghi `accepted` khi provider chấp nhận; không gọi là `delivered`.
- Retry lỗi tạm thời đã biết theo backoff có jitter, giới hạn lần và Retry-After khi có. Lỗi cấu hình/auth/recipient/template cần phân loại, không retry vô hạn; lưu mã lỗi an toàn.
- Timeout/crash sau khi provider nhận có thể gây gửi trùng; không tuyên bố exactly-once. Trạng thái `unknown` cần chính sách đối soát/retry có kiểm soát, không tự failover provider. Gửi lại không được gia hạn token hoặc tạo nhiều quyền xác minh.
- Log chỉ message ID/purpose/provider/mã lỗi; không log địa chỉ đầy đủ, token, link reset, body, key hoặc response thô. Rate limit riêng cho yêu cầu gửi/xác minh/reset vẫn áp dụng.

## Điều kiện nghiệm thu

Kiểm thử cùng contract bằng fake, SendGrid adapter và Resend adapter: payload mapping, sender không cho client sửa, accepted khác delivered, idempotency, timeout/unknown, 429, lỗi xác thực, retry giới hạn và job trùng. Kiểm tra recipient thuộc intent, token hết hạn/đã dùng không phát hành quyền lại, không lộ secret trong log/queue. Kiểm thử provider thật chỉ khi có sender/credential và địa chỉ nhận test được chỉ định.

Provider đã chọn không đồng nghĩa tài khoản SendGrid/Resend, sender hoặc domain đã cấu hình; chưa tự gửi email ra ngoài. Xem [auth](authentication.md), [provider](payment-providers.md) và [kế hoạch](implementation-plan.md).
