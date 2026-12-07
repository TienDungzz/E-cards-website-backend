# Chuyển đổi TypeScript

Nhánh chore/typescript-migration xuất phát từ main. Mã ứng dụng trong src/ chuyển sang .ts theo [ADR 0006](../decisions/0006-typescript-runtime.md); cấu trúc routes/controllers/validation/services/repositories/middlewares/infrastructure giữ nguyên. Kiểu dùng chung nằm tại src/types.ts; SQL và các API foundation giữ nguyên contract.

## Cách chạy

| Trường hợp | Lệnh |
| --- | --- |
| Docker local, tự reload API/worker | npm run dev |
| API trên host, đọc .env và watch | npm run dev:api |
| Worker trên host, đọc .env | npm run worker:local |
| Kiểm tra kiểu, không sinh file | npm run typecheck |
| Build artifact production | npm run build |
| Chạy API local đã build | npm run start:local |
| Staging/production | npm run build, sau đó npm run start:staging hoặc npm start |
| Migration/worker staging và production | Build trước, sau đó dùng script db:migrate:* hoặc worker:* tương ứng |

Node trực tiếp cần PostgreSQL/Redis/CA truy cập được từ host; Compose mặc định không publish cổng DB/Redis. Docker local dùng .env.dev để nội suy Compose và secret file đã có. Production cần chuyển cả dist/, migrations/, package.json, lockfile, scripts/migrate.mjs và scripts/start.mjs cùng dependency production; không chạy src/ trong môi trường này.

Unit/integration harness và tooling vẫn là .mjs; chúng kiểm thử dist/ đã build bằng tsc. npm test và npm run test:integration tự build trước khi chạy. Typecheck chạy cho toàn bộ src/, không áp dụng checkJs cho tooling/test harness. Không commit dist/ hoặc file .tsbuildinfo.

## Kiểm chứng

Kết quả local ngày 2026-12-06 trên nhánh chuyển đổi:

- check:config/check đạt: typecheck strict, lint, schema, build và 26 unit tests. Docker target test cũng đạt cùng bộ kiểm tra.
- 6/6 integration test/subtest PostgreSQL/Redis/outbox/worker đạt trong project ecards-typescript-verify-20261205 có volume/network riêng. Database test UUID được tạo và dọn trong suite.
- Image production chạy readiness/catalog thành công; worker process riêng xử lý system.probe từ durable outbox. Worker dừng SIGTERM với exit 0. Image không chứa src/, TypeScript hoặc tsx.
- Image dev chạy tsx với filesystem chỉ đọc. Compose Watch đã kiểm chứng lưu .ts restart cả API và worker, readiness phục hồi, PostgreSQL/Redis giữ nguyên process. File thử được khôi phục.
- Thử đưa sai kiểu cấu hình vào src/: build trả lỗi TS2322 và không giữ dist/ cũ. File thử đã được gỡ; dependency audit trả 0 advisory tại thời điểm kiểm tra.

Project kiểm thử nền tảng được dọn sau kiểm chứng; dữ liệu/credential phase 3 không bị thay đổi. CI remote chưa được xác nhận. Các kết quả trên chỉ nghiệm thu nền tảng từ main; phần auth được kiểm tra riêng bên dưới.

## Tích hợp vào phase 3

Nhánh chore có 3 commit tách runtime/build/test, Docker/Supervisor và tài liệu/quality gates. Đã merge vào main trước, sau đó tích hợp main vào phase/03-authentication-and-security. Các file auth, gateway email, middleware và worker handler chỉ có ở phase 3 được chuyển tiếp trên nhánh phase; không đưa tính năng phase 3 vào main.

Toàn bộ src/ của phase 3 dùng .ts, có contract cho config bật/tắt, session/JWT, role, WebAuthn proof, HTTP body/decorations, DB row và gateway email. Không dùng any, compiler suppression hoặc tắt strict để xử lý merge. JSON Schema, kiểm tra JWT/CSRF/MFA và SQL transaction vẫn thực thi tại runtime; dữ liệu JSON giải mã đi qua unknown trước khi kiểm tra.

Kết quả ngày 2026-12-06: typecheck/lint và 39 unit tests đạt; Docker target test chạy check:config/check đạt. Toàn bộ 50 integration test/subtest đạt trong project ecards-typescript-phase3-verify-20261206 với database UUID riêng: đăng ký/xác minh email, refresh replay/concurrency, password reset, authorization, WebAuthn login/enrollment và queue/email lease. Gateway provider được giả lập; chưa gửi SendGrid thật. Dependency audit trả 0 advisory tại thời điểm chạy.

Image production phase 3 đã được smoke test qua HTTP thật: login, /me, refresh đổi cookie, logout và JWT bị thu hồi. Tài khoản test tạo bằng UUID trong project riêng, được xóa sau test; không in token/password. Image chỉ chạy dist/, không chứa src/, TypeScript hoặc tsx.

Image dev phase 3 chạy tsx, readiness/catalog hoạt động và auth guard vẫn từ chối request chưa đăng nhập. Worker dev không được mount JWT signing key. Container/network/volume của cả hai project kiểm thử đã được dọn; Docker project chính giữ nguyên dữ liệu.

Không chạy migration của nhánh foundation lên database đã áp dụng migration phase 3; runner sẽ từ chối lịch sử không khớp. Tại mốc chuyển đổi TypeScript, tiến độ vẫn là 22/83 và task 3.7 chưa xong. Phần bootstrap/recovery được triển khai sau đó, kiểm chứng riêng tại [task 3.7](mfa-bootstrap-recovery.md); generic reauth vẫn là task 3.8.
