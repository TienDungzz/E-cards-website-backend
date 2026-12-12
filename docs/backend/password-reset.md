# Reset mật khẩu — task 3.4

Triển khai ngày 2026-12-04. POST `/api/v1/auth/password-reset-requests` nhận email và trả 202 với `data.status=request_received` cho cả tài khoản tồn tại/không tồn tại/không đủ điều kiện. Khi email provider chưa cấu hình, trả 503 cho mọi email. Đây không phải xác nhận thư đã tới inbox; chưa cam kết thời gian phản hồi không phân biệt được tài khoản bằng đo đạc thống kê.

Chỉ account active, email đã xác minh được tạo intent. Cooldown gửi theo user là 60 giây, kiểm tra dưới khóa user; rate limiter auth theo IP vẫn áp dụng. Token ngẫu nhiên 256 bit, hạn 30 phút, lưu hash; worker gửi payload mã hóa qua gateway hiện có. Link `/auth/reset-password#token=...` dùng origin server cấu hình, không lấy Host/request URL. Frontend reset form chưa được xây trong repository backend.

POST `/api/v1/auth/password-resets` nhận token/password, không nhận user_id/role/MFA. Password theo policy scrypt hiện tại; token đúng purpose, còn hạn và chưa dùng mới được consume. Thành công 204, không tự đăng nhập; lỗi token chung 400 AUTH_TOKEN_INVALID. Đây là endpoint dùng secret token trong JSON, không dùng cookie làm bằng chứng; không cần access JWT còn hạn.

Trong một transaction khóa user trước token: consume proof, đổi hash, thu hồi toàn bộ sessions/refresh, vô hiệu mọi auth token đang chờ, xóa ciphertext email verify/reset chưa gửi, giữ notice bảo mật pending khác. Hai reset đồng thời chỉ một thành công. Thay email/status/role/password/MFA cũng vô hiệu proof qua trigger migration 005; link gửi tới địa chỉ cũ không tiếp tục reset account sau khi email thay đổi.

Password reset không đổi role, không tắt MFA, không cấp JWT. Admin/staff vẫn phải hoàn thành MFA sau đổi mật khẩu; reset MFA là workflow hỗ trợ riêng. Migration 006 đã nối việc thu hồi MFA login challenge khi identity/password đổi. Setup/support/reauth challenge và grant ở task 3.7–3.8 đã được vô hiệu theo thay đổi identity. Task 3.9 thêm audit auth.password_reset và notification password_changed cùng transaction; email disabled ghi rõ, provider gửi ngoài transaction. Xem [session management](session-management.md).

Tài liệu đối chiếu: [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). Test dùng database riêng và gateway fake: cooldown/phản hồi chung, session revoke, token replay/hết hạn/sai purpose, reset đồng thời, email change và giữ nguyên MFA. Không gửi thư thật, không tạo account mẫu trên database dev.

Mốc task 3.4 ngày 2026-12-04: check config/docs/structure/lint/schema, 36 unit tests và 33 integration test/subtest đạt trên stack test với migration 005. Kết quả lịch sử; bằng chứng rollback/notification mới hơn nằm ở [task 3.9](session-management.md).
