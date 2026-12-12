# E-cards Website Backend

Backend cung cấp API cho frontend Vue 3 tại thư mục sibling `../E-cards-website`.

## Hiện trạng

Đã có Fastify, danh mục dịp/kiểu thiệp và API đọc mẫu đã phát hành, register/verify-email, JWT/session, password reset, authorization, [WebAuthn MFA login](docs/backend/webauthn-login.md), [customer enrollment](docs/backend/passkey-enrollment.md), [bootstrap/recovery qua hỗ trợ](docs/backend/mfa-bootstrap-recovery.md) và [reauth/thêm-thu hồi passkey/đổi mật khẩu](docs/backend/reauthentication.md). Email mặc định disabled, chưa gửi thư thật. [Quản lý phiên/audit/notification](docs/backend/session-management.md) đã có cho các luồng auth hiện tại; Cloudinary, thanh toán và analytics còn triển khai. Xem [JWT/session](docs/backend/jwt-sessions.md) và [password reset](docs/backend/password-reset.md).

| Thành phần đã chọn | Trách nhiệm |
| --- | --- |
| PostgreSQL trong Docker | Dữ liệu nghiệp vụ, quyền, đơn hàng, ledger và outbox |
| Cloudinary | Hình ảnh, âm thanh; database lưu metadata |
| JWT + rotating refresh token | Access Bearer, refresh cookie HttpOnly; thu hồi bằng session metadata |
| Redis + worker | Rate limit và queue BullMQ; đã có worker nền tảng |
| Supervisor | Quản lý process API/worker trên Linux khi có runtime |
| GA4 | Traffic; doanh thu lấy từ database/thanh toán đã đối soát |

## Cài đặt và chạy

Cần Node.js nhánh 22 từ 22.13 hoặc Node.js 24+, Docker Desktop đang chạy Linux containers. Nếu chưa có `.env.dev`, sao chép `.env.example` thành `.env.dev` trước khi chạy.

```sh
npm ci
npm run dev
```

`npm run dev` khởi tạo credential local nếu chưa có, build/chạy PostgreSQL/Redis/migration/API/worker và giữ terminal để Compose Watch theo dõi code. Lưu file trong `src/` sẽ tự restart API/worker; sửa `package.json` hoặc `package-lock.json` sẽ tự rebuild. Dùng Docker Compose hỗ trợ Watch action restart (đã kiểm chứng với 5.1.4). Dừng bằng Ctrl+C hoặc `npm run dev:stop` ở terminal khác. Không commit secret. PowerShell chặn npm.ps1 thì dùng `npm.cmd`.

| Môi trường | Lệnh | File env |
| --- | --- | --- |
| Local, Docker tự reload | `npm run dev` | `.env.dev` cho Compose; compose.yaml + compose.dev.yaml |
| Local, API Node trực tiếp/watch | `npm run dev:api` | `.env` |
| Local, API Node trực tiếp/không watch | `npm run start:local` | `.env` |
| Staging | `npm run start:staging` | `.env.staging` |
| Production | `npm start` hoặc `npm run start:production` | `.env.production` |

## Tài liệu và kiểm tra

- [Tổng quan tài liệu](docs/README.md) và [hướng dẫn chạy](docs/getting-started.md).
- [Kế hoạch triển khai](docs/product/implementation-plan.md): theo dõi giai đoạn và task.
- [CHANGELOG](CHANGELOG.md): nhật ký thay đổi theo ngày, mục mới nhất ở trên cùng.
- [Sản phẩm](docs/product/README.md), [database](docs/product/database.md), [API](docs/product/api.md) và [ảnh sơ đồ](docs/product/diagrams/README.md).
- [Quy ước thống nhất](docs/conventions.md) và [yêu cầu bảo mật](docs/product/security-controls.md).

```sh
npm run check:config
npm run check
```

`check` chạy docs/cấu trúc/typecheck/lint, độ đồng bộ schema, build và unit tests trên dist/. Integration PostgreSQL/Redis/auth/worker chạy riêng trong Docker theo [hướng dẫn kiểm tra](docs/quality/README.md). Sửa `docs/product/schema.json` rồi chạy `npm run docs:generate`; Windows xuất lại PNG bằng `npm run docs:images`. Mã ứng dụng dùng TypeScript strict; dev chạy tsx, production chạy dist/ sau npm run build. [Cấu trúc code](docs/backend/README.md) dùng các thư mục routes/controllers/validation/services/repositories/gateways/middlewares riêng theo yêu cầu chủ dự án.

Chạy npm run build trước các script staging/production, gồm cả worker và migration. npm run start:local tự build; npm run dev vẫn chạy toàn bộ Docker với tự reload. Chi tiết tại [chuyển đổi TypeScript](docs/backend/typescript-migration.md).

Tiến độ hiện tại: [quyết định giai đoạn 1](docs/product/phase-1-decisions.md), [ADR stack](docs/decisions/0001-backend-stack.md). Chưa bật checkout khi giá/provider chưa chốt.

Redis limiter, SQL migration và worker foundation hiện có theo [hướng dẫn vận hành](docs/backend/foundation-operations.md). Service integration và handler nghiệp vụ vẫn chưa hoàn thành.

Chạy toàn bộ stack bằng Docker Desktop theo [hướng dẫn Docker](docs/backend/docker.md).
