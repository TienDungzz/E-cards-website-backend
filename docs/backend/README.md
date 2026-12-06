# Kiến trúc backend E-cards

## Hiện trạng

Đã có Fastify app factory/HTTP entrypoint, config validator, GET /health và GET /ready kiểm tra DB+Redis, migration nền tảng và worker. PostgreSQL/Redis đã kiểm chứng trong Docker local; API nghiệp vụ, Cloudinary và auth chưa triển khai. Backend cung cấp API cho frontend, lưu dữ liệu nghiệp vụ trong PostgreSQL Docker và hình ảnh/âm thanh trên Cloudinary. Xem [API đề xuất](api.md) và [Docker](docker.md).

## Cấu trúc nền tảng hiện tại

Main dùng cấu trúc theo lớp theo [ADR 0005](../decisions/0005-layered-backend-structure.md). Auth/JWT/MFA/email đang được triển khai riêng trên phase 3, chưa được merge vào main.

Mã ứng dụng dùng TypeScript strict theo [ADR 0006](../decisions/0006-typescript-runtime.md). Dev dùng tsx; production chạy dist/ sau npm run build. Các lớp chia sẻ kiểu qua types.ts, import tương đối dùng đuôi .js. Xem [phạm vi chuyển đổi và kiểm chứng](typescript-migration.md).

```text
src/
├── app.ts
├── server.ts
├── worker.ts
├── types.ts         # config, dependency và contract nội bộ
├── routes/          # index, health, catalog
├── controllers/     # index ghép dependency, health, catalog
├── validation/      # catalog JSON Schema
├── services/        # catalog use case
├── repositories/    # catalog SQL
├── middlewares/     # error handler, rate limit, security headers
├── config/          # index.ts tổng hợp env
└── infrastructure/  # PostgreSQL/Redis, outbox, queue, migrations, secrets
```

## Trách nhiệm

| Thành phần | Trách nhiệm |
| --- | --- |
| routes | Khai báo method/path, schema, middleware và controller |
| controllers | Nhận HTTP request, gọi service, trả response |
| validation | Kiểm tra payload, query, params và kích thước |
| services | Nghiệp vụ thiệp, quyền sở hữu và chia sẻ |
| repositories | Truy cập dữ liệu và transaction |
| gateways | Tích hợp storage và dịch vụ ngoài |
| middlewares | Xác thực, request ID, xử lý lỗi và giới hạn request |

Gateway provider sẽ thêm khi có tích hợp thực tế; chưa tạo folder rỗng hoặc đưa auth/email của phase 3 vào main. Lint kiểm tra ranh giới, structure checker kiểm tra phần đã có. Bằng chứng kiểm tra tại [shared refactor verification](shared-refactor-verification.md).

## Dữ liệu

Thiệp dự kiến có định danh, chủ sở hữu là tài khoản đã đăng nhập, trạng thái nháp/công khai, nội dung đã validate và thời gian tạo/cập nhật. PostgreSQL chỉ lưu metadata/tham chiếu Cloudinary; không lưu URL blob tạm của browser. Nội dung Editor.js cần schema và allowlist block.

Cloudinary là nơi lưu hình ảnh và âm thanh đã chọn. Frontend có cấu hình Cloudinary công khai, chưa xác nhận luồng upload hoàn chỉnh. Khi triển khai, secret và việc ký upload thuộc backend. Chi tiết tại [lưu trữ và tích hợp](storage.md). Endpoint xem trước link hiện là mẫu bên thứ ba; cần chốt provider và kiểm soát URL trước khi tích hợp server.

Trước phát hành cần migration PostgreSQL, test API/quyền truy cập, giới hạn payload/upload, CORS theo origin thực tế, quản lý secret và log không chứa nội dung riêng tư. Xem [bảo mật](../security/README.md), [chịu tải](reliability.md) và [chất lượng](../quality/README.md).

## Nguồn thiết kế

[Product](../product/README.md) giữ quy tắc E-cards; [schema.json](../product/schema.json) sinh database/sơ đồ, [API](../product/api.md) là danh sách endpoint thiết kế. Rate limit và Redis worker đã có runtime local; JWT/email/MFA thuộc phase 3 riêng. Supervisor có cấu hình example.

Stack kỹ thuật theo [ADR 0001](../decisions/0001-backend-stack.md); các đầu vào sản phẩm/provider/domain theo [giai đoạn 1](../product/phase-1-decisions.md).
