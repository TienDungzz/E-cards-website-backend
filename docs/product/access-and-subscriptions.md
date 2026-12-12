# Role và quyền sử dụng mẫu

Các quy tắc sản phẩm đã xác nhận nằm ở [tổng quan](README.md). Quyền thương mại free/Plus/purchased trong tài liệu này còn là thiết kế; role/auth guard và các luồng tài khoản đã có runtime, xem [JWT](authentication.md) và [bản kê code](../backend/runtime-inventory.md).

## Vai trò

Guest là người chưa đăng nhập, không phải role lưu trong users hoặc được cấp JWT. Một tài khoản có role customer, staff hoặc admin; customer là mặc định khi đăng ký. Mua Plus/mẫu không đổi role. Staff/admin dùng tính năng sản phẩm vẫn theo entitlement trừ khi có policy miễn phí riêng được phê duyệt.

| Hành động | guest | customer | staff | admin |
| --- | --- | --- | --- | --- |
| Xem danh mục/gói/link còn quyền | Có | Có | Có | Có |
| Quản lý thiệp/media của mình | Không | Theo quyền | Theo quyền | Theo quyền |
| Mua gói hoặc mẫu | Không | Có | Có | Có |
| Vào khu vực admin và tra cứu hỗ trợ | Không | Không | Có, có audit | Có, có audit |
| Đổi role/khóa tài khoản/quản lý giá | Không | Không | Có, theo kiểm tra bảo mật chung | Có |
| Analytics doanh thu/traffic | Không | Không | Có | Có |
| Tạo/sửa mẫu e-card nháp | Không | Không | Có | Có |
| Release mẫu e-card | Không | Không | Không | Có, MFA/reauth và audit |
| Đọc tự do thiệp riêng của người khác | Không | Không | Không | Không |

Role/status không được nhận từ đăng ký/profile. Bootstrap admin riêng, MFA bắt buộc admin/staff; nâng role yêu cầu credential đã xác minh và reauth, thu hồi phiên cũ. Không hạ quyền/khóa admin active cuối cùng. Quyền staff đã được chủ dự án xác nhận ở task 1.2. Mọi truy cập hỗ trợ giới hạn dữ liệu và có audit.

Staff có các quyền quản trị như admin trừ capability `templates.release`. Release là chuyển mẫu nháp thành mẫu được phát hành, bao gồm mọi đường API/job/import hoặc thay đổi availability có tác dụng phát hành mẫu. Không cho staff lách quyền qua PATCH trực tiếp cờ is_active, mass assignment, sửa nội dung mẫu đã phát hành hoặc tự nâng role thành admin. Nội dung chỉnh sửa phải ở bản nháp và chỉ admin được phát hành; publish thiệp cá nhân theo ownership/entitlement là thao tác khác. Chi tiết cơ chế version mẫu cần triển khai cùng module danh mục; hiện chưa có endpoint quản trị runtime.

## Ba nguồn quyền

### Chính sách thu hồi và gia hạn đã xác nhận

Ngày 2026-12-03, chủ dự án chốt refund thu hồi quyền tương ứng; hết Plus thu hồi quyền Plus; khách thanh toán gia hạn được xác nhận thì tiếp tục sử dụng. Thu hồi quyền không đồng nghĩa xóa dữ liệu thiệp/media hoặc xóa tài khoản.

- Refund đã được xác nhận: thu hồi license/kỳ Plus gắn với order item được hoàn tiền, không thu hồi mọi quyền của tài khoản. Refund mẫu mua lẻ thu hồi license liên quan; refund Plus thu hồi quyền của kỳ liên quan. Không thu hồi chỉ vì tạo yêu cầu refund chưa thành công. Refund một phần hoặc phân bổ qua nhiều item cần policy cụ thể trước bật luồng đó.
- Plus hết hạn: backend chặn thao tác/delivery cần quyền Plus theo thời gian server; không tự gia hạn hoặc chuyển thành quyền mua lẻ. Quyền free cố định và license mua lẻ active vẫn có hiệu lực độc lập.
- Thanh toán gia hạn được backend đối soát thành công: cấp kỳ Plus hợp lệ qua fulfillment idempotent. Customer tiếp tục sử dụng theo thời hạn, tập mẫu và quota của kỳ mới, không được hưởng Plus vô hạn từ lần mua trước.
- Thiệp Plus đã hết quyền cần kiểm tra/cập nhật liên kết kỳ bằng luồng renew có ownership và quota; không yêu cầu tạo lại thiệp nếu đủ điều kiện. Không tự phục hồi share token đã thu hồi/hết hạn, không tự mở mẫu ngoài gói mới hoặc bỏ qua quota khi gia hạn.
- Thanh toán pending/thất bại hoặc chỉ quay lại trang success chưa cấp quyền. Khi refund và renewal đồng thời, thu hồi đúng nguồn bị refund và giữ các nguồn hợp lệ khác bằng transaction/idempotency.

Task 1.6 đã chốt retention tối thiểu 3 tháng có thể mở rộng theo gói, backup tuần giữ 3 bản và recovery hỗ trợ/reset admin theo [policy vận hành](retention-backup-recovery.md). Chi tiết vòng đời/renew bên dưới vẫn áp dụng.

| access_tier | Nguồn | Thời hạn | Mẫu/quota |
| --- | --- | --- | --- |
| free | users.free_template_id | Không theo kỳ Plus | Đúng một mẫu đã khóa; không tự giới hạn số thiệp |
| plus | subscription_periods + period_template_usage | Không muộn hơn ends_at kỳ confirmed | Mẫu trong phiên bản gói, không vượt max_distinct_templates |
| purchased | template_licenses active | Vĩnh viễn khi license active | Đúng mẫu đã mua, không chiếm quota mẫu Plus |

