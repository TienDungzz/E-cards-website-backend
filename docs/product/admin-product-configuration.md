# Cấu hình sản phẩm trong admin

## Quyết định task 1.3

Ngày 2026-12-03, chủ dự án chọn quản lý danh sách mẫu free, giá từng mẫu, giá/chu kỳ/quota và tính năng Plus trong admin; giá trị cụ thể nhập sau. Không hard-code giá hoặc tạo gói bán minh họa trong migration. Task 1.3 chốt cơ chế cấu hình; việc nhập và kiểm duyệt dữ liệu bán thật là điều kiện trước mở bán, chưa hoàn thành ở giai đoạn này.

Guest chỉ xem tài nguyên công khai. Customer dùng sản phẩm theo entitlement. Admin/staff quản lý cấu hình thương mại sau MFA/reauth; chỉ admin có `templates.release`. Publish phiên bản gói hoặc giá không được tự release mẫu e-card chưa phát hành.

## Dữ liệu quản lý

| Nhóm | Cấu hình bắt buộc trước kích hoạt | Ràng buộc |
| --- | --- | --- |
| Free | Phiên bản gói free, danh sách mẫu được chọn, feature/giới hạn chung | Một customer chỉ khóa một mẫu; cập nhật danh sách không đổi/reset free_template_id đã khóa |
| Mẫu mua lẻ | Template đã release, amount_minor, currency, thời gian hiệu lực và feature mua lẻ được công bố | Giá nguyên dương; license đúng mẫu, vĩnh viễn khi active; không tự hưởng mọi feature Plus |
| Plus | Phiên bản gói, giá/currency, chu kỳ, tập mẫu, max_distinct_templates và feature/quota | Chu kỳ hữu hạn; quota mẫu nguyên dương và không vượt tập mẫu; có thời điểm bắt đầu/kết thúc mỗi kỳ |
| Feature | Feature code đã đăng ký bởi backend, enabled, kiểu giá trị và giới hạn/cửa sổ quota khi áp dụng | Không tạo code thực thi từ admin; thiếu giới hạn bắt buộc là lỗi, không phải unlimited |
| Discount | Phiên bản điều kiện, item/cart, Plus/template/both, mức giảm và giới hạn sử dụng | Theo quy tắc [giá/discount](pricing-and-discounts.md); không cộng dồn hoặc vượt subtotal |

Danh sách mẫu free dùng phiên bản gói free và `plan_templates`; không thêm cờ miễn phí tùy ý vào request tạo thiệp. Tiền tệ, giá trị, đơn vị và số lượng chu kỳ phải được nhập rõ. Calendar month và số ngày cố định là hai cách tính khác nhau; contract phải giữ đúng đơn vị đã chọn, tính thời gian tại backend và kiểm thử ngày cuối tháng trước triển khai.

Mọi nội dung thương mại được snapshot ở quote/order và quyền đã cấp theo [schema](database.md). Schema hiện là thiết kế; migration catalog, API và giao diện admin còn ở giai đoạn 4/6/8. Các trường/chỉ mục cần cho chu kỳ, feature mua lẻ và draft/release mẫu phải bổ sung cùng module, không coi tài liệu này là migration đã tồn tại.

## Quy trình chỉnh sửa và phát hành

1. Admin/staff tạo bản nháp, nhập đủ các trường bắt buộc. Bản nháp có thể chưa có giá, chưa xuất hiện trong catalog bán hàng.
2. Backend validate tham chiếu, loại dữ liệu, chu kỳ/quota, tiền tệ, khoảng thời gian và trạng thái mẫu. Lỗi trả theo field, không tự điền giá 0/quota vô hạn.
3. Publish phiên bản gói khóa tập mẫu, feature và quota. Giá có phiên bản riêng; không cho các giá đang hiệu lực cùng sản phẩm/currency chồng lấn theo contract đã chọn.
4. Mỗi thay đổi cần version kỳ vọng; cập nhật đồng thời trả 409 thay vì ghi đè. Publish/kích hoạt và audit cùng transaction; kiểm tra lại quyền ngay trước commit.
5. Chỉ cấu hình đầy đủ mới bật availability bán mới. Thiếu provider hoặc điều kiện checkout vẫn từ chối checkout; admin không thể bật bỏ qua điều kiện bằng một cờ.
6. Thay giá/gói tạo phiên bản mới. Không sửa order, license, kỳ Plus hoặc quota đã snapshot. Ngừng bán không xóa dữ liệu đang được quyền cũ tham chiếu.

Free lock phải giữ nguyên khi gói free đổi tập mẫu. Customer đã khóa mẫu có thể tiếp tục dùng quyền cũ theo policy hiện có; không được chọn mẫu mới nhờ thay version. Hết Plus không tự chuyển thiệp sang free/purchased, không tự cộng kỳ hoặc hoàn quota.

## Điều kiện phục vụ

| Trạng thái | Hành vi backend cần triển khai |
| --- | --- |
| Chưa cấu hình gói free | Catalog không tự chọn mẫu free; hành động cần quyền free bị từ chối có kiểm soát |
| Chưa có giá hợp lệ | Có thể hiển thị metadata mẫu đã release; không nhận mua lẻ/gói đó |
| Thiếu chu kỳ, tập mẫu hoặc quota Plus | Không publish/kích hoạt phiên bản Plus |
| Mẫu chưa release | Không xuất hiện trong catalog công khai; staff không phát hành qua giá/gói/discount hoặc import/job |
| Provider chưa cấu hình | Không tạo checkout thành công giả, không cấp license/kỳ Plus |
| Refund/auto-renew chưa chốt | Chức năng tương ứng chưa bật; không ảnh hưởng quyền hợp lệ đã cấp |

## Contract admin cần bổ sung

Các API trong [API](api.md) cần mở rộng ở giai đoạn triển khai: đọc cấu hình/danh sách version, sửa nháp feature/tập mẫu/chu kỳ/quota, kiểm tra trước publish và lấy lịch sử audit. Không yêu cầu xây frontend admin trong repository backend. Cụ thể hóa JSON schema/error code và migration trước khi triển khai endpoint, tránh trả success giả.

## Kiểm thử nghiệm thu khi triển khai

- Customer/guest không sửa cấu hình; staff không release template qua bất kỳ route hoặc job nào.
- Giá thiếu, âm, sai tiền tệ; quota thiếu, bằng 0 hoặc vượt tập mẫu; chu kỳ thiếu đều bị từ chối.
- Giá 0 không là fallback; luồng đơn 0 sau discount được kiểm tra riêng, có audit/idempotency.
- Publish nháp thiếu trường và hai cập nhật cùng version bị từ chối; không để audit tách khỏi transaction.
- Đổi cấu hình không reset free lock, tăng quyền order cũ hoặc kéo dài Plus cũ.
- Admin/staff nhập được cấu hình hợp lệ, nhưng checkout vẫn bị chặn khi chưa có provider và dữ liệu bán thật.
