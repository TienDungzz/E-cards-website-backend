# Kế hoạch triển khai E-cards

Theo dõi triển khai backend qua 9 giai đoạn, 83 task. Phase 3 đã merge vào main. Nhánh `phase/04-catalog-and-entitlements` triển khai danh mục mẫu và quyền sử dụng. Các routes/migration/scripts được kê tự động tại [runtime inventory](../backend/runtime-inventory.md). Checkbox bên dưới thể hiện các task đã nghiệm thu; phần còn lại tiếp tục theo phụ thuộc.

Chuyển TypeScript được tách thành nhánh chore/typescript-migration từ main, sau đó tích hợp main vào phase 3 theo workflow. Auth/JWT/MFA/email được chuyển tiếp trên nhánh phase 3; không tăng số task sản phẩm chỉ vì đổi ngôn ngữ. Xem [ADR 0006](../decisions/0006-typescript-runtime.md) và [báo cáo kiểm chứng](../backend/typescript-migration.md).

## Cách theo dõi

- Đánh dấu [x] chỉ khi có mã/cấu hình và bằng chứng kiểm thử đáp ứng tiêu chí; tài liệu đã có không đồng nghĩa module đã triển khai.
- Giữ mã task ổn định khi tách issue/PR. Thêm người phụ trách, ngày dự kiến, PR và kết quả kiểm thử ở nhật ký bên dưới; không tự đặt deadline khi chưa chốt nguồn lực.
- Trạng thái: Chưa bắt đầu / Đang làm / Bị chặn / Chờ kiểm tra / Hoàn thành. Nếu bị chặn ghi phụ thuộc và việc cần giải quyết; không đánh dấu task hoàn thành chỉ vì bỏ qua.
- Mỗi giai đoạn chỉ hoàn thành khi các task bắt buộc và tiêu chí nghiệm thu đều đạt. Policy/provider chưa chốt phải khóa tính năng tương ứng, không dựng flow giả thành công.
- Bảo mật, migration, test và docs cập nhật trong từng task. Sửa schema.json thì generate, xuất ảnh và check trước merge.

## Tổng quan tiến độ

