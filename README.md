# MeStay

> Tài liệu cho lập trình viên và trợ lý AI: [AGENTS.md](AGENTS.md) và thư mục [docs/](docs/README.md).

Phần mềm quản lý lịch phòng tập trung cho chủ đầu tư nhiều tòa/homestay: gom booking từ Airbnb, Booking.com, Agoda và booking trực tiếp về một chỗ, chống overbooking, thống kê doanh thu.

Khách hàng đầu tiên: **NM Home** (Đà Nẵng). Kiến trúc multi-tenant để sau này bán cho chủ đầu tư khác.

## Cấu trúc

```
apps/
  api/        NestJS: REST API, đồng bộ iCal định kỳ, xuất iCal cho OTA
  web/        React + Vite + Tailwind: trang quản trị
  landing/    Astro + Tailwind: trang giới thiệu mestay.io.vn
packages/
  shared/     Hằng số, zod schema, kiểu dữ liệu, hàm xử lý ngày (dùng chung FE/BE)
  db/         Drizzle ORM: schema, migration, seed
```

Mỗi `tenant` (Home) có nhiều `property` (tòa), mỗi tòa có nhiều `room` (phòng) và mỗi phòng có nhiều `booking`. Mọi bảng nghiệp vụ có `tenant_id`.

## Chạy local

Yêu cầu: Node 24, pnpm 11, Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm db:up        # Postgres 17 tại localhost:5433
pnpm db:migrate
pnpm db:seed      # tài khoản + NM Home + 2 tòa mẫu (tòa mẫu chỉ tạo khi DB ở localhost; xem SEED_* trong apps/api/.env)
pnpm dev          # API http://localhost:3000/api · Web http://localhost:5173
```

Lệnh khác:

| Lệnh | Việc |
|---|---|
| `pnpm typecheck` / `pnpm test` / `pnpm build` | Kiểm tra kiểu, chạy test, build toàn bộ |
| `pnpm db:generate` | Sinh migration sau khi sửa `packages/db/src/schema.ts` |
| `pnpm --filter @mestay/db studio` | Mở Drizzle Studio xem dữ liệu |

## Vai trò

| Vai trò | Quyền |
|---|---|
| `super_admin` | Quản trị hệ thống, quản lý khách hàng (`/admin/tenants`), người dùng theo khách hàng (`/admin/users`) và danh mục kênh |
| `owner` | Chủ đầu tư: toàn quyền mọi tòa của mình, quản lý nhân viên |
| `manager` | Quản lý tòa: chỉ các tòa được gán; thêm phòng, kết nối kênh, booking |
| `staff` | Lễ tân: chỉ các tòa được gán; xem lịch, tạo/sửa booking |

## Thuê tháng

Super Admin chọn **Người dùng → Tạo Home và tài khoản chủ** để tạo khách hàng mới. Lần đầu đăng nhập, chủ nhập tên Home và số điện thoại, rồi tạo từng tòa với tên và mô tả riêng. Chủ có thể đổi thông tin và logo ở **Hồ sơ Home**.

Trong booking ngày hoặc hợp đồng tháng, chọn **Thêm hồ sơ lưu trú** để lưu giấy tờ riêng cho từng khách. Ảnh giấy tờ sẽ bị xóa vĩnh viễn khi xóa booking, hủy hợp đồng hoặc sau 6 tháng kể từ ngày trả phòng. Cần [cấu hình R2 riêng tư](docs/deployment.md#kho-ảnh-riêng-tư) để dùng ảnh trên production.

Chủ chọn **Thuê tháng → Phương thức thu** để thêm tài khoản nhận chuyển khoản và phương thức riêng cho từng tòa. Khi thu, có thể chia một hóa đơn thành nhiều khoản và [xử lý tiền dư](docs/business-rules.md#tiền-dư).

**Khách lưu trú** tổng hợp từng lượt ở, ngày nhận và trả phòng, hạn visa và đăng ký. Lọc và sắp xếp theo tòa, phòng, khách hoặc mốc thời gian.

Mỗi phòng đều nhận khách ngày hoặc tháng. Có thể thu trước tiền phòng của kỳ tới, thu một hóa đơn nhiều lần và xem thời điểm từng khoản. Phần còn thiếu hiện vàng từ hạn thanh toán và đỏ sau 7 ngày. Vào **Thuê tháng** để tạo hợp đồng, nhập người ở, đơn giá, chỉ số điện và gia hạn. Chọn **Cần thu** để lập hóa đơn bằng một trong năm ngôn ngữ, ghi nhận phản hồi của khách và thu tiền. Chủ đầu tư có thể **Đối soát thu tiền** theo tháng và phương thức. Xem [quy tắc tính tiền và gia hạn](docs/business-rules.md#thuê-tháng).

## Nhập booking từ OTA (hiện tại)

Giai đoạn đầu, lễ tân **nhập tay** booking từ Airbnb, Booking.com, Agoda vào MeStay (Lịch phòng → bấm ô trống, hoặc Booking → Tạo booking):

- Chọn **Nguồn** là kênh bán và nhập **Mã đặt phòng trên kênh** (vd: HMABC12345). Cùng một mã của cùng một kênh không nhập được hai lần, nên không bị trùng khi nhiều người cùng nhập.
- Nếu phòng đã có booking trùng ngày, hệ thống từ chối ngay. Lúc đó cần đóng ngày / đổi phòng trên kênh bán.
- Sau khi nhận booking ở một kênh, nhớ **đóng ngày đó trên các kênh còn lại**: phần này vẫn làm tay cho tới khi bật đồng bộ iCal.

Đồng bộ iCal đã viết sẵn nhưng đang **tắt**. Muốn bật: `ICAL_SYNC_ENABLED=true` cho API và `VITE_ENABLE_ICAL_SYNC=true` cho web.

## Chống overbooking

1. **Ràng buộc ở database** (`packages/db/drizzle/0001_booking_no_overlap.sql`): hai booking chưa hủy của cùng một phòng không thể giao nhau về ngày, kể cả khi hai request đến cùng lúc. Khoảng lưu trú là `[check_in, check_out)`.
2. **Đồng bộ iCal 2 chiều** cho từng phòng (đang tắt, xem trên):
   - *Xuất*: `GET /api/ical/rooms/<token>.ics?channel=airbnb`, dán vào mục Nhập lịch của OTA. Không chứa thông tin khách.
   - *Nhập*: link Xuất lịch của OTA, hệ thống kéo về mỗi `ICAL_SYNC_INTERVAL_MINUTES` phút (mặc định 5). Có khóa advisory nên chạy nhiều instance vẫn an toàn.
3. **Cảnh báo trùng**: booking OTA rơi vào phòng đã có khách → ghi vào `sync_conflicts`, gửi Telegram (nếu cấu hình), hiện trên trang Tổng quan và tô đỏ trên lịch. Khách hủy trên OTA → booking tự hủy, cảnh báo tự đóng.

Giới hạn của iCal (cần nói rõ với khách hàng):
- OTA tự kéo lịch theo chu kỳ của họ (khoảng 30 phút đến vài giờ), nên vẫn có khoảng hở nhỏ. Hệ thống phát hiện và báo động ngay khi kéo về.
- iCal không có giá và tên khách: lễ tân bổ sung để thống kê doanh thu.
- Booking.com chỉ có iCal cho chỗ nghỉ dạng căn hộ/homestay (mỗi phòng một listing).
- Cách phân biệt "khách đặt" và "ngày chặn" nằm trong `apps/api/src/ical/classify.ts`. **Cần kiểm tra với lịch thật** của NM Home trên từng kênh rồi tinh chỉnh.

## Deploy

### API + Postgres: Railway (region Singapore)

1. Tạo project trên Railway, thêm **PostgreSQL**.
2. Thêm service từ repo GitHub. `railway.json` đã cấu hình build bằng `apps/api/Dockerfile`, chạy migration trước mỗi lần deploy và kiểm tra `/api/health`.
3. Biến môi trường của service API:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `JWT_SECRET` (tạo bằng `openssl rand -hex 32`)
   - `WEB_ORIGIN=https://app.mestay.io.vn`
   - `PUBLIC_API_URL=https://api.mestay.io.vn`
   - `ICAL_SYNC_ENABLED=false` (đang nhập tay)
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (tùy chọn)
4. Gắn custom domain `api.mestay.io.vn`.
5. Tạo tài khoản đầu tiên: chạy `pnpm db:seed` từ máy local với `DATABASE_URL` trỏ vào Railway (đặt mật khẩu mạnh trong `SEED_*`). Seed không tạo tòa mẫu khi database không ở localhost.

