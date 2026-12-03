# MinhLab 3D

Website bán sản phẩm in 3D và tiếp nhận yêu cầu in theo tệp. Khách xem catalogue, đặt hàng bằng VietQR, theo dõi đơn và xem trước STL. Quản trị viên xử lý thanh toán, báo giá và kế hoạch sản xuất; nhân viên xưởng thực hiện công đoạn được giao.

## Công nghệ

Node.js 22, npm, Next.js 16.4.6, React 19.3.1, TypeScript strict, PostgreSQL qua `pg`, Tailwind CSS và React Three Fiber. Dùng `package-lock.json` để cài dependency. Phiên bản cụ thể nằm trong [package.json](package.json).

## Chạy trên máy

Cài Node.js 22 và PostgreSQL 18. Từ thư mục project:

```bash
npm ci
cp .env.example .env.local
```

Điền `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `NEXT_PUBLIC_SITE_URL` và thông tin khởi tạo quản trị viên trong `.env.local`. File mẫu [`.env.example`](.env.example) giải thích các tuỳ chọn. Không có tài khoản hoặc mật khẩu quản trị mặc định.

```bash
npm run db:start
npm run db:migrate
npm run db:seed
npm run dev -- --hostname 127.0.0.1 -p 3000
```

Mở [localhost:3000](http://localhost:3000). `db:start` quản lý PostgreSQL phát triển trên máy; không dùng lệnh này để vận hành database công khai. `db:seed` nạp catalogue mẫu có chủ đích vào database đã chọn.

## Mã nguồn

- `app/`: trang và API Next.js; `proxy.ts` kiểm tra Origin và kích thước request.
- `src/components/`, `src/hooks/`, `src/context/`: giao diện, tương tác và state trình duyệt.
- `src/contracts/`: DTO dùng chung; `src/domain/`: model và policy nghiệp vụ.
- `src/services/`: use case và ports; `src/repositories/`: SQL và ánh xạ dữ liệu.
- `src/integrations/`: adapter dịch vụ ngoài; `src/server/`: composition phía server.
- `src/lib/quote/`: phân tích STL, dự đoán gram/phút và tính giá tham khảo.
- `database/migrations/`: lịch sử schema; thêm migration mới, giữ nguyên migration đã áp dụng.
- `public/`: ảnh và mô hình 3D; `scripts/`: vận hành và kiểm thử; `deploy/`: cấu hình triển khai.

Catalogue và giá SKU đọc từ PostgreSQL. `SITE_CONFIG` chỉ giữ nội dung thương hiệu. Ba vai trò hiện hành là `CUSTOMER`, `ADMIN`, `WORKSHOP_OPERATOR`.

## Kiểm tra

```bash
npm run check
npm run test:unit
npm run build
```

`check` gồm TypeScript, ESLint và guard kiến trúc. Integration test cần cụm PostgreSQL riêng được xác minh chỉ dành cho test, với role `minhlab_app` hạn quyền:

```bash
TEST_DATABASE_URL='postgresql://<migration-role>@127.0.0.1:<test-port>/postgres' \
TEST_RUNTIME_DATABASE_URL='postgresql://minhlab_app@127.0.0.1:<test-port>/postgres' \
MINHLAB_TEST_DATABASE_DISPOSABLE=true npm run test:production
```

Runner tạo và xóa database test; không trỏ các biến này vào cụm có dữ liệu cần giữ. Fixture không gửi email/Telegram hoặc chuyển tiền thật. GitHub Actions chạy audit dependency, check, unit test, PostgreSQL integration, build, kiểm tra image Docker chạy bằng user hạn quyền và HTTP smoke trên container, rồi xuất gói source có manifest/checksum trong artifact `minhlab-source-<commit>`. Kết quả CI cần được xem trên tab Actions của đúng commit.

## Triển khai bằng Docker Compose

Host cần Docker Engine, Compose v2 và reverse proxy HTTPS. Sao chép cấu hình mẫu, điền mật khẩu riêng cho owner và runtime, URL HTTPS và các dịch vụ đã chọn:

```bash
cp deploy/.env.compose.example deploy/.env.compose
cp deploy/.env.runtime.example deploy/.env.runtime
chmod 600 deploy/.env.compose deploy/.env.runtime
docker compose --env-file deploy/.env.compose -f compose.yaml config --quiet
docker compose --env-file deploy/.env.compose -f compose.yaml build web
docker compose --env-file deploy/.env.compose -f compose.yaml up -d db
docker compose --env-file deploy/.env.compose -f compose.yaml -f deploy/compose.migrate.yaml run --rm -T web npm run db:migrate
docker compose --env-file deploy/.env.compose -f compose.yaml -f deploy/compose.migrate.yaml run --rm -T web npm run db:grant-runtime
docker compose --env-file deploy/.env.compose -f compose.yaml up -d web
docker compose --env-file deploy/.env.compose -f compose.yaml exec -T web npm run production:check
curl --fail http://127.0.0.1:3000/api/health
```

Compose chỉ mở web tại `127.0.0.1:3000`; PostgreSQL ở mạng nội bộ và không publish port. Runtime dùng role `minhlab_app`; file override migration chỉ dùng với `run --rm`. Cấu hình Nginx mẫu nằm trong [deploy/nginx.conf.example](deploy/nginx.conf.example).

Trước nâng cấp, sao lưu DB và private volume; giữ project name cùng named volumes. Không chạy `docker compose down -v` trên hệ thống có dữ liệu cần giữ. Kiểm tra restore, HTTPS, health, quyền truy cập và luồng nghiệp vụ trên staging trước khi mở nhận đơn. Worker trong [deploy/worker.sh](deploy/worker.sh) và [deploy/systemd/](deploy/systemd/) cần được cấu hình theo tính năng sử dụng.

Script cập nhật VPS và sao chép dữ liệu yêu cầu `MINHLAB_VPS_REMOTE=user@host`; cổng SSH mặc định là 22, có thể đặt `MINHLAB_VPS_PORT` và `MINHLAB_VPS_SSH_KEY`. Script không có địa chỉ VPS mặc định.

## Phạm vi vận hành

Checkout mới dùng VietQR cá nhân khi đã cấu hình; ADMIN đối chiếu giao dịch ngân hàng rồi xác nhận trên website hoặc Telegram đã liên kết. Lời khai khách và QR không tự xác nhận đã nhận tiền. Catalogue phải được duyệt và xuất bản trước khi bán ở production.

Giá từ STL là ước tính tư vấn dựa trên nhãn slicer. Báo giá chính thức và việc thực hiện sản xuất vẫn cần xưởng xác nhận. File khách được lưu riêng khi đã cấu hình storage, quota và ClamAV; chỉ bật nhận file sau khi nghiệm thu quét, quyền tải và retention. Email, Telegram, Cloudinary và AI chỉ hoạt động khi cấu hình tương ứng đã hoàn tất.

`npm run deploy:package` xuất source tại `.local/releases/` kèm SHA-256. Secret, database, build output và dataset huấn luyện không nằm trong gói. Build và đóng gói thành công chưa xác nhận một môi trường production đã được nghiệm thu.
