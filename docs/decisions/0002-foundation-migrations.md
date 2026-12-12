# ADR 0002 Migration nền tảng và Redis worker

- Ngày: 2026-12-02.
- Trạng thái: chọn cho foundation hiện tại; thay lựa chọn node-pg-migrate ở ADR 0001.

Các mô tả handler và giới hạn kiểm chứng bên dưới ghi lại mốc foundation ngày 2026-12-02. PostgreSQL đã chuyển sang Docker theo [ADR 0003](0003-docker-postgresql.md); email/auth/worker đã mở rộng và có integration test local. Xem [kế hoạch hiện tại](../product/implementation-plan.md) và [ADR cấu trúc](0005-layered-backend-structure.md).

## Quyết định

Dùng runner SQL nhỏ dựa trên pg đã có, không cài node-pg-migrate cùng dependency glob/minimatch đang có advisory ở lần khảo sát. Runner chỉ có up: một transaction, advisory lock, lịch sử SHA-256 và kiểm tra migration bị sửa/mất/out-of-order. Chưa có down tự động, multi-phase migration, chạy ngoài transaction hoặc quản trị schema nâng cao. Nếu cần các khả năng đó, phải đánh giá lại công cụ và thay ADR, không mở rộng runner tùy tiện.

Migration 001 tạo public.outbox_jobs, occasions, card_styles cùng danh mục minh họa đã đối chiếu frontend. Không tạo user/license/order giả, không chạy tự động và chưa được áp dụng lên Aiven thật. Lịch sử kỹ thuật nằm trong ecards_meta.schema_migrations, không phải bảng sản phẩm trong schema.json.

MIGRATION_DATABASE_URL bắt buộc riêng, không fallback sang tài khoản API. Migration dùng TLS/CA policy chung; người vận hành chạy với quyền DDL tối thiểu. Không có rollback tự động phá dữ liệu; staging backup/restore và review SQL cần có trước production.

## Redis và worker

Redis client fail-fast cho API/producer; worker có connection riêng cho blocking operations. Limiter IP fixed-window dùng Lua nguyên tử, IP hash HMAC, không tin X-Forwarded-For khi chưa cấu hình proxy. Read fallback 10/phút, cache tối đa 10000 key; write/auth/webhook fail-closed 503 khi Redis down. Per-user/quota nghiệp vụ chỉ được bổ sung sau middleware JWT, chưa coi IP limiter là authorization.

Dispatcher claim lease SKIP LOCKED, enqueue UUID bền vững và chỉ ghi dispatched timestamps. Worker khóa outbox row, handler SQL và completed cùng transaction; job đã completed không chạy lại. Retry tối đa 5, lỗi có bộ đếm DB; failed không tự replay vô hạn. Unknown job không được đánh dấu thành công.

Hiện chỉ đăng ký system.probe (SELECT 1), phục vụ kiểm chứng hạ tầng. Chưa có handler payment, email, Cloudinary hoặc fulfillment; không trả kết quả giả cho các nghiệp vụ chưa triển khai. Handler có I/O provider phải được thiết kế hai bước/idempotency phù hợp trước đăng ký, không gọi provider trong row-lock transaction.

## Kiểm chứng và giới hạn

Unit tests cho limiter/fallback/proxy spoof, migration drift/checksum, outbox dispatch/completed/retry. Integration Redis có command riêng yêu cầu REDIS_TEST_URL, không dùng .env thật. Chưa có Docker/Redis/PostgreSQL cục bộ khả dụng trong phiên này nên chưa chạy integration service hoặc migration trên PostgreSQL thật. Supervisor chỉ có cấu hình example Linux; phải chỉnh path/user/env rồi thử stop/restart ở môi trường triển khai.
