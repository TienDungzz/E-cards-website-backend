# Quy ước dự án

## Nguồn tài liệu

| Nguồn | Nội dung chính |
| --- | --- |
| product/schema.json | Danh mục bảng, cột, nullable, FK đơn và ghi chú constraint |
| product/database.md, product/diagrams/*.md | Sinh từ schema.json, không sửa tay |
| product/api.md | Danh sách endpoint và quy ước HTTP chính |
| backend/runtime-inventory.md | Bản kê tự sinh routes, migration và scripts của checkout hiện tại |
| product/*.md theo chức năng | Quy tắc nghiệp vụ, request/response chi tiết và các lựa chọn chưa chốt |
| backend, security, templates | Hướng dẫn kỹ thuật và mẫu kiểm chứng; không tự biến thành tính năng runtime |

Khi thay schema: sửa nguồn → docs:generate → docs:images trên Windows → check. JSON schema ở đây là mô hình tài liệu, không phải SQL migration hoặc bằng chứng constraint đã chạy. Ảnh PNG là artifact, nguồn Mermaid và layouts được sinh cùng schema.

Khi thêm/sửa route, migration hoặc npm script: cập nhật API chuẩn và chạy `npm run docs:runtime`. `npm run check` có gate `runtime` kiểm tra bản kê không lệch code và mọi route được kê trong product/api.md. Gate này không chứng minh authorization, provider hoặc migration đã chạy trên môi trường thật.

## Cập nhật trạng thái tài liệu

- Phân biệt yêu cầu thiết kế, code đã có trên nhánh đang đọc và nghiệm thu môi trường. Không mang trạng thái phase lên main khi chức năng còn ở phase.
- Dùng [bản kê code](backend/runtime-inventory.md) cho routes/migration/scripts, [kế hoạch](product/implementation-plan.md) cho checkbox/tổng task và tài liệu backend từng chức năng cho hợp đồng/giới hạn. Không duy trì nhiều danh sách đầy đủ viết tay ở các trang hướng dẫn.
- Sau mỗi task, rà lại README/index, getting-started, conventions, API, tài liệu chức năng liên quan, schema/ảnh nếu dữ liệu thay đổi và nhật ký trong kế hoạch. Xóa các câu “chưa có/tiếp theo” đã lỗi thời, kể cả khi nằm trước phụ lục cập nhật mới.
- Số test và số migration trong báo cáo cũ phải ghi rõ task/ngày kiểm chứng; giữ bằng chứng lịch sử, không gọi chúng là kết quả mới nhất. Không tự đánh dấu task hoặc môi trường hoàn tất chỉ để khớp số đếm.
- Rà soát toàn văn vẫn bắt buộc: checker không phát hiện được mọi mâu thuẫn ngữ nghĩa hoặc thay đổi policy. Hướng dẫn kỹ thuật phải đúng script/config hiện tại; không đọc env/secret thật để viết docs.

## Định dạng và tên

- UTF-8, LF, kết thúc file bằng một newline; không có trailing whitespace. Không format hoặc đọc file .env thật để xử lý tài liệu.
- Mã ứng dụng src/ dùng TypeScript strict, ESM/NodeNext; import tương đối ghi đuôi .js. Tooling/test harness dùng JavaScript ESM .mjs. Hai dấu cách, single quote, semicolon; function tối đa 60 dòng theo lint.
- Không dùng any hoặc bỏ qua lỗi compiler để vượt typecheck. Dùng unknown và kiểm tra runtime cho dữ liệu bên ngoài; JSON Schema và kiểm tra quyền vẫn bắt buộc. dist/ là output build, không sửa tay hoặc commit.
- JSON hai dấu cách. Markdown có một H1, heading theo nội dung; có dòng trống quanh bảng/list/code fence.
- Tên file docs dùng kebab-case; bảng/cột và JSON API dùng snake_case. Code provider/GA giữ tên riêng tại adapter, không lan sang contract nội bộ.
- Path API bắt đầu /api/v1; /health và /ready là các endpoint hệ thống ngoài prefix. Tên path là hợp đồng, không đổi chỉ để khớp bảng DB.

## Cấu trúc và nhánh làm việc

[Backend README](backend/README.md) mô tả cấu trúc theo lớp hiện tại, theo [ADR 0005](decisions/0005-layered-backend-structure.md). Routes chỉ gắn schema/middleware/controller; controller gọi service và xử lý HTTP; service điều phối nghiệp vụ; repository giữ SQL; gateway tích hợp provider; middleware giữ hooks dùng chung.

Code/tài liệu/dev tooling dùng chung phải có nhánh chore riêng từ main. Merge vào main trước rồi merge main vào nhánh phase đang làm. Chức năng từng phase giữ trong nhánh phase cho tới khi được nghiệm thu; không merge sớm chỉ để kéo refactor.

Trước khi báo hoàn thành chỉnh sửa, bắt buộc chạy npm run check:config và npm run check. Thay đổi auth/database/email/queue cần thêm Docker integration suite với database riêng. Check lỗi thì sửa/chạy lại phần bị ảnh hưởng; chưa chạy được phải báo rõ. Quy định được lưu tại [AGENTS.md](../AGENTS.md).

## Thuật ngữ sản phẩm

| Thuật ngữ | Nghĩa |
| --- | --- |
| card_template / mẫu | Thiết kế có sẵn, đơn vị mua lẻ đã chốt |
| card / thiệp | Nội dung cụ thể user tạo từ mẫu |
| occasion | Dịp: birthday, wedding, lunar_new_year, halloween |
| card_style | Cách trình bày: scroll, slider, flipbook, masonry |
| customer | Role mặc định của tài khoản đã đăng ký theo thiết kế; không phải guest |
| guest | Người chưa đăng nhập, không lưu role guest trong users và không cấp JWT |
| free / plus / purchased | Nguồn quyền sản phẩm, không phải role |
| session | Metadata sid để thu hồi JWT, không phải cookie session thay access Bearer |
| quote / order | Quote là báo giá chưa giữ lượt; order là snapshot checkout bất biến |
| completed / dispatched | Outbox completed sau kết quả nghiệp vụ commit, không phải lúc enqueue Redis |

## Phân biệt trạng thái

Main có HTTP/config/catalog, PostgreSQL/Redis Docker, migration/outbox/worker và kiểm thử service thật. Auth/JWT/MFA/email thuộc nhánh phase 3 riêng; thiết kế sản phẩm khác tiếp tục theo kế hoạch. Không coi refactor hoặc check docs thành công là bằng chứng tính năng auth/thanh toán đã được merge hay nghiệm thu trên main.
