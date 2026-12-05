# Kiến trúc backend E-cards

## Hiện trạng

Đã có Fastify app factory/HTTP entrypoint, config validator, health/readiness DB+Redis, danh mục, migration/worker, register/verify-email, JWT/session, password reset, authorization, [WebAuthn login](webauthn-login.md) và [customer enrollment](passkey-enrollment.md). PostgreSQL/Redis đã kiểm chứng trong Docker local; bootstrap/recovery/reauth, API nghiệp vụ và Cloudinary còn triển khai. Backend cung cấp API cho frontend, lưu dữ liệu nghiệp vụ trong PostgreSQL Docker và hình ảnh/âm thanh trên Cloudinary. Xem [API](api.md) và [Docker](docker.md).

Frontend có trình sửa thông tin, lời chúc, ảnh, âm thanh, video và kiểu hiển thị. Store edit-card giữ forms trong bộ nhớ, submit chỉ ghi console. Không dùng trạng thái field valid/touched/error làm schema lưu trữ hoặc bằng chứng validation server.

## Phân chia trách nhiệm dự kiến

| Thành phần | Trách nhiệm |
| --- | --- |
| routes/controllers | Nhận HTTP request, gọi service, trả response |
| validation | Kiểm tra payload, query, params và kích thước |
| services | Nghiệp vụ thiệp, quyền sở hữu và chia sẻ |
| repositories | Truy cập dữ liệu và transaction |
| gateways | Tích hợp storage và dịch vụ ngoài |
| middlewares | Xác thực, request ID, xử lý lỗi và giới hạn request |

Đây là thiết kế, chưa phải cây thư mục hiện có. Chỉ tạo module khi có triển khai. Chỉ thêm dependency khi có mã sử dụng thực tế.

## Dữ liệu

Thiệp dự kiến có định danh, chủ sở hữu là tài khoản đã đăng nhập, trạng thái nháp/công khai, nội dung đã validate và thời gian tạo/cập nhật. PostgreSQL chỉ lưu metadata/tham chiếu Cloudinary; không lưu URL blob tạm của browser. Nội dung Editor.js cần schema và allowlist block.

Cloudinary là nơi lưu hình ảnh và âm thanh đã chọn. Frontend có cấu hình Cloudinary công khai, chưa xác nhận luồng upload hoàn chỉnh. Khi triển khai, secret và việc ký upload thuộc backend. Chi tiết tại [lưu trữ và tích hợp](storage.md). Endpoint xem trước link hiện là mẫu bên thứ ba; cần chốt provider và kiểm soát URL trước khi tích hợp server.

Trước phát hành cần migration PostgreSQL, test API/quyền truy cập, giới hạn payload/upload, CORS theo origin thực tế, quản lý secret và log không chứa nội dung riêng tư. Xem [bảo mật](../security/README.md), [chịu tải](reliability.md) và [chất lượng](../quality/README.md).

## Nguồn thiết kế

[Product](../product/README.md) giữ quy tắc E-cards; [schema.json](../product/schema.json) sinh database/sơ đồ, [API](../product/api.md) là danh sách endpoint chính. JWT, Redis rate limit và worker đã chạy local; Supervisor là cấu hình vận hành tùy cách triển khai theo [runtime](../product/runtime-and-request-security.md).

Stack kỹ thuật theo [ADR 0001](../decisions/0001-backend-stack.md); các đầu vào sản phẩm/provider/domain theo [giai đoạn 1](../product/phase-1-decisions.md).
