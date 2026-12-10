# Kiểm tra chất lượng

Chạy npm ci trước khi kiểm tra. Node.js nhánh 22 từ 22.13 hoặc 24+; dùng npm.cmd nếu PowerShell chặn npm.ps1.

Trước khi báo hoàn thành chỉnh sửa, phải chạy check:config và check theo [AGENTS.md](../../AGENTS.md). Thay đổi database/queue cần thêm Docker integration suite. Phạm vi main hiện là nền tảng sau giai đoạn 2; bộ auth/MFA/email thuộc nhánh phase 3 riêng.

| Lệnh | Phạm vi |
| --- | --- |
| npm run check:config | Schema cấu hình project-standards.json |
| npm run check:docs | File bắt buộc và liên kết nội bộ |
| npm run check:structure | Tooling và HTTP server đã có |
| npm run check:schema | Kiểu FK đơn/cột/PK trong schema thiết kế và artifact tự sinh không lệch nguồn |
| npm run check:runtime | Bản kê routes/migration/npm scripts khớp checkout và endpoint có trong API chuẩn |
| npm run docs:runtime | Sinh lại bản kê runtime từ code; không đọc env hoặc kết nối dịch vụ |
| npm test | Build rồi chạy foundation/infrastructure/catalog tests trên dist/: HTTP inject/config và fake DB, không dùng .env thật |
| npm run typecheck | TypeScript strict cho toàn bộ src/, không sinh artifact |
| npm run build | Compile src/ sang dist/, xóa output cũ và dừng khi có lỗi kiểu |
| npm run audit:deps | Advisory scan qua npm registry, cần mạng; không thay security tests |
| npm run lint | TypeScript/JavaScript ESM, ranh giới lớp, format và tối đa 60 dòng/hàm |
| npm run check:quality | Chạy typecheck, lint, schema, runtime inventory và tests |
| npm run check | Docs, cấu trúc và typecheck/lint/schema/runtime/build/test |
| npm run check:static | Kiểm tra tĩnh, quality gate chưa thực thi |
| npm run docs:generate | Sinh database.md, Mermaid và layouts.json từ schema.json |
| npm run docs:images | Xuất PNG trên Windows bằng System.Drawing |

Nguồn schema là docs/product/schema.json; sửa nguồn rồi generate, xuất ảnh, check. Không sửa artifact tự sinh để vượt gate. check:schema không tạo kết nối PostgreSQL, không chạy DDL, không xác minh đầy đủ constraint liên bảng/partial index hoặc tính đúng nghiệp vụ; xem [kế hoạch toàn vẹn](../product/data-integrity.md).

Quy ước format nằm tại [.editorconfig](../../.editorconfig), [.gitattributes](../../.gitattributes), [ESLint](../../eslint.config.mjs) và [conventions](../conventions.md). Không đọc hoặc format .env thật bằng công cụ tài liệu; .env.example là mẫu công khai.

Các checker nhận --root, --config, --json; quality hỗ trợ --gate và structure hỗ trợ --scope. Bộ điều phối thực thi quality command khi có --run; npm run check đã bao gồm cờ này. Exit code 0 là không có lỗi trong phần đã chạy, 1 là lỗi kiểm tra, 2 là lỗi CLI/cấu hình.

CI Docker build chạy check:config/check rồi integration PostgreSQL/Redis/outbox/worker và smoke/outage API. Chưa xác nhận CI remote xanh. Docker build compile TypeScript; runtime chỉ chứa dist/ và dependency production. scripts/ và test harness .mjs không thuộc phạm vi typecheck; test import artifact đã build. Kết quả chuyển đổi tại [TypeScript migration](../backend/typescript-migration.md); auth/JWT/MFA/payment không được coi là hoàn thành trên main.

## Security gates chưa triển khai

[Security controls](../product/security-controls.md) định nghĩa secret/dependency scan, auth/authorization/MFA integration, payment/DB concurrency, content security và backup/recovery trước phát hành. Chỉ thêm command vào quality.required khi có công cụ/test thật; hiện chưa có các gate này, không tạo lệnh giả hoặc coi lint là security test.

Redis limiter, SQL migration và worker foundation hiện có theo [hướng dẫn vận hành](../backend/foundation-operations.md). Service integration và handler nghiệp vụ vẫn chưa hoàn thành.
