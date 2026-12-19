# API

- Base URL: dev `http://localhost:3000/api`, production `https://api.mestay.io.vn/api`.
- Xác thực: header `Authorization: Bearer <accessToken>` (lấy từ `POST /auth/login`, hạn `JWT_EXPIRES_IN_HOURS`, mặc định 168 giờ).
- Body và query được validate bằng schema zod trong [`packages/shared/src/schemas.ts`](../packages/shared/src/schemas.ts); kiểu response trong [`types.ts`](../packages/shared/src/types.ts).
- Lỗi: `{ statusCode, message, issues?: [{ path, message }] }`. Thông báo bằng tiếng Việt.
- Cột **Quyền**: `Công khai` = không cần đăng nhập; `Tenant` = mọi vai trò thuộc tenant (owner/manager/staff), dữ liệu lọc theo phạm vi tòa.

| Method | Đường dẫn | Quyền | Schema / ghi chú |
|---|---|---|---|
| GET | `/health` | Công khai | `{ ok: true }`; kiểm tra kết nối DB |
| POST | `/auth/login` | Công khai | `loginSchema` → `LoginResponse`; 401 sai thông tin, 429 khi bị khóa tạm |
| GET | `/auth/me` | Đã đăng nhập | `AuthUser` kèm `propertyAccess` giống lúc đăng nhập. Quản lý và lễ tân nhận ánh xạ ID tòa sang `edit` hoặc `view`. Chủ đầu tư và quản trị hệ thống nhận `null`. |
| GET | `/channels` | Tenant | `TenantChannel[]`: mọi kênh đang hoạt động kèm `enabled` của tenant |
| PUT | `/channels/enabled` | owner | `tenantChannelsInputSchema` (`enabledChannelIds`) |
| GET | `/properties` | Tenant | `PropertySummary[]` (kèm `readOnly`) |
| GET | `/properties/:id` | Tenant | `PropertyDetail` (thông tin tòa, danh sách phòng) |
| POST | `/properties` | owner | `propertyInputSchema` |
| PATCH | `/properties/:id` | owner | `propertyUpdateSchema` |
| GET | `/rooms/:id` | Tenant | `RoomDetail` (thông tin phòng, kênh đang bán, link iCal xuất, feed) |
| POST | `/rooms` | owner, manager | `roomInputSchema` |
| PATCH | `/rooms/:id` | owner, manager | `roomUpdateSchema` (thông tin phòng, ngừng/mở lại). Khi thêm hoặc sửa phòng, `rentalMode` nhận `daily`, `monthly` hoặc `flexible`. |
| GET | `/rooms/:id/deletion` | owner | `RoomDeletionCheck` trả `mode` và `bookings`. Khi `blocked`, danh sách gồm khách đang ở, lịch đặt và lịch khóa chưa kết thúc. |
| DELETE | `/rooms/:id` | owner | Body `roomDeleteSchema` xác nhận `mode` là `permanent` hoặc `archive`. Thành công trả 204. Nếu còn lịch hoặc cách xóa đã thay đổi, trả 409 và cần kiểm tra lại. |
| PUT | `/rooms/:id/listings` | owner, manager | `roomListingsInputSchema`: thay toàn bộ danh sách kênh phòng đang bán |
| POST | `/rooms/:id/ical-feeds` | owner, manager | `icalFeedInputSchema` (`channelId`, `url`) |
| DELETE | `/ical-feeds/:id` | owner, manager | 204; booking đã kéo về vẫn giữ |
| POST | `/rooms/:id/sync` | Tenant (edit) | Đồng bộ iCal phòng này ngay, trả kết quả từng feed |
| GET | `/bookings` | Tenant | Query `bookingListQuerySchema` (`from`, `to`, `propertyId?`, `channelId?`, `q?`); booking chưa xóa giao với `[from, to]`, tối đa 1000 |
| GET | `/bookings/deleted` | owner | Query `limit?` (≤ 200) → `DeletedBooking[]`, mới xóa trước |
| GET | `/bookings/requests/:requestId` | Tenant | Kết quả lần lưu của chính người gửi. Trả `{ bookingId }` hoặc `{ bookingId: null }` nếu chưa ghi nhận hoặc người gửi không còn được xem tòa lúc ghi hay tòa hiện tại. |
| GET | `/bookings/:id` | Tenant | `BookingDetail` (kèm danh sách kênh cần khóa lịch, phòng dùng chung mã). Owner xem được cả booking đã xóa |
| GET | `/bookings/:id/history` | Tenant | `AuditLogEntry[]`, cũ trước |
| POST | `/bookings` | Tenant (edit) | `bookingInputSchema` với `requestId?` (UUID) → `BookingDetail`; 409 nếu trùng lịch hoặc trùng mã đặt phòng |
| PATCH | `/bookings/:id` | Tenant (edit) | `bookingUpdateSchema` với `requestId?` (UUID), bắt buộc `version`; chuỗi rỗng = xóa giá trị, bỏ key = giữ nguyên; 409 nếu người khác vừa sửa |
| DELETE | `/bookings/:id` | Tenant (edit) | Xóa mềm (cũng là hủy booking); body `bookingReasonSchema` (`reason?`) không bắt buộc; 204 |
| POST | `/bookings/:id/restore` | owner | Khôi phục booking đã xóa; 409 nếu phòng đã có booking khác |
| PUT | `/bookings/:id/closures/:channelId` | Tenant (edit) | `bookingClosureSchema` (`closed`): đánh dấu đã khóa lịch trên kênh đó |
| GET | `/leases` | Tenant | `LeaseSummary[]` gồm lịch đến hạn `nextDue`, số kỳ cần chốt `dueCount`, số kỳ và tổng tiền đã chốt chưa thu `unpaidCount`, `unpaidAmount`. |
| GET | `/leases/:id` | Tenant | `LeaseDetail` kèm `readOnly`, hồ sơ, đơn giá và các kỳ. `id` là UUID booking. |
| POST | `/leases` | Tenant (edit) | `leaseInputSchema` gồm `roomId`, `checkIn`, `checkOut`, `initialMeter`, `contact`, `prices`. Trả `{ id }`. |
| PATCH | `/leases/:id` | Tenant (edit) | `leaseChangeSchema` bắt buộc `version` và `action` thuộc `edit`, `extend`, `shorten`, `prices`, `bill`, `payment`, `cancel`. Trả `{ id }` hoặc 409 nếu trùng lịch hay phiên bản đã đổi. |
| GET | `/calendar/rooms` | Tenant | `CalendarProperty[]` gồm các tòa và phòng đang hoạt động trong phạm vi được phân, kèm `readOnly` trên từng tòa, `rentalMode` trên từng phòng. Không tải booking. |
| GET | `/calendar` | Tenant | Query `dateRangeQuerySchema` → `CalendarResponse` (tòa → phòng đang hoạt động, booking còn chiếm phòng, số kênh chưa khóa) |
| GET | `/reports/revenue` | Tenant | Query `dateRangeQuerySchema` → `RevenueReport` (`byChannel`, `byProperty`) |
| GET | `/reports/today` | Tenant | Query `propertyId?` → `TodaySummary`, gồm `leasesDue` là số hợp đồng cần chốt hoặc thu tiền. |
| GET | `/sync-conflicts` | Tenant | Cảnh báo trùng chưa xử lý → `SyncConflict[]` |
| POST | `/sync-conflicts/:id/resolve` | Tenant (edit) | 204 |
| GET | `/users` | owner | `UserSummary[]` (`propertyIds` vận hành, `viewPropertyIds` chỉ xem) |
| POST | `/users` | owner | `userInputSchema` |
| PATCH | `/users/:id` | owner | `userUpdateSchema` yêu cầu `fullName`, `email`, `role` (`manager` hoặc `staff`), `propertyIds` và `viewPropertyIds`. Thay toàn bộ phân công tòa. Thành công trả 204, trùng email trả 409. |
| PATCH | `/users/:id/active` | owner | `{ isActive: boolean }` |
| GET | `/admin/tenants` | super_admin | `TenantSummary[]` |
| POST | `/admin/tenants` | super_admin | `tenantInputSchema` (tạo tenant kèm owner, bật sẵn kênh mặc định) |
| GET | `/admin/channels` | super_admin | `SalesChannel[]` (cả kênh đã ẩn) |
| POST | `/admin/channels` | super_admin | `salesChannelInputSchema` |
| PATCH | `/admin/channels/:id` | super_admin | `salesChannelUpdateSchema` (không đổi được `code`) |
| GET | `/ical/rooms/:token.ics` | Công khai | Lịch iCal của phòng; `?channel=<mã kênh>` để bỏ booking kéo về từ kênh đó |

`Tenant (edit)`: cần quyền vận hành trên tòa; người chỉ được xem tòa nhận 403.

Khoảng ngày trong query tối đa 400 ngày.
