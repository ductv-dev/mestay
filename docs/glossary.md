# Thuật ngữ

| Tiếng Việt (giao diện) | Tiếng Anh | Trong code |
|---|---|---|
| Home của khách hàng / chủ đầu tư | Tenant | `tenants`, `tenantId` |
| Gói dịch vụ | Plan | `plans`, `planId` |
| Ngày hết hạn gói (ngày cuối được dùng) | Expiry date | `tenants.expires_on`, `expiresOn` |
| Gia hạn / Điều chỉnh / Dùng thử | Renewal / Adjustment / Trial | `tenant_subscriptions.kind` |
| Đăng nhập thay để hỗ trợ | Support session / impersonation | `auth_sessions.impersonator_id`, `AuthUser.impersonation` |
| Chỉ xem (gói hết hạn quá 7 ngày) | Read-only | `subscriptionState().status = 'read_only'`, `req.user.readOnly` |
| Tòa | Property | `properties`, `propertyId` |
| Ảnh riêng tư | Private image | `private_images` |
| Phòng | Room / unit | `rooms`, `roomId` |
| Mô hình kinh doanh (căn hộ dịch vụ, homestay, homestay theo giờ, khách sạn, nhà trọ) | Business type | `properties.business_type`, `businessType`, `PROPERTY_TYPES` |
| Tính năng của tòa (thuê ngày, thuê tháng, thuê giờ) | Property features | `properties.features`, `features`, `PROPERTY_FEATURES` |
| Hình thức cho thuê (của phòng) | Rental mode | `rooms.rental_mode`, `rentalMode`, `effectiveRentalMode` |
| Hợp đồng thuê tháng | Monthly lease | `leases`, `bookings.kind = 'monthly'` |
| Kỳ thu | Billing period | `lease_periods`, `LeasePeriod` |
| Khoản phí khác (gửi xe, internet, rác…) | Other fees, fee lines | `other_fees`, `otherFees`, `LeaseFee`, `lease_fees_total` |
| Nước theo đồng hồ, chỉ số nước | Metered water, water meter reading | `water_metered`, `waterMetered`, `initialWater`, `startWater`, `endWater` |
| Đơn giá thuê tháng mặc định (của tòa) | Lease defaults | `properties.lease_defaults`, `leaseDefaults`, `leaseDefaultsSchema` |
| Đặt phòng | Booking / reservation | `bookings`, `kind = 'reservation'` |
| Khóa phòng | Block | `kind = 'block'` |
| Lượt thuê giờ | Hourly stay | `bookings.hourly`, `Booking.hourly`, `BookingHourly` |
| Combo thuê giờ | Hourly combo / package | `properties.hourly_combos`, `HourlyCombo`, `comboEnd`, `comboPrice` |
| Giờ nhận / giờ trả (lượt thuê giờ) | Start / end time | `starts_at`, `ends_at`, `hourly.start`, `hourly.end` |
| Thời gian dọn phòng | Turnover / cleaning buffer | `properties.turnover_minutes`, `bookings.blocked_until` |
| Chế độ xem Ngày / Giờ (Lịch phòng) | Day / hour view | `CalendarPage` `view`, `HourTimeline` |
| Kênh bán | Sales channel, OTA | `sales_channels`, `channelId`, `ChannelRef` |
| Kênh đang đăng bán (của phòng) | Listing | `room_channel_listings` |
| Khóa lịch trên kênh khác | Channel closure | `booking_channel_closures`, `closures` |
| Trực tiếp | Direct | kênh `code = 'direct'` |
| Nhập tổng tiền / giá mỗi đêm | Rate mode | `rateMode = 'total' \| 'per_night'`, `nightlyRate` |
| Xóa (hủy) booking, khôi phục | Soft delete, restore | `deletedAt`, `DELETE /bookings/:id`, `/bookings/:id/restore` |
| Nhật ký thao tác | Audit log | `audit_logs`, `AuditService` |
| Chỉ xem (tòa) | View-only access | `user_property_access.access = 'view'`, `readOnly` |
| Mã đặt phòng trên kênh | OTA booking reference | `externalRef` |
| Ngày đến / ngày đi | Check-in / check-out | `checkIn`, `checkOut` |
| Đêm phòng | Room night | `roomNights` |
| Công suất phòng | Occupancy | `occupancy` |
| Giá trung bình mỗi đêm | ADR (average daily rate) | `adr` |
| Trùng phòng, overbooking | Double booking | `bookings_no_overlap`, `sync_conflicts` |
| Cảnh báo trùng | Sync conflict | `SyncConflict` |
| Link lịch, iCal | iCal feed (.ics) | `ical_feeds`, `icalExportToken` |
| Quản trị hệ thống | Super admin | `role = 'super_admin'` |
| Chủ đầu tư | Owner | `role = 'owner'` |
| Quản lý tòa | Manager | `role = 'manager'` |
| Lễ tân | Staff / receptionist | `role = 'staff'` |
