# Authorization và ownership — task 3.5

Ngày 2026-12-04 bổ sung src/middlewares/authorization.ts. Đây là guard/policy dùng chung; không phải API CRUD quản trị, thiệp hoặc media đã triển khai. Runtime đã có [WebAuthn login](webauthn-login.md) cho staff/admin có credential tin cậy; [bootstrap/recovery đặc quyền](mfa-bootstrap-recovery.md) đã có qua vận hành/hỗ trợ, không phải self-enroll password-only. Cấu trúc session/auth theo [backend README](README.md).

## Guard cho routes

- `app.authorization.authenticated`: xác minh Bearer và đọc session/user hiện tại từ DB, gắn request.identity. Không tin identity đã có do hook trước đặt vào.
- `optional`: không header thì guest; nếu đã gửi Authorization thì phải hợp lệ. Áp dụng cho occasions/card-styles; token sai/đã revoke không bị bỏ qua để trả dữ liệu như anonymous.
- `capability(name)`: xác thực lại rồi kiểm tra allowlist action/role; action lạ và role không hợp lệ bị từ chối. Không wildcard hoặc mặc định admin luôn có mọi action mới.
- `owner(loader)`: xác thực, gọi loader do backend định nghĩa với actor ID, kiểm tra resource.user_id rồi đặt ownedResource. Repository phải query theo cả resource ID và owner ID; row không tồn tại hoặc thuộc người khác cùng trả 404. Không nhận loader, SQL/table name hoặc actor ID từ client.

Capabilities gồm account.self, cards.own, media.own, billing.own; các quyền quản trị admin.access, support.read, users.manage, pricing.manage, discounts.manage, analytics.read, templates.draft; chỉ admin có templates.release và users.roles.admin. Staff không tự cấp admin cho mình hoặc người khác để lách release: controller đổi role sau này phải gọi assertRoleAssignment trong transaction. Last-active-admin, reauth và audit còn phải áp dụng trong module quản trị; có capability không thay các điều kiện này.

## Policy dùng trong services

`assertCapability`, `assertOwnership`, `assertRoleAssignment` chỉ nhận identity đã lấy từ session/repository tin cậy và resource từ DB. Không gọi bằng DTO/body/JWT decode chưa verify. Identity bao gồm sub/sid/user và assurance MFA lấy từ metadata session, không từ user tự khai mfa=true. Staff/admin cần assurance MFA ngay cả khi thao tác trên tài nguyên của mình.

Capability cards.own/media.own không tự chứng minh ownership: route có resource phải kiểm tra owner và entitlement riêng. Staff/admin không có bypass đọc thiệp riêng của người khác. Business transaction phải kiểm tra lại quyền/trạng thái liên quan khi ghi; guard HTTP không thay locking/integrity, quota hoặc reauth ở các module tiếp theo. Worker không có request/Bearer phải dùng actor/session/ownership đã xác minh từ DB, không deserialize một object role từ queue rồi coi là quyền.

Policy staff/admin đã được unit test bằng principal tin cậy giả lập; integration dùng JWT/session customer thật và session admin fixture không MFA để chứng minh không cấp quyền. Routes /test/... và bảng authorization_test_resources chỉ tồn tại trong integration database, không đưa vào runtime API. Mốc task 3.5 kiểm tra từ chối phiên thiếu MFA; các test login admin WebAuthn thành công, bootstrap/recovery và owner session isolation đã bổ sung ở task 3.6–3.9. Xem [kế hoạch](../product/implementation-plan.md) cho bằng chứng mới hơn.

## Kiểm thử

Unit: role/capability matrix, unknown action, staff release/admin-grant denied, MFA và owner isolation. Integration: giả role trong body/header/request.identity bị chặn, A/B isolation, missing-vs-foreign 404, anonymous catalog, JWT tùy chọn sai/revoke và signed admin token không có session MFA hợp lệ. Fixture không được seed vào ecards_local.

Mốc nghiệm thu task 3.5 ngày 2026-12-04: check config/docs/structure/lint/schema, 38 unit tests và 38 integration test/subtest đạt trong Docker local.