| Giai đoạn | Task | Trạng thái | Phụ thuộc chính |
| --- | --- | --- | --- |
| [1. Chốt phạm vi và quyết định triển khai](#giai-doan-1) | 7/7 | Hoàn thành | — |
| [2. Nền tảng backend và môi trường](#giai-doan-2) | 9/9 | Hoàn thành (dev local) | GĐ 1 |
| [3. Đăng nhập phân quyền và bảo vệ tài khoản](#giai-doan-3) | 10/10 | Hoàn thành (backend dev) | GĐ 2 |
| [4. Danh mục mẫu và quyền sử dụng](#giai-doan-4) | 2/8 | Đang làm | GĐ 3 |
| [5. Thiệp media và chia sẻ](#giai-doan-5) | 0/10 | Chưa bắt đầu | GĐ 4 |
| [6. Giá giỏ hàng discount và quote](#giai-doan-6) | 0/9 | Chưa bắt đầu | GĐ 4, worker GĐ 2 |
| [7. Thanh toán và fulfillment](#giai-doan-7) | 0/11 | Chưa bắt đầu | GĐ 6 |
| [8. Quản trị và analytics](#giai-doan-8) | 0/9 | Chưa bắt đầu | GĐ 7; admin danh mục có thể làm sớm |
| [9. Kiểm chứng bảo mật và phát hành](#giai-doan-9) | 0/10 | Chưa bắt đầu | GĐ 8 |

Tiến độ: **28/83 task hoàn thành**; giai đoạn 1–2 hoàn thành phạm vi dev local. Giai đoạn 3 có register/verify, JWT/session, password reset, authorization, [WebAuthn MFA login](../backend/webauthn-login.md), [customer enrollment](../backend/passkey-enrollment.md), [bootstrap/recovery qua hỗ trợ](../backend/mfa-bootstrap-recovery.md), [reauth/thêm-thu hồi passkey/đổi mật khẩu](../backend/reauthentication.md) và [quản lý phiên/audit/notification](../backend/session-management.md). Các tiêu chí kiểm thử và bằng chứng được ghi trong [ma trận nghiệm thu 3.10](../backend/phase-3-authentication.md#ma-tran-310). Chưa gửi email thật, chưa có UI/hardware test hoặc xác nhận CI remote xanh; staging/production chưa nghiệm thu.

<a id="giai-doan-1"></a>

## Giai đoạn 1 Chốt phạm vi và quyết định triển khai

**Phụ thuộc:** Không phụ thuộc giai đoạn trước.

- [x] **1.1** Chọn HTTP framework, driver/ORM PostgreSQL và công cụ migration.
- [x] **1.2** Xác nhận guest chưa đăng nhập, customer là tài khoản khách hàng; staff vào admin nhưng không release template e-card.
- [x] **1.3** Chốt cơ chế quản lý danh mục free, giá mua lẻ và giá/chu kỳ/quota/tính năng Plus trong admin; giá trị cụ thể nhập sau, bắt buộc trước mở bán.
- [x] **1.4** Chọn MoMo test/PayPal, SendGrid qua gateway có thể thay adapter và Redis trong Docker.
- [x] **1.5** Chốt phạm vi dev: toàn bộ frontend/API/worker/DB/Redis chạy local; domain public và cấu hình triển khai để giai đoạn staging/production.
- [x] **1.6** Chốt refund/Plus/gia hạn, retention tối thiểu 3 tháng cấu hình theo gói, backup tuần giữ 3 bản và recovery MFA qua hỗ trợ/reset admin; refund một phần chưa bật.
- [x] **1.7** Rà soát schema/API, tách tính năng bắt buộc và phần có thể hoãn.

**Nghiệm thu:** Có quyết định kiến trúc và cấu hình sản phẩm đủ để triển khai; schema/API không mâu thuẫn.

<a id="giai-doan-2"></a>

## Giai đoạn 2 Nền tảng backend và môi trường

**Phụ thuộc:** Sau giai đoạn 1; migration chức năng được bổ sung cùng từng module, không cần triển khai toàn bộ bảng trước.

- [x] **2.1** Tổ chức routes, schemas, service/repository với module catalog đọc DB thật và infrastructure dùng chung.
- [x] **2.2** Xây dựng loader cấu hình và validate biến môi trường khi khởi động.
- [x] **2.3** Kết nối PostgreSQL Docker qua TLS; cấu hình pool, query/transaction timeout và test pool phục hồi sau timeout.
- [x] **2.4** Thiết lập migration theo module, seed danh mục và database test riêng.
- [x] **2.5** Chuẩn hóa response, error handler, request ID và logging đã che dữ liệu nhạy cảm.
- [x] **2.6** Kết nối Redis và rate limit theo IP/nhóm endpoint; per-user/email/session Redis budget chưa triển khai, còn là yêu cầu hardening trước phát hành, không nằm trong nghiệm thu dev 2.6.
- [x] **2.7** Tạo worker BullMQ, outbox dispatcher có lease, recovery job và graceful shutdown.
- [x] **2.8** Thiết lập integration test PostgreSQL/Redis/worker và workflow CI cơ bản; chưa chạy CI remote.
- [x] **2.9** Bổ sung readiness bên cạnh /health; kiểm thử lỗi DB/Redis và stop/restart Redis thật.

**Nghiệm thu theo phạm vi dev task 1.5:** API/DB/Redis/worker chạy local; lỗi dependency xử lý có giới hạn, outbox giữ nguồn xử lý bền vững. Staging/production kiểm tra riêng khi có môi trường; chưa coi test job recovery là diễn tập phục hồi backup.

<a id="giai-doan-3"></a>

## Giai đoạn 3 Đăng nhập phân quyền và bảo vệ tài khoản

**Phụ thuộc:** Sau giai đoạn 2; email cần provider từ giai đoạn 1.

- [x] **3.1** Đăng ký customer, scrypt, SendGrid gateway qua outbox và xác minh email một lần; có test contract và integration fake provider, chưa gửi email thật.
- [x] **3.2** Login customer verified, JWT RS256 và session metadata; admin/staff/MFA-enabled chỉ cấp token qua MFA ở task 3.6.
- [x] **3.3** Refresh rotation/replay detection, logout/logout-all, CSRF/CORS và thu hồi session theo trạng thái DB.
- [x] **3.4** Reset password một lần qua email; thu hồi sessions/refresh/auth token hiện có. Các challenge/setup/support/reauth grant đã nối identity invalidation qua các migration chức năng đến task 3.9.
- [x] **3.5** Guard/capability/ownership dùng chung, policy staff không release/cấp admin; guard đọc identity và assurance MFA từ DB, kết hợp login task 3.6.
- [x] **3.6** WebAuthn MFA login cho credential đã enroll tin cậy; admin/staff bắt buộc, pending không có JWT. Enrollment/bootstrap ở task 3.7.
- [x] **3.7** Customer enrollment, bootstrap admin qua vận hành và support reset bằng fresh WebAuthn proof; capability setup một lần, trạng thái backend điều khiển recovery form, revoke phiên/credential cũ và audit/outbox atomically. Không cấp business token trước khi enroll và login MFA lại; thêm credential qua generic reauth thuộc task 3.8.
- [x] **3.8** Reauth grant một lần gắn user/sid/action/resource/version/origin và HMAC payload; nối thêm/thu hồi passkey, đổi mật khẩu, WebAuthn bắt buộc khi có MFA và thu hồi mọi phiên sau mutation. Audit/outbox cùng transaction, TTL/attempt/replay và rollback đã test; commerce/admin action chưa mở.
- [x] **3.9** Danh sách phiên active phân trang và thu hồi từng phiên theo owner; cookie/refresh/proof invalidation, audit login/logout/logout-all/replay/reset và notification intent/outbox khi email bật, disabled ghi rõ. Concurrency/rollback/privacy đã test; SendGrid thật và UI chưa nghiệm thu.
- [x] **3.10** Kiểm thử JWT sai/hết hạn, MFA challenge/replay, refresh đồng thời, CSRF và thay role.

**Nghiệm thu:** Không cấp quyền đặc quyền trước MFA; sid bị thu hồi không gọi API được; user A không truy cập tài nguyên B.

<a id="giai-doan-4"></a>

## Giai đoạn 4 Danh mục mẫu và quyền sử dụng

**Phụ thuộc:** Sau giai đoạn 3; cấp quyền thương mại thật chỉ mở sau thanh toán giai đoạn 7.

- [x] **4.1** Danh mục occasion, card_style và card_template. Migration 013 lưu mẫu nháp mặc định. Hai API đọc mẫu active trả metadata công khai, có phân trang và kiểm thử PostgreSQL.
- [x] **4.2** Triển khai phiên bản gói, feature và danh mục mẫu được cấp. Migration 014 tạo `plans`, `plan_versions`, `features`, `plan_features` và `plan_templates` kèm trigger bất biến sau publish, nhất quán kiểu feature, kiểm tra mẫu đã release và quota Plus; `GET /api/v1/plans` chỉ trả phiên bản active mới nhất đã phát hành.
- [ ] **4.3** Xây dựng entitlement service dùng chung cho API/worker.
- [ ] **4.4** Khóa mẫu free theo user bằng transaction/constraint; không reset khi xóa thiệp.
- [ ] **4.5** Triển khai kỳ Plus, thời hạn và period_template_usage không hoàn lượt.
- [ ] **4.6** Triển khai template license vĩnh viễn, cấp/thu hồi/cấp lại có lịch sử.
- [ ] **4.7** Triển khai GET /me/entitlements và projection dữ liệu frontend.
- [ ] **4.8** Kiểm thử chọn free đồng thời, slot quota cuối, hết kỳ và license độc lập Plus.

**Nghiệm thu:** Free/Plus/purchased độc lập, không lách hạn mức bằng đổi/xóa thiệp. License/kỳ fixture chỉ seed vào môi trường test.

<a id="giai-doan-5"></a>

## Giai đoạn 5 Thiệp media và chia sẻ

**Phụ thuộc:** Sau giai đoạn 4 và worker giai đoạn 2; dùng fixture quyền trước khi billing thật sẵn sàng.

- [ ] **5.1** Triển khai tạo/đọc/sửa/xóa card với optimistic version conflict.
- [ ] **5.2** Xây dựng validator và renderer an toàn cho block Editor.js.
- [ ] **5.3** Triển khai upload intent/quota reservation và ký upload Cloudinary.
- [ ] **5.4** Xác minh file thực, metadata, kích thước/thời lượng và quyền trước status ready.
- [ ] **5.5** Triển khai card_media/card_share_media với composite FK cùng owner.
- [ ] **5.6** Triển khai publish/rotate link/unpublish và API shared-card.
- [ ] **5.7** Kiểm tra quyền Plus khi đọc snapshot/cấp URL media, không phụ thuộc cron.
- [ ] **5.8** Triển khai xóa media async, retry/reconciliation và dọn asset mồ côi.
- [ ] **5.9** Triển khai renew-access và activate-purchased-access có version/reauth theo policy.
- [ ] **5.10** Tích hợp editor frontend, xử lý loading/lỗi/409 và kiểm thử toàn luồng thiệp.

**Nghiệm thu:** Tạo/chia sẻ thiệp được, không lộ email; snapshot giữ asset đúng; Plus hết quyền bị chặn, purchased vẫn theo license.

<a id="giai-doan-6"></a>

## Giai đoạn 6 Giá giỏ hàng discount và quote

**Phụ thuộc:** Sau giai đoạn 4; có thể phát triển song song giai đoạn 5 nếu không sửa chung schema/contract.

- [ ] **6.1** Triển khai giá mua mẫu và giá gói có phiên bản bất biến.
- [ ] **6.2** Triển khai cart nhiều mẫu, chống trùng template và mixed currency.
- [ ] **6.3** Áp dụng cart.version/item.revision và cập nhật nguyên tử.
- [ ] **6.4** Triển khai discount %/fixed_amount ở cấp item/cart.
- [ ] **6.5** Triển khai scope/target/thời hạn và giới hạn lượt toàn cục/theo user.
- [ ] **6.6** Xây dựng quote có TTL/fingerprint và kiểm tra stale giá/giỏ/code.
- [ ] **6.7** Phân bổ discount theo largest remainder integer và lưu breakdown từng dòng.
- [ ] **6.8** Tạo order nhiều dòng, Idempotency-Key, counter/reservation và checkout outbox.
- [ ] **6.9** Tích hợp UI cart/quote/discount và kiểm thử request đồng thời.

**Nghiệm thu:** SUM item khớp order; không vượt lượt mã; thay đổi giá/giỏ cần quote lại, không tự thu giá khác.

<a id="giai-doan-7"></a>

## Giai đoạn 7 Thanh toán và fulfillment

**Phụ thuộc:** Sau giai đoạn 6 và entitlement giai đoạn 4; không mở bán trước khi đạt nghiệm thu.

- [ ] **7.1** Tích hợp tạo checkout provider sandbox qua outbox/idempotency ổn định.
- [ ] **7.2** Triển khai signature verification raw webhook, inbox và outbox bền vững.
- [ ] **7.3** Đối soát provider/order/customer/amount/currency trước fulfillment.
- [ ] **7.4** Triển khai order_fulfillments đúng một lần cho từng item, khóa order.
- [ ] **7.5** Cấp tất cả license hoặc kỳ Plus cùng transaction fulfillment.
- [ ] **7.6** Triển khai free-order total=0 có audit, không tạo payment giả.
- [ ] **7.7** Triển khai cancel-at-period-end và renewal order/item theo policy provider.
- [ ] **7.8** Xử lý webhook trùng/sai thứ tự, late payment và khoản thu dư/reconciliation.
- [ ] **7.9** Triển khai refund theo item allocation, reauth và giới hạn hoàn theo policy đã chốt.
- [ ] **7.10** Kiểm thử worker crash, Redis loss, provider timeout và replay/khôi phục.
- [ ] **7.11** Tích hợp checkout return/polling order trên frontend và đối chiếu tiền sandbox.

**Nghiệm thu:** Không cấp quyền hai lần, không mất dấu tiền; đơn nhiều dòng được fulfill nhất quán. Refund/auto-renew chưa đủ policy/test phải bị khóa.

<a id="giai-doan-8"></a>

## Giai đoạn 8 Quản trị và analytics

**Phụ thuộc:** Sau giai đoạn 7 cho số liệu thật; quản trị danh mục tối thiểu có thể làm sớm để phục vụ các module trước.

- [ ] **8.1** Triển khai quyền admin cho staff, projection dữ liệu theo tác vụ; chỉ admin có templates.release, chặn mọi đường bypass.
- [ ] **8.2** Triển khai admin user role/status, reauth, audit và bảo vệ admin cuối cùng.
- [ ] **8.3** Triển khai quản trị gói/giá/discount phiên bản, không sửa dữ liệu đã bán.
- [ ] **8.4** Xây dựng payment_events append-only và allocation về order item.
- [ ] **8.5** Triển khai revenue summary/timeseries/products/discounts theo currency.
- [ ] **8.6** Triển khai reconciliation dashboard và customer summary từ PostgreSQL.
- [ ] **8.7** Kết nối GA4 server-side, cache/freshness, quota và lỗi nguồn.
- [ ] **8.8** Kiểm thử join nhiều dòng không nhân tiền, refund khác kỳ và timezone/currency.
- [ ] **8.9** Tích hợp dashboard admin, kiểm thử staff/customer bị chặn ngoài quyền.

**Nghiệm thu:** Doanh thu đối chiếu provider; traffic và account count có nguồn/nhãn riêng; API analytics chỉ cho admin.

<a id="giai-doan-9"></a>

## Giai đoạn 9 Kiểm chứng bảo mật và phát hành

**Phụ thuộc:** Sau các giai đoạn chức năng; kiểm thử bảo mật diễn ra từ giai đoạn 2, không đợi đến cuối.

- [ ] **9.1** Hoàn tất integration test authorization/MFA/quota/payment concurrency và các case từ data-integrity.
- [ ] **9.2** Thiết lập secret/dependency scan và security gates thật trong CI.
- [ ] **9.3** Kiểm tra upload/stored XSS, cookie/CORS/CSP và media delivery có hạn.
- [ ] **9.4** Tách quyền DB API/worker/migration, xác minh secret rotation và quyền procedure.
- [ ] **9.5** Cấu hình Supervisor/reverse proxy/HTTPS, log rotation và user không đặc quyền.
- [ ] **9.6** Thiết lập alert auth/payment/Redis/worker/outbox với owner và runbook.
- [ ] **9.7** Diễn tập backup/restore, rollback release và reconciliation sau sự cố.
- [ ] **9.8** Chạy smoke/load phù hợp quy mô và UAT toàn luồng frontend trên staging.
- [ ] **9.9** Hoàn thiện bằng chứng kiểm thử, runbook và checklist phê duyệt phát hành.
- [ ] **9.10** Phát hành production có giám sát, smoke test sau deploy và phương án rollback.

**Nghiệm thu:** Security gate bắt buộc đạt, không còn lỗi nghiêm trọng chưa xử lý; restore/rollback có bằng chứng và có người phụ trách vận hành.

## Nhật ký thực hiện

Dùng một dòng cho mỗi task đang thực hiện; chưa có người phụ trách hoặc lịch cam kết thì để Chưa phân công/Chưa chốt. Bằng chứng có thể là PR, CI artifact hoặc báo cáo kiểm thử đã có quyền truy cập phù hợp, không ghi secret hay dữ liệu khách hàng.

| Task | Trạng thái | Phụ trách | Dự kiến | PR hoặc bằng chứng | Vướng mắc hoặc bước tiếp |
| --- | --- | --- | --- | --- | --- |
| 1.1 | Hoàn thành | Codex | — | [ADR 0001](../decisions/0001-backend-stack.md) | Fastify/pg; migration tool chọn, version cài tại 2.4 |
| 1.2 | Hoàn thành | Chủ dự án/Codex | — | [Quyền](access-and-subscriptions.md) | Guest chưa đăng nhập; customer mặc định; staff quản trị trừ templates.release; guard được kiểm chứng ở task 3.5–3.6 |
| 1.3 | Hoàn thành | Chủ dự án/Codex | — | [Cấu hình sản phẩm](admin-product-configuration.md) | Ngày 2026-12-03 chọn cấu hình trong admin; dữ liệu bán thật để sau; API/admin chưa triển khai |
| 1.4 | Hoàn thành | Chủ dự án/Codex | — | [Provider](payment-providers.md), [Email gateway](email-gateway.md) | Chốt MoMo test/PayPal, SendGrid gateway, Redis Docker; sender/credential và runtime chưa triển khai |
| 1.5 | Hoàn thành | Chủ dự án/Codex | — | [Dev local](local-development.md) | Chốt phạm vi dev local; không yêu cầu domain public để tiếp tục; CORS/auth tích hợp ở giai đoạn 3 |
| 1.6 | Hoàn thành | Chủ dự án/Codex | — | [Retention/backup/recovery](retention-backup-recovery.md) | Policy đã chốt; triển khai và kiểm thử ở giai đoạn 3/5/9; refund một phần giữ tắt |
| 1.7 | Hoàn thành | Codex | — | [Scope](phase-1-decisions.md) | Tách bắt buộc/hoãn, không giả provider success |
| 2.1 | Hoàn thành | Codex | — | src/routes, src/controllers, src/validation, src/services, src/repositories, src/infrastructure | Hai API danh mục active; cấu trúc theo lớp ở ADR 0005 |
| 2.2 | Hoàn thành | Codex | — | src/config/index.ts, npm test | Validate env, không echo secret |
| 2.3 | Hoàn thành | Codex | — | src/infrastructure/database.ts | TLS/rollback/transaction timeout thật; pool phục hồi; quyền production còn ở release gates |
| 2.4 | Hoàn thành | Codex | — | migrations/001_foundation.sql, integration test | Database test riêng; migration đồng thời, replay, drift và rollback SQL lỗi đạt |
| 2.6 | Hoàn thành | Codex | — | src/middlewares/rate-limit.ts | Redis atomic test và nhóm auth/write/webhook; per-user ở giai đoạn 3 |
| 2.7 | Hoàn thành | Codex | — | src/infrastructure/queue.ts, src/worker.ts | Test mất queue job/replay completed; SIGTERM Docker exit 0; chưa có handler provider |
| 2.5 | Hoàn thành | Codex | — | src/middlewares/error-handler.ts, npm test | Envelope/request ID và log không lộ dữ liệu |
| 2.8 | Hoàn thành | Codex | — | npm test, test:integration, CI workflow | PostgreSQL/Redis/worker integration đạt; workflow cấu hình, chưa chạy remote |
| 2.9 | Hoàn thành | Codex | — | GET /ready, GET /health | Redis stop: ready=503/health=200; restart ready=200; lỗi kết nối DB test đạt |
| 3.1 | Hoàn thành (dev) | Codex | — | [Auth runtime](../backend/phase-3-authentication.md) | Register/verify, encrypted intent, worker external gateway, token replay/expiry và backoff; SendGrid thật chờ cấu hình |
| 3.2 | Hoàn thành (customer/dev) | Codex | — | [JWT runtime](../backend/jwt-sessions.md) | RS256, /login, /me, DB session; tài khoản cần MFA chưa được cấp business token |
| 3.3 | Hoàn thành (dev) | Codex | — | [JWT runtime](../backend/jwt-sessions.md) | Refresh strict replay, cookie/CSRF, logout owner; trigger identity revoke |
| 3.4 | Hoàn thành (dev) | Codex | — | [Password reset](../backend/password-reset.md) | Một lần/30 phút, cooldown, revoke phiên, không bypass MFA; provider thật chưa cấu hình |
| 3.5 | Hoàn thành (guard/dev) | Codex | — | [Authorization](../backend/authorization.md) | Policy và A/B isolation test; CRUD quản trị chưa mở; login đặc quyền cần credential MFA tin cậy |
| 3.6 | Hoàn thành (login/dev) | Codex | — | [WebAuthn login](../backend/webauthn-login.md) | Assertion thực qua library, TTL/attempt/replay/counter, session MFA; chưa có UI/hardware test |
| 3.7 | Hoàn thành (backend/dev, 2026-12-07) | Codex | — | [Bootstrap/recovery](../backend/mfa-bootstrap-recovery.md), [customer enrollment](../backend/passkey-enrollment.md) | 42 unit/64 integration test/subtest đạt; capability/TTL/attempt/replay/sid/payload, rollback/audit/notification và CLI output; thêm thiết bị còn ở 3.8, email thật/UI/hardware chưa nghiệm thu |
| 3.8 | Hoàn thành (backend/dev, 2026-12-07) | Codex | — | [Reauth runtime](../backend/reauthentication.md) | 45 unit/82 integration test/subtest đạt; 3 consumer, HMAC binding, SQL provenance/immutability, TTL/attempt/replay/sid/owner/payload và rollback/audit/notification; smoke HTTP thật và worker đạt; email thật/UI/hardware chưa nghiệm thu |
| 3.9 | Hoàn thành (backend/dev, 2026-12-08) | Codex | — | [Session management](../backend/session-management.md) | 46 unit/94 integration test/subtest đạt; owner-only pagination/revoke, self-cookie, permanent SQL revocation, refresh race và audit/outbox/reset rollback; smoke HTTP/worker đạt; email thật/UI chưa nghiệm thu |
| 3.10 | Hoàn thành (backend/dev, 2026-12-10) | Codex | — | [ma trận nghiệm thu 3.10](../backend/phase-3-authentication.md#ma-tran-310) | 46 unit và 94 integration test/subtest đạt. Đã kiểm tra JWT hết hạn, MFA replay, refresh đồng thời, CSRF, thay role, phiên bị thu hồi và quyền sở hữu. |
| 4.1 | Hoàn thành (backend/dev, 2026-12-12) | Codex | — | [API danh mục](api.md), [test integration](../../tests/integration/template-catalog.test.mjs) | Kiểm tra mẫu nháp, giới hạn trường công khai, cursor phân trang và khóa ngoại. |
| 4.2 | Hoàn thành (backend/dev, 2026-12-12) | Codex | — | [Migration 014](../../migrations/014_plan_versions.sql), [API plans](api.md), [test integration](../../tests/integration/plan-versions.test.mjs) | 51 unit và 96 integration test/subtest đạt; kiểm tra bất biến sau publish, kiểu feature/limit, mẫu chưa release, quota Plus và snapshot lịch sử. |

## Tài liệu thực hiện

- [Bản kê code tự sinh](../backend/runtime-inventory.md) và [rà soát tài liệu 2026-12-10](../backend/documentation-review.md): đối chiếu routes/SQL/scripts, sửa mô tả cũ và giữ rõ phạm vi nghiệm thu; lần chỉnh docs không tự đóng task 3.10.

- [CHANGELOG](../../CHANGELOG.md): nhật ký thay đổi theo ngày (mới nhất ở trên). Ngày 2026-12-12 rà soát lỗi tiềm ẩn: parse env số nguyên chặt, dừng API/worker an toàn khi nhận tín hiệu lặp, register/verify-email trả 503 khi DB lỗi, đồng bộ outbox email đã có kết quả cuối, trim label passkey nhất quán và CLI MFA không để lại file output rỗng. Không đổi API contract, migration hay tiến độ task.

- [Đầu vào giai đoạn 1](phase-1-inputs.md): provider đã chọn, giá trị giá quản lý trong admin và domain public chốt sau; dev chạy local.

- [Cấu trúc backend](../backend/README.md) và [ADR 0005](../decisions/0005-layered-backend-structure.md): tách routes/controllers/validation/services/repositories/gateways/middlewares theo yêu cầu chủ dự án, giữ nguyên tiến độ task và contract API. Trước khi hoàn thành chỉnh sửa phải chạy check theo [conventions](../conventions.md).

- [Phạm vi sản phẩm](README.md), [API](api.md), [schema](schema.json) và [database](database.md).
- [Quyền](access-and-subscriptions.md), [JWT](authentication.md), [security controls](security-controls.md) và [toàn vẹn dữ liệu](data-integrity.md).
- [Cart](cart-and-checkout.md), [giá/discount](pricing-and-discounts.md), [analytics](analytics.md) và [runtime](runtime-and-request-security.md).
- [Cách chạy](../getting-started.md), [quality gates](../quality/README.md) và [mẫu bàn giao](../templates/review.md).
