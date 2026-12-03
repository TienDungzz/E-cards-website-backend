# Giai đoạn 1 Quyết định và đầu vào còn mở

Nhánh: phase/01-scope-and-architecture. Đã bắt đầu triển khai kỹ thuật và foundation; chưa chốt thay người sở hữu sản phẩm các giá/gói/provider/domain.

| Task | Kết quả hiện tại | Điều kiện còn lại |
| --- | --- | --- |
| 1.1 | Chọn JS ESM + Fastify + pg theo [ADR 0001](../decisions/0001-backend-stack.md), migration runner giới hạn theo [ADR 0002](../decisions/0002-foundation-migrations.md) | Đã kiểm tra migration trên PostgreSQL Docker; schema nghiệp vụ bổ sung theo module |
| 1.2 | Đã xác nhận guest là người chưa đăng nhập; customer là role tài khoản thường; staff có quyền admin trừ release template e-card | Task quyết định hoàn thành; runtime capability/MFA/audit triển khai ở giai đoạn 3 và 8 |
| 1.3 | Đã chọn cấu hình danh mục free, giá mua lẻ, giá/chu kỳ/quota/feature Plus trong admin theo [đặc tả](admin-product-configuration.md) | Quyết định hoàn thành ngày 2026-12-03; giá trị bán thật nhập sau; API/admin chưa triển khai, checkout chưa mở |
| 1.4 | MoMo test, PayPal, SendGrid qua [email gateway](email-gateway.md), Redis Docker; PostgreSQL theo [ADR 0003](../decisions/0003-docker-postgresql.md), Cloudinary giữ nguyên | Quyết định hoàn thành ngày 2026-12-03; credential/sender và runtime tích hợp còn ở các giai đoạn sau |
| 1.5 | Hoàn thành: toàn bộ frontend/API/worker/DB/Redis chạy local trong dev; API hiện ở http://127.0.0.1:3000 | Domain public để trước staging/production; auth/CORS local triển khai ở giai đoạn 3; provider ngoài vẫn dùng dịch vụ bên ngoài |
| 1.6 | Đã chốt refund/Plus/gia hạn; retention tối thiểu 3 tháng theo gói; backup hằng tuần giữ 3 bản; recovery qua staff/reset admin theo [policy](retention-backup-recovery.md) | Hoàn thành quyết định; runbook/đo restore/kiểm thử ở giai đoạn triển khai, refund một phần giữ tắt |
| 1.7 | Đã tách scope và phụ thuộc triển khai bên dưới | Provider/config chưa có không được giả success |

## Scope bắt buộc

Foundation → auth/authorization/MFA → entitlement → card/media/share → cart/quote/discount → payment/fulfillment → admin/analytics → security/release gates theo [kế hoạch](implementation-plan.md). Mua hàng và cấp quyền thương mại chỉ bật khi provider/policy được xác nhận; chưa cấu hình thì không có endpoint thành công giả.

## Scope có thể hoãn

Video, link preview, email thiệp hẹn giờ, OAuth provider ngoài, checkout mixed Plus+template nếu provider không đáp ứng, export analytics và tính năng refund/auto-renew khi chưa đủ policy. Không hoãn kiểm tra ownership, free lock, quota, ledger, MFA admin, webhook validation hoặc worker idempotency để mở bán sớm.

## Tiếp tục độc lập

Có thể xây app/config/error handling/test/DB adapter, migration nội bộ khi có tool phù hợp và test database riêng mà chưa cần giá/provider production. Mọi fixture chỉ ở test, không seed license/paid order giả lên database người dùng. Không đọc hoặc thay .env thật trong quá trình cập nhật tài liệu.

## Đầu vào ngày 2026-12-02

Chủ dự án đã xác nhận task 1.2: guest chưa đăng nhập, staff quản trị trừ release template. Ngày 2026-12-03, task 1.3 chốt cấu hình giá/gói/quota/free trong admin; task 1.4 chốt MoMo test/PayPal, SendGrid gateway và Redis Docker. Task 1.6 còn domain public/policy. [Bảng đầu vào](phase-1-inputs.md) tách quyết định đã xác nhận và điều kiện triển khai còn thiếu.

## Provider update 2026-12-03

MoMo test và PayPal đã chọn; Redis trong Docker; SendGrid qua gateway thay adapter được. Task 1.4 hoàn thành lựa chọn; task 1.5 chốt local; task 1.6 đã chốt [policy](retention-backup-recovery.md). Giai đoạn 1 hoàn thành 7/7 quyết định, domain public và các kiểm thử vận hành thuộc giai đoạn triển khai sau dev.
