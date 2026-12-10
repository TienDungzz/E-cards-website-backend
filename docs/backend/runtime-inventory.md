# Bản kê code trên nhánh đang đọc

File tự sinh từ src/routes/**/*.ts, migrations/*.sql và package.json bằng `npm run docs:runtime`; không sửa tay. `npm run check:runtime` kiểm tra độ lệch và yêu cầu endpoint runtime có trong [API chuẩn](../product/api.md). Không đọc .env hoặc kết nối dịch vụ.

Bản kê phản ánh **code của checkout hiện tại**, không phải trạng thái deploy hoặc bằng chứng đã chạy test. main và phase có thể có số lượng khác nhau. Route cần cấu hình/quyền/DB/provider phù hợp mới sử dụng được; chưa có UI hoặc gửi provider thật chỉ từ việc khai báo route. Tiến độ và bằng chứng tại [kế hoạch](../product/implementation-plan.md).

## Routes khai báo trực tiếp

4 route từ src/routes/. Không liệt kê HEAD tự sinh, CORS OPTIONS ở middleware hoặc route chỉ có trong test. Bộ đọc AST hỗ trợ TypeScript generic; route động cần bổ sung hỗ trợ, không tự bỏ qua.

| Method | Path | Nguồn |
| --- | --- | --- |
| GET | `/api/v1/card-styles` | [src/routes/catalog.ts](../../src/routes/catalog.ts#L8) |
| GET | `/api/v1/occasions` | [src/routes/catalog.ts](../../src/routes/catalog.ts#L7) |
| GET | `/health` | [src/routes/health.ts](../../src/routes/health.ts#L4) |
| GET | `/ready` | [src/routes/health.ts](../../src/routes/health.ts#L5) |

## SQL migration có trong checkout

1 file; 3 bảng khai báo CREATE TABLE. Không đếm ledger schema_migrations do runner tạo. Danh sách không xác nhận database nào đã áp dụng migration; đọc SQL là nguồn chính cho cột/FK/index/trigger runtime. [Schema sản phẩm](../product/database.md) còn chứa phần thiết kế chưa triển khai.

| Migration | Bảng khai báo CREATE TABLE |
| --- | --- |
| [001_foundation.sql](../../migrations/001_foundation.sql) | `outbox_jobs`, `occasions`, `card_styles` |

## Npm scripts

Nguồn trực tiếp từ package.json; hướng dẫn môi trường tại [getting started](../getting-started.md) và [Docker](docker.md).

| Script | Command |
| --- | --- |
| `audit:deps` | `npm audit --audit-level=moderate` |
| `build` | `node scripts/build.mjs` |
| `check` | `node scripts/check-project.mjs --run` |
| `check:config` | `node scripts/check-config.mjs` |
| `check:docs` | `node scripts/check-docs.mjs` |
| `check:quality` | `node scripts/check-quality.mjs --run` |
| `check:runtime` | `node scripts/generate-runtime-docs.mjs --check` |
| `check:schema` | `node scripts/generate-schema-docs.mjs --check` |
| `check:static` | `node scripts/check-project.mjs` |
| `check:structure` | `node scripts/check-structure.mjs` |
| `db:migrate` | `node --env-file-if-exists=.env scripts/migrate.mjs` |
| `db:migrate:production` | `node --env-file-if-exists=.env.production scripts/migrate.mjs` |
| `db:migrate:staging` | `node --env-file-if-exists=.env.staging scripts/migrate.mjs` |
| `dev` | `docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml up --build --watch --menu=false` |
| `dev:api` | `node --env-file-if-exists=.env --import tsx --watch src/server.ts` |
| `dev:logs` | `docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml logs -f api worker` |
| `dev:stop` | `docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml stop` |
| `docs:generate` | `node scripts/generate-schema-docs.mjs` |
| `docs:images` | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/render-db-diagrams.ps1` |
| `docs:runtime` | `node scripts/generate-runtime-docs.mjs` |
| `lint` | `eslint . --max-warnings 0` |
| `predb:migrate` | `npm run build` |
| `predev` | `node scripts/docker-local.mjs` |
| `prestart:local` | `npm run build` |
| `pretest` | `npm run build` |
| `pretest:integration` | `npm run build` |
| `pretest:integration:redis` | `npm run build` |
| `start` | `node scripts/start.mjs production` |
| `start:local` | `node --env-file-if-exists=.env dist/server.js` |
| `start:production` | `node scripts/start.mjs production` |
| `start:staging` | `node scripts/start.mjs staging` |
| `test` | `node --test tests/*.test.mjs` |
| `test:integration` | `node --test tests/integration-entry.mjs` |
| `test:integration:redis` | `node --test tests/redis-integration-entry.mjs` |
| `typecheck` | `tsc --noEmit` |
| `worker:local` | `node --env-file-if-exists=.env --import tsx src/worker.ts` |
| `worker:production` | `node scripts/start.mjs production worker` |
| `worker:staging` | `node scripts/start.mjs staging worker` |
