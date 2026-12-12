# Rà soát tài liệu ngày 2026-12-10

Rà soát trên nhánh phase 3 sau task 3.9, đối chiếu source routes/controllers/services/repositories, migration 001–012, package scripts, Compose và kế hoạch. Không thay đổi hành vi API hoặc dữ liệu, không đọc env/secret thật. main vẫn là foundation; chức năng auth chưa được merge vào main chỉ vì cập nhật docs.

## Sai lệch đã sửa

| Nhóm | Sai lệch trước rà soát | Điều chỉnh |
| --- | --- | --- |
| Conventions/getting-started | Chưa kể bootstrap/recovery/reauth/session management; còn lỗi ký tự | Nối đúng trạng thái đến 3.9, nguồn bản kê và kế hoạch |
| Báo cáo phase 3 | H1 và phần đầu còn ở đăng ký/email, phần sau ghi cập nhật rời | Tổng quan 3.1–3.9, task 3.10 còn mở và mốc test có ngày |
| Authorization/MFA/password reset | Có câu chưa triển khai trái với task 3.6–3.9 | Cập nhật bootstrap, grant/session invalidation và reset audit/notification |
| Redis/worker/Supervisor | Mô tả ngưỡng đề xuất như runtime hoặc nói chưa đọc Redis/chưa test | Ghi đúng IP budgets, config/handler/Compose thực tế và phần per-user/proxy/load/deploy còn thiếu |
| Email/security/quality | Ghi JWT/MFA/recovery chưa có, JavaScript app chạy trực tiếp | Auth đến 3.9, TypeScript → dist, email gateway giả và giới hạn nghiệm thu |
| Đầu vào/policy sản phẩm | Phần đầu nói policy chưa chốt dù các mục dưới đã xác nhận | Phân biệt policy cơ bản đã chốt với domain/chi tiết triển khai/refund một phần còn mở |
| Database/diagrams | mfa_challenges còn action/resource/payload và purpose reauth/recovery từ thiết kế cũ | Khớp SQL login/enroll/setup, capability_hash NOT NULL; binding ở bảng reauth/support riêng, regenerate nguồn và PNG |
| Tiến độ | Mở đầu chỉ mô tả foundation; hứa per-user limiter cùng JWT | Mô tả nhánh hiện tại; ghi rõ per-user Redis budget chưa triển khai, giữ 25/83 task và 3.9 hoàn thành, không tự đóng 3.10 |

Mô hình sản phẩm vẫn có 56 bảng; source SQL của phase có 15 bảng CREATE TABLE và 12 migration. users.free_template_id còn là cột thiết kế của phase 4, đã ghi rõ trong nguồn schema. Bản kê route/SQL/script được sinh từ checkout, không chứng minh database dev/production đã chạy migration hoặc mọi cột thiết kế đã có trong SQL.

## Chống lệch tài liệu về sau

[runtime-inventory.md](runtime-inventory.md) tự sinh bằng `npm run docs:runtime`, gồm 30 khai báo route trên phase này, SQL migration và toàn bộ npm scripts. Gate `npm run check:runtime` nằm trong `npm run check`: so sánh artifact với source và kiểm tra route được ghi trong [API chuẩn](../product/api.md). Không tính route test, CORS middleware/HEAD tự sinh; không thay integration, kiểm tra cấu hình/provider hoặc review ngữ nghĩa.

[Conventions](../conventions.md) quy định rà lại index/getting-started/API/spec/schema/kế hoạch sau mỗi task, ghi ngày cho bằng chứng lịch sử và phân biệt main với phase. Tài liệu dùng chung được làm trên chore từ main, merge main rồi tích hợp vào phase; phần đồng bộ trạng thái chức năng và schema auth ở phase.

## Kiểm chứng và giới hạn

- Chore trên nền main: check:config/check đạt với 26 unit test; bản kê đúng 4 route/1 migration/3 bảng CREATE TABLE. Ca sửa sai artifact có kiểm soát bị check:runtime từ chối, sau đó phục hồi nguyên trạng và kiểm tra đạt.
- Phase sau tích hợp: check:config/check gồm docs/link/structure/typecheck/lint/schema/runtime/build/unit; kết quả được kiểm tra trước commit. Check không tự tạo bằng chứng SendGrid/hardware/production.
- Bằng chứng dịch vụ gần nhất vẫn là task 3.9 ngày 2026-12-08: 46 unit/94 Docker integration test/subtest và smoke HTTP/worker. Không chạy lại Docker integration cho lần chỉnh docs/tooling này vì không thay auth/SQL/email/worker behavior; không báo 94 test là vừa chạy ngày rà soát.
- UI, passkey phần cứng, SendGrid thật, domain public, Supervisor deployment, backup restore, Cloudinary/thanh toán/analytics và task 3.10 vẫn theo [kế hoạch](../product/implementation-plan.md).
