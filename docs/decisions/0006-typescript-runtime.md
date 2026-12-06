# ADR 0006 TypeScript cho mã ứng dụng

- Trạng thái: đã chọn cho nhánh chore/typescript-migration từ main.
- Ngày: 2026-12-05.
- Phạm vi: thay lựa chọn ngôn ngữ trong ADR 0001; giữ kiến trúc theo lớp của ADR 0005.

## Quyết định

Toàn bộ src/ dùng TypeScript, ESM và NodeNext. Import tương đối ghi đuôi .js để mã build chạy trực tiếp bằng Node. Dev dùng tsx; production build bằng tsc vào dist/, không cần tsx hoặc TypeScript trong image runtime. scripts/ và test harness tiếp tục dùng .mjs; unit và integration tests import mã trong dist/.

Compiler bật strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax và noEmitOnError. Không dùng any hoặc bỏ qua lỗi kiểu để hoàn thành chuyển đổi. Dữ liệu từ Redis/queue được kiểm tra tại runtime; kiểu TypeScript không thay JSON Schema, kiểm tra quyền hoặc constraint PostgreSQL.

Pin TypeScript 6.0.3, typescript-eslint 8.74.0, tsx 4.23.15 và các gói @types trong lockfile. typescript-eslint hiện hỗ trợ TypeScript dưới 6.1 và ESLint 10; nâng compiler cần kiểm tra lại tương thích parser trước. Xem [phiên bản hỗ trợ](https://typescript-eslint.io/users/dependency-versions/), [strict](https://www.typescriptlang.org/tsconfig/strict.html) và [noEmitOnError](https://www.typescriptlang.org/tsconfig/noEmitOnError.html).

## Vận hành và tích hợp

npm run typecheck là quality gate bắt buộc. npm test và integration scripts build trước khi chạy để kiểm tra artifact production. npm run build xóa riêng dist/ trước khi compile; build lỗi không giữ artifact cũ để chạy nhầm. CI và Docker target test chạy cùng quality gates.

Docker development giữ dependency dev, mount src/ chỉ đọc và chạy tsx. Compose Watch restart API/worker khi lưu source, rebuild khi cấu hình compiler hoặc dependency đổi. Image runtime chỉ có dependency production và dist/. Supervisor chạy dist/server.js và dist/worker.js sau bước build tại CI/deploy.

Chuyển đổi này áp dụng nền tảng trên main, chỉ có migration 001. Auth/JWT/MFA/email của phase 3 cần được chuyển sang TypeScript khi tích hợp main vào nhánh phase 3, rồi kiểm tra lại toàn bộ bộ test của phase đó. Không thay schema hoặc đánh dấu thêm task phase 3 là hoàn thành từ thay đổi ngôn ngữ.

Theo dõi phạm vi và kiểm chứng tại [TypeScript migration](../backend/typescript-migration.md).
