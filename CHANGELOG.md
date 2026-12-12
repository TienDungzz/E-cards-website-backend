# Changelog

Nhật ký thay đổi của backend E-cards, ghi theo ngày. **Ngày mới nhất luôn ở trên cùng.** Mỗi mục ghi nhánh, phạm vi thay đổi, file chính và kết quả kiểm tra; không ghi secret hoặc dữ liệu khách hàng. Tiến độ task vẫn theo [kế hoạch triển khai](docs/product/implementation-plan.md).

## 2026-12-12

### Phase 4 · Danh mục mẫu thiệp

Nhánh `phase/04-catalog-and-entitlements` bắt đầu từ main sau khi merge phase 3. Migration 013 thêm bảng mẫu với khóa ngoại tới dịp và kiểu thiệp. Frontend có thể phân trang danh mục và đọc metadata của một mẫu đã phát hành. Database mới khởi tạo có danh mục mẫu trống. Dữ liệu mẫu dùng cho kiểm thử chỉ được tạo trong database cô lập. Xem [hợp đồng API](docs/product/api.md) và [kế hoạch](docs/product/implementation-plan.md).

### Phase 3 · Rà soát trước khi merge

Nhánh: `phase/03-authentication-and-security`. Rà soát toàn bộ mã `src/` và script runtime để tìm lỗi tiềm ẩn. Không đổi API contract, migration SQL, rate limit hay policy bảo mật đã ghi trong tài liệu.

### Sửa lỗi

- **Parse biến môi trường số nguyên** (`src/config/index.ts`): trước đây giá trị như `PORT=1e3`, `0x10`, `" 3000"` hoặc `3000.0` được `Number()` chuyển đổi rồi chấp nhận. Giờ chỉ nhận chuỗi chữ số thập phân; giá trị khác bị từ chối khi khởi động.
- **Dừng API/worker an toàn khi nhận tín hiệu lặp** (`src/server.ts`, `src/worker.ts`): handler dùng `process.once`, nên tín hiệu thứ hai (Ctrl+C qua `npm start`/`scripts/start.mjs` gửi SIGINT hai lần, Supervisor `stopasgroup`) rơi về hành vi mặc định của Node và thoát ngay, bỏ qua đóng kết nối/worker. Giờ handler giữ suốt quá trình dừng, shutdown chỉ chạy một lần; deadline 10 giây (API) và 30 giây (worker) vẫn giữ nguyên.
- **Register/verify-email khi database lỗi** (`src/repositories/auth/registration.ts`): lỗi kết nối trước đây trả 500 `INTERNAL_ERROR` và ghi log lỗi, khác các luồng auth khác. Giờ dùng chung wrapper `safe` và trả 503 `SERVICE_UNAVAILABLE`. Transaction và rollback không đổi.
- **Outbox email không bị enqueue lặp vô hạn** (`src/repositories/email.ts`): nếu email intent đã có kết quả cuối (`accepted`, `rejected`, `unknown`) mà job outbox còn mở, `claimDelivery` trước đây chỉ return, khiến dispatcher đưa job vào queue lại mỗi 30 giây. Giờ job được đồng bộ trạng thái (`accepted` → `completed`, `rejected`/`unknown` → `failed`).
- **CLI MFA không để lại file output rỗng** (`scripts/mfa-setup.mjs`): khi chạy lỗi trước lúc ghi capability, file rỗng mới tạo (`wx`, 0600) bị giữ lại và chặn lần chạy sau. Giờ CLI chỉ xóa file rỗng do chính nó vừa tạo; file có sẵn hoặc đã có nội dung vẫn không bị chạm tới.
- **Chuẩn hóa khoảng trắng tên passkey khi đăng ký/setup** (`src/repositories/auth/enrollment.ts`, `src/repositories/auth/mfa-setup-options.ts`): trim `input.label` thống nhất với luồng thêm passkey qua reauth (`src/repositories/auth/credential-options.ts`).

### Test, cấu hình và tài liệu

- Bổ sung unit test trong `tests/foundation.test.mjs` và `tests/auth-registration.test.mjs` cho parse số nguyên chặt, mapping 503 của register/verify-email và đồng bộ trạng thái outbox email.
- Thêm `CHANGELOG.md` vào `.dockerignore` (`!CHANGELOG.md`) và `project-standards.json` (`documentation.required`, `documentation.scan`) để kiểm tra liên kết đồng nhất cả trên host và trong Docker build target `test`.
- Cập nhật [README](README.md), [vận hành nền tảng](docs/backend/foundation-operations.md), [bootstrap/recovery](docs/backend/mfa-bootstrap-recovery.md), [API](docs/product/api.md) và [kế hoạch triển khai](docs/product/implementation-plan.md).

### Ghi nhận, chưa thay đổi (cần chủ dự án quyết định)

- Rate limit nhóm `/api/v1/auth/*` là 10 request / 15 phút / IP, gồm cả `GET /auth/me` và `/auth/refresh`. Frontend tải lại trang nhiều lần có thể nhận 429. Đây là policy đã ghi trong [runtime](docs/product/runtime-and-request-security.md), nên chưa tự đổi.
- `trustProxy=false`: khi chạy sau reverse proxy, mọi client có thể dùng chung một bucket rate limit theo IP proxy. Cần cấu hình proxy tin cậy trước khi phát hành (giai đoạn 9).
- Kết nối PostgreSQL đặt `transaction_timeout`, tham số chỉ có từ PostgreSQL 17. Môi trường staging/production phải dùng PostgreSQL 17 trở lên.

### Kiểm tra

- `npm run check:config`: đạt (0 lỗi).
- `npm run check`: đạt (0 lỗi — docs, structure, typecheck, lint, schema, runtime, build và 48 unit tests).
- Docker integration suite đạt 94/94 test và subtest trên project riêng `ecards-phase3-final-1212` trước khi merge.
