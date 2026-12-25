# API

- Base URL: dev `http://localhost:3000/api`, production `https://api.mestay.io.vn/api`.
- Xác thực: header `Authorization: Bearer <accessToken>` (lấy từ `POST /auth/login`, hạn `JWT_EXPIRES_IN_HOURS`, mặc định 168 giờ).
- Body và query được validate bằng schema zod trong [`packages/shared/src/schemas.ts`](../packages/shared/src/schemas.ts); kiểu response trong [`types.ts`](../packages/shared/src/types.ts).
- Lỗi: `{ statusCode, message, issues?: [{ path, message }] }`. Thông báo bằng tiếng Việt.
- Cột **Quyền**: `Công khai` = không cần đăng nhập; `Tenant` = mọi vai trò thuộc tenant (owner/manager/staff), dữ liệu lọc theo phạm vi tòa.

| Method | Đường dẫn | Quyền | Schema / ghi chú |
|---|---|---|---|
| GET | `/health` | Công khai | `{ ok: true }`; kiểm tra kết nối DB |
| GET | `/public/plans` | Công khai | `PublicPlan[]`: gói đang bán và bật hiện trên landing, sắp theo giá; gồm `id`, tên, mô tả, `priceMonthly`, `priceYearlyMonthly`, `isFeatured` và giới hạn, không kèm số khách hàng. `Cache-Control: public, max-age=300`. Landing gọi lúc build. |
| POST | `/auth/login` | Công khai | `loginSchema` → `LoginResponse`; 401 sai thông tin, 429 khi bị khóa tạm |
| POST | `/auth/logout` | Đã đăng nhập | Thu hồi phiên hiện tại, trả 204. |
| GET | `/auth/me` | Đã đăng nhập | `AuthUser` kèm `propertyAccess` giống lúc đăng nhập. Quản lý và lễ tân nhận ánh xạ ID tòa sang `edit` hoặc `view`. Chủ đầu tư và quản trị hệ thống nhận `null`. |
| GET | `/channels` | Tenant | `TenantChannel[]`: mọi kênh đang hoạt động kèm `enabled` của tenant |
| PUT | `/channels/enabled` | owner | `tenantChannelsInputSchema` (`enabledChannelIds`) |
| GET | `/home` | owner | Hồ sơ Home đang đăng nhập gồm `name`, `phone`, `email`, `address`, `logoId`. |
| PUT | `/home` | owner | Thay hồ sơ theo `homeInputSchema`, bắt buộc tên và điện thoại. Hoàn tất thiết lập Home. |
| GET | `/home/subscription` | owner | `HomeSubscription`: gói, giá, giới hạn, ngày hết hạn và mức đang dùng. |
| POST | `/images` | owner hoặc Tenant (edit) | Multipart một trường `file`, query `kind=logo` (owner) hoặc `kind=idFront\|idBack\|visa\|passport` kèm `propertyId`. Trả `{ id }` của bản nháp. |
| GET | `/images/:id` | Tenant | Ảnh WebP, `Cache-Control: private, no-store`. Logo đã lưu dành cho cùng Home. Giấy tờ cần quyền vận hành tòa, bản nháp còn yêu cầu đúng người tải. |
| GET | `/properties` | Tenant | `PropertySummary[]` kèm `readOnly`, `purpose` (mô tả tòa, tối đa 160 ký tự, có thể tạo và sửa), `businessType` (mô hình kinh doanh), `features` (`daily`, `monthly`, `hourly`), `leaseDefaults` (đơn giá thuê tháng mặc định hoặc `null`), `turnoverMinutes` (thời gian dọn phòng, phút) và `hourlyCombos` (combo thuê giờ). |
| GET | `/properties/:id` | Tenant | `PropertyDetail` (thông tin tòa, danh sách phòng) |
| POST | `/properties` | owner | `propertyInputSchema`. Không gửi `features` thì lấy mặc định theo `businessType` (mặc định `apartment`, bật cả thuê ngày và thuê tháng). |
| PATCH | `/properties/:id` | owner | `propertyUpdateSchema`, dùng `isActive` để tạm dừng hoặc mở lại. `leaseDefaults` theo `leaseDefaultsSchema` (`electricityRate`, `waterRate`, `waterPerPerson`, `waterMetered`, `serviceFee`, `otherFees`), gửi `null` để bỏ. `features` cần ít nhất `daily` hoặc `monthly`, `hourly` phải đi cùng `daily` (400). Bỏ một tính năng khi tòa còn lượt thuê đó đang ở, sắp tới hoặc kỳ thuê chưa thu thì trả 409 (thuê giờ: còn lượt có giờ trả sau hiện tại). `hourlyCombos` theo `hourlyCombosSchema` (tối đa 20, tên không trùng; mỗi combo có `name`, `price`, đúng một trong `minutes` hoặc `endTime` `HH:mm`, tùy chọn `startFrom`/`startTo`, `extraHourPrice`), `turnoverMinutes` 0–240. Không gửi thì giữ giá trị đang lưu. |
| DELETE | `/properties/:id` | owner | Xóa mềm tòa và các phòng, thu hồi phân quyền, trả 204. Trả 409 nếu còn lịch chưa kết thúc hoặc kỳ thuê chưa thu. |
| GET | `/rooms/:id` | Tenant | `RoomDetail` (thông tin phòng, `propertyActive`, `propertyFeatures`, kênh đang bán, link iCal xuất, feed) |
| POST | `/rooms` | owner, manager | `roomInputSchema` |
| POST | `/rooms/bulk` | owner, manager (edit) | `bulkRoomsSchema` gồm `propertyId, prefix, firstFloor, floors, roomsPerFloor`, trả số lượng `{ created, skipped }`. Bỏ qua tên phòng đã tồn tại. |
| PATCH | `/rooms/:id` | owner, manager | `roomUpdateSchema` (thông tin phòng, ngừng/mở lại). `rentalMode` là `flexible` (mặc định), `daily` hoặc `monthly`, chỉ có tác dụng khi tòa bật cả hai hình thức và chỉ áp dụng cho lượt thuê mới. |
| GET | `/rooms/:id/deletion` | owner | `RoomDeletionCheck` trả `mode` và `bookings`. Khi `blocked`, danh sách gồm khách đang ở, lịch đặt và lịch khóa chưa kết thúc. |
| DELETE | `/rooms/:id` | owner | Body `roomDeleteSchema` xác nhận `mode` là `permanent` hoặc `archive`. Thành công trả 204. Nếu còn lịch hoặc cách xóa đã thay đổi, trả 409 và cần kiểm tra lại. |
| PUT | `/rooms/:id/listings` | owner, manager | `roomListingsInputSchema`: thay toàn bộ danh sách kênh phòng đang bán |
| POST | `/rooms/:id/ical-feeds` | owner, manager | `icalFeedInputSchema` (`channelId`, `url`) |
| DELETE | `/ical-feeds/:id` | owner, manager | 204; booking đã kéo về vẫn giữ |
| POST | `/rooms/:id/sync` | Tenant (edit) | Đồng bộ iCal phòng này ngay, trả kết quả từng feed |
| GET | `/bookings` | Tenant | Query `bookingListQuerySchema` (`from`, `to`, `propertyId?`, `channelId?`, `q?`); booking chưa xóa giao với `[from, to]`, tối đa 1000. Lượt thuê giờ có `hourly: { start, end, combo }` và `nights = 0`, booking khác có `hourly: null`. |
| GET | `/bookings/guests` | Tenant | `status=current` (mặc định), `upcoming`, `past` hoặc `all`. Trả `GuestStay[]` từng người theo lượt ở, giới hạn theo tòa. Không trả số visa, ảnh, booking đã xóa hoặc lịch khóa. Tòa chỉ xem chỉ có liên hệ chính, không có thông tin đăng ký. |
| GET | `/bookings/deleted` | owner | Query `limit?` (≤ 200) → `DeletedBooking[]`, mới xóa trước |
| GET | `/bookings/requests/:requestId` | Tenant | Kết quả lần lưu của chính người gửi. Trả `{ bookingId }` hoặc `{ bookingId: null }` nếu chưa ghi nhận hoặc người gửi không còn được xem tòa lúc ghi hay tòa hiện tại. |
| GET | `/bookings/:id` | Tenant | `BookingDetail` (kèm danh sách kênh cần khóa lịch, phòng dùng chung mã). Owner xem được cả booking đã xóa |
| GET | `/bookings/:id/history` | Tenant | `AuditLogEntry[]`, cũ trước |
| POST | `/bookings` | Tenant (edit) | `bookingInputSchema` với `requestId?` (UUID) → `BookingDetail`; 409 nếu trùng lịch hoặc trùng mã đặt phòng. Lượt thuê giờ gửi thêm `hourly: { start, end, combo }` (giờ Việt Nam `YYYY-MM-DDTHH:mm`, 15 phút đến 24 giờ), `kind = 'reservation'`, `rateMode = 'total'`; `checkIn`/`checkOut` do máy chủ tính từ `start`. Phòng không nhận thuê giờ trả 409. |
| PATCH | `/bookings/:id` | Tenant (edit) | `bookingUpdateSchema` với `requestId?` (UUID), bắt buộc `version`; chuỗi rỗng = xóa giá trị, bỏ key = giữ nguyên; 409 nếu người khác vừa sửa. Lượt thuê giờ đổi giờ bằng `hourly`; không đổi được giữa thuê giờ và theo đêm (400). |
| DELETE | `/bookings/:id` | Tenant (edit) | Xóa mềm booking, gỡ vĩnh viễn ảnh giấy tờ. Body `bookingReasonSchema` (`reason?`) không bắt buộc. Trả 204. |
| POST | `/bookings/:id/restore` | owner | Khôi phục lịch và thông tin khách, không khôi phục ảnh giấy tờ. Trả 409 nếu phòng đã có booking khác. |
| PUT | `/bookings/:id/closures/:channelId` | Tenant (edit) | `bookingClosureSchema` (`closed`): đánh dấu đã khóa lịch trên kênh đó |
| GET | `/leases` | Tenant | `LeaseSummary[]` gồm ngày cuối kỳ cần lập hóa đơn `nextDue`, số kỳ đến hạn `dueCount`, số hóa đơn chưa xác nhận `pendingCount`, số kỳ và tiền còn thiếu sau khi chốt `unpaidCount`, `unpaidAmount`. `firstUnsettled` là hạn sớm nhất cần lập hóa đơn hoặc còn thiếu tiền. |
| GET | `/leases/payments` | owner | Query `month=YYYY-MM`, `propertyId?`. Trả `LeasePayment[]` theo tháng thực thu tại Việt Nam, mỗi dòng là một lần thu, gồm `stage` (`advance`, `partial`, `final`), `collection` của riêng lần đó, `paidAt` và người thu. Chỉ lần tất toán có `credit` và thông tin quyết toán. Tính thực thu theo `collection.received`, với dữ liệu cũ thiếu `collection` thì lấy `total`. |
| GET | `/leases/payment-options/:propertyId` | Tenant (edit) | Danh sách `PaymentOption[]` còn dùng tại tòa. |
| POST | `/leases/payment-options/:propertyId` | owner | `paymentOptionSchema` nhận `method`, `label` và riêng chuyển khoản bắt buộc `account: { bank, number, beneficiary }`. Tên trùng trong tòa trả 409. |
| DELETE | `/leases/payment-options/:propertyId/:id` | owner | Ngừng dùng phương thức, giữ lịch sử thu. Trả 204. |
| GET | `/leases/:id` | Tenant | `LeaseDetail` kèm `readOnly`, `canExtend`, `advanceFrom` (ngày bắt đầu thu tiền phòng trước, `null` nếu thu cuối kỳ), `depositHeld` (cọc đang giữ), hồ sơ, đơn giá và các kỳ. `id` là UUID booking. `period.end` là mốc loại trừ, ngày cuối ghi trên hóa đơn là `lastBillingDay(period.end)`. Mỗi kỳ có `opening` (hóa đơn nhận phòng), `rentPeriod` (khoảng thuê mà tiền phòng trên hóa đơn trả cho, `null` ở quyết toán), `depositCharge`, `depositUsed`, `fees`, `extras`, `startWater`, `endWater` (chỉ số nước; kỳ chưa lập có `startWater` dự kiến). Hợp đồng có `initialWater`. Hạn của kỳ là `leaseDueDate(period)`. |
| POST | `/leases` | Tenant (edit) | `leaseInputSchema` gồm `roomId`, `checkIn`, `checkOut`, `initialMeter`, `initialWater?` (mặc định 0), `contact`, `prices`, `deposit?` (mặc định bằng `prices.rent`). Tạo hợp đồng thu trước với hóa đơn nhận phòng. Trả `{ id }`. |
| PATCH | `/leases/:id` | Tenant (edit) | `leaseChangeSchema` bắt buộc `version` và `action` thuộc `edit`, `residents`, `extend`, `advance`, `shorten`, `prices`, `bill`, `sent`, `confirm`, `unbill`, `installment`, `payment`, `undoPayment`, `cancel`. Trả `{ id }` hoặc 409 nếu trùng lịch hay phiên bản đã đổi. |
| GET | `/calendar/rooms` | Tenant | `CalendarProperty[]` gồm các tòa và phòng đang hoạt động trong phạm vi được phân, kèm `readOnly`, `features` và `hourly` (`null` hoặc `{ combos, turnoverMinutes, checkInTime, checkOutTime }` khi tòa bật thuê giờ) trên từng tòa, `rentalMode` trên từng phòng (đã tính tính năng của tòa, xem `effectiveRentalMode`). Không tải booking. |
| GET | `/calendar/availability` | Tenant | Query `availabilityQuerySchema` (`checkIn`, `checkOut`, `propertyId?`; ngày đi sau ngày đến, tối đa 3.660 đêm) → `AvailabilityResponse`: các tòa đang hoạt động trong phạm vi, mỗi tòa có `roomCount` và `rooms` là phòng không có booking, hợp đồng thuê tháng hay khóa phòng chưa xóa nào giao với `[checkIn, checkOut)`. Lượt thuê giờ xét theo giờ: từ giờ nhận ngày đến tới giờ trả ngày đi cộng thời gian dọn. Mỗi phòng có `rentalMode` đã tính tính năng của tòa. Lọc số khách làm ở giao diện. |
| GET | `/calendar` | Tenant | Query `dateRangeQuerySchema` → `CalendarResponse` gồm tòa, phòng hoạt động, booking còn chiếm phòng và số kênh chưa khóa. Mỗi booking có `startsAt`, `endsAt`, `blockedUntil` (giờ Việt Nam `YYYY-MM-DDTHH:mm`, cả lượt theo ngày) và `hourly` (`null` hoặc `{ start, end, combo }`). `leaseReminder` là `null` hoặc kỳ thuê tháng sớm nhất cần xử lý, gồm ngày hạn `date` và `stage` (`billing`, `confirmation`, `payment`). Không trả số tiền trên lịch. |
| GET | `/reports/revenue` | Tenant | Query `dateRangeQuerySchema` → `RevenueReport` (`byChannel`, `byProperty: PropertyRevenue[]`), kèm `hourlyRevenue`, `hourlyCount` (lượt thuê giờ tính vào ngày nhận, không tính đêm phòng, ADR không gồm doanh thu thuê giờ). Mỗi dòng tòa có thêm `roomNightsAvailable`, `occupancy`, `adr`; tòa đang hoạt động chưa có doanh thu vẫn có dòng doanh thu 0. |
| GET | `/reports/today` | Tenant | Query `propertyId?` → `TodaySummary`, gồm `leasesDue` là số hợp đồng cần chốt hoặc thu tiền, `reminders: StayReminder[]` sắp theo hạn và `byProperty: PropertyToday[]` (phòng có khách, khách đến/đi, hợp đồng cần thu của từng tòa đang hoạt động trong phạm vi, theo thứ tự hiển thị). |
| GET | `/sync-conflicts` | Tenant | Cảnh báo trùng chưa xử lý → `SyncConflict[]` |
| POST | `/sync-conflicts/:id/resolve` | Tenant (edit) | 204 |
| GET | `/users` | owner | `UserSummary[]` (`propertyIds` vận hành, `viewPropertyIds` chỉ xem) |
| GET | `/users/:id/sessions` | owner | `UserSession[]` gồm các phiên còn hiệu lực, IP, trình duyệt và thời điểm hoạt động. Phiên hỗ trợ có `supportBy` là tên quản trị viên MeStay. |
| GET | `/users/:id/login-history` | owner | `LoginHistory` gồm tối đa 20 lượt, mới nhất trước. Truyền `before=nextBefore` để xem tiếp. |
| POST | `/users/:id/revoke-sessions` | owner | Gửi `{ sessionId }` hoặc `{ all: true }` để thu hồi một hoặc mọi phiên. Trả 204. |
| POST | `/users` | owner | `userInputSchema` |
| PATCH | `/users/:id` | owner | `userUpdateSchema` yêu cầu `fullName`, `email`, `role` (`manager` hoặc `staff`), `propertyIds` và `viewPropertyIds`. Thay toàn bộ phân công tòa. Thành công trả 204, trùng email trả 409. |
| PATCH | `/users/:id/active` | owner | `{ isActive: boolean }` |
| GET | `/admin/overview` | super_admin | `AdminOverview`: số khách theo trạng thái gói, khách cần nhắc gia hạn, khách theo gói, tiền thu từ gia hạn 12 tháng gần nhất (theo ngày thu, không tính lần đã hủy), ước tính mỗi tháng và 8 lần thu gần nhất. |
| GET | `/admin/tenants` | super_admin | `TenantSummary[]` kèm gói, ngày hết hạn, dùng thử và số tài khoản. |
| POST | `/admin/tenants` | super_admin | `tenantInputSchema` gồm `slug`, `owner`, `name?`, `planId`, `expiresOn` (null là không hết hạn), `isTrial`. Tạo Home có `homePending=true` kèm chủ, bật sẵn kênh mặc định và ghi dòng đầu tiên vào lịch sử gói. Trả `{ id }`. Gói đã ngừng bán trả 400. |
| GET | `/admin/tenants/:id` | super_admin | `TenantDetail`: liên hệ, lý do tạm ngưng, gói, mức dùng (`PlanUsage`) và lịch sử gói mới nhất trước. |
| PATCH | `/admin/tenants/:id/active` | super_admin | `tenantActiveSchema` `{ isActive, reason }`, bắt buộc lý do khi tạm ngưng. Trả `TenantDetail`. |
| POST | `/admin/tenants/:id/renewals` | super_admin | `tenantRenewalSchema` gồm `planId`, `months` (1–36), `amount`, `method`, `paidOn` (không sau hôm nay), `note`. Kỳ mới tính bằng `renewalPeriod`, bỏ dùng thử. Trả `TenantDetail`. |
| POST | `/admin/tenants/:id/adjustments` | super_admin | `tenantAdjustmentSchema` gồm `planId`, `expiresOn`, `isTrial`, `note` (bắt buộc). Đổi gói hoặc hạn không thu tiền; không có gì thay đổi trả 400. Trả `TenantDetail`. |
| POST | `/admin/tenants/:id/subscriptions/:subscriptionId/void` | super_admin | `{ reason }`. Hủy lần gia hạn ghi nhầm: không tính doanh thu, không tự đổi ngày hết hạn. Chỉ hủy được lần gia hạn chưa hủy, còn lại trả 404. Trả `TenantDetail`. |
| POST | `/admin/tenants/:id/support-sessions` | super_admin | `supportSessionSchema` gồm `reason` (bắt buộc) và `userId?` (mặc định chủ đầu tư đang hoạt động đầu tiên). Trả `LoginResponse` của tài khoản đó, phiên hết hạn sau 60 phút. Khách đang tạm ngưng trả 400. |
| GET | `/admin/plans` | super_admin | `Plan[]` sắp theo giá, kèm số khách hàng đang dùng. |
| GET | `/admin/plans/landing` | super_admin | `LandingStatus` `{ autoRebuild }`: đã cấu hình `LANDING_DEPLOY_HOOK_URL` chưa. |
| POST | `/admin/plans` | super_admin | `planInputSchema` gồm `name`, `description`, `priceMonthly`, `priceYearlyMonthly` (giá mỗi tháng khi trả theo năm, null là chỉ bán theo tháng, không cao hơn `priceMonthly`), `maxProperties`, `maxRooms`, `maxUsers` (null là không giới hạn), `isActive`, `showOnLanding`, `isFeatured`. `isFeatured` chỉ giữ khi gói đang hiện trên landing; chọn gói đề xuất mới thì gói cũ tự thôi đề xuất (ghi nhật ký). Trùng tên (không phân biệt hoa thường) trả 409. Lưu gói đang hoặc sắp hiện trên landing thì hẹn build lại landing. |
| PATCH | `/admin/plans/:id` | super_admin | Cùng `planInputSchema`, gửi đủ các trường. Giới hạn mới áp dụng ngay cho khách đang dùng gói. |
| GET | `/admin/tenants/:tenantId/users` | super_admin | `AdminUserDirectory` gồm danh sách tài khoản chưa xóa và danh sách tòa chỉ có ID, tên. Thời điểm khóa tạm `lockedUntil` có thể null. |
| GET | `/admin/tenants/:tenantId/users/:id/sessions` | super_admin | Xem phiên trong Home đã chọn, cùng cấu trúc với API của chủ. |
| GET | `/admin/tenants/:tenantId/users/:id/login-history` | super_admin | Xem lịch sử đăng nhập trong Home đã chọn, hỗ trợ `before`. |
| POST | `/admin/tenants/:tenantId/users/:id/revoke-sessions` | super_admin | Thu hồi phiên trong Home đã chọn, cùng dữ liệu đầu vào với API của chủ. Trả 204. |
| POST | `/admin/tenants/:tenantId/users` | super_admin | `adminUserInputSchema` gồm email, họ tên, mật khẩu, vai trò và phân công tòa. Trả `UserSummary`. |
| PATCH | `/admin/tenants/:tenantId/users/:id` | super_admin | `adminUserUpdateSchema` gồm `email`, `fullName`, `role`, `propertyIds`, `viewPropertyIds`. Vai trò owner gửi hai mảng rỗng. Trả 204. |
| PATCH | `/admin/tenants/:tenantId/users/:id/active` | super_admin | `{ isActive: boolean }` khóa hoặc mở khóa. Trả 204. |
| POST | `/admin/tenants/:tenantId/users/:id/reset-password` | super_admin | `{ password: string }` từ 8 đến 128 ký tự, thu hồi phiên cũ. Trả 204. |
| DELETE | `/admin/tenants/:tenantId/users/:id` | super_admin | Xóa mềm, thu hồi quyền và phiên. Trả 204. ID ngoài tenant hoặc đã xóa trả 404. |
| GET | `/admin/channels` | super_admin | `SalesChannel[]` (cả kênh đã ẩn) |
| POST | `/admin/channels` | super_admin | `salesChannelInputSchema` |
| PATCH | `/admin/channels/:id` | super_admin | `salesChannelUpdateSchema` (không đổi được `code`) |
| GET | `/ical/rooms/:token.ics` | Công khai | Lịch iCal của phòng; `?channel=<mã kênh>` để bỏ booking kéo về từ kênh đó |

