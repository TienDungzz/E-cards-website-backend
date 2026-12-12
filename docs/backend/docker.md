# Chạy bằng Docker Desktop

Stack này dành cho local: API, worker, PostgreSQL 17 và Redis 7.4. PostgreSQL tự quản lý theo [ADR 0003](../decisions/0003-docker-postgresql.md); không đọc `.env` hoặc `ca.pem` cũ của bạn. Chỉ API mở cổng `127.0.0.1:3000`; PostgreSQL và Redis nằm trong mạng Docker.

## Khởi động

Tại thư mục gốc dự án, dùng `.env.dev` hiện có; nếu chưa có thì sao chép `.env.example` thành `.env.dev`. Sau đó:

```sh
npm run dev
```

Npm tự chạy `predev` để khởi tạo credential bằng `node scripts/docker-local.mjs`, rồi chạy `docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml up --build --watch --menu=false`. Script tạo credential ngẫu nhiên trong `.docker-local/`, được gitignore. Chạy lại giữ nguyên credential để phù hợp volume database. Không xóa thư mục này khi còn sử dụng volume PostgreSQL cũ. Không chia sẻ các file credential.

`npm run dev` giữ terminal mở để xem log và theo dõi code. Lưu file trong `src/` sẽ restart API/worker tự động; thay `package.json` hoặc `package-lock.json` sẽ rebuild image và recreate hai service. Ctrl+C dừng stack; `npm run dev:stop` có thể dùng ở terminal khác. Trong lúc restart có thể có một khoảng ngắn API chưa sẵn sàng; kiểm tra `/ready` trước khi gửi request tiếp.

[compose.dev.yaml](../../compose.dev.yaml) chỉ mount `src/` read-only vào API/worker, dùng host-side [Compose Watch](https://docs.docker.com/compose/how-tos/file-watch/) action restart. Không dựa vào fs.watch của Linux khi sửa file từ Windows, không mount cả repo hoặc node_modules. Dùng Compose có hỗ trợ action restart; đã kiểm chứng Docker Compose 5.1.4. Root filesystem vẫn read-only, runtime non-root, worker vẫn không có JWT signing key.

API/worker tiếp tục dùng PostgreSQL/Redis trong mạng Docker, cùng queue prefix; restart code không recreate DB/Redis. `compose.yaml` riêng vẫn chạy image thông thường, không watch/mount source, dùng cho kiểm thử CI hiện tại. Thay migration, Compose, Dockerfile hoặc `.env.dev` thì dừng và chạy lại `npm run dev`; migration phải qua runner, không tự áp dụng chỉ vì lưu file. `npm run dev:api` giữ cách chạy API trực tiếp/watch với `.env`, cần DB/Redis truy cập được từ host.

`.env.dev` là file nội suy Compose, không tự inject mọi field vào container. Hiện origin và runtime UID/GID được nội suy; DB/Redis/JWT lấy từ environment/secrets trong compose.yaml. Email/Cloudinary cần nối cấu hình riêng trước khi bật.

Docker Desktop cần đang chạy Linux containers. Nếu PowerShell chưa nhận `docker`, mở terminal mới hoặc dùng `C:\Program Files\Docker\Docker\resources\bin\docker.exe`.

Mở `http://127.0.0.1:3000/health` và `http://127.0.0.1:3000/ready`. Đây là API backend; chưa có trang giao diện. API nghiệp vụ chưa triển khai vẫn trả 404.

## Kiểm tra và quản lý

```sh
docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml ps -a
npm run dev:logs
docker compose --env-file .env.dev logs --tail 50 migrate
docker compose --env-file .env.dev --profile verify build test
docker compose --env-file .env.dev --profile verify run --rm test
npm run dev:stop
docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml start
```

Build target `test` chạy kiểm tra config, docs, typecheck, lint, schema, build và unit tests. Container `test` chạy PostgreSQL/Redis/worker integration: tạo database test riêng rồi dọn và kiểm thử Redis thật với 100 request đồng thời. Migration là container chạy một lần trước API/worker; chỉ áp dụng SQL nền tảng hiện có lên database `ecards_local`. Chạy lại migration không áp dụng trùng file đã lưu checksum. Xem [bằng chứng giai đoạn 2](phase-2-verification.md).

Lệnh `start` chỉ bật lại container, không mở watcher; dùng `npm run dev` khi cần tự reload. Nếu muốn toàn bộ stack chạy nền không watch, dùng `docker compose --env-file .env.dev up -d --build --wait` với compose.yaml riêng.

## Bảo mật và phạm vi

Target build dùng tsc compile src/ sang dist/. Image runtime chỉ chứa dependency production và artifact dist/, chạy dist/server.js hoặc dist/worker.js, không chứa src/, TypeScript hoặc tsx. Target development giữ dependency dev và chạy node --import tsx với source .ts, cache trong /tmp; thay tsconfig cũng kích hoạt Compose Watch rebuild. Cả hai dùng user node, filesystem chỉ đọc và bỏ Linux capabilities. Build context loại trừ .env, private key, ca.pem, .git, dist/ trên host và credential local. Secret được mount từ file, không đưa vào image hoặc biến môi trường chứa giá trị secret. Xem [TypeScript migration](typescript-migration.md).

PostgreSQL và Redis dùng chứng chỉ local được tạo trong volume; client xác thực CA và hostname. CA private key bị xóa sau khi ký. Chứng chỉ local có hạn 365 ngày; cần cấp lại đồng bộ các volume certificate khi hết hạn, giữ nguyên volume dữ liệu. Cấu hình này không phải triển khai production: tài khoản PostgreSQL bootstrap có quyền cao và Redis không bật ACL; chúng chỉ dùng trong mạng local Docker không publish cổng. PostgreSQL Docker production cần backup ngoài máy chủ, Redis có auth/TLS và tài khoản database runtime/migration riêng.

API local bật JWT/login/refresh/logout cho customer verified bằng key pair sinh bởi script khởi tạo; xem [JWT/session](jwt-sessions.md). Worker không mount signing key, xử lý system.probe và email khi có cấu hình provider. Cloudinary/thanh toán chưa tích hợp. Không chạy Supervisor trong container; API và worker là hai container riêng để Docker quản lý process.

Task 3.8 thêm [reauth/passkey/password change](reauthentication.md). `predev` tạo `.docker-local/reauth-binding-key` nếu thiếu, API mount qua `REAUTH_BINDING_SECRET_FILE`; worker/migrate không có key này. Secret độc lập với JWT/rate limit, không cần nhập thủ công vào `.env.dev`; Compose không inject mọi field từ file này. Chạy Node trên host dùng `REAUTH_BINDING_SECRET` hoặc file path trong `.env`. Xoay key làm challenge/grant đang chờ mất hiệu lực, không đưa key lên frontend.

Frontend dev mặc định allowlist localhost/127.0.0.1 cổng 5173; đổi AUTH_ALLOWED_ORIGINS theo origin thực tế. Linux dùng DOCKER_RUNTIME_UID/DOCKER_RUNTIME_GID khớp chủ sở hữu credential khi khác 1000; không sửa secret thành world-readable. Các giá trị này không thay thế tài khoản/runtime policy production.
