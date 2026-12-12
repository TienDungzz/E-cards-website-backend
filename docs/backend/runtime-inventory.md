# Bản kê code trên nhánh đang đọc

File tự sinh từ src/routes/**/*.ts, migrations/*.sql và package.json bằng `npm run docs:runtime`; không sửa tay. `npm run check:runtime` kiểm tra độ lệch và yêu cầu endpoint runtime có trong [API chuẩn](../product/api.md). Không đọc .env hoặc kết nối dịch vụ.

Bản kê phản ánh **code của checkout hiện tại**, không phải trạng thái deploy hoặc bằng chứng đã chạy test. main và phase có thể có số lượng khác nhau. Route cần cấu hình/quyền/DB/provider phù hợp mới sử dụng được; chưa có UI hoặc gửi provider thật chỉ từ việc khai báo route. Tiến độ và bằng chứng tại [kế hoạch](../product/implementation-plan.md).

## Routes khai báo trực tiếp

33 route từ src/routes/. Không liệt kê HEAD tự sinh, CORS OPTIONS ở middleware hoặc route chỉ có trong test. Bộ đọc AST hỗ trợ TypeScript generic; route động cần bổ sung hỗ trợ, không tự bỏ qua.

| Method | Path | Nguồn |
| --- | --- | --- |
| POST | `/api/v1/admin/users/:id/mfa-recoveries` | [src/routes/auth/mfa-support.ts](../../src/routes/auth/mfa-support.ts#L10) |
| POST | `/api/v1/admin/users/:id/mfa-recovery-options` | [src/routes/auth/mfa-support.ts](../../src/routes/auth/mfa-support.ts#L9) |
| POST | `/api/v1/auth/login` | [src/routes/auth/sessions.ts](../../src/routes/auth/sessions.ts#L8) |
| POST | `/api/v1/auth/logout` | [src/routes/auth/refresh.ts](../../src/routes/auth/refresh.ts#L9) |
| POST | `/api/v1/auth/logout-all` | [src/routes/auth/refresh.ts](../../src/routes/auth/refresh.ts#L10) |
| GET | `/api/v1/auth/me` | [src/routes/auth/sessions.ts](../../src/routes/auth/sessions.ts#L9) |
| POST | `/api/v1/auth/mfa/login-verifications` | [src/routes/auth/mfa.ts](../../src/routes/auth/mfa.ts#L8) |
| POST | `/api/v1/auth/mfa/registration-options` | [src/routes/auth/enrollment.ts](../../src/routes/auth/enrollment.ts#L9) |
| POST | `/api/v1/auth/mfa/registration-verifications` | [src/routes/auth/enrollment.ts](../../src/routes/auth/enrollment.ts#L10) |
| POST | `/api/v1/auth/mfa/setup/registration-options` | [src/routes/auth/mfa-setup.ts](../../src/routes/auth/mfa-setup.ts#L9) |
| POST | `/api/v1/auth/mfa/setup/registration-verifications` | [src/routes/auth/mfa-setup.ts](../../src/routes/auth/mfa-setup.ts#L10) |
| POST | `/api/v1/auth/mfa/setup/status` | [src/routes/auth/mfa-setup.ts](../../src/routes/auth/mfa-setup.ts#L8) |
| POST | `/api/v1/auth/password-reset-requests` | [src/routes/auth/password-reset.ts](../../src/routes/auth/password-reset.ts#L7) |
| POST | `/api/v1/auth/password-resets` | [src/routes/auth/password-reset.ts](../../src/routes/auth/password-reset.ts#L8) |
| POST | `/api/v1/auth/reauth/options` | [src/routes/auth/reauth.ts](../../src/routes/auth/reauth.ts#L9) |
| POST | `/api/v1/auth/reauth/verifications` | [src/routes/auth/reauth.ts](../../src/routes/auth/reauth.ts#L10) |
| POST | `/api/v1/auth/refresh` | [src/routes/auth/refresh.ts](../../src/routes/auth/refresh.ts#L8) |
| POST | `/api/v1/auth/register` | [src/routes/auth/registration.ts](../../src/routes/auth/registration.ts#L8) |
| POST | `/api/v1/auth/verify-email` | [src/routes/auth/registration.ts](../../src/routes/auth/registration.ts#L9) |
| GET | `/api/v1/card-styles` | [src/routes/catalog.ts](../../src/routes/catalog.ts#L8) |
| GET | `/api/v1/card-templates` | [src/routes/catalog.ts](../../src/routes/catalog.ts#L9) |
| GET | `/api/v1/card-templates/:id` | [src/routes/catalog.ts](../../src/routes/catalog.ts#L10) |
| GET | `/api/v1/me/mfa/credentials` | [src/routes/auth/credentials.ts](../../src/routes/auth/credentials.ts#L10) |
| DELETE | `/api/v1/me/mfa/credentials/:id` | [src/routes/auth/credentials.ts](../../src/routes/auth/credentials.ts#L13) |
| POST | `/api/v1/me/mfa/credentials/registration-options` | [src/routes/auth/credentials.ts](../../src/routes/auth/credentials.ts#L11) |
| POST | `/api/v1/me/mfa/credentials/registration-verifications` | [src/routes/auth/credentials.ts](../../src/routes/auth/credentials.ts#L12) |
| POST | `/api/v1/me/password` | [src/routes/auth/credentials.ts](../../src/routes/auth/credentials.ts#L14) |
| GET | `/api/v1/me/sessions` | [src/routes/auth/session-management.ts](../../src/routes/auth/session-management.ts#L8) |
| DELETE | `/api/v1/me/sessions/:id` | [src/routes/auth/session-management.ts](../../src/routes/auth/session-management.ts#L9) |
| GET | `/api/v1/occasions` | [src/routes/catalog.ts](../../src/routes/catalog.ts#L7) |
| GET | `/api/v1/plans` | [src/routes/plans.ts](../../src/routes/plans.ts#L6) |
| GET | `/health` | [src/routes/health.ts](../../src/routes/health.ts#L4) |
| GET | `/ready` | [src/routes/health.ts](../../src/routes/health.ts#L5) |

## SQL migration có trong checkout

14 file; 21 bảng khai báo CREATE TABLE. Không đếm ledger schema_migrations do runner tạo. Danh sách không xác nhận database nào đã áp dụng migration; đọc SQL là nguồn chính cho cột/FK/index/trigger runtime. [Schema sản phẩm](../product/database.md) còn chứa phần thiết kế chưa triển khai.

| Migration | Bảng khai báo CREATE TABLE |
| --- | --- |
| [001_foundation.sql](../../migrations/001_foundation.sql) | `outbox_jobs`, `occasions`, `card_styles` |
| [002_registration_email.sql](../../migrations/002_registration_email.sql) | `users`, `auth_tokens`, `email_delivery_intents` |
| [003_email_delivery_lease.sql](../../migrations/003_email_delivery_lease.sql) | — (ALTER/function/trigger) |
| [004_auth_sessions.sql](../../migrations/004_auth_sessions.sql) | `sessions`, `refresh_tokens` |
| [005_password_reset.sql](../../migrations/005_password_reset.sql) | — (ALTER/function/trigger) |
| [006_webauthn_login.sql](../../migrations/006_webauthn_login.sql) | `webauthn_credentials`, `mfa_challenges` |
| [007_passkey_enrollment.sql](../../migrations/007_passkey_enrollment.sql) | — (ALTER/function/trigger) |
| [008_mfa_setup_recovery.sql](../../migrations/008_mfa_setup_recovery.sql) | `audit_logs`, `mfa_setup_requests`, `mfa_support_challenges` |
| [009_mfa_security_notifications.sql](../../migrations/009_mfa_security_notifications.sql) | — (ALTER/function/trigger) |
| [010_reauthentication.sql](../../migrations/010_reauthentication.sql) | `reauth_challenges`, `reauth_grants` |
| [011_account_security_notifications.sql](../../migrations/011_account_security_notifications.sql) | — (ALTER/function/trigger) |
| [012_session_management.sql](../../migrations/012_session_management.sql) | — (ALTER/function/trigger) |
| [013_card_templates.sql](../../migrations/013_card_templates.sql) | `card_templates` |
| [014_plan_versions.sql](../../migrations/014_plan_versions.sql) | `plans`, `plan_versions`, `features`, `plan_features`, `plan_templates` |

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
| `mfa:setup` | `node scripts/mfa-setup.mjs` |
| `predb:migrate` | `npm run build` |
| `predev` | `node scripts/docker-local.mjs` |
| `premfa:setup` | `npm run build` |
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
