# ADR 0001 Nền tảng backend

- Trạng thái: nền tảng đã chọn; ngôn ngữ được thay bằng [ADR 0006](0006-typescript-runtime.md), migration theo ADR 0002.
- Ngày: 2026-12-02.
- Phạm vi: task 1.1 và phần nền tảng giai đoạn 2.

Đây là quyết định tại mốc foundation. Migration được cập nhật ở [ADR 0002](0002-foundation-migrations.md), PostgreSQL Docker ở [ADR 0003](0003-docker-postgresql.md), cấu trúc code theo lớp ở [ADR 0005](0005-layered-backend-structure.md). Giới hạn kiểm chứng bên dưới thuộc thời điểm ghi ADR; tiến độ hiện tại ở [kế hoạch](../product/implementation-plan.md).

## Quyết định

| Phần | Lựa chọn | Lý do |
| --- | --- | --- |
| Ngôn ngữ | Ban đầu JavaScript ESM; hiện chuyển TypeScript strict theo ADR 0006 | Dev dùng tsx, production build dist/ |
| HTTP | Fastify 5, version pin trong lockfile | Schema validation/serialization, test inject và lifecycle hooks |
| Database | node-postgres (pg), repository SQL có tham số | Composite FK, partial index, locking và transaction được kiểm soát trực tiếp |
| Migration | Lựa chọn ban đầu node-pg-migrate; đã được ADR 0002 thay bằng SQL runner | Hỗ trợ SQL/PostgreSQL; không tự sinh bảng từ schema tài liệu |
| Test | node:test + Fastify inject | Test HTTP/config mà không mở cổng hoặc dùng credentials thật |
| Auth/queue | Giữ thiết kế JWT/WebAuthn và Redis/BullMQ | Chưa triển khai ở bước foundation này |

Chưa dùng ORM để tránh hai nguồn schema/migration cạnh tranh. Transaction phải giữ cùng một pg client; không dùng pool.query cho từng câu trong cùng transaction. Framework JSON schema chỉ là code server tin cậy, không compile schema do người dùng gửi.

## Nền tảng đã triển khai

Tách app factory khỏi entrypoint server, config validation, health/readiness DB, lỗi JSON an toàn, request ID do server cấp và giới hạn body. Database adapter dùng TLS rejectUnauthorized=true, CA path từ cấu hình, timeout và pool có trần. sslmode trong URI được chuẩn hóa để không ghi đè TLS policy; các tham số TLS chồng chéo bị từ chối.

Không tự kết nối/chạy migration vào Aiven thật khi test. Runtime local không có DATABASE_URL vẫn khởi động, /ready trả 503; staging/production yêu cầu DATABASE_URL. Tại ADR 0001 readiness chỉ có database; ADR 0002 bổ sung Redis. Provider vẫn chưa kiểm tra.

## Dependency và kiểm chứng

Fastify/pg pin bằng package-lock.json. ESLint được nâng trong cùng major để khắc phục advisory; npm audit sau cập nhật trả 0 advisory tại thời điểm kiểm tra. node-pg-migrate chưa giữ trong dependencies vì phiên bản khảo sát có glob/minimatch advisory; [ADR 0002](0002-foundation-migrations.md) thay bằng runner SQL foundation có phạm vi giới hạn.

Chạy npm test và npm run check. Test foundation dùng fake pool/dependency và Fastify inject; chưa chứng minh TLS/connectivity/transaction trên PostgreSQL thật. npm audit là kiểm tra advisory đã biết, không chứng minh không có lỗ hổng.

Nguồn: [Fastify schemas](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/), [pg TLS](https://node-postgres.com/features/ssl), [pg transactions](https://node-postgres.com/features/transactions), [node-pg-migrate](https://salsita.github.io/node-pg-migrate/).
