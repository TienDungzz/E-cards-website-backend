# Kiểm tra chất lượng

Chạy npm ci trước khi kiểm tra. Node.js nhánh 22 từ 22.13 hoặc 24+; dùng npm.cmd nếu PowerShell chặn npm.ps1.

Trước khi hoàn thành chỉnh sửa, bắt buộc chạy npm run check:config và npm run check theo [quy trình](../conventions.md#check-trước-khi-hoàn-thành-chỉnh-sửa) và [AGENTS.md](../../AGENTS.md). Thay đổi auth/database/email/queue cần thêm Docker integration suite. Lỗi phải được xử lý hoặc báo rõ phần chưa kiểm tra.

| Lệnh | Phạm vi |
| --- | --- |
| npm run check:config | Schema cấu hình project-standards.json |
| npm run check:docs | File bắt buộc và liên kết nội bộ |
| npm run check:structure | Routes/controllers/validation/services/repositories/gateways/middlewares, config/infrastructure, tooling và Docker dev |
| npm run check:schema | Kiểu FK đơn/cột/PK trong schema thiết kế và artifact tự sinh không lệch nguồn |
| npm run check:runtime | Bản kê routes/migration/npm scripts khớp checkout và endpoint có trong API chuẩn |
| npm run docs:runtime | Sinh lại bản kê runtime từ code; không đọc env hoặc kết nối dịch vụ |
| npm test | Build rồi chạy unit/core/auth tests trên dist/: HTTP inject/config, JWT/guards/crypto và fake DB, không dùng .env thật |
| npm run typecheck | TypeScript strict cho toàn bộ src/, không sinh artifact |
| npm run build | Xóa riêng dist/ cũ rồi compile; lỗi kiểu chặn sinh artifact |
| npm run test:integration | PostgreSQL/Redis/worker thật, auth/MFA với verifier thật và email gateway giả trong Docker test riêng |
| npm run audit:deps | Advisory scan qua npm registry, cần mạng; không thay security tests |
| npm run lint | TypeScript/JavaScript ESM, format, tối đa 60 dòng/hàm; chặn SQL trong route/controller/service và import sai ranh giới giữa các lớp |
| npm run check:quality | Chạy typecheck, lint, schema, runtime inventory và tests |
| npm run check | Docs, cấu trúc và typecheck/lint/schema/runtime/build/test |
| npm run check:static | Kiểm tra tĩnh, quality gate chưa thực thi |
| npm run docs:generate | Sinh database.md, Mermaid và layouts.json từ schema.json |
| npm run docs:images | Xuất PNG trên Windows bằng System.Drawing |

Nguồn schema là docs/product/schema.json; sửa nguồn rồi generate, xuất ảnh, check. Không sửa artifact tự sinh để vượt gate. check:schema không tạo kết nối PostgreSQL, không chạy DDL, không xác minh đầy đủ constraint liên bảng/partial index hoặc tính đúng nghiệp vụ; xem [kế hoạch toàn vẹn](../product/data-integrity.md).

Quy ước format nằm tại [.editorconfig](../../.editorconfig), [.gitattributes](../../.gitattributes), [ESLint](../../eslint.config.mjs) và [conventions](../conventions.md). Không đọc hoặc format .env thật bằng công cụ tài liệu; .env.example là mẫu công khai.

Các checker nhận --root, --config, --json; quality hỗ trợ --gate và structure hỗ trợ --scope. Bộ điều phối thực thi quality command khi có --run; npm run check đã bao gồm cờ này. Exit code 0 là không có lỗi trong phần đã chạy, 1 là lỗi kiểm tra, 2 là lỗi CLI/cấu hình.

CI Docker build target test chạy npm run check:config và npm run check, rồi chạy integration trong database riêng và smoke/outage API. Workflow tại [.github/workflows/check.yml](../../.github/workflows/check.yml); chưa xác nhận CI remote xanh. Ứng dụng TypeScript được build thành dist/ trước runtime; tooling/test harness .mjs chạy trực tiếp, dev dùng tsx. Docker runtime không chứa compiler/source. Kiểm tra service thật theo [Docker](../backend/docker.md); không chạy npm run test:integration trực tiếp với database người dùng vì entrypoint chỉ chấp nhận môi trường test cô lập.

## Security gates chưa triển khai

[Security controls](../product/security-controls.md) định nghĩa secret/dependency scan, auth/authorization/MFA integration, payment/DB concurrency, content security và backup/recovery trước phát hành. Auth/authorization/MFA và transaction/outbox đã có test; bootstrap/recovery, reauth và owner session management đã có test đến task 3.9. Kết quả kiểm thử backend dev nằm trong [ma trận nghiệm thu 3.10](../backend/phase-3-authentication.md#ma-tran-310). Các phần thanh toán, upload/content, scan tự động và diễn tập backup chưa hoàn tất. Chỉ thêm command vào quality.required khi có công cụ/test thật; không tạo lệnh giả hoặc coi lint là security test.

Redis limiter, SQL migration và worker theo [hướng dẫn vận hành](../backend/foundation-operations.md). Email handler có integration fake provider; chưa gửi SendGrid thật, chưa có handler payment/Cloudinary/fulfillment. Ranh giới code tại [backend README](../backend/README.md), tiến độ tại [implementation plan](../product/implementation-plan.md).
