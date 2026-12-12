# Retention, backup và phục hồi MFA

Chính sách giai đoạn 1 được chủ dự án xác nhận ngày 2026-12-03. Scheduler backup và job xóa dữ liệu chưa triển khai. Runtime reset MFA theo [bootstrap/recovery task 3.7](../backend/mfa-bootstrap-recovery.md) đã có trên nhánh phase 3; phân biệt với nghiệm thu backup/retention production.

## Giữ dữ liệu theo gói

Giữ thiệp/media tối thiểu 3 tháng sau khi quyền sử dụng liên quan hết hạn hoặc bị thu hồi; có thể lâu hơn theo cấu hình sản phẩm. Đây là cách tính mốc phục vụ triển khai; dùng tháng lịch theo UTC, không mặc định đổi 3 tháng thành 90 ngày. Retention độc lập với quyền sử dụng: dữ liệu còn lưu không cho phép tiếp tục dùng Plus đã hết hạn.

Policy theo phiên bản gói/sản phẩm, không hard-code tên Plus. Trường thiết kế `retention_months` tối thiểu 3, có thể tăng; snapshot chính sách vào quyền được cấp để đổi gói không làm mất cam kết cũ. Schema/migration cụ thể bổ sung cùng module entitlement/retention.

Trước khi xóa phải kiểm tra mọi nguồn quyền còn hiệu lực. Nếu có license mua lẻ active, kỳ mới hoặc quyền khác vẫn sử dụng dữ liệu thì không xóa theo hạn Plus cũ. Gia hạn hợp lệ trước khi dữ liệu bị xóa giữ dữ liệu để tiếp tục sử dụng; sau khi đã xóa không cam kết khôi phục tự động. Không hứa giữ vĩnh viễn chỉ vì license mua lẻ vĩnh viễn.

Thời hạn giữ tối thiểu không phải lệnh tự động xóa ngay đúng hạn. Job cleanup cần kiểm tra tham chiếu, recheck quyền trong transaction, xử lý Cloudinary qua outbox và có audit trước bật. Khi thiếu policy thì chưa xóa tự động. Retention giao dịch/ledger/audit/backup và yêu cầu xóa tài khoản là phạm vi riêng, không áp dụng TTL 3 tháng cho mọi bảng.

## Backup và khôi phục

- Sao lưu PostgreSQL hằng tuần, giữ 3 bản thành công gần nhất. Chỉ xoay/xóa bản cũ sau khi bản mới hoàn thành và kiểm tra được; lần chạy lỗi không làm mất bản tốt.
- Bản sao lưu không nằm trong image Git hoặc volume database nguồn. Mục tiêu triển khai là lưu bản sao riêng ngoài máy chủ chạy database, mã hóa và giới hạn truy cập; nơi lưu, lịch cụ thể và credential cấu hình ở giai đoạn vận hành.
- Ghi metadata thời gian, phiên bản PostgreSQL/schema và checksum; giám sát lần chạy thất bại. Phải diễn tập restore vào database cô lập, kiểm tra schema/dữ liệu/quyền trước chuyển sang phục vụ.
- Backup database chứa metadata Cloudinary, không tự chứa file ảnh/âm thanh. Cần kiểm tra phục hồi asset và tránh cleanup xóa asset mà quy trình restore còn cần; không coi dump PostgreSQL là backup toàn bộ media.
- Lịch tuần có thể mất dữ liệu phát sinh từ bản thành công gần nhất, khoảng 7 ngày nếu lịch chạy đều; lỗi kéo dài làm khoảng mất lớn hơn. Đây không phải SLA khôi phục đã kiểm chứng; RTO chưa đo, xác định khi diễn tập restore. Không tự nâng tần suất backup hoặc hứa phục hồi tức thời.

3 bản gần nhất là số lượng bản backup, không phải thời gian retention dữ liệu đang dùng. Docker volume không thay thế backup; không chạy down -v trên dữ liệu cần giữ.

## Hỗ trợ reset MFA

Người mất MFA liên hệ staff. Staff xác minh danh tính theo quy trình hỗ trợ, ghi lý do và ticket; người thao tác reset trong admin phải có phiên MFA hợp lệ, reauth và quyền recovery. Không nhận target user từ client rồi tự mở khóa dựa trên email hoặc mật khẩu đơn thuần. Không cho tự duyệt reset MFA của chính mình; account admin cuối cùng mất MFA cần quy trình vận hành có kiểm soát, không tạo endpoint bỏ qua MFA công khai.

Runtime 3.7 dùng assertion WebAuthn mới gắn riêng target/ticket/reason trong cùng transaction reset. Staff chỉ xử lý customer/staff; admin xử lý tài khoản khác gồm admin. Admin cuối cùng dùng CLI vận hành riêng có audit/capability; không nhận JWT từ CLI. Generic reauth grant dùng cho nhiều loại action thuộc task 3.8.

Luồng cần triển khai:

1. Staff tiếp nhận và xác minh, tạo yêu cầu recovery có audit, gắn đúng user và mục đích.
2. Người có quyền reset xác nhận trong admin bằng reauth; transaction thu hồi session/refresh token, challenge và grant cũ. Credential mất bị đánh dấu không còn dùng được; tài khoản chuyển `recovery_pending`, vẫn bắt buộc MFA.
3. Backend phát hành recovery capability ngắn hạn, dùng một lần, gắn user/purpose/request. Chỉ lưu hash capability, giới hạn thời gian và số lần thử; giao nhận qua kênh đã xác minh, không log secret. Danh tính/capability phải được backend kiểm tra trước trả trạng thái cho phép frontend hiển thị form đăng ký lại MFA.
4. UI hiển thị bước xác thực/đăng ký credential mới khi backend cho phép. Capability recovery chỉ dùng cho recovery; không phải JWT business, không được gọi admin API hoặc thay role.
5. Backend xác minh credential mới bằng WebAuthn challenge/origin/RP ID/UV, consume capability và ghi audit trong transaction. Chỉ hoàn tất MFA mới được đăng nhập lại; credential cũ không phục hồi, gửi thông báo qua email gateway.

Ẩn/hiện form không phải kiểm soát bảo mật. Không tắt MFA bằng cờ rồi cho đăng nhập password-only. Reset chỉ là thu hồi và cho phép thay yếu tố đã mất trong flow giới hạn; không áp dụng thao tác xóa credential cuối thông thường. Recovery hết hạn/đã dùng phải bị từ chối; nếu xác minh hỗ trợ không đủ thì không cấp capability.

Hướng dẫn nền tảng: [OWASP MFA recovery](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html). API/TTL cụ thể, phân quyền chi tiết người xử lý và runbook bootstrap cuối cùng phải có test trước triển khai giai đoạn 3/9; chưa tự tạo workflow reset hoạt động chỉ từ tài liệu.

## Nghiệm thu khi triển khai

Kiểm tra tăng thời gian giữ theo gói mới, nhiều nguồn quyền và gia hạn trước cleanup; backup lỗi giữ đủ bản tốt, restore cô lập thành công; reset không tự duyệt, không bypass MFA, thu hồi phiên cũ, capability hết hạn/trùng/sai user, form giả không cấp quyền và credential mới hoàn tất đúng flow. Refund một phần/auto-renew tiếp tục tắt tới khi có policy chi tiết.
