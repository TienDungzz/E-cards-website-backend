# Cài đặt và chạy backend

Cần Node.js nhánh 22 từ 22.13 hoặc 24+. Chạy npm ci tại thư mục backend; dùng npm.cmd nếu PowerShell chặn npm.ps1.

| Môi trường | Lệnh | File cấu hình | NODE_ENV |
| --- | --- | --- | --- |
| Local, Docker tự reload | npm run dev | .env.dev cho Compose; compose.yaml + compose.dev.yaml | development |
| Local, API Node trực tiếp/watch | npm run dev:api | .env | development |
| Local, API Node trực tiếp/không watch | npm run start:local | .env | development |
| Staging | npm run start:staging | .env.staging | production |
| Production | npm start hoặc npm run start:production | .env.production | production |

Local mặc định chạy toàn bộ stack Docker bằng npm run dev: predev khởi tạo credential nếu chưa có, Compose build/chạy PostgreSQL, Redis, migration, API và worker rồi giữ terminal với Watch. Cần Docker Desktop/Linux containers hỗ trợ Watch action restart và file .env.dev; nếu chưa có thì sao chép .env.example thành .env.dev. Lưu code trong src/ tự restart API/worker; thay package.json/package-lock.json hoặc tsconfig tự rebuild. Ctrl+C dừng stack; cũng có thể dùng npm run dev:stop ở terminal khác. Xem log bằng npm run dev:logs. Chi tiết tại [Docker local](backend/docker.md).

Nếu chạy Node trực tiếp, npm run dev:api đọc .env và tự khởi động lại khi mã thay đổi; npm run start:local chạy không watch. Cần DB/Redis và CA truy cập được từ máy host; PostgreSQL/Redis của Compose hiện không publish cổng. Staging và production chạy không watch. Server mặc định APP_ENV=local và NODE_ENV=development nếu chưa được cấu hình; launcher staging/production đặt APP_ENV theo môi trường và NODE_ENV=production. Không cần cài cross-env hoặc nodemon.

Sao chép [.env.example](../.env.example) thành file tương ứng và điền cấu hình riêng từng môi trường. Với Node trực tiếp, file env không bắt buộc nếu hạ tầng đã inject biến môi trường; biến process có ưu tiên cao hơn file. Local không qua launcher. Staging/production chỉ nạp file riêng, không nạp .env của local. Với Docker, --env-file .env.dev cung cấp biến nội suy cho Compose, không tự chuyển mọi field vào container; environment/secrets trong compose.yaml quyết định runtime. Email/Cloudinary cần nối cấu hình riêng trước khi dùng.

HOST mặc định 127.0.0.1, PORT mặc định 3000. Khi chạy container/hạ tầng cần truy cập qua network, đặt HOST=0.0.0.0 theo cấu hình triển khai. Các file env thật đã được Git bỏ qua.

Fastify server có GET /health trả 200 liveness. GET /ready thực hiện SELECT 1 PostgreSQL và PING Redis, trả 200/503; chưa kiểm tra Cloudinary/provider. Runtime nhánh phase 3 có danh mục và auth đến task 3.9: register/verify, JWT/session, password reset, authorization, WebAuthn enrollment/bootstrap/recovery, reauth/passkey/password change, danh sách/thu hồi phiên và audit/notification. Xem [bản kê](backend/runtime-inventory.md) và [kế hoạch](product/implementation-plan.md); API thiệp và upload media chưa triển khai. Email mặc định disabled, chưa dùng được đăng ký/gửi email nếu chưa cấu hình provider. DATABASE_URL/CA/POOL_SIZE/TIMEOUT được DB adapter sử dụng; Cloudinary vẫn chưa triển khai.

## Kiểm tra

Routes, migration và npm scripts của nhánh đang đọc có trong [bản kê runtime](backend/runtime-inventory.md). Khi thay các nguồn này, chạy `npm run docs:runtime`; `npm run check:runtime` và gate runtime của `npm run check` phát hiện bản kê lệch code hoặc API chuẩn còn thiếu route.

Chạy npm run check:config và npm run check để kiểm tra cấu hình, tài liệu, cấu trúc, TypeScript strict, lint, build và unit tests. npm run build compile toàn bộ src/ sang dist/ và dừng khi có lỗi kiểu. npm test và test:integration tự build, sau đó kiểm thử dist/. Chạy build trong CI/deploy trước API, worker và migration staging/production; local start:local và db:migrate tự build. Docker build tự compile; dev API/worker dùng tsx. Xem [TypeScript migration](backend/typescript-migration.md).

Xem [API](backend/api.md), [kiến trúc](backend/README.md) và [lưu trữ](backend/storage.md).

## Chỉnh tài liệu và sơ đồ

Sửa schema tại docs/product/schema.json, chạy npm run docs:generate rồi npm run docs:images trên Windows; sau đó check. Database/diagrams được tự sinh, không sửa tay. Endpoint chuẩn tại [product/api.md](product/api.md); phân biệt nguồn chính theo [quy ước](conventions.md). Không cần đọc/chỉnh .env thật để làm việc với tài liệu.

Chạy npm test không đọc .env và không kết nối database thật; test HTTP inject và giả lập dependency/pg client. Kiểm tra dịch vụ thật theo [Docker local](backend/docker.md). Staging/production yêu cầu DATABASE_URL hoặc DATABASE_URL_FILE, TLS luôn xác minh certificate. DATABASE_CA_CERT_PATH tính từ working directory; file ca.pem thực được Git bỏ qua. Npm audit:deps cần mạng, dùng để kiểm tra advisory hiện tại.

Migrations/Redis/worker theo [hướng dẫn nền tảng](backend/foundation-operations.md). Thiếu Redis, local chỉ cho read fallback có giới hạn; request ghi trả 503. Staging/production cần REDIS_URL và RATE_LIMIT_KEY_SECRET đủ mạnh, prefix mặc định theo APP_ENV.

[Bootstrap/recovery MFA](backend/mfa-bootstrap-recovery.md) dùng CLI vận hành hoặc fresh WebAuthn proof từ admin/support. Không tự seed admin hoặc sửa DB để bỏ MFA. CLI cần credential DB vận hành riêng, không dùng JWT signing key; xem hướng dẫn trước khi chạy npm run mfa:setup. Các capability/output thật phải nằm trong nơi được Git bỏ qua và chỉ người được ủy quyền đọc được.
