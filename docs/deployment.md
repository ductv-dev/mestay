# Triển khai

## Sơ đồ production

| Thành phần | Nơi chạy | Tên miền |
|---|---|---|
| Landing page (HTML tĩnh) | Cloudflare Pages (project riêng) | `mestay.io.vn`, `www` chuyển về đây |
| Web (SPA tĩnh) | Cloudflare Pages | `app.mestay.io.vn` |
| API (Docker) | Railway, region Singapore | `api.mestay.io.vn` |
| PostgreSQL | Railway | nội bộ |
| DNS, SSL | Cloudflare | `mestay.io.vn` |

Chi phí ước tính lúc chỉ có NM Home khoảng $5–10/tháng (Railway Hobby), cộng chi phí nếu vượt hạn mức miễn phí của Cloudflare.

## Biến môi trường API

Kiểm tra lúc khởi động trong [`apps/api/src/config/env.ts`](../apps/api/src/config/env.ts); sai thì API dừng ngay.

| Biến | Bắt buộc | Mặc định | Ghi chú |
|---|---|---|---|
| `DATABASE_URL` | Có | | Railway: `${{Postgres.DATABASE_URL}}` |
| `JWT_SECRET` | Có | | ≥ 32 ký tự, `openssl rand -hex 32` |
| `JWT_EXPIRES_IN_HOURS` | | 168 | |
| `PORT` | | 3000 | Railway tự cấp |
| `WEB_ORIGIN` | | `http://localhost:5173` | CORS, nhiều giá trị cách nhau dấu phẩy |
| `PUBLIC_API_URL` | | `http://localhost:3000` | Dùng tạo link iCal xuất |
| `ICAL_SYNC_ENABLED` | | `false` | Đang nhập tay |
| `ICAL_SYNC_INTERVAL_MINUTES` | | 5 | |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | | | Cảnh báo trùng phòng |
| `LANDING_DEPLOY_HOOK_URL` | | | Deploy hook của project Pages `mestay-landing` (xem mục landing). Có thì sửa gói trên landing sẽ tự build lại trang Báo giá |
| `SEED_*` | Chỉ khi seed | | Không đặt trên production. `SEED_SAMPLE_DATA` (true/false) ép tạo hoặc bỏ tòa mẫu; không đặt thì chỉ tạo khi database ở localhost |

## Kho ảnh riêng tư

