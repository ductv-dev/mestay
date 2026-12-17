# API

- Base URL: dev `http://localhost:3000/api`, production `https://api.mestay.io.vn/api`.
- Xác thực: header `Authorization: Bearer <accessToken>` (lấy từ `POST /auth/login`, hạn `JWT_EXPIRES_IN_HOURS`, mặc định 168 giờ).
- Body và query được validate bằng schema zod trong [`packages/shared/src/schemas.ts`](../packages/shared/src/schemas.ts); kiểu response trong [`types.ts`](../packages/shared/src/types.ts).
- Lỗi: `{ statusCode, message, issues?: [{ path, message }] }`. Thông báo bằng tiếng Việt.
- Cột **Quyền**: `Công khai` = không cần đăng nhập; `Tenant` = mọi vai trò thuộc tenant (owner/manager/staff), dữ liệu lọc theo phạm vi tòa.

| Method | Đường dẫn | Quyền | Schema / ghi chú |
|---|---|---|---|
| GET | `/health` | Công khai | `{ ok: true }`; kiểm tra kết nối DB |
| POST | `/auth/login` | Công khai | `loginSchema` → `LoginResponse` |
| GET | `/auth/me` | Đã đăng nhập | `AuthUser` |
| GET | `/properties` | Tenant | `PropertySummary[]` |
| GET | `/properties/:id` | Tenant | `PropertyDetail` (kèm loại phòng, phòng) |
| POST | `/properties` | owner | `propertyInputSchema` |
| PATCH | `/properties/:id` | owner | `propertyUpdateSchema` |
| POST | `/properties/:id/room-types` | owner, manager | `roomTypeInputSchema` |
| GET | `/rooms/:id` | Tenant | `RoomDetail` (kèm link iCal xuất, danh sách feed) |
| POST | `/rooms` | owner, manager | `roomInputSchema` |
| PATCH | `/rooms/:id` | owner, manager | `roomUpdateSchema` (đổi tên, loại, ngừng/mở lại) |
| POST | `/rooms/:id/ical-feeds` | owner, manager | `icalFeedInputSchema` |
| DELETE | `/ical-feeds/:id` | owner, manager | 204; booking đã kéo về vẫn giữ |
| POST | `/rooms/:id/sync` | Tenant | Đồng bộ iCal phòng này ngay, trả kết quả từng feed |
| GET | `/bookings` | Tenant | Query `bookingListQuerySchema` (`from`, `to`, `propertyId?`, `status?`, `source?`, `q?`); lấy booking giao với `[from, to]`, tối đa 1000 |
| GET | `/bookings/:id` | Tenant | `Booking` |
| POST | `/bookings` | Tenant | `bookingInputSchema`; 409 nếu trùng lịch hoặc trùng mã OTA |
| PATCH | `/bookings/:id` | Tenant | `bookingUpdateSchema`; chuỗi rỗng = xóa giá trị, bỏ key = giữ nguyên |
| POST | `/bookings/:id/cancel` | Tenant | Hủy booking |
| GET | `/calendar` | Tenant | Query `dateRangeQuerySchema` → `CalendarResponse` (tòa → phòng đang hoạt động, booking chưa hủy) |
| GET | `/reports/revenue` | Tenant | Query `dateRangeQuerySchema` → `RevenueReport` |
| GET | `/reports/today` | Tenant | Query `propertyId?` → `TodaySummary` |
| GET | `/sync-conflicts` | Tenant | Cảnh báo trùng chưa xử lý → `SyncConflict[]` |
| POST | `/sync-conflicts/:id/resolve` | Tenant | 204 |
| GET | `/users` | owner | `UserSummary[]` |
| POST | `/users` | owner | `userInputSchema` |
| PATCH | `/users/:id/active` | owner | `{ isActive: boolean }` |
| GET | `/admin/tenants` | super_admin | `TenantSummary[]` |
| POST | `/admin/tenants` | super_admin | `tenantInputSchema` (tạo tenant kèm owner) |
| GET | `/ical/rooms/:token.ics` | Công khai | Lịch iCal của phòng; `?channel=` để bỏ booking kéo về từ kênh đó |

Khoảng ngày trong query tối đa 400 ngày.
