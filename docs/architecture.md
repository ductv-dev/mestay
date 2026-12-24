# Kiến trúc

## Tổng quan

```
Khách tiềm năng ──► apps/landing  ── Astro, HTML tĩnh (bảng giá là đảo React), Cloudflare Pages (mestay.io.vn)
                        │  lúc build lấy bảng giá từ GET /public/plans (khi đặt MESTAY_API_URL);
                        │  API gọi deploy hook để build lại khi gói trên landing đổi
                        │  nút "Đăng nhập" (khi đặt PUBLIC_APP_URL)
                        ▼
Trình duyệt (lễ tân, chủ đầu tư)
   │  HTTPS
   ▼
apps/web  ── React SPA, build tĩnh, host trên Cloudflare Pages (app.mestay.io.vn)
   │  fetch JSON, multipart, WebP, header Authorization: Bearer <JWT>
   ▼
apps/api  ── NestJS, host trên Railway (api.mestay.io.vn), tiền tố /api
   ├── sharp xử lý ảnh ── aws4fetch ký yêu cầu S3 ── Cloudflare R2 riêng tư
   │  postgres.js (pool 10 kết nối)
   ▼
PostgreSQL 17 (Railway)

OTA (Airbnb, Booking, Agoda) ◄──► apps/api/src/ical   (đang tắt, xem decisions.md)
Telegram Bot API ◄── NotificationService (cảnh báo trùng phòng, tùy chọn)
```

Chỉ có **một service API** (không tách worker). Job đồng bộ iCal chạy bằng `setInterval` trong chính API, có khóa advisory của Postgres để nhiều instance không chạy chồng.

## Các package và phụ thuộc

```
@mestay/shared   (không phụ thuộc package nội bộ nào)
     ▲
@mestay/db       (dùng enum/hằng số của shared để khai báo pgEnum)
     ▲
@mestay/api      (dùng db + shared)

@mestay/web      (chỉ dùng shared: schema zod, kiểu dữ liệu, hàm ngày)
```

- `shared` và `db` được build bằng **tsup** ra `dist/` dạng CJS + ESM. API (CommonJS) và web (ESM qua Vite) đều đọc từ `dist/`.
- Turborepo đảm bảo thứ tự build (`dependsOn: ["^build"]`). `pnpm dev` chạy `tsup --watch` cho package và watch cho app.
- Web **không** phụ thuộc `db`: web không bao giờ biết cấu trúc bảng, chỉ biết kiểu response trong `shared/src/types.ts`.

## Luồng một request API

1. `main.ts`: nạp `.env` (nếu có), tiền tố `/api`, CORS theo `WEB_ORIGIN`, `trust proxy`.
2. **`JwtAuthGuard`** (toàn cục): bỏ qua nếu route có `@Public()`; ngược lại kiểm tra JWT, **tải lại tài khoản và phiên từ DB**, chặn nếu tài khoản hoặc tenant bị khóa hay phiên đã hết hiệu lực, rồi gắn thông tin người dùng và `sessionId` vào `req.user`. Gói đã hết hạn quá 7 ngày thì `req.user.readOnly` và guard chặn request ghi, trừ route có `@AllowWhenReadOnly()`. Phiên hỗ trợ gắn `req.user.impersonator` để nhật ký ghi tên quản trị viên.
3. **`RolesGuard`** (toàn cục): kiểm tra `@Roles(...)` nếu có.
4. Controller nhận tham số qua decorator:
   - `@TenantUserParam()`: user bắt buộc thuộc một tenant (super_admin bị từ chối 403).
   - `@Body(new ZodPipe(schema))` / `@Query(new ZodPipe(schema))`: validate bằng schema dùng chung.
5. Service truy vấn qua Drizzle (`@Inject(DB)`), lọc theo `tenantId` và phạm vi tòa từ `AccessService`.
6. Lỗi ràng buộc Postgres được đổi thành HTTP 409 bằng `rethrowPgError`.

Định dạng lỗi trả về: `{ statusCode, message, issues?: [{ path, message }] }` (kiểu `ApiErrorBody` trong shared).