### Đăng nhập thay để hỗ trợ

`AuthUser.impersonation` là `{ by, expiresAt }` khi token là phiên hỗ trợ, ngược lại null. Phiên hỗ trợ hoạt động như phiên của chính người dùng (cùng quyền, cùng chặn chỉ xem). Đăng xuất (`POST /auth/logout`) kết thúc phiên. Quản trị viên bị khóa hoặc xóa thì phiên hỗ trợ trả 401 ngay.

### Gói dịch vụ và chỉ xem

`AuthUser.subscription` cho biết gói, ngày hết hạn và dùng thử của Home (null với quản trị hệ thống) để giao diện nhắc gia hạn. Vượt giới hạn gói khi thêm tòa, thêm hoặc mở lại phòng, thêm hoặc mở khóa tài khoản trả 403 *"Gói … cho phép tối đa …"*. Từ ngày thứ 8 sau khi hết hạn, mọi request ghi (khác GET, HEAD, OPTIONS) của người dùng trong Home trả 403 *"Gói dịch vụ đã hết hạn…"*, trừ đăng xuất, thu hồi phiên và khóa tài khoản nhân viên. Chi tiết ở [business-rules.md](business-rules.md#gói-dịch-vụ).

### Thiết lập Home và tải ảnh

`AuthUser` trả thêm `homePending` và `logoId`. Khi chờ thiết lập, cho phép xem phiên `/auth/me`, đăng xuất `/auth/logout`, chủ cập nhật `/home` và xử lý logo. Gọi lại `/auth/me` sau khi lưu để cập nhật giao diện.

Tải từng ảnh JPG, PNG hoặc WebP tĩnh tối đa 8 MB, 36 megapixel. Gắn UUID nhận được vào `logoId` hoặc `residents[].documents` theo khóa `idFront`, `idBack`, `passport`, `visa` trong 24 giờ. Khi gia hạn visa, chuyển UUID ảnh visa cũ sang `residents[].visaHistory[].imageId` và gắn UUID mới vào `documents.visa` nếu có ảnh mới. Không dùng lại một ảnh cho nhiều vị trí. Giữ UUID hiện tại để giữ ảnh, thay bằng UUID mới để đổi ảnh, bỏ khóa tương ứng để gỡ giấy tờ hoặc đặt `logoId=null` để gỡ logo. Liên kết được cập nhật cùng giao dịch lưu hồ sơ.

Ảnh đã thay, đã gỡ, thuộc booking bị xóa hoặc hợp đồng bị hủy (`action=cancel`) trả 404 ngay sau khi ghi thành công. Các ảnh giấy tờ còn lại hết hạn từ ngày `documentExpiry(checkOut)`, tính theo 6 tháng lịch và giờ Việt Nam. Khi đó API ẩn `documents` và `visaHistory[].imageId` ngay, từ chối gắn ảnh vào lượt thuê đã hết hạn lưu và trả 404 khi mở ảnh. Quy tắc này áp dụng ngay cả khi tác vụ dọn kho đang thử lại.

### Hồ sơ lưu trú

`POST /bookings`, `PATCH /bookings/:id`, `POST /leases` và thao tác `edit` của `PATCH /leases/:id` nhận `residents?` theo `residentsSchema`. Bỏ trường này khi sửa để giữ nguyên, gửi `[]` để xóa hồ sơ. Lịch khóa không nhận hồ sơ.

Để lưu riêng hồ sơ khách hoặc đăng ký lưu trú của hợp đồng, gửi `PATCH /leases/:id` với `{ action: "residents", version, residents }`. Gửi đủ các hồ sơ và lịch sử visa cần giữ. Thao tác này kiểm tra quyền ghi và phiên bản, chỉ cập nhật hồ sơ và liên kết ảnh, không ghi lại đơn giá hay hóa đơn.

Mỗi người có `name`, `type` (`vietnamese` hoặc `foreign`), `registeredOn`, `registeredUntil`. Loại `foreign` có thêm `visaNumber` (chuỗi rỗng nếu chưa nhập), `visaExpiry` và `visaHistory?` gồm các bản trước theo thứ tự mới đến cũ. Mỗi bản có `visaNumber`, `visaExpiry`, `imageId?`. Ngày dạng `YYYY-MM-DD` hoặc `null`. Chỉ người có quyền vận hành tòa nhận `residents` trong chi tiết booking hoặc hợp đồng. `BookingDetail.readOnly` cho biết giới hạn ghi theo tòa.

Mỗi nhắc hạn có `bookingId, propertyName, roomName, name, kind, date`. Loại `payment` có `amountDue` (chưa lập hóa đơn là `null`) và nhắc trước 3 ngày, `lease`, `visa`, `registration` và `temporaryResidence` trước 7 ngày. Quyền chỉ xem có hai loại `payment` và `lease`.

### Sửa ngày và cách thu hợp đồng

- `edit` nhận thêm `checkOut?` và `checkIn?` (gửi `checkIn` thì phải kèm `checkOut`). Chỉ gửi `checkOut` (hoặc gửi `checkIn` bằng ngày hiện tại) là **dời ngày trả**, xử lý như `shorten` bên dưới nhưng được thêm kỳ sau kỳ cuối: giữ các kỳ trước ngày mới kể cả đã lập hóa đơn và đã thu; nối dài thì kéo kỳ cuối đã trả sớm về đủ tháng rồi thêm kỳ theo mốc cũ với `prices` và `contact.people`, thu trước thì thay hóa đơn trả phòng chưa thu hoặc mở hóa đơn nhận phòng mới như `extend`. API cũ trả 400 khi thiếu `checkIn`, nên bản web mới không làm API cũ lập lại toàn bộ kỳ. **Đổi `checkIn`** là sửa ngày nhập nhầm: khi còn khoản trong `installments` phải hoàn tác trước. Máy chủ xóa mọi kỳ của hợp đồng, kể cả kỳ đã lập hóa đơn và đã thu, rồi lập lại từ ngày mới theo `prices` và `contact.people`. Hợp đồng có `advanceFrom = checkIn` giữ cách thu trước và `depositCharge` của hóa đơn nhận phòng. Hợp đồng khác về thu cuối kỳ với `advanceFrom = null`, `externalDeposit = 0`. Cho đổi `initialMeter` dù đã lập hóa đơn. Nhật ký ghi `changes.checkIn/checkOut` và `snapshot.removedPeriods`. Tòa hoặc phòng tạm dừng trả 400 (dời ngày trả chỉ chặn khi nối dài), trùng lịch trả 409.
- `advance` nhận `from` (ngày đầu một kỳ chưa lập hóa đơn) và `deposit` (cọc đang giữ bên ngoài). Chỉ dùng cho hợp đồng chưa thu trước. Từ kỳ `from`, mỗi kỳ mang tiền phòng của kỳ sau, kỳ cuối thành quyết toán.
- `extend` với hợp đồng thu trước: nếu kỳ cuối chưa lập hóa đơn, cộng tiền phòng kỳ gia hạn đầu vào kỳ cuối. Nếu kỳ cuối đã thu, tạo hóa đơn nhận phòng mới với cọc bằng `prices.rent`. Nếu đã lập quyết toán nhưng chưa thu hoặc hoàn tiền, thay hóa đơn trong cùng giao dịch, giữ chỉ số điện, phí đã chốt và tiền dư, cộng tiền phòng sau giảm giá của kỳ gia hạn đầu tiên, đặt `depositUsed = 0` và `extras = null`. Cọc vẫn được giữ cho kỳ cuối mới. Cấp mã hóa đơn mới và xóa trạng thái gửi, xác nhận. Nếu đã thu một phần và chưa tất toán, trả 409 để yêu cầu hoàn tác các khoản thu trước khi thay hóa đơn.
- `shorten` (trả phòng sớm hoặc đổi lại ngày trả) nhận `checkOut` sớm hơn ngày trả hiện tại, hoặc muộn hơn nhưng không quá cuối kỳ đầy đủ của kỳ cuối đã trả sớm (`fullEnd`), và `fees: { water, service }` mỗi trường `daily` (số ngày/30) hoặc `full` cho kỳ bị cắt (bỏ thì giữ lựa chọn cũ, mặc định `daily`). Giữ các kỳ trước ngày mới. Kỳ bị cắt, bị bỏ, được nối dài hoặc phải bỏ tiền phòng thu trước của khoảng sau ngày mới phải chưa thu và không có `installments`, nếu không trả 409; kỳ bị bỏ còn `credit` trả 409. Kỳ đã lập hóa đơn chưa thu thì hủy hóa đơn như `unbill`. Quy tắc kiểm tra ở `checkoutMove` (`@mestay/shared`), web dùng chung để cảnh báo. Ngày trùng ngày trả hiện tại hoặc quá cuối kỳ trả 400. Nhật ký ghi `snapshot.removedPeriods` cho các hóa đơn bị bỏ hoặc hủy.
- `bill` ở quyết toán nhận thêm `extras: { damage, cleaning, note }`. Hóa đơn nhận phòng giữ `endMeter` bằng chỉ số bàn giao.
- `prices` (trong `leaseInputSchema`, `edit`, `extend`, `prices`, `bill`) có thêm `waterMetered?` (nước theo đồng hồ, `waterRate` là giá mỗi m³, không kết hợp `waterPerPerson`) và `otherFees?` (tối đa 10 khoản `{ name, amount, per: 'room' | 'person' | 'unit', quantity }`, `quantity` chỉ dùng với `unit`). Bỏ hai trường này thì máy chủ giữ giá trị đang lưu, để bản web cũ không xóa mất. `edit` nhận `initialWater?`; đổi khi đã có hóa đơn tính nước theo đồng hồ trả 400. Hóa đơn nhận phòng có khoản phí khác trả 400.

### Hóa đơn thuê tháng

Gửi từng thao tác qua `PATCH /leases/:id` kèm ngày đầu kỳ `start` và phiên bản hiện tại. Hóa đơn nhận phòng trùng `start` với kỳ đầu nên gửi thêm `opening: true`. Đọc lại chi tiết sau mỗi lần ghi.

1. `bill` nhận `endMeter`, `prices`, `people` và `endWater` (bắt buộc khi kỳ tính nước theo đồng hồ, thiếu thì trả 400). Máy chủ tính tổng, tạo mã hóa đơn. Đổi `endWater` cũng tính lại kỳ liền sau như `endMeter`; nếu số nước đã dùng cho một kỳ xa hơn, trả 409. Lập lại trước khi thu sẽ xóa dấu gửi và xác nhận của bản cũ. Khi đổi `endMeter` và kỳ liền sau đã lập hóa đơn, máy chủ cập nhật cả `startMeter`, tổng, mã và trạng thái gửi, xác nhận của kỳ sau trong cùng giao dịch. Kỳ sau giữ số cuối, số người và giá thực tế. Hợp đồng tăng `version` một lần. Nếu chỉ số hoặc tổng tiền của một trong hai kỳ không hợp lệ, trả 400. Nếu kỳ cần sửa đã thu, trả 409 và yêu cầu `undoPayment` ở kỳ đó trước.
2. `sent` ghi nhận nhân viên đã gửi bên ngoài, kèm `language` thuộc `vi`, `ru`, `en`, `zh`, `ko`.
3. `confirm` ghi nhận khách đã xác nhận hóa đơn vừa gửi.
   `unbill` xóa hóa đơn đã lập nhưng chưa thu: đặt `total`, `startMeter`, `endMeter`, `invoice`, `invoiceLanguage`, `sentAt`, `confirmedAt`, `extras` về `null` và `depositUsed` về 0, giữ đơn giá, số người, `credit` và các khoản trả trước trong `installments`. Kỳ lẻ đã lập lưu đơn giá đã chia theo ngày, nên các mục được chia (tiền phòng, nước không theo đồng hồ, dịch vụ và phí khác theo `fees`) lấy lại đơn giá tháng của hợp đồng để lần lập sau không chia hai lần. Hóa đơn nhận phòng trả 400. Kỳ chưa lập trả 400. Kỳ đã thu, có lần thu sau khi lập hoặc còn kỳ sau đã lập hóa đơn trả 409. Nhật ký lưu giá trị cũ.
4. `installment` nhận 1–20 dòng `lines` như dưới đây. Trước khi lập hóa đơn, chỉ nhận trước tiền phòng kỳ chưa đến hạn, tối đa bằng tiền phòng đã giảm giá trừ dư và các khoản đã nhận. Loại trừ hóa đơn nhận phòng và trả phòng. Sau khi lập hóa đơn phải có xác nhận của khách và số thu lần này phải nhỏ hơn số còn thiếu. Mỗi lần được lưu vào `installments`, giữ `paidAt` của kỳ bằng `null`.
5. `payment` tất toán phần còn lại sau các khoản đã nhận. Cả hai thao tác nhận `paidAt?` dạng ISO UTC (năm từ 1000, áp dụng cả ở cấp thao tác) trên từng dòng `lines`, là thời điểm của giao dịch đó, mặc định lúc ghi, không trước lần gần nhất và không ở tương lai. `paidAt` ở cấp thao tác dùng khi `lines: []` (tất toán không thu thêm hoặc hoàn tiền) và làm mặc định cho dòng không có giờ, giữ tương thích bản web cũ. Máy chủ xếp các dòng theo thời điểm và lưu mỗi dòng thành một lần thu. Với `payment`, dòng muộn nhất là lần tất toán, các dòng trước thêm vào `installments`; tổng các dòng trước cộng tiền dư, cọc dùng và các lần đã nhận phải nhỏ hơn tổng hóa đơn, nếu không trả 400. `payment` nhận `lines` gồm tối đa 20 dòng `{ method, amount, optionId?, reference?, paidAt? }`. Mỗi dòng có số tiền nguyên dương VND và phương thức `cash`, `transfer`, `card`, `wallet` hoặc `other`. Chuyển khoản bắt buộc có `optionId`. Máy chủ tra cứu đúng tòa và loại thanh toán. Mã giao dịch tối đa 160 ký tự. Chỉ gửi mảng rỗng khi không cần thu thêm. Ở quyết toán trả phòng, nếu cọc và tiền dư lớn hơn chi phí, bắt buộc gửi `refund: { method: 'cash' | 'transfer', reference? }` với `lines: []`. Máy chủ ghi `collection.returned` là số hoàn, `received` âm và `refund`. Gửi `refund` khi không cần hoàn trả 400.
6. Nếu dư, `surplus` nhận `accept` (mặc định, tối đa 10.000 đ), `return` (trả tiền mặt) hoặc `carry` (chuyển kỳ sau chưa thu). Thiếu tiền chưa được chấp nhận, vượt ngưỡng mà chưa chọn cách xử lý hoặc chưa có kỳ để chuyển sẽ trả 400. `undoPayment` gỡ lần cuối và số dư chuyển từ lần đó. Nếu gỡ khoản trả trước khi hóa đơn đã lập, phải gửi lại và xác nhận lại. Nếu kỳ nhận đã thu, chuyển hoặc hoàn tác tiền dư trả 409.
7. Với `payment`, gửi thêm `acceptShortfall: true` để tất toán khi còn thiếu 1–999 đ sau khi trừ cọc sử dụng, tiền dư, các lần thu trước và số vừa nhận. Phải có tiền thực nhận và thu đủ tiền cọc nếu có. Có thể gửi `lines: []` nếu đã nhận tiền trong `installments` và chỉ còn tiền lẻ. Không kết hợp với `surplus` hay `refund`. Máy chủ tự tính `collection.waived`, không cộng khoản này vào `received`. Bỏ cờ này và dùng `installment` nếu muốn giữ nợ.

`total` luôn là chi phí gốc của kỳ. `credit` là số dư nhận từ kỳ trước. `collection` gồm các dòng `lines` đã chụp thông tin phương thức, `received` thực thu sau khi trả lại, `returned` trả lại, `forwarded` chuyển tiếp và `retained` chênh lệch được chấp nhận. Hóa đơn cũ có thể có `collection = null`, khi đó đọc `paymentMethod`, `paymentReference` và `total`. Tổng chưa thu đã trừ `credit`, cọc sử dụng và các lần thu trước. Không cộng `installments` vào `collection` của kỳ đã tất toán vì `collection` đã bao gồm các khoản này.

Chủ đầu tư, quản lý và lễ tân có quyền vận hành tòa đều được thực hiện các thao tác trên, gồm sửa số điện giữa hai kỳ và hoàn tác thu. Người chỉ được xem tòa nhận 403 khi ghi. Chỉ chủ đầu tư truy cập được `GET /leases/payments`.

Khoảng ngày trong query tối đa 400 ngày.
