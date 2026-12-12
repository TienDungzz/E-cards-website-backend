# Provider thanh toán và dịch vụ liên quan

## Quyết định ngày 2026-12-03

| Dịch vụ | Lựa chọn | Trạng thái |
| --- | --- | --- |
| Thanh toán | MoMo test và PayPal | Đã chọn; chưa tích hợp |
| PayPal ban đầu | Sandbox để phát triển/kiểm thử | Không mặc định bật live |
| Email | SendGrid và Resend qua [EmailGateway](email-gateway.md) | Factory + adapter SendGrid/Resend và worker đã có; sender/credential chưa cấu hình, email mặc định disabled |
| Redis | Tự quản lý trong Docker | Local có TLS, AOF/noeviction và BullMQ; production cần auth/ACL |

Task 1.4 đã chốt MoMo test, PayPal, SendGrid qua gateway và Redis Docker. Chưa đăng ký merchant, tạo credential, mở tunnel hoặc thực hiện giao dịch/gửi email. MoMo production và PayPal live cần cấu hình riêng và nghiệm thu trước bật.

## MoMo test

Cần partner code, access key, secret key test, redirect URL và IPN URL. Base sandbox theo [hướng dẫn MoMo](https://developers.momo.vn/v3/docs/payment/onboarding/integration-process/) là `https://test-payment.momo.vn`. Chọn API thanh toán cụ thể và kiểm tra contract chữ ký tương ứng khi triển khai; không trộn ví dụ API cũ.

Secret ký request chỉ ở backend. IPN cần xác minh chữ ký và đối chiếu partner/order/amount với database. [Tài liệu IPN](https://developers.momo.vn/v3/docs/payment/api/result-handling/notification/) yêu cầu phản hồi 204 trong 15 giây; lưu inbox/outbox bền vững trước ack, xử lý fulfillment qua worker. Redirect frontend không cấp quyền.

## PayPal

Dùng app/merchant sandbox, buyer test account, client ID, client secret và webhook ID theo [Standard Checkout](https://developer.paypal.com/studio/checkout/standard/integrate). Client secret và access token provider chỉ ở backend; client ID public cho SDK khi cần không phải secret.

Backend tạo/capture order, đối chiếu merchant/order/capture, trạng thái, amount và currency trước fulfillment. Buyer approve/return chưa đồng nghĩa capture thành công. Webhook xác minh theo [tài liệu PayPal](https://developer.paypal.com/api/rest/webhooks/) với webhook ID đúng app/môi trường; không tải chứng chỉ từ URL tùy ý của request.

## Contract chung cần triển khai

- Backend allowlist provider `momo`/`paypal`; client không chọn endpoint base, credential hoặc redirect URL tùy ý.
- Order gắn provider/môi trường; tách cấu hình sandbox/live và không đưa giao dịch test vào doanh thu live. Rà soát namespace ID giao dịch/event khi triển khai để tránh lẫn môi trường.
- Retry có idempotency ổn định; timeout chưa rõ kết quả phải đối soát trước khi tạo checkout mới.
- Currency và biểu diễn amount được adapter kiểm tra theo API cụ thể; không tự đổi tiền hoặc gửi amount_minor vào API cần định dạng khác. Giá không tương thích provider thì từ chối checkout.
- Callback cần HTTPS truy cập được từ provider; localhost/hostname nội bộ Docker không phải webhook public. Chưa có domain thì chưa chứng minh callback thật hoạt động.
- Inbox/outbox chống xử lý trùng; Redis mất dữ liệu không làm mất nguồn giao dịch trong PostgreSQL.
- Plus mua theo kỳ hữu hạn đã cấu hình; auto-renew/subscription API riêng, refund và tranh chấp chưa chốt, chưa bật mặc định.
- Email chưa cấu hình không được giả xác minh email, giả gửi hoặc trả token/OTP qua log/response để thay email thật.

## Nghiệm thu giai đoạn 7

Kiểm tra riêng mỗi sandbox: thành công, hủy, thất bại, pending, timeout, chữ ký sai, amount/currency/merchant sai, callback trùng và sai môi trường. Return giả không cấp quyền; chỉ kết quả backend đã đối soát mới tạo fulfillment. Fixture local không được ghi là giao dịch sandbox đã chạy.

Xem [API](api.md), [giỏ hàng](cart-and-checkout.md), [cấu hình sản phẩm](admin-product-configuration.md) và [Docker](../backend/docker.md).