## Module API

| Module | Thư mục | Việc |
|---|---|---|
| Config | `config/` | Đọc và kiểm tra biến môi trường bằng zod (`loadEnv`), inject qua token `ENV` |
| Db | `db/` | Tạo kết nối, inject `DB` (Drizzle) và `SQL_CLIENT` (postgres.js gốc) |
| Common | `common/` | `AccessService` (phạm vi dữ liệu, quyền sửa/xem), `AuditService` (nhật ký), `PlanLimits` (giới hạn gói), decorator, `ZodPipe`, xử lý lỗi Postgres |
| Auth | `auth/` | Đăng nhập (khóa khi sai nhiều lần), phiên hỗ trợ (đăng nhập thay), `/auth/me`, 2 guard toàn cục |
| Channels | `channels/` | Kênh bán: danh mục (super_admin), bật/tắt theo tenant, kiểm tra kênh khi tạo booking |
| Properties | `properties/` | Tòa |
| Rooms | `rooms/` | Phòng, link iCal của phòng |
| Leases | `leases/` | Hợp đồng tháng, gia hạn, chốt và thu tiền. Tạo sẵn kỳ, xét đến hạn khi truy vấn theo giờ Việt Nam. Dùng chung khóa lịch, phiên bản và nhật ký với booking. |
| Bookings | `bookings/` | Booking: tạo/sửa (kiểm tra `version`), xóa mềm (hủy), khôi phục, lịch sử, nhắc khóa kênh; `BookingsService.query` và `occupying()` được module khác dùng lại |
| Calendar | `calendar/` | Dữ liệu cho lịch timeline (phòng × ngày) |
| Reports | `reports/` | Doanh thu theo đêm, tổng quan hôm nay |
| Users | `users/` | Chủ đầu tư quản lý nhân viên. Super Admin dùng controller riêng để quản lý tài khoản theo tenant, phân quyền, đặt lại mật khẩu và xóa mềm |
| Admin | `admin/` | Chỉ super_admin: khách hàng (`TenantsService`: tạo, chi tiết, tạm ngưng, gia hạn, điều chỉnh, hủy gia hạn), gói dịch vụ (`PlansService`) và tổng quan (`OverviewService`); đăng nhập thay để hỗ trợ gọi `AuthService.startSupport` |
| Ical | `ical/` | Parser/generator iCal, đồng bộ định kỳ, xuất lịch, cảnh báo trùng |
| Notifications | `notifications/` | Gửi Telegram |

## Web

