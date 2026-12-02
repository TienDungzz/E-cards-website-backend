# Giai đoạn 1 Quyết định và đầu vào còn mở

Nhánh: phase/01-scope-and-architecture. Đã bắt đầu triển khai kỹ thuật và foundation; chưa chốt thay người sở hữu sản phẩm các giá/gói/provider/domain.

| Task | Kết quả hiện tại | Điều kiện còn lại |
| --- | --- | --- |
| 1.1 | Chọn JS ESM + Fastify + pg theo [ADR 0001](../decisions/0001-backend-stack.md), migration runner giới hạn theo [ADR 0002](../decisions/0002-foundation-migrations.md) | ADR 0002 thay node-pg-migrate bằng runner SQL nền tảng, chưa kiểm chứng PostgreSQL thật |
| 1.2 | Thiết kế guest là account đã đăng ký, staff chỉ projection hỗ trợ tối thiểu | Cần chủ dự án xác nhận; chưa bật endpoint staff |
| 1.3 | Free khóa mẫu theo user; Plus có thời hạn/quota; purchased vĩnh viễn | Chưa có danh mục/giá/chu kỳ/quota/feature bán chính thức, checkout chưa mở |
| 1.4 | Aiven PostgreSQL và Cloudinary đã chọn; BullMQ là queue đề xuất | Chưa chọn provider thanh toán/email/Redis hosting; không tự mở tài khoản hay nhận thanh toán |
| 1.5 | Local .env, HOST loopback/PORT 3000, không bật CORS rộng | Cần origin/domain thật, WebAuthn RP ID, cookie same-site/cross-site |
| 1.6 | Plus hết quyền chặn theo request; giữ dữ liệu, không hoàn quota; MFA recovery hạn chế | Refund/retention/RPO/RTO và quy trình recovery vận hành cần chủ dự án chốt |
| 1.7 | Đã tách scope và phụ thuộc triển khai bên dưới | Provider/config chưa có không được giả success |

## Scope bắt buộc

Foundation → auth/authorization/MFA → entitlement → card/media/share → cart/quote/discount → payment/fulfillment → admin/analytics → security/release gates theo [kế hoạch](implementation-plan.md). Mua hàng và cấp quyền thương mại chỉ bật khi provider/policy được xác nhận; chưa cấu hình thì không có endpoint thành công giả.

## Scope có thể hoãn

Video, link preview, email thiệp hẹn giờ, OAuth provider ngoài, checkout mixed Plus+template nếu provider không đáp ứng, export analytics và tính năng refund/auto-renew khi chưa đủ policy. Không hoãn kiểm tra ownership, free lock, quota, ledger, MFA admin, webhook validation hoặc worker idempotency để mở bán sớm.

## Tiếp tục độc lập

Có thể xây app/config/error handling/test/DB adapter, migration nội bộ khi có tool phù hợp và test database riêng mà chưa cần giá/provider production. Mọi fixture chỉ ở test, không seed license/paid order giả lên database người dùng. Không đọc hoặc thay .env thật trong quá trình cập nhật tài liệu.