### Web: Cloudflare Pages

- Root directory: `/` (gốc repo)
- Build command: `npx pnpm@11 install --frozen-lockfile && npx pnpm@11 turbo run build --filter=@mestay/web`
- Output directory: `apps/web/dist`
- Biến môi trường: `VITE_API_URL=https://api.mestay.io.vn`, `VITE_ENABLE_ICAL_SYNC=false`, `NODE_VERSION=24`
- Custom domain: `app.mestay.io.vn`. Xem [cấu hình SPA và cách cài MeStay trên điện thoại](docs/deployment.md#cài-mestay-trên-điện-thoại).

### DNS (Cloudflare)

Chuyển nameserver của `mestay.io.vn` sang Cloudflare, rồi:
- `app` → Cloudflare Pages (tự tạo khi gắn domain)
- `api` → CNAME tới domain Railway cấp (để **DNS only**, Railway tự cấp SSL)

### Sao lưu

Railway có snapshot volume nhưng vẫn nên tự `pg_dump` hằng ngày ra Cloudflare R2 (chưa làm, xem Việc tiếp theo).

## Việc tiếp theo

- [ ] Khi bật đồng bộ iCal: kiểm tra với link iCal thật của NM Home, tinh chỉnh `classify.ts`
- [ ] Job `pg_dump` hằng ngày lên R2
- [ ] Đổi mật khẩu, quên mật khẩu
- [ ] Sửa/xóa loại phòng, đổi token iCal xuất (khi lộ link)
- [ ] Nhật ký thao tác (ai sửa booking nào)
- [ ] Postgres Row Level Security làm lớp bảo vệ thứ hai cho tách dữ liệu tenant
- [ ] Khi bán cho nhiều khách: thu phí, giới hạn số phòng theo gói
