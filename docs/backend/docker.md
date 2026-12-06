# Chạy bằng Docker Desktop

Stack này dành cho local: API, worker, PostgreSQL 17 và Redis 7.4. PostgreSQL tự quản lý theo [ADR 0003](../decisions/0003-docker-postgresql.md); không đọc `.env` hoặc `ca.pem` cũ của bạn. Chỉ API mở cổng `127.0.0.1:3000`; PostgreSQL và Redis nằm trong mạng Docker.

## Khởi động

Tại thư mục gốc dự án, dùng `.env.dev` hiện có hoặc sao chép `.env.example` thành `.env.dev` nếu chưa có:

```sh
npm run dev
```

Script tạo credential ngẫu nhiên trong `.docker-local/`, được gitignore. Chạy lại giữ nguyên credential để phù hợp volume database. Không xóa thư mục này khi còn sử dụng volume PostgreSQL cũ. Không chia sẻ các file credential.

Npm chạy predev để khởi tạo credential rồi ghép compose.yaml với compose.dev.yaml và mở Watch. Terminal giữ mở: src/ được mount read-only, thay source restart API/worker; thay package.json/package-lock.json hoặc tsconfig rebuild. Target development chứa tsx/TypeScript và chạy node --import tsx src/server.ts hoặc src/worker.ts; cache tsx nằm trong /tmp. Ctrl+C hoặc npm run dev:stop dừng stack; npm run dev:logs xem log. Compose cần hỗ trợ Watch action restart, đã kiểm chứng bản 5.1.4.

`.env.dev` chỉ cung cấp biến nội suy Compose; runtime do environment/secrets trong compose.yaml quyết định. Trên Linux đặt DOCKER_RUNTIME_UID/GID khớp owner credential; CI lấy id -u/id -g. Không đổi quyền secret thành world-readable.

Docker Desktop cần đang chạy Linux containers. Nếu PowerShell chưa nhận `docker`, mở terminal mới hoặc dùng `C:\Program Files\Docker\Docker\resources\bin\docker.exe`.

Mở `http://127.0.0.1:3000/health` và `http://127.0.0.1:3000/ready`. Đây là API backend; chưa có trang giao diện. API nghiệp vụ chưa triển khai vẫn trả 404.

## Kiểm tra và quản lý

```sh
docker compose --env-file .env.example ps -a
docker compose --env-file .env.example logs --tail 50 api worker migrate
docker compose --env-file .env.example --profile verify build test
docker compose --env-file .env.example --profile verify run --rm test
docker compose --env-file .env.example stop
docker compose --env-file .env.example start
```

Build target `test` chạy kiểm tra config, docs, typecheck, lint, schema, build và unit tests. Container `test` chạy PostgreSQL/Redis/worker integration trên dist/: tạo database test riêng rồi dọn và kiểm thử Redis thật với 100 request đồng thời. Migration là container chạy một lần trước API/worker; chỉ áp dụng SQL nền tảng hiện có lên database `ecards_local`. Chạy lại migration không áp dụng trùng file đã lưu checksum. Xem [bằng chứng giai đoạn 2](phase-2-verification.md).

## Bảo mật và phạm vi

Target build dùng tsc compile src/ sang dist/. Image runtime chỉ chứa dependency production và artifact dist/ cần thiết; API chạy dist/server.js, worker chạy dist/worker.js. Runtime không chứa src/, compiler hoặc tsx, chạy user `node`, filesystem chỉ đọc, bỏ Linux capabilities. Build context loại trừ `.env`, private key, `ca.pem`, `.git`, dist/ trên host và credential local. Secret được mount từ file, không đưa vào image hoặc biến môi trường chứa giá trị secret. Xem [TypeScript migration](typescript-migration.md).

PostgreSQL và Redis dùng chứng chỉ local được tạo trong volume; client xác thực CA và hostname. CA private key bị xóa sau khi ký. Chứng chỉ local có hạn 365 ngày; cần cấp lại đồng bộ các volume certificate khi hết hạn, giữ nguyên volume dữ liệu. Cấu hình này không phải triển khai production: tài khoản PostgreSQL bootstrap có quyền cao và Redis không bật ACL; chúng chỉ dùng trong mạng local Docker không publish cổng. PostgreSQL Docker production cần backup ngoài máy chủ, Redis có auth/TLS và tài khoản database runtime/migration riêng.

Cloudinary, JWT và thanh toán chưa được cấu hình hoặc triển khai bởi stack này. Worker chỉ có handler `system.probe`. Không chạy Supervisor trong container; API và worker là hai container riêng để Docker quản lý process.
