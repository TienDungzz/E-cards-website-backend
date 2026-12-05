# Kiểm chứng thay đổi nền tảng dùng chung

Nhánh chore/layered-architecture-and-dev-workflow xuất phát từ main sau giai đoạn 2. Phạm vi là cấu trúc theo lớp, Docker Compose Watch, runtime UID/GID và quy trình check/nhánh làm việc. Chức năng auth/JWT/MFA/email của phase 3 được giữ riêng.

## Phạm vi kiểm tra

- check:config và check, gồm docs/structure/lint/schema/unit.
- Integration PostgreSQL/Redis/outbox/worker trong Compose project riêng, database test UUID; không sử dụng volume hoặc database phase 3.
- Kiểm tra main không có route auth, migration 002 trở đi hoặc dependency JWT/WebAuthn/email.
- Merge vào main trước; sau đó tích hợp main vào phase 3 và kiểm tra lại bộ auth đầy đủ.

Kết quả local ngày 2026-12-05: check:config/check đạt với 26 unit tests; Docker build test đạt; 6 integration test/subtest PostgreSQL/Redis/worker đạt trong project ecards-shared-verify-20261205 có volume/network riêng. Kiểm tra độc lập xác nhận route auth trả 404, chỉ có migration 001 và không có dependency jose/WebAuthn. Lockfile và SQL nền tảng không đổi; CI remote chưa được xác nhận.

## Tích hợp trở lại phase 3

Main đã nhận phần dùng chung qua merge 978a602. Nhánh phase/03-authentication-and-security nhận main sau đó, giữ toàn bộ commit chức năng auth và cập nhật kết nối theo lớp. Đối chiếu snapshot trước khi tách cho thấy src/tests/scripts, dependency, Compose và migrations của phase 3 giữ nguyên; thay đổi thêm chỉ ở tài liệu, cấu hình check và quy tắc nhánh.

Sau tích hợp: check:config/check đạt với 39 unit tests, Docker build test đạt và 50 integration test/subtest auth/MFA/email/worker đạt. API local health/readiness đều 200. Project kiểm chứng main và worktree tạm đã được dọn; volume/database phase 3 không bị xóa.
