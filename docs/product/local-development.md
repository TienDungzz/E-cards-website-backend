# Môi trường phát triển local

Ngày 2026-12-03, chủ dự án chốt toàn bộ hệ thống ứng dụng chạy local trong giai đoạn dev: frontend, API, worker, PostgreSQL và Redis. Task 1.5 hoàn thành về lựa chọn môi trường hiện tại; domain public chưa cần xác định để tiếp tục phát triển. Origin thực tế và cấu hình auth sẽ kiểm tra khi tích hợp ở giai đoạn 3.

SendGrid, Cloudinary và sandbox MoMo/PayPal vẫn là dịch vụ bên ngoài; chạy ứng dụng local không biến các provider này thành dịch vụ local hoặc thay bằng thành công giả. Việc chốt môi trường không có nghĩa frontend và mọi tích hợp đã được khởi chạy/nghiệm thu.

## Địa chỉ và cấu hình

- API Docker hiện publish `http://127.0.0.1:3000`; PostgreSQL/Redis chỉ trong mạng Docker.
- Frontend Vue/Vite chạy từ repository `../E-cards-website`. Cấu hình Vite hiện không cố định port; lấy origin từ terminal khi khởi động, không mặc định cổng 5173 luôn đúng.
- `npm run dev` chạy stack Docker với `.env.dev` và Compose Watch; lưu src/ tự restart API/worker. Node trực tiếp dùng `npm run dev:api` và `.env`. Docker dùng credential local riêng theo [hướng dẫn Docker](../backend/docker.md); không tự chuyển dữ liệu/credential giữa hai cách chạy.
- Dùng nhất quán hostname giữa frontend và API khi thử auth. `localhost` và `127.0.0.1` là các hostname khác nhau; chuyển hostname cần cập nhật origin và đăng nhập lại.

## Contract auth hiện tại và phần cần nghiệm thu

Allowlist CORS theo origin đầy đủ gồm scheme, hostname và port frontend thực tế. Không dùng wildcard với credentials, không tự phản chiếu Origin bất kỳ và không suy frontend origin từ cổng API. CORS/auth đã triển khai và có integration test; truy cập health thành công vẫn không chứng minh frontend đã gọi được API có cookie từ origin thực tế.

Local HTTP dùng refresh cookie `ecards_refresh`, HttpOnly, Path=/, không Domain; Secure=false chỉ cho local. Cần kiểm tra SameSite theo hostname đã thống nhất, giữ CSRF/Origin checks cho endpoint cookie. Staging/production dùng HTTPS và cookie Secure theo [thiết kế auth](authentication.md), không kế thừa ngoại lệ local.

WebAuthn cần RP ID khớp hostname và allowlist origin chính xác, không nhận RP ID/origin do client tùy chọn. Khi triển khai và kiểm thử passkey, ưu tiên thống nhất localhost hoặc HTTPS local; xác minh hỗ trợ trình duyệt trước khi chốt RP ID. Không bỏ MFA cho admin/staff chỉ vì chạy dev.

## Giới hạn local

MoMo IPN và PayPal webhook cần endpoint HTTPS mà provider truy cập được; localhost và tên service Docker không nhận callback từ Internet. Domain test hoặc tunnel chưa được chọn/cấu hình; không tự mở tunnel. Hiện có thể thiết kế adapter/test fixture; chưa coi đó là nghiệm thu thanh toán sandbox thật. Xem [provider](payment-providers.md).

Trước staging/production cần chốt frontend origin, backend URL, RP ID, cookie SameSite, callback URL và TLS. Đây là đầu vào triển khai sau giai đoạn dev, không giữ task 1.5 mở hoặc chặn công việc local. Không dùng cấu hình local để phát hành public.