- **PWA** dùng `public/manifest.webmanifest` và `public/sw.js`. Service worker chỉ xử lý điều hướng trong app, bỏ qua API và trả trang báo mất mạng khi không tải được trang. Ứng dụng dùng `cache: 'no-store'` cho API. TanStack Query chỉ giữ dữ liệu trong bộ nhớ. Ứng dụng không xếp hàng thao tác ghi khi mất mạng.
- **Đồng bộ** khi app ở tiền cảnh. Kiểm tra `/auth/me` mỗi 20 giây, lịch, danh sách và chi tiết booking, tổng quan hôm nay mỗi 30 giây nếu đang mở. Khi quay lại app hoặc có mạng, kiểm tra ngay các dữ liệu này và lần lưu đang chờ xác minh. Các truy vấn danh mục chỉ tự tải lại khi dữ liệu đã cũ. Khi vai trò hoặc quyền tòa thay đổi, xóa dữ liệu cũ trong bộ nhớ và khởi tạo lại màn hình được bảo vệ.
- **Lưu booking** có giới hạn chờ 15 giây như các yêu cầu API khác. Mỗi lần lưu dùng một UUID. Nếu mất phản hồi, chỉ gửi yêu cầu đọc để đối chiếu nhật ký. Khi người dùng thử lưu lại cùng dữ liệu, dùng lại mã lần lưu để tránh ghi hai lần. Khi phiên bản trên máy chủ thay đổi, giữ bản nháp và chờ người dùng xác nhận trước khi nạp bản mới.
- **Cập nhật ứng dụng** so sánh tên tệp JavaScript đang chạy với `/version.json` do Vite tạo mỗi lần build. Kiểm tra khi mở app, khi quay lại và mỗi 5 phút ở tiền cảnh. Người dùng chọn thời điểm tải lại. Nếu JavaScript không tải được, HTML vẫn có nút thử lại.
- **Định tuyến** (`main.tsx`) gồm `/login`, nhóm route tenant (`/`, `/calendar`, `/availability`, `/bookings`, `/bookings/deleted`, `/leases`, `/properties`, `/properties/:id`, `/rooms/:id`, `/reports`, `/users`, `/channels`) và nhóm `/admin` (tổng quan), `/admin/tenants`, `/admin/tenants/:id`, `/admin/plans`, `/admin/users`, `/admin/channels` cho super_admin. `RequireAuth` chuyển hướng theo vai trò.
- **Gọi API**: `lib/api.ts`. Token lưu `localStorage` (`mestay.token`); gặp 401 của phiên hiện tại thì xóa token và phát sự kiện `mestay:unauthorized` để `AuthProvider` đăng xuất.
- **Cache trong bộ nhớ** được quản lý ở `lib/queries.ts` và `lib/query-client.ts`. Thời gian dữ liệu còn mới là 15 giây cho chi tiết booking, 20 giây cho lịch, 30 giây cho danh sách booking và tổng quan hôm nay, 2 phút cho doanh thu, 5 phút cho tòa, phòng và nhân viên, 30 phút cho kênh bán. Hết khoảng này không tự phát sinh yêu cầu nếu chưa có sự kiện tải lại. Chi tiết booking được dọn sau 15 giây không sử dụng.
- **Tòa đang chọn** dùng chung cho Tổng quan, Lịch phòng, Booking, Khách lưu trú, Thuê tháng và Báo cáo (`usePropertyFilter` trong `lib/property-filter.ts`, ô chọn `PropertySelect`). Lưu ở `localStorage` theo người dùng (`mestay.property.<userId>`), đổi ở tab khác cũng cập nhật. Tòa đã xóa hoặc mất quyền coi như "Tất cả tòa"; Lịch phòng bỏ qua cả tòa tạm dừng. Ô chọn đổi màu khi đang lọc một tòa.
- **Chọn phòng** dùng lại danh sách từ lịch tất cả tòa. Khi cần tải riêng, biểu mẫu gọi `GET /calendar/rooms`. Tìm kiếm booking chờ 400 ms sau lần nhập cuối. Khi đổi bộ lọc, hủy yêu cầu đọc cũ không còn ai sử dụng.
- **Sau khi lưu** dùng kết quả API để cập nhật chi tiết booking đang có và đánh dấu danh sách, lịch, báo cáo và lịch sử liên quan cần tải lại. Khi chỉ đánh dấu khóa kênh, giữ nguyên danh sách và báo cáo doanh thu. Khi xóa hoặc chỉ có biên nhận, bỏ chi tiết cũ. Tổng quan chỉ tải danh sách xung đột khi có cảnh báo.
- **Dev**: Vite proxy `/api` sang `http://localhost:3000`, nên `VITE_API_URL` để trống. Production đặt `VITE_API_URL=https://api.mestay.io.vn`.
- **Chỉnh ảnh** dùng chung `ImageField` và `ImageEditor` cho logo và giấy tờ. Trình duyệt hiển thị ảnh cục bộ qua URL tạm, thu hồi URL khi đóng. Vùng cắt và mức phóng lưu theo tỉ lệ ảnh đã xoay. Khi xác nhận, Canvas lấy trực tiếp vùng đã chọn từ ảnh nguồn, giới hạn cạnh dài 512 px cho logo và 2048 px cho giấy tờ, không phóng lớn ảnh nhỏ. Chỉ bản kết quả được gửi tới `POST /images`. API vẫn kiểm tra, chuẩn hóa WebP và áp dụng phân quyền như trước.
- **Feature flag**: `lib/features.ts` (`VITE_ENABLE_ICAL_SYNC`).
- **Giao diện** dùng [shadcn/ui](https://ui.shadcn.com) (Radix, preset Nova, cấu hình `apps/web/components.json`): component gốc trong `components/ui/` do CLI sinh ra, không sửa tay trừ khi cần. Component dùng chung của MeStay nằm trong `components/common/`: `AppDialog` (bottom sheet trên điện thoại), `AppSelect` (ô chọn, có ô tìm kiếm khi danh sách dài), `PropertySelect`, `FormField`, `MoneyInput`, `useConfirm` (thay `window.confirm/prompt`), `PageHeader`, `Panel`, `DataTable`, `useTableSort`, `Pill`, `ChannelBadge`. Thông báo nhanh bằng `toast` của sonner. Màu chủ đạo (xanh navy) là biến `--primary` trong `index.css`.
- Trên điện thoại, `AppDialog` tự co theo nội dung. Kéo ở tiêu đề hoặc từ đầu nội dung thì mép trên bám theo ngón tay: với biểu mẫu dài, kéo lên để mở rộng, chạm thanh kéo để chuyển giữa hai mức chiều cao. Đang mở rộng mà kéo xuống thì bảng thu gọn trước, kéo tiếp hoặc vuốt nhanh mới đóng. Khi thả tay, `settleSheet` (trong `use-bottom-sheet.ts`) chọn mức dừng gần nhất theo vị trí và tốc độ vuốt, rồi bảng trượt tiếp với đúng tốc độ đó. Vuốt ngắn hơn 40px không đóng bảng, để lướt nhầm không mất dữ liệu đang nhập. Vuốt đóng thì bảng trượt tiếp từ chỗ ngón tay xuống hết mép màn hình trong 300–480ms (`exitDuration`, `exitEase`): bắt đầu đúng tốc độ lúc thả rồi chậm dần, không tăng tốc giữa chừng. Dialog bị gỡ khỏi DOM ngay khi đóng (render có điều kiện `{open && …}` hoặc đổi `key`) vẫn có hiệu ứng đóng: `useBottomSheet` để lại một bản sao không bấm được của bảng và lớp mờ, chạy xong hiệu ứng thì tự xóa (`slideOutAfterUnmount`). Kéo quá mức cao nhất thì có lực cản, kéo xuống thì lớp mờ nhạt dần. Khi đã cuộn xuống, vuốt trong nội dung chỉ cuộn. Trong lúc lưu hoặc tải ảnh, `busy` chặn thao tác đóng.
- **Lịch phòng** bắt đầu từ ngày đã chọn, mặc định là hôm nay theo giờ Việt Nam. Khi tải dữ liệu, ứng dụng lấy thêm ngày liền trước để hiện phần trả phòng ở nửa đầu cột đầu tiên. Khung lịch cuộn ngang và dọc trong phần màn hình còn lại, giữ hàng ngày và cột phòng cố định.
- **Nguồn đặt phòng** dùng `ChannelIcon` theo `iconKey`. Logo từ Simple Icons, SVG riêng cho Agoda và Traveloka, Lucide cho các nguồn phổ thông. Trên lịch, logo màu nằm trên ô trắng và bám theo tên khách khi cuộn ngang. Thanh booking dùng màu chủ đạo của ứng dụng. Khách sắp đến có nền xanh nhạt. Khách đang lưu trú hoặc trả phòng hôm nay có nền navy và chữ trắng. Viền đỏ cảnh báo trùng lịch. Thanh chuyển sang xám khi đã qua ngày trả phòng theo giờ Việt Nam. Lịch khóa phòng có sọc chéo.
- **Điện thoại**: dưới 1024px menu trái thành thanh điều hướng dưới đáy + menu trượt; dưới 768px (`useIsMobile`) lịch dùng ô nhỏ hơn, danh sách booking hiện dạng thẻ, biểu mẫu trong `AppDialog` trượt lên từ đáy và giữ nút lưu bên dưới vùng cuộn. Ô nhập và ô chọn cao tối thiểu 46px, chữ 16px để iOS không tự phóng to.
