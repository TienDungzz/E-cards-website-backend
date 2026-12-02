# ADR 0003 PostgreSQL tự quản lý trong Docker

- Trạng thái: đã chọn theo yêu cầu chủ dự án.
- Ngày: 2026-12-02.
- Phạm vi: lưu trữ PostgreSQL; cập nhật lựa chọn hosting trước đây trong tài liệu.

## Quyết định

Không sử dụng Aiven. PostgreSQL chạy trong Docker, dữ liệu lưu trên named volume. Cloudinary tiếp tục lưu ảnh/âm thanh. Driver pg, SQL migration, ràng buộc dữ liệu, outbox và yêu cầu TLS giữ nguyên.

Compose hiện tại là môi trường local đã kiểm chứng: API, worker, PostgreSQL 17 và Redis 7.4. Chỉ API publish loopback 3000. PostgreSQL và Redis xác thực TLS bằng CA local; credential sinh riêng trong `.docker-local/`, không đọc `.env` hoặc `ca.pem` cũ. Không tự di chuyển hoặc xóa dữ liệu ở dịch vụ cũ.

## Bằng chứng hiện có

- Migration lần đầu áp dụng một file; chạy lại áp dụng không file nào.
- `/ready` xác nhận PostgreSQL và Redis sẵn sàng; `/health` trả 200.
- Worker xử lý `system.probe` thành completed, attempts bằng 1.
- 22 unit tests và kiểm thử Redis 100 request đồng thời đạt.

Đây là kiểm tra local, chưa chứng minh backup/restore, recovery sau mất máy chủ hoặc cấu hình production đạt yêu cầu.

## Điều kiện production

Trước phát hành cần máy chủ/dung lượng cụ thể, volume bền vững, database riêng theo môi trường, tài khoản runtime tối thiểu quyền và migration riêng. PostgreSQL/Redis không publish ra Internet; Redis production có ACL/auth và TLS. Cần backup ngoài máy chủ, kiểm thử restore, giám sát dung lượng, lịch cập nhật và thay chứng chỉ/credential.

RPO/RTO, retention, nơi lưu backup và người chịu trách nhiệm còn chờ xác nhận. Restart container không thay thế backup; không chạy `docker compose down -v` trên dữ liệu cần giữ. Không sử dụng tài khoản bootstrap local cho API production.

Xem [hướng dẫn Docker](../backend/docker.md) và [đầu vào giai đoạn 1](../product/phase-1-inputs.md).
