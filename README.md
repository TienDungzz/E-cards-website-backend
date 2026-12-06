# E-cards Website Backend

Backend cung cấp API cho frontend Vue 3 tại thư mục sibling `../E-cards-website`.

## Hiện trạng

Đã có Fastify foundation: GET /health, GET /ready và hai API danh mục GET /api/v1/occasions, GET /api/v1/card-styles đọc PostgreSQL. DB adapter có TLS/pool/query và transaction timeout; 26 unit tests và bộ integration PostgreSQL/Redis/worker đã đạt trong Docker local. JWT, Cloudinary, thanh toán và analytics chưa có runtime nghiệp vụ; worker chỉ có handler kiểm tra hạ tầng. Xem [bằng chứng giai đoạn 2](docs/backend/phase-2-verification.md).

| Thành phần đã chọn | Trách nhiệm |
| --- | --- |
| PostgreSQL trong Docker | Dữ liệu nghiệp vụ, quyền, đơn hàng, ledger và outbox |
| Cloudinary | Hình ảnh, âm thanh; database lưu metadata |
| JWT + rotating refresh token | Access Bearer, refresh cookie HttpOnly; thu hồi bằng session metadata |
| Redis + worker | Rate limit và queue BullMQ; đã có worker nền tảng |
| Supervisor | Quản lý process API/worker trên Linux khi có runtime |
| GA4 | Traffic; doanh thu lấy từ database/thanh toán đã đối soát |

## Cài đặt và chạy

Cần Node.js nhánh 22 từ 22.13 hoặc Node.js 24+, Docker Desktop đang chạy Linux containers. Nếu chưa có `.env.dev`, sao chép `.env.example` thành `.env.dev`.

```sh
npm ci
npm run dev
```

`npm run dev` khởi tạo credential nếu chưa có, build/chạy stack và giữ terminal với Compose Watch. Dev chạy TypeScript bằng tsx; lưu src/ tự restart API/worker; thay package.json/package-lock.json hoặc tsconfig tự rebuild. Ctrl+C hoặc npm run dev:stop dừng stack; npm run dev:logs xem log. Không commit secret. PowerShell chặn npm.ps1 thì dùng `npm.cmd`.

| Môi trường | Lệnh | File env |
| --- | --- | --- |
| Local, Docker tự reload | `npm run dev` | `.env.dev` cho Compose |
| Local, API Node trực tiếp/watch | `npm run dev:api` | `.env` |
| Local, không watch | `npm run start:local` | `.env` |
| Staging | `npm run start:staging` | `.env.staging` |
| Production | `npm start` hoặc `npm run start:production` | `.env.production` |

Mã ứng dụng dùng TypeScript strict. Chạy `npm run build` trước khi khởi động staging/production hoặc worker/migration của các môi trường đó; runtime chạy dist/. `start:local` tự build trước khi chạy. Chi tiết tại [chuyển đổi TypeScript](docs/backend/typescript-migration.md).

## Tài liệu và kiểm tra

- [Tổng quan tài liệu](docs/README.md) và [hướng dẫn chạy](docs/getting-started.md).
- [Kế hoạch triển khai](docs/product/implementation-plan.md): theo dõi giai đoạn và task.
- [Sản phẩm](docs/product/README.md), [database](docs/product/database.md), [API](docs/product/api.md) và [ảnh sơ đồ](docs/product/diagrams/README.md).
- [Quy ước thống nhất](docs/conventions.md) và [yêu cầu bảo mật](docs/product/security-controls.md).

```sh
npm run check:config
npm run check
```

`check` chạy docs/cấu trúc/typecheck/lint/schema, build và unit tests. Integration PostgreSQL/Redis/worker chạy riêng theo [Docker](docs/backend/docker.md). Cấu trúc theo lớp tại [backend README](docs/backend/README.md); [AGENTS.md](AGENTS.md) yêu cầu check trước khi báo hoàn thành. Thay đổi nền tảng dùng chung được merge vào main rồi tích hợp vào phase đang làm; auth phase 3 vẫn ở nhánh riêng.

Tiến độ hiện tại: [quyết định giai đoạn 1](docs/product/phase-1-decisions.md), [ADR stack](docs/decisions/0001-backend-stack.md). Chưa bật checkout khi giá/provider chưa chốt.

Redis limiter, SQL migration và worker foundation hiện có theo [hướng dẫn vận hành](docs/backend/foundation-operations.md). Service integration và handler nghiệp vụ vẫn chưa hoàn thành.

Chạy toàn bộ stack bằng Docker Desktop theo [hướng dẫn Docker](docs/backend/docker.md).
