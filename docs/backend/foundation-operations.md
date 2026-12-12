# Chạy migration Redis và worker nền tảng

## Trạng thái

Đã có runner SQL, rate limiter Redis, outbox dispatcher/consumer, worker entrypoint và Supervisor example. Handler system.probe kiểm tra hạ tầng; email.send dùng external gateway khi đã cấu hình provider, theo [auth giai đoạn 3](phase-3-authentication.md). Kiểm thử PostgreSQL/Redis/worker thật theo [giai đoạn 2](phase-2-verification.md), gateway SendGrid vẫn fake trong test.

## Chuẩn bị local

Nếu đã cài Docker, dùng [hướng dẫn Docker local](docker.md) để chạy API, worker, PostgreSQL và Redis cô lập. Redis dùng TLS, AOF/noeviction và không mở cổng host; Compose này không dành deploy public/production. Nếu dùng Redis remote phải REDIS_URL=rediss://... với auth/TLS đúng nhà cung cấp. Không dùng cổng Redis public không bảo vệ.

Cập nhật .env riêng: DATABASE_URL, CA path, REDIS_URL, RATE_LIMIT_KEY_SECRET random >=32 ký tự và QUEUE_PREFIX đúng môi trường. Không gửi các biến này cho frontend. Staging/production bắt buộc DB/Redis/key secret; local không Redis chỉ có read fallback, write trả 503.

Biến số nguyên (PORT, DATABASE_*_MS, DATABASE_POOL_SIZE, REDIS_TIMEOUT_MS, WORKER_CONCURRENCY, BODY_LIMIT_BYTES) chỉ nhận chữ số thập phân; giá trị như `1e3`, `0x10`, `1.0` hoặc có khoảng trắng bị từ chối khi khởi động thay vì tự chuyển đổi.

## Migration explicit

Điền MIGRATION_DATABASE_URL bằng tài khoản migration riêng rồi chạy npm run db:migrate (local), db:migrate:staging hoặc db:migrate:production. Lệnh đọc env tương ứng; APP_ENV nên đặt đúng trong file env. Không tự chạy command này trên database production từ test hoặc server boot.

Mã runtime dùng TypeScript theo [ADR 0006](../decisions/0006-typescript-runtime.md). Local db:migrate tự build; staging/production phải chạy npm run build trong CI/deploy trước khi gọi migration, API hoặc worker. Docker build tự compile vào dist/. Dev API/worker chạy tsx; Supervisor chạy artifact dist/.

Runner giữ advisory lock và áp dụng toàn bộ file SQL pending trong một transaction. SHA-256/history ngăn sửa migration đã áp dụng. Có conflict với bảng đã tồn tại nhưng không có history thì dừng, không tự ghi đè/baseline. Review backup và SQL trước chạy; không có down tự động.

## API và worker

- Toàn bộ stack Docker local: npm run dev (gồm API/worker/DB/Redis/migration), cấu hình theo [Docker local](docker.md).
- API Node trực tiếp: npm run dev:api hoặc start:local, start:staging, start:production.
- Worker: npm run worker:local, worker:staging hoặc worker:production.
- /health là liveness. /ready cần cả SELECT 1 PostgreSQL và PING Redis, timeout hữu hạn; không kiểm tra provider thanh toán/Cloudinary.
- Không ghi outbox completed chỉ vì queue.add thành công. Business transaction dùng enqueueOutbox với client đang transaction, không pool.query rời rạc.
- Outbox failed cần điều tra và replay có audit; không reset attempts/status tự động. Không xóa completed sớm làm mất idempotency nghiệp vụ.
- Email intent đã ở trạng thái cuối (`accepted` -> `completed`, `rejected`/`unknown` -> `failed`) mà job outbox còn mở sẽ được đồng bộ trạng thái khi claim, không bị dispatcher enqueue lặp vô hạn.
- API/worker giữ handler SIGINT/SIGTERM suốt quá trình dừng: tín hiệu lặp (Ctrl+C qua npm/start.mjs, Supervisor stopasgroup) không làm Node thoát ngay; deadline 10 giây (API) hoặc 30 giây (worker) vẫn cưỡng chế thoát.

Supervisor example tại [ecards.conf.example](../../deploy/supervisor/ecards.conf.example), chạy Node trực tiếp dưới user ecards và env tại /etc/ecards/backend.env. Chỉnh absolute path/user/log directory, quyền đọc secret và health monitoring. Windows không chạy Supervisor native; dùng terminal/WSL/Linux để thử.

## Kiểm tra

npm test và npm run check chạy unit/HTTP/config/schema, không đọc .env thật. Test Redis riêng vẫn dùng REDIS_TEST_URL và npm run test:integration:redis. Bộ PostgreSQL/Redis/worker integration dùng Compose verify với database test riêng; xem [nghiệm thu giai đoạn 2](phase-2-verification.md). Không FLUSHDB, không migrate database production. Workflow CI đã cấu hình, chưa chạy remote.

[ADR 0002](../decisions/0002-foundation-migrations.md) ghi quyết định, giới hạn và phạm vi chưa kiểm chứng.
