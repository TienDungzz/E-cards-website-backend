# Tài liệu E-cards Website Backend

Main có health/readiness, catalog PostgreSQL và Redis/outbox/worker nền tảng. Cấu trúc theo lớp, Docker dev và workflow dùng chung được kiểm chứng riêng; auth/JWT/MFA/email tiếp tục trên phase 3. Tài liệu phân biệt yêu cầu sản phẩm, thiết kế và bằng chứng triển khai.

| Phần | Vai trò |
| --- | --- |
| [Bắt đầu](getting-started.md) | Cài đặt, môi trường và lệnh chạy |
| [Quy ước](conventions.md) | Naming, format, nguồn chính và trạng thái triển khai |
| [Kế hoạch triển khai](product/implementation-plan.md) | Giai đoạn, task và điều kiện nghiệm thu |
| [Sản phẩm](product/README.md) | Phạm vi, quyền, cart/billing/analytics và điểm chưa chốt |
| [Database](product/database.md) | Tự sinh từ [schema.json](product/schema.json) |
| [API](product/api.md) | Danh sách endpoint chuẩn |
| [Bản kê runtime](backend/runtime-inventory.md) | Tự sinh từ routes, SQL migration và npm scripts trên nhánh đang đọc |
| [Sơ đồ ảnh](product/diagrams/README.md) | PNG và nguồn Mermaid được sinh đồng bộ |
| [Backend](backend/README.md) | Phân chia trách nhiệm và tích hợp |
| [TypeScript](backend/typescript-migration.md) | Dev/build, kiểm tra kiểu và tích hợp phase 3 |
| [Lưu trữ](backend/storage.md) | PostgreSQL Docker và Cloudinary |
| [Bảo mật](security/README.md) | Quy chuẩn tham chiếu, không thay test thực tế |
| [Chịu tải](backend/reliability.md) | Policy và kiểm chứng vận hành |
| [Chất lượng](quality/README.md) | Checks hiện có và giới hạn bằng chứng |

Các mẫu [hồ sơ](templates/project.md), [review](templates/review.md), [quyết định](templates/decision.md), [bảo mật](templates/security.md) và [capacity](templates/capacity.md) dùng khi có triển khai để ghi bằng chứng thật.
