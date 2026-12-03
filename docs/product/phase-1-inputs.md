# Đầu vào và nghiệm thu giai đoạn 1

Cập nhật 2026-12-03: cấu hình sản phẩm trong admin; MoMo test/PayPal, SendGrid qua gateway và Redis Docker đã chọn. Dev local; domain public và policy chưa có. Các đề xuất chưa duyệt không phải quyết định runtime.

## Quy tắc đã xác nhận

- Backend cung cấp API; ảnh/âm thanh lưu trên Cloudinary; PostgreSQL tự quản lý trong Docker.
- Có admin, staff, customer; Plus là quyền trả phí, không phải role mới.
- Free tối đa một mẫu cố định, không được đổi mẫu để vượt giới hạn.
- Plus có thời hạn và giới hạn số mẫu sử dụng; không cấp quyền Plus vĩnh viễn.
- Mua lẻ mở khóa vĩnh viễn đúng mẫu đã mua; có giá riêng cho từng mẫu.
- Giỏ hàng chứa nhiều mẫu; discount hỗ trợ Plus, mẫu mua lẻ và cart total.
- Doanh thu lấy từ giao dịch/ledger backend; GA4 dùng thống kê traffic/người dùng.

## Quyền đã xác nhận cho task 1.2

Customer là tên kỹ thuật dùng cho khách hàng đã đăng ký; guest là người chưa đăng nhập và không có role trong database. Chủ dự án xác nhận staff được truy cập admin và thực hiện quản trị, ngoại trừ release template e-card.

| Tác vụ | Customer | Staff | Admin |
| --- | --- | --- | --- |
| Quản lý thiệp/media của mình | Theo entitlement | Theo entitlement | Theo entitlement |
| Tra cứu hỗ trợ | Không | ID tài khoản, trạng thái đơn/gói; có audit | Có audit |
| Xem thiệp riêng, mật khẩu/token, dữ liệu thẻ thanh toán | Không | Không | Không |
| Sửa giá, discount, danh mục nháp | Không | Có, reauth và audit | Có, reauth và audit |
| Quản trị tài khoản, xuất doanh thu | Không | Có, MFA/reauth và audit | Có, MFA/reauth và audit |
| Release template e-card | Không | Không | Có, MFA/reauth và audit |
| Refund hoặc cấp license thủ công | Không | Chưa mở khi policy/provider chưa chốt | Chưa mở khi policy/provider chưa chốt |

Staff không có quyền đọc toàn bộ profile/email mặc định. Endpoint hỗ trợ cần projection field cụ thể, giới hạn đối tượng và lý do truy cập; không trả nguyên bản ghi user/order. Mua Plus không nâng role; admin không tự có entitlement thương mại miễn phí.

## Đầu vào còn thiếu và cách tiếp tục

| Task | Chủ dự án cần cung cấp | Có thể làm trước | Điều kiện mở tính năng |
| --- | --- | --- | --- |
| 1.2 | Đã xác nhận guest và quyền staff | Triển khai capability/ownership ở giai đoạn 3 | Chặn release cho staff tại backend; audit và MFA áp dụng cho cả admin/staff |
| 1.3 | Đã chọn cấu hình trong admin; nhập giá trị trước mở bán | [Đặc tả quản lý cấu hình](admin-product-configuration.md), schema catalog/entitlement, test fixture riêng | Có phiên bản giá/gói hợp lệ; không dùng giá 0 hoặc quota vô hạn làm fallback |
| 1.4 | Đã chọn MoMo test, PayPal, SendGrid gateway và Redis Docker | [Contract provider](payment-providers.md), [email gateway](email-gateway.md), inbox/outbox | Tích hợp/sender/credential và nghiệm thu thực tế ở giai đoạn sau |
| 1.5 | Đã chốt toàn bộ ứng dụng chạy local trong dev | [Topology local](local-development.md), cấu hình auth ở giai đoạn 3 | Domain public/callback/TLS là điều kiện trước staging/production, không chặn dev |
| 1.6 | Refund/hết Plus thu hồi quyền; gia hạn đã thanh toán tiếp tục dùng; còn retention/backup/recovery và refund một phần | Cơ chế thu hồi đúng nguồn, ledger/idempotency, kỳ/quota và renew | Không xóa dữ liệu khi thu hồi; policy vận hành còn phải chốt |

Không suy domain frontend từ cổng API 3000. Chưa có provider thì không trả checkout thành công, không cấp quyền trả phí hoặc đánh dấu email đã xác minh. Không bật CORS wildcard, bypass MFA hoặc tự xóa dữ liệu khi chưa chốt retention.

## Đề xuất vận hành chờ duyệt cho task 1.6

- Đã xác nhận: Plus hết kỳ chặn quyền theo thời gian server; gia hạn đã thanh toán được tiếp tục theo kỳ/quota mới, không tự chuyển thiệp Plus sang quyền mua lẻ/free.
- Hủy gia hạn: kỳ đã trả còn hiệu lực tới hạn; không tự tạo kỳ mới khi thanh toán chưa được xác nhận.
- Đã xác nhận: refund thành công thu hồi quyền tương ứng order item/ledger; refund một phần/phân bổ nhiều item cần chốt riêng trước bật.
- Recovery admin/staff: quy trình xác minh riêng, audit và thu hồi phiên; không có đường đăng nhập bypass MFA công khai.
- Backup/retention: chưa có lịch/SLA chính thức; chưa bật job xóa vĩnh viễn hoặc auto-renew.

## Checklist nghiệm thu

- [x] Framework, driver, migration và lựa chọn PostgreSQL Docker có ADR.
- [x] Các quy tắc free/Plus/mua lẻ/cart đã được ghi và liên kết với thiết kế hiện có.
- [x] Phần còn thiếu có task và điều kiện mở tính năng, không gán provider/giá giả.
- [x] Chủ dự án xác nhận guest và ma trận quyền staff.
- [x] Chủ dự án chọn danh mục/giá/quota cấu hình trong admin, giá trị cụ thể nhập sau.
- [ ] Dữ liệu danh mục/giá/quota bán thật được nhập, kiểm tra và phát hành trước mở bán.
- [x] Chốt provider thanh toán/email và Redis hosting.
- [x] Chốt phạm vi dev chạy toàn bộ ứng dụng local, không cần domain public hiện tại.
- [ ] Trước triển khai public: chốt domain và cấu hình sender/callback thực tế; đây là điều kiện triển khai, không phải task 1.5 còn mở.
- [ ] Chốt policy refund, retention, backup và recovery.

Giai đoạn 1 vẫn đang làm. Foundation có thể tiếp tục độc lập; các module phụ thuộc quyết định chỉ được hoàn thành khi đầu vào tương ứng đã xác nhận. Theo dõi tại [kế hoạch](implementation-plan.md) và [quyết định giai đoạn 1](phase-1-decisions.md).