Entitlement là hợp các quyền trên, không chỉ một allowed plan. License không tự mở mọi audio/storage/quota Plus; feature đi kèm mua lẻ còn cần chốt. Không lấy email người gửi hoặc dữ liệu UI làm bằng chứng ownership.

## Khóa mẫu free

Lần tạo free thành công đầu tiên khóa lựa chọn trong cùng transaction sau validation. Preview hoặc request tạo thất bại không khóa. Khóa user ngăn hai request đồng thời chọn hai mẫu khác nhau. Không có endpoint reset; xóa card, mua/hết Plus hoặc đổi danh mục không reset free_template_id.

Danh mục ban đầu có thể cho chọn nhiều mẫu; sau chọn chỉ dùng mẫu đã khóa cho luồng free. Mẫu ngừng bán không tự cho đổi; cần luồng thay thế có audit và policy rõ ràng. Mẫu, dịp và kiểu trình bày là khái niệm riêng; không cho clone/import hoặc chỉnh payload để giả mạo mẫu trả phí.

## Chọn quyền khi tạo thiệp

Client có thể yêu cầu access_tier, nhưng backend quyết định theo quyền hiện tại. Nếu không yêu cầu: ưu tiên purchased active cho mẫu → free đã khóa đúng mẫu → plus còn hạn/quota. Nếu chưa khóa free và không có quyền mua lẻ/Plus cho mẫu, yêu cầu xác nhận rõ access_tier=free từ danh mục đủ điều kiện để thiết lập lựa chọn. Không âm thầm dùng quyền Plus hoặc đổi khóa free để vượt giới hạn.

Thiệp đã tạo không cho PATCH access_tier, license hoặc period. Đổi template chỉ được phép trong phạm vi nguồn quyền hiện có: free/purchased cố định mẫu; Plus có thể đổi mẫu đủ điều kiện nhưng vẫn ghi usage và không hoàn lượt. Đổi Plus sang purchased dùng activate-purchased-access; chuyển sang kỳ Plus mới dùng renew-access. Mua license không tự đổi thiệp cũ.

## Plus theo kỳ

Kỳ confirmed có starts_at, ends_at và max_distinct_templates bất biến từ sản phẩm đã trả. Lần dùng mẫu mới ghi period_template_usage dưới khóa kỳ; dùng lại mẫu không thêm lượt, xóa/đổi card không hoàn lượt. Mẫu free đã khóa và mẫu có license active đi qua nguồn quyền riêng, không chiếm quota Plus.

Card và snapshot giữ period/hạn quyền riêng; chỉnh nháp không gia hạn snapshot. Mọi request đọc/ghi kiểm tra thời gian server trong [starts_at,ends_at), trạng thái kỳ, user và quota. Không dựa vào cron/webhook expired chạy đúng giờ; cache không được vượt thời hạn.

Hết kỳ: snapshot Plus hết quyền trả 404 với người có link; owner chỉ xem metadata quản lý, xóa hoặc gia hạn. Giữ dữ liệu, không tự xóa/đổi mẫu. Free và purchased active vẫn hoạt động theo nguồn quyền của chúng.

Đề xuất gia hạn từng thiệp: owner chọn card, server kiểm tra card/snapshot cùng mẫu, mẫu được cấp ở kỳ mới và quota, rồi cập nhật hạn trong transaction. Không tự phục hồi link đã revoke hoặc hết link expires_at. Mua một kỳ không tạo giấy phép trọn đời.

## Mua lẻ vĩnh viễn

Cấp license sau fulfillment đúng một lần của order item template đã thanh toán (hoặc free-order total=0 hợp lệ). Giá đổi, ngừng bán mẫu hoặc hết Plus không thu hồi license active. Không có expires_at trên license. Refund/chargeback có thể revoke theo policy phải chốt trước bật tính năng; webhook cũ không thu hồi license đã mua lại.

activate-purchased-access kiểm tra license cùng user/template, version và mẫu snapshot khớp nháp; cập nhật card/snapshot có audit, không hoàn lượt Plus hoặc phục hồi link đã revoke. Nội dung/media vẫn chịu quyền tài nguyên và quota chung. Không thể thu hồi bản sao đã được tải hợp lệ.

## Subscription và thanh toán

Status subscription: pending/active/past_due/canceled/expired. current_period_start/end là projection; period confirmed chưa bị revoke mới là nguồn quyền. Hủy gia hạn không cắt kỳ đã trả; past_due không tự thêm grace period. Gia hạn provider tạo renewal order/item/fulfillment idempotent rồi cấp kỳ mới; không cộng kỳ chỉ từ một webhook.

Vòng đời: quote → checkout/order → provider xác nhận → inbox/outbox → transaction fulfillment/license/kỳ. Trang return không cấp quyền. Provider đã chọn; refund thu hồi quyền tương ứng. Auto-renew, đổi gói, thuế và refund một phần chưa chốt. Chi tiết [cart](cart-and-checkout.md), [giá/discount](pricing-and-discounts.md), [toàn vẹn](data-integrity.md).

## Bảo vệ tài khoản đặc quyền

Áp dụng [security controls](security-controls.md): MFA/passkey, reauth theo request, session revoke, audit và quyền hỗ trợ tối thiểu. Role DB thay đổi không được nâng token customer cũ thành admin; mọi phiên cũ phải bị thu hồi và login lại đủ MFA.
