# ADR 0005 Cấu trúc backend theo lớp

- Ngày: 2026-12-05.
- Trạng thái: áp dụng cho nền tảng dùng chung trên main.
- Phạm vi: routes, controllers, validation, services, repositories, gateways và middlewares là các lớp riêng.

## Quyết định

Chủ dự án chọn cấu trúc theo lớp. Routes gắn schema/middleware và controller; controller nhận request, gọi service và trả response; service giữ nghiệp vụ; repository giữ SQL/transaction; gateway tích hợp provider; middleware giữ các HTTP/security hooks.

Nền tảng hiện có catalog và health/readiness nên triển khai routes/controllers/validation/services/repositories/middlewares tương ứng. Gateway provider sẽ thêm khi có chức năng thực tế; không tạo folder rỗng. Config, infrastructure và utils là các lớp hỗ trợ khi cần. Cây thư mục tại [backend README](../backend/README.md).

Controller handler nhận use case. controllers/index.mjs ghép service/repository; app.mjs ghép middleware/routes và lifecycle. Lint chặn SQL trong routes/controllers/services, chặn import ngược vào lớp HTTP và chặn routes gọi persistence/use case trực tiếp. Structure checker yêu cầu đường dẫn của các phần đã triển khai.

## Ranh giới nhánh

Thay đổi cấu trúc, Docker dev, workflow và tài liệu dùng chung được làm trên nhánh chore dựa trên main, merge vào main rồi mới merge main vào nhánh phase đang thực hiện. Auth/JWT/MFA/email của giai đoạn 3 tiếp tục ở nhánh phase 3; chúng không được đưa vào main chỉ để áp dụng refactor.

Migrations và contract catalog/health/worker nền tảng không thay đổi. Bằng chứng kiểm chứng độc lập tại [shared refactor verification](../backend/shared-refactor-verification.md).

## Áp dụng trên phase 3

Sau khi nền tảng chung được merge vào main, phase 3 nhận main qua merge riêng. Auth/session/MFA/email sử dụng cùng các lớp, giữ callback crypto/policy thuần trong transaction có lock; repository không import ngược service/provider. Chức năng và migration auth vẫn chỉ thuộc phase 3, tiến độ tại [implementation plan](../product/implementation-plan.md).
