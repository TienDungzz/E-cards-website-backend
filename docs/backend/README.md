# Kiến trúc backend E-cards

## Hiện trạng

Đã có Fastify app factory/HTTP entrypoint, config validator, health/readiness DB+Redis, danh mục, migration/worker, register/verify-email, JWT/session, password reset, authorization, [WebAuthn login](webauthn-login.md), [customer enrollment](passkey-enrollment.md), [bootstrap/recovery](mfa-bootstrap-recovery.md) và [reauth/passkey management/password change](reauthentication.md). PostgreSQL/Redis đã kiểm chứng trong Docker local; [session management/audit/notification](session-management.md) đã có, API nghiệp vụ và Cloudinary còn triển khai. Backend cung cấp API cho frontend, lưu dữ liệu nghiệp vụ trong PostgreSQL Docker và hình ảnh/âm thanh trên Cloudinary. Xem [API](api.md) và [Docker](docker.md).

## Cấu trúc đang sử dụng

Đây là cấu trúc theo lớp đã được chủ dự án chọn, theo [ADR 0005](../decisions/0005-layered-backend-structure.md). Routes, controllers, validation, services, repositories, gateways và middlewares là các thư mục riêng; trong mỗi lớp chia auth/catalog/email khi cần.

Toàn bộ mã ứng dụng dùng TypeScript strict và ESM/NodeNext theo [ADR 0006](../decisions/0006-typescript-runtime.md). Import tương đối ghi đuôi .js; npm run build xuất dist/ cho production, dev chạy tsx. types.ts và types/ khai báo contract config, auth, email và các Fastify decorations; JSON Schema/kiểm tra quyền vẫn thực thi tại runtime. Xem [phạm vi và kiểm chứng](typescript-migration.md).

```text
src/
├── app.ts                      # Ghép dependency, middleware và routes
├── server.ts                   # Khởi động/dừng HTTP process
├── worker.ts                   # Khởi động/dừng worker process
├── routes/                      # Method/path, schema, middleware, controller
│   ├── index.ts                # Đăng ký routes toàn ứng dụng
│   ├── health.ts
│   ├── catalog.ts
│   ├── plans.ts
│   └── auth/                    # Registration, sessions, refresh, reset, MFA
├── controllers/                 # Nhận request, gọi service, trả response
│   ├── index.ts                # Tạo dependency và ghép controller
│   ├── health.ts
│   ├── catalog.ts
│   ├── plans.ts
│   └── auth/
├── validation/                  # JSON Schema request
│   ├── catalog.ts
│   ├── plans.ts
│   └── auth/
├── services/                    # Nghiệp vụ và điều phối use case
│   ├── catalog.ts
│   ├── plans.ts
│   ├── email.ts
│   └── auth/                    # Có mfa/ cho proof/options/verification
├── repositories/                # SQL, transaction, lock và persistence
│   ├── catalog.ts
│   ├── plans.ts
│   ├── email.ts
│   └── auth/
├── gateways/
│   ├── email.ts                # Factory chọn adapter EmailGateway theo cấu hình
│   └── email/                  # HTTP helper chung và adapter SendGrid/Resend
├── middlewares/                 # Auth, authorization, CSRF/CORS, rate limit,
│                                # error handler và security headers
├── config/                      # Tổng hợp/validate env, email, JWT, WebAuthn
├── infrastructure/              # pg/Redis connection, migrations, outbox,
│                                # BullMQ adapter và secret loader
└── utils/                       # Crypto/helper thuần, auth tokens/errors
```

Ngoài `src/`: `migrations/` giữ SQL đã áp dụng bất biến; `tests/` giữ unit tests, `tests/integration/` dùng database Docker riêng, `tests/helpers/` giữ fixture; `scripts/` là công cụ check/generate/launch; `deploy/` chứa Docker certificate init và Supervisor example. `compose.yaml` là stack local cơ bản, `compose.dev.yaml` thêm Watch cho dev; `docs/product/` giữ thiết kế sản phẩm, không phải schema runtime.

## Trách nhiệm và phụ thuộc

| Thành phần | Trách nhiệm |
| --- | --- |
| routes | Khai báo method/path, gắn validation/middleware và controller; không xử lý nghiệp vụ |
| controllers | Nhận HTTP request, gọi service, trả status/cookie/envelope |
| validation | Kiểm tra payload, query, params và kích thước bằng JSON Schema |
| services | Nghiệp vụ, quyền sử dụng và điều phối password/token/proof/provider |
| repositories | Truy cập dữ liệu, SQL có tham số, transaction và lock |
| gateways | Tích hợp dịch vụ ngoài qua contract nội bộ |
| middlewares | Xác thực, phân quyền, CORS/CSRF, request ID/headers, lỗi và giới hạn request |

Các lớp hỗ trợ gồm config (đọc/validate env), infrastructure (kết nối/queue/outbox/migration/secrets) và utils (crypto/helper thuần). app.ts và controllers/index.ts ghép dependency; controller handler nhận use case, không query SQL hoặc tự tạo database client.

Luồng HTTP: server → app → routes gắn middleware/validation → controllers → services → repositories/gateways. Luồng nền: worker → queue adapter → email service → repository/gateway. Email gọi provider ngoài transaction giữ row lock; trạng thái/lease được claim và finalize riêng.

MFA repository giữ user/session/challenge/credential lock và gọi callback xác minh thuần trong cùng transaction; callback chỉ chạy crypto/library, không I/O provider. Cách tách file không làm mất tính nguyên tử của attempt cap, replay, counter hoặc session issuance. Access JWT chỉ tạo sau commit.

Controller handler đã tách khỏi routes và chịu trách nhiệm HTTP thực tế. Lint chặn SQL trong route/controller/service, chặn routes gọi persistence/use case trực tiếp và chặn repository/adapter import ngược lớp HTTP. `project-standards.json` yêu cầu từng lớp có code thực; quy trình check trước khi hoàn thành ở [conventions](../conventions.md).

## Dữ liệu

Thiệp dự kiến có định danh, chủ sở hữu là tài khoản đã đăng nhập, trạng thái nháp/công khai, nội dung đã validate và thời gian tạo/cập nhật. PostgreSQL chỉ lưu metadata/tham chiếu Cloudinary; không lưu URL blob tạm của browser. Nội dung Editor.js cần schema và allowlist block.

Cloudinary là nơi lưu hình ảnh và âm thanh đã chọn. Frontend có cấu hình Cloudinary công khai, chưa xác nhận luồng upload hoàn chỉnh. Khi triển khai, secret và việc ký upload thuộc backend. Chi tiết tại [lưu trữ và tích hợp](storage.md). Endpoint xem trước link hiện là mẫu bên thứ ba; cần chốt provider và kiểm soát URL trước khi tích hợp server.

Trước phát hành cần migration PostgreSQL, test API/quyền truy cập, giới hạn payload/upload, CORS theo origin thực tế, quản lý secret và log không chứa nội dung riêng tư. Xem [bảo mật](../security/README.md), [chịu tải](reliability.md) và [chất lượng](../quality/README.md).

## Nguồn thiết kế

[Product](../product/README.md) giữ quy tắc E-cards; [schema.json](../product/schema.json) sinh database/sơ đồ, [API](../product/api.md) là danh sách endpoint chính. JWT, Redis rate limit và worker đã chạy local; Supervisor là cấu hình vận hành tùy cách triển khai theo [runtime](../product/runtime-and-request-security.md).

Stack kỹ thuật theo [ADR 0001](../decisions/0001-backend-stack.md); các đầu vào sản phẩm/provider/domain theo [giai đoạn 1](../product/phase-1-decisions.md).
