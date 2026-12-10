# Cài đặt và chạy backend

Cần Node.js nhánh 22 từ 22.13 hoặc 24+. Chạy npm ci tại thư mục backend; dùng npm.cmd nếu PowerShell chặn npm.ps1.

| Môi trường | Lệnh | File cấu hình | NODE_ENV |
| --- | --- | --- | --- |
| Local, Docker tự reload | npm run dev | .env.dev cho Compose | development |
| Local, API Node trực tiếp/watch | npm run dev:api | .env | development |
| Local, API Node trực tiếp/không watch | npm run start:local | .env | development |
| Staging | npm run start:staging | .env.staging | production |
| Production | npm start hoặc npm run start:production | .env.production | production |

Local mặc định dùng npm run dev để chạy toàn bộ Docker stack và Compose Watch. Cần Docker Desktop/Linux containers hỗ trợ Watch action restart; nếu chưa có .env.dev thì sao chép .env.example. Lưu src/ tự restart API/worker; package.json/package-lock.json hoặc tsconfig tự rebuild. Dev dùng tsx để chạy .ts. Ctrl+C hoặc npm run dev:stop dừng stack. Node trực tiếp dùng npm run dev:api và .env, cần DB/Redis/CA truy cập được từ host; Compose hiện không publish cổng DB/Redis.

Sao chép [.env.example](../.env.example) thành file tương ứng và điền cấu hình riêng từng môi trường. File env không bắt buộc nếu hạ tầng đã inject biến môi trường; biến process có ưu tiên cao hơn file. Local không qua launcher. Staging/production chỉ nạp file riêng, không nạp .env của local.

HOST mặc định 127.0.0.1, PORT mặc định 3000. Khi chạy container/hạ tầng cần truy cập qua network, đặt HOST=0.0.0.0 theo cấu hình triển khai. Các file env thật đã được Git bỏ qua.

Main có health/readiness, catalog đọc PostgreSQL, Redis và worker nền tảng. Auth/JWT/MFA/email đang ở nhánh phase 3 riêng; Cloudinary/card/billing/analytics chưa triển khai trên main. DATABASE_URL/CA/POOL_SIZE/TIMEOUT được DB adapter sử dụng.

## Kiểm tra

Routes, migration và npm scripts của nhánh đang đọc có trong [bản kê runtime](backend/runtime-inventory.md). Khi thay các nguồn này, chạy `npm run docs:runtime`; `npm run check:runtime` và gate runtime của `npm run check` phát hiện bản kê lệch code hoặc API chuẩn còn thiếu route.

Chạy npm run check:config và npm run check để kiểm tra cấu hình, tài liệu, cấu trúc, kiểu TypeScript, lint và unit tests. npm run build compile src/ sang dist/ và không xuất artifact khi có lỗi kiểu. npm test tự build rồi kiểm thử dist/. Chạy npm run build trước các script staging/production, bao gồm worker và migration; npm run start:local và npm run db:migrate tự build. Xem [TypeScript migration](backend/typescript-migration.md).

Xem [API](backend/api.md), [kiến trúc](backend/README.md) và [lưu trữ](backend/storage.md).

## Chỉnh tài liệu và sơ đồ

Sửa schema tại docs/product/schema.json, chạy npm run docs:generate rồi npm run docs:images trên Windows; sau đó check. Database/diagrams được tự sinh, không sửa tay. Endpoint chuẩn tại [product/api.md](product/api.md); phân biệt nguồn chính theo [quy ước](conventions.md). Không cần đọc/chỉnh .env thật để làm việc với tài liệu.

Chạy npm test không đọc .env và không kết nối database thật; test HTTP inject và giả lập dependency/pg client. Kiểm tra dịch vụ thật theo [Docker local](backend/docker.md). Staging/production yêu cầu DATABASE_URL hoặc DATABASE_URL_FILE, TLS luôn xác minh certificate. DATABASE_CA_CERT_PATH tính từ working directory; file ca.pem thực được Git bỏ qua. Npm audit:deps cần mạng, dùng để kiểm tra advisory hiện tại.

Migrations/Redis/worker theo [hướng dẫn nền tảng](backend/foundation-operations.md). Thiếu Redis, local chỉ cho read fallback có giới hạn; request ghi trả 503. Staging/production cần REDIS_URL và RATE_LIMIT_KEY_SECRET đủ mạnh, prefix mặc định theo APP_ENV.