1. [Kích hoạt R2](https://developers.cloudflare.com/r2/get-started/) và tạo bucket **Standard** riêng cho MeStay. Giữ [truy cập công khai](https://developers.cloudflare.com/r2/buckets/public-buckets/) ở trạng thái tắt, kể cả `r2.dev`. Dùng bucket riêng cho từng môi trường.
2. Tạo [khóa S3 cho R2](https://developers.cloudflare.com/r2/api/tokens/) với quyền **Object Read and Write**, chỉ áp dụng cho bucket này. Đặt cả bốn biến dưới đây trong service **API** trên Railway. Giữ khóa ở máy chủ, tránh đưa vào Git, biến `VITE_*`, Pages hay Wrangler của web.

   | Biến | Giá trị |
   |---|---|
   | `R2_ACCOUNT_ID` | Account ID của Cloudflare |
   | `R2_BUCKET` | Tên bucket |
   | `R2_ACCESS_KEY_ID` | Access Key ID của khóa S3 |
   | `R2_SECRET_ACCESS_KEY` | Secret Access Key tương ứng |

3. Chạy migration 0012 trước khi khởi động bản API mới. API từ chối cấu hình R2 thiếu biến. Nếu thiếu cả bốn, production trả 503 cho thao tác lưu ảnh, các chức năng khác vẫn hoạt động. Chỉ môi trường phát triển và kiểm thử mới được lưu tại `apps/api/.private-images` hoặc đường dẫn `LOCAL_IMAGE_DIR`. Dùng ảnh giả để thử. Đổi cấu hình không tự chuyển ảnh cũ giữa các kho.
4. Kiểm tra bằng ảnh mẫu. Đăng nhập với chủ, lưu logo và giấy tờ, mở lại sau khi tải trang. Kiểm tra tài khoản chỉ xem bị từ chối khi mở giấy tờ. Gỡ ảnh và lưu, kiểm tra URL API cũ trả 404 và tệp biến mất khỏi R2.

API bắt đầu xóa tệp sau khi giao dịch gỡ ảnh thành công. Khi khởi động và mỗi 5 phút, API dọn bản nháp quá 24 giờ, giấy tờ của booking đã xóa hoặc hết hạn lưu 6 tháng và thử lại các tệp xóa thất bại. Theo dõi cảnh báo `ImageCleanup` nếu R2 gián đoạn hoặc khóa không đủ quyền. Tệp vẫn có thể còn trong kho trong thời gian chờ thử lại. Tránh đặt quy tắc hết hạn chung cho bucket vì có thể xóa ảnh đang sử dụng.

[R2 Standard](https://developers.cloudflare.com/r2/pricing/) có hạn mức miễn phí hằng tháng gồm 10 GB-tháng lưu trữ, 1 triệu thao tác loại A và 10 triệu thao tác loại B. Theo dõi mức dùng để kiểm soát phí vượt hạn mức. Ảnh đi qua API nên cần theo dõi cả lưu lượng Railway.

## Biến môi trường web (lúc build)

| Biến | Production |
|---|---|
| `VITE_API_URL` | `https://api.mestay.io.vn` |
| `VITE_ENABLE_ICAL_SYNC` | `false` |

## Railway (API)

- Cấu hình trong [`railway.json`](../railway.json): build bằng `apps/api/Dockerfile`, **pre-deploy** chạy `node node_modules/@mestay/db/dist/migrate.js`, health check `/api/health`.
- Dockerfile: build cả monorepo, rồi `pnpm deploy --legacy --prod` gom API + package nội bộ (kèm thư mục migration) vào image Node 24 Alpine, khoảng 52MB, chạy bằng user `node`.
- Build thử local: `docker build -f apps/api/Dockerfile -t mestay-api .`

Các bước lần đầu:
1. Tạo project, thêm PostgreSQL, thêm service từ repo GitHub.
2. Đặt biến môi trường (bảng trên).
3. Gắn domain `api.mestay.io.vn`.
4. Tạo tài khoản đầu tiên: chạy `pnpm db:seed` từ máy local với `DATABASE_URL` là `DATABASE_PUBLIC_URL` của Postgres trên Railway và mật khẩu mạnh trong `SEED_*` (đặt trên dòng lệnh, ghi đè `apps/api/.env`). Database không ở localhost nên seed chỉ tạo tài khoản, NM Home và kênh bán, **không tạo tòa mẫu**.

## Cloudflare Pages (web)

- Root directory: `/`
- Build command: `npx pnpm@11 install --frozen-lockfile && npx pnpm@11 turbo run build --filter=@mestay/web`
- Output directory: `apps/web/dist`
- Biến: `VITE_API_URL`, `VITE_ENABLE_ICAL_SYNC`, `NODE_VERSION=24`, `SKIP_DEPENDENCY_INSTALL=true` (lệnh build đã tự cài bằng pnpm 11)
- Khi dùng Wrangler, [wrangler.jsonc](../apps/web/wrangler.jsonc) phục vụ `apps/web/dist` với chế độ `single-page-application`. Giữ `/version.json`, `/sw.js`, `/manifest.webmanifest` và các biểu tượng PNG ở gốc tên miền. Các URL này phải trả về đúng tệp tĩnh.

Triển khai API với migration `0003_booking_request_id` trước khi phát hành web có tính năng tra cứu lần lưu. Bản web dùng cache danh sách phòng cần API có `GET /api/calendar/rooms` trước khi phát hành. Đảm bảo `/version.json` và trang HTML cùng bản build, tránh đặt quy tắc cache dài hạn cho hai tệp này.

Tính năng xóa phòng cần hai migration `0004_room_deletion` và `0005_guard_deleted_rooms`. Chạy migration trước API mới rồi phát hành web để ứng dụng kiểm tra cách xóa trước khi gửi xác nhận.

Quản lý phiên cần migration `0014_user_sessions` trước khi API mới truy vấn `auth_sessions.token_hash` và `login_attempts.user_agent`.

Tất toán có bỏ qua tiền lẻ cần migration `0015_lease_rounding`. Phát hành migration và API trước web để API nhận `acceptShortfall` và cơ sở dữ liệu lưu được `collection.waived`.

Thu tiền phòng trước, tiền cọc, quyết toán trả phòng và sửa ngày hợp đồng cần migration `0011_advance_rent_and_checkout`. Deploy API (pre-deploy chạy migration) trước rồi mới phát hành web: web mới gửi `opening`, `refund`, `checkIn`/`checkOut` trong `PATCH /leases/:id` mà API cũ từ chối.

Mô hình kinh doanh theo tòa, khoản phí khác, nước theo đồng hồ và đơn giá thuê tháng mặc định cần migration `0021_property_business_models` và `0022_lease_fees_water_meter`. Deploy API trước web: API cũ từ chối `waterMetered`, `otherFees`, `initialWater`, `endWater` (400) và bỏ qua `leaseDefaults`, `businessType`, `features` mà không báo lỗi. Đổi ngày trả và đổi ngày kết thúc giữ hóa đơn: web mới chỉ gửi `checkOut` nên API cũ trả 400 thay vì lập lại toàn bộ kỳ. Web cũ gọi API mới vẫn an toàn.

### Cài MeStay trên điện thoại

Mở `https://app.mestay.io.vn` khi có mạng. Nút **Cài MeStay** nằm ở trang đăng nhập và trong menu **Thêm** sau khi đăng nhập.

- **Android** — Trong Chrome, nhấn **Cài MeStay** khi trình duyệt cho phép cài đặt. Cũng có thể chọn cài ứng dụng trong menu Chrome.
- **iPhone và iPad** — Trong Safari, nhấn **Chia sẻ** → **Thêm vào Màn hình chính**, bật **Mở dưới dạng ứng dụng web** nếu có rồi nhấn **Thêm**.

Mở MeStay từ biểu tượng trên màn hình chính. Khi mất mạng, ứng dụng chặn thao tác ghi và tự kết nối lại khi có mạng. Nếu mất kết nối khi tạo hoặc sửa booking, giữ biểu mẫu đang mở để MeStay kiểm tra kết quả khi có mạng. Khi chưa xác minh được, dùng **Kiểm tra lại**. Nếu đã đóng app, kiểm tra lịch trước khi nhập lại. Bản nháp chỉ nằm trong bộ nhớ khi trang vẫn mở. Khi có phiên bản mới, hoàn tất thao tác rồi chọn **Cập nhật**.

## Cloudflare Pages (landing)

Project Pages thứ hai, độc lập với app; deploy được ngay cả khi app chưa có.

- Root directory: `/`
- Project name: `mestay-landing`
- Build command: `npx pnpm@11 install --frozen-lockfile && npx pnpm@11 --filter @mestay/landing build`
- Output directory: `apps/landing/dist`
- Biến: `NODE_VERSION=24`, `SKIP_DEPENDENCY_INSTALL=true`, `PUBLIC_APP_URL` (để trống khi app chưa mở; khi có thì đặt `https://app.mestay.io.vn` để hiện nút "Đăng nhập"), `MESTAY_API_URL` (đặt `https://api.mestay.io.vn/api` để hiện bảng giá; để trống thì trang Báo giá chỉ có phần liên hệ)
- **Bảng giá**: landing gọi `GET /public/plans` lúc build. Đã đặt `MESTAY_API_URL` mà API không trả lời thì build lỗi, Cloudflare giữ bản đang chạy (không lặng lẽ mất bảng giá); chạy lại build khi API đã lên. Để bảng giá tự cập nhật khi Super Admin sửa gói: trong project Pages vào **Settings → Builds → Deploy hooks**, tạo hook cho nhánh `main`, chép URL vào biến `LANDING_DEPLOY_HOOK_URL` của API trên Railway. Giữ URL này bí mật: ai có nó đều kích hoạt build được.
- Tên miền chính là `mestay.io.vn`. Để chuyển `www` về tên miền chính, cấu hình DNS và chuyển hướng 301 trên Cloudflare theo [hướng dẫn cho Pages](https://developers.cloudflare.com/pages/how-to/www-redirect/). Giữ nguyên đường dẫn và tham số truy vấn. Kiểm tra bằng `curl -I 'https://www.mestay.io.vn/blog/?ref=test'`.
- Astro tạo `/sitemap.xml` từ [sitemap.xml.ts](../apps/landing/src/pages/sitemap.xml.ts) và [danh sách trang theo nhu cầu](../apps/landing/src/solutions.ts). Khi thêm trang tĩnh độc lập, thêm đường dẫn vào sitemap. Chỉ liệt kê trang công khai có nội dung, bỏ qua trang 404 và tệp xác minh.
- Giữ tệp Google trong `apps/landing/public/` sau khi xác minh. Sau khi phát hành, kiểm tra `/googlefc4fa1c78de44f8d.html` trả về nguyên văn tệp Google, xác minh quyền sở hữu trong Search Console và gửi `https://mestay.io.vn/sitemap.xml`.
- Thông tin liên hệ (email, số điện thoại, Zalo) sửa trong [`apps/landing/src/config.ts`](../apps/landing/src/config.ts). Số điện thoại và Zalo để trống thì nút tương ứng bị ẩn.

## DNS

Nameserver `mestay.io.vn` trỏ về Cloudflare. Tên miền gốc gắn vào project Pages landing, `www` cần chuyển về tên miền gốc và `app` gắn vào project Pages web. `api` là CNAME tới domain Railway cấp, để **DNS only** (Railway tự cấp SSL).

## Sao lưu

Chưa triển khai sao lưu tự động. Bản `pg_dump` chỉ chứa thông tin liên kết ảnh. Cần sao lưu tệp R2 riêng và kiểm tra việc khôi phục đồng bộ với PostgreSQL.

## Trạng thái kiểm chứng

- Docker image đã build và chạy thử local (migration + health OK).
- Landing page đã deploy lên Cloudflare Pages (project `mestay-landing`, `mestay-landing.pages.dev`), build thành công với cấu hình ở trên.
- **Chưa deploy thật** lên Railway và Cloudflare Pages: cú pháp `railway.json` (đặc biệt `preDeployCommand`) và lệnh build trên Pages cần xác nhận ở lần deploy đầu.
