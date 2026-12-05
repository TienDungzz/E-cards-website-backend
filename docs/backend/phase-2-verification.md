# Giai đoạn 2 Nền tảng và bằng chứng kiểm tra

Ngày 2026-12-03, merge giai đoạn 1 vào main local và triển khai trên nhánh `phase/02-backend-foundation`. Phạm vi nghiệm thu là dev local theo quyết định task 1.5; staging/production chưa triển khai, cần domain/credential, quyền database và kiểm tra riêng trước phát hành.

Đây là bằng chứng tại mốc giai đoạn 2; các mô tả auth/email chưa có bên dưới thuộc thời điểm đó. Runtime hiện tại theo [backend README](README.md), tiến độ auth/MFA ở [kế hoạch](../product/implementation-plan.md).

## Kiến trúc module

Catalog hiện nằm tại `src/routes/catalog.mjs`, `src/controllers/catalog.mjs`, `src/validation/catalog.mjs`, `src/services/catalog.mjs` và `src/repositories/catalog.mjs` theo [ADR 0005](../decisions/0005-layered-backend-structure.md). Routes gắn schema/middleware/controller, controller gọi service chọn projection công khai, repository dùng SQL cố định cho occasions/styles. Infrastructure chứa pool/TLS/transaction, Redis, migration và outbox.

GET `/api/v1/occasions` và `/api/v1/card-styles` đọc danh mục active đã seed, chỉ trả id/code/label_vi/label_en; query không hỗ trợ bị từ chối. Thiếu/lỗi DB trả 503 an toàn. Đây chưa phải API quản lý template, auth hoặc thương mại.

## PostgreSQL 17

DB dùng TLS xác thực CA/hostname, pool có giới hạn, connection/query/statement timeout. `DATABASE_TRANSACTION_TIMEOUT_MS` mặc định 10000 (trần 60000), `DATABASE_IDLE_TRANSACTION_TIMEOUT_MS` mặc định 5000 (trần 30000). PostgreSQL 17 áp timeout theo session; không đặt toàn server. URI không được ghi đè options/TLS/timeout do server quản lý. PostgreSQL cũ hơn 17 không thuộc cấu hình đã kiểm chứng.

Transaction giữ một client, rollback khi lỗi, loại client lỗi khỏi pool. Client đang checkout có listener lỗi để PostgreSQL đóng kết nối do timeout không gây uncaught error. Timeout không hủy được JavaScript tùy ý hoặc tác vụ provider ngoài DB; không đặt I/O provider trong transaction business.

Test thật kiểm tra TLS, rollback dữ liệu, transaction bị server cắt đúng hạn và pool truy vấn tiếp được; migration advisory lock đồng thời, chạy lại không trùng, checksum drift và SQL lỗi rollback toàn bộ. Các rule theo [PostgreSQL 17](https://www.postgresql.org/docs/17/runtime-config-client.html) và [pg](https://node-postgres.com/apis/client).

## Redis và worker

Limiter Lua atomic theo IP cho nhóm read/auth/write/webhook; HMAC key không lưu IP thô. Redis lỗi chặn write/auth/webhook, read fallback có giới hạn; /health không phụ thuộc limiter để giữ liveness. /ready vẫn kiểm tra PostgreSQL/Redis, không phải liveness. Per-user quota bổ sung sau khi có JWT ở giai đoạn 3.

Worker có durable outbox, lease, retry, job ID ổn định và transaction handler; kiểm thử xóa một queue job pending rồi dispatch lại từ PostgreSQL và thực thi đúng một lần, kể cả xử lý trùng completed. Đây là mô phỏng mất job; chưa chứng minh mất volume/restore toàn Redis hoặc side effect provider exactly-once.

Docker stop worker đã kiểm tra SIGTERM và exit code 0, sau đó khởi động lại. Handler runtime vẫn chỉ system.probe; handler SQL thử nghiệm chỉ chạy trong test, không seed business effect lên ecards_local.

## Test và CI

```sh
npm run check:config
npm run check
node scripts/docker-local.mjs
docker compose --env-file .env.example --profile verify build test
docker compose --env-file .env.example --profile verify run --rm test
```

Test target chạy docs/structure/lint/schema và 26 unit tests. Integration báo 6 test/subtest đạt, bao gồm Redis 100 request đồng thời, PostgreSQL/migration, worker và readiness. Mỗi lần integration tạo database `ecards_test_<random>` riêng và queue prefix riêng; chỉ kết nối bootstrap local hostname postgres/database ecards_local khi marker INTEGRATION_DOCKER_LOCAL=1, không đọc .env thật. Cleanup chỉ drop database vừa tạo, không FLUSHDB và không xóa ecards_local. Test cần tài khoản bootstrap local có CREATEDB; không cấp quyền đó cho runtime production.

Đã kiểm tra HTTP thực tế khi stop Redis: /ready=503 và /health=200; khởi động lại /ready=200, catalog có 4 dịp. Stack đã được trả về hoạt động. DB lỗi cũng có test kết nối không tới được; chưa diễn tập mất máy chủ hoặc phục hồi backup.

[Workflow CI](../../.github/workflows/check.yml) thiết lập checkout, build/check, integration, API startup và outage smoke, dọn volume project CI riêng. Các lệnh tương ứng đã chạy local; chưa push/khởi chạy GitHub Actions nên không báo CI remote đã xanh. Không chạy lệnh cleanup volume của CI lên stack dev đang giữ dữ liệu.

## Giới hạn còn lại

Không coi nền tảng local là production: tài khoản database local có quyền bootstrap, Redis local chưa có ACL, chưa có user JWT/MFA hoặc per-user limiter. Email/payment/Cloudinary, backup/restore và retention jobs triển khai ở giai đoạn chức năng/vận hành. Chi tiết Docker tại [docker.md](docker.md).
