# Sản phẩm E-cards

Backend phục vụ tạo/chia sẻ thiệp điện tử. Hiện có PostgreSQL/Redis/worker, danh mục, đăng ký/xác minh email, [JWT/login/session/refresh/logout](../backend/jwt-sessions.md), MFA bootstrap/recovery và [reauth/quản lý passkey/đổi mật khẩu](../backend/reauthentication.md). Đã có migration và integration test trên database Docker cô lập; SendGrid vẫn fake trong test. [Quản lý phiên/audit/notification](../backend/session-management.md) đã có cho luồng hiện tại; quản trị và các module thương mại chưa hoàn thành.

## Quy tắc đã xác nhận

- Guest là người chưa đăng nhập; tài khoản có role customer, staff hoặc admin. Staff vào admin nhưng không được release mẫu e-card. Thiết kế bổ sung MFA bắt buộc admin/staff và reauth cho thao tác nhạy cảm. JWT access token và refresh token opaque trong cookie HttpOnly; quyền vẫn kiểm tra ở backend.
- Free khóa một mẫu theo tài khoản từ lần tạo free thành công đầu tiên; xóa thiệp/nâng hạ gói không đổi lựa chọn.
- Plus mở tính năng/mẫu trong kỳ đã trả, có hạn thời gian và số mẫu; đổi/xóa thiệp không hoàn lượt. Thiệp Plus hết quyền ngừng phục vụ công khai.
- Mẫu mua lẻ có giá riêng và license vĩnh viễn; quyền này không hết khi Plus hết hạn, không đổi role hay khóa free.
- Cart chứa nhiều mẫu; discount hỗ trợ sản phẩm hoặc tổng giỏ, theo % hoặc số tiền.
- PostgreSQL trong Docker lưu nghiệp vụ; Cloudinary lưu ảnh/âm thanh; Redis dùng cho limiter/worker và Supervisor quản lý process Linux.
- Doanh thu từ DB/provider đã đối soát; traffic từ GA4; số tài khoản không được suy từ GA users.

## Tài liệu chính

| Tài liệu | Phạm vi |
| --- | --- |
| [Quyết định giai đoạn 1](phase-1-decisions.md) | Stack đã chọn và đầu vào sản phẩm còn mở |
| [Kế hoạch triển khai](implementation-plan.md) | 9 giai đoạn, task checklist và nhật ký thực hiện |
| [API](api.md) | Danh sách endpoint và contract chung |
| [Database](database.md) / [nguồn schema](schema.json) | Schema hợp nhất, cột và constraint dự kiến |
| [Ảnh sơ đồ](diagrams/README.md) | Tổng thể và từng nhóm nghiệp vụ |
| [Quyền và subscription](access-and-subscriptions.md) | Role, free/Plus/purchased và vòng đời quyền |
| [Security controls](security-controls.md) | MFA, reauth, session, upload, secret và release gates |
| [JWT](authentication.md) | Token, cookie, rotation và thu hồi |
| [Giá và discount](pricing-and-discounts.md) | Mua lẻ, công thức giảm, giữ lượt và thanh toán |
| [Cấu hình sản phẩm admin](admin-product-configuration.md) | Quản lý giá/gói/quota/free; điều kiện publish và mở bán |
| [Provider thanh toán](payment-providers.md) | MoMo test, PayPal, SendGrid, Redis Docker |
| [Email gateway](email-gateway.md) | Contract chung và SendGrid adapter có thể thay thế |
| [Retention/backup/recovery](retention-backup-recovery.md) | Retention theo gói, backup tuần 3 bản, reset MFA qua hỗ trợ |
| [Dev local](local-development.md) | Origin, cookie và WebAuthn local; domain public chưa chốt |
| [Cart và checkout](cart-and-checkout.md) | Nhiều dòng, quote, phân bổ tiền và dọn giỏ |
| [Analytics](analytics.md) | Chỉ số tiền, GA4 và API quản trị |
| [Runtime](runtime-and-request-security.md) | Rate limit, worker, Supervisor và browser trust |
| [Tính toàn vẹn](data-integrity.md) | Composite FK, transaction, outbox và test bắt buộc |
| [Luồng frontend](flows.md) | Ánh xạ form và hành vi tích hợp |

## Điểm còn cần chốt

Guest chưa đăng nhập; customer là khách hàng đã có tài khoản. Đơn vị mua lẻ là một mẫu. Danh mục free, giá/chu kỳ/quota và feature cấu hình trong admin, dữ liệu bán thật nhập sau. Provider và policy retention/refund cơ bản đã chốt; thuế, chargeback và refund một phần chưa bật khi chưa có policy chi tiết.

Giỏ hỗn hợp Plus+mẫu và gia hạn quyền từng thiệp là cách triển khai đề xuất. Email chọn SendGrid qua gateway; gửi thiệp theo lịch, video và link preview chưa chốt. delivery_date chỉ là ngày dự kiến, không tự thêm khả năng gửi hẹn giờ từ trường frontend.

Bắt đầu từ [quy ước](../conventions.md), [cài đặt](../getting-started.md) và [kiến trúc](../backend/README.md).

Redis limiter, SQL migration và worker foundation hiện có theo [hướng dẫn vận hành](../backend/foundation-operations.md). Service integration và handler nghiệp vụ vẫn chưa hoàn thành.

Task 3.4 đã có [reset mật khẩu](../backend/password-reset.md); MFA vẫn bắt buộc theo policy.
