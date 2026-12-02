# Đầu vào và nghiệm thu giai đoạn 1

Cập nhật 2026-12-02: chủ dự án chưa có thông tin thương mại, provider, domain và policy. Bảng này là hồ sơ cần chốt; các đề xuất chưa phải quyết định đã duyệt và chưa bật tính năng runtime.

## Quy tắc đã xác nhận

- Backend cung cấp API; ảnh/âm thanh lưu trên Cloudinary; PostgreSQL tự quản lý trong Docker.
- Có admin, staff, guest; Plus là quyền trả phí, không phải role mới.
- Free tối đa một mẫu cố định, không được đổi mẫu để vượt giới hạn.
- Plus có thời hạn và giới hạn số mẫu sử dụng; không cấp quyền Plus vĩnh viễn.
- Mua lẻ mở khóa vĩnh viễn đúng mẫu đã mua; có giá riêng cho từng mẫu.
- Giỏ hàng chứa nhiều mẫu; discount hỗ trợ Plus, mẫu mua lẻ và cart total.
- Doanh thu lấy từ giao dịch/ledger backend; GA4 dùng thống kê traffic/người dùng.

## Đề xuất quyền cho task 1.2

Guest là khách hàng đã đăng ký; anonymous là người chưa đăng nhập. Bảng sau cần chủ dự án xác nhận trước triển khai quyền staff.

| Tác vụ | Guest | Staff | Admin |
| --- | --- | --- | --- |
| Quản lý thiệp/media của mình | Theo entitlement | Theo entitlement | Theo entitlement |
| Tra cứu hỗ trợ | Không | ID tài khoản, trạng thái đơn/gói; có audit | Có audit |
| Xem thiệp riêng, mật khẩu/token, dữ liệu thẻ thanh toán | Không | Không | Không |
| Sửa giá, discount, danh mục | Không | Không | Có, reauth và audit |
| Cấp role, khóa tài khoản, xuất doanh thu | Không | Không | Có, MFA/reauth và audit |
| Refund hoặc cấp license thủ công | Không | Không | Chưa mở khi policy/provider chưa chốt |

Staff không có quyền đọc toàn bộ profile/email mặc định. Endpoint hỗ trợ cần projection field cụ thể, giới hạn đối tượng và lý do truy cập; không trả nguyên bản ghi user/order. Mua Plus không nâng role; admin không tự có entitlement thương mại miễn phí.

## Đầu vào còn thiếu và cách tiếp tục

| Task | Chủ dự án cần cung cấp | Có thể làm trước | Điều kiện mở tính năng |
| --- | --- | --- | --- |
| 1.2 | Xác nhận guest và quyền staff ở trên | Middleware ownership/deny-by-default, test quyền | Quyền staff được xác nhận, có audit và MFA |
| 1.3 | Danh sách mẫu free; giá từng mẫu; tiền tệ; giá/chu kỳ Plus; quota mẫu và feature | Schema catalog/entitlement, test fixture riêng | Có phiên bản giá/gói hợp lệ; không dùng giá 0 làm fallback |
| 1.4 | Provider thanh toán/email; máy chủ production và Redis | Adapter contract, inbox/outbox, local Docker | Sandbox provider được xác minh; webhook/email thực có cấu hình |
| 1.5 | Origin frontend/backend local và staging/production; RP ID WebAuthn | App HTTP và test config | Allowlist origin cụ thể, TLS/cookie/RP ID khớp deployment |
| 1.6 | Refund toàn phần/một phần; revoke license; retention; RPO/RTO; người xử lý recovery | Cơ chế thu hồi, ledger/idempotency, hạn quyền theo thời gian | Policy và quy trình được duyệt, có kiểm thử restore/recovery |

Không suy domain frontend từ cổng API 3000. Chưa có provider thì không trả checkout thành công, không cấp quyền trả phí hoặc đánh dấu email đã xác minh. Không bật CORS wildcard, bypass MFA hoặc tự xóa dữ liệu khi chưa chốt retention.

## Đề xuất vận hành chờ duyệt cho task 1.6

- Plus hết kỳ: chặn quyền dựa trên thời gian server; giữ dữ liệu và không tự chuyển thiệp Plus sang quyền mua lẻ/free.
- Hủy gia hạn: kỳ đã trả còn hiệu lực tới hạn; không tự tạo kỳ mới khi thanh toán chưa được xác nhận.
- Refund: xử lý qua order item/ledger và quyền liên quan; cần quyết định tác động lên license trước khi mở refund.
- Recovery admin/staff: quy trình xác minh riêng, audit và thu hồi phiên; không có đường đăng nhập bypass MFA công khai.
- Backup/retention: chưa có lịch/SLA chính thức; chưa bật job xóa vĩnh viễn hoặc auto-renew.

## Checklist nghiệm thu

- [x] Framework, driver, migration và lựa chọn PostgreSQL Docker có ADR.
- [x] Các quy tắc free/Plus/mua lẻ/cart đã được ghi và liên kết với thiết kế hiện có.
- [x] Phần còn thiếu có task và điều kiện mở tính năng, không gán provider/giá giả.
- [ ] Chủ dự án xác nhận ma trận quyền và danh mục/giá/quota.
- [ ] Chốt provider và domain thực tế.
- [ ] Chốt policy refund, retention, backup và recovery.

Giai đoạn 1 vẫn đang làm. Foundation có thể tiếp tục độc lập; các module phụ thuộc quyết định chỉ được hoàn thành khi đầu vào tương ứng đã xác nhận. Theo dõi tại [kế hoạch](implementation-plan.md) và [quyết định giai đoạn 1](phase-1-decisions.md).
