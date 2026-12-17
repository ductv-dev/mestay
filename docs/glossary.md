# Thuật ngữ

| Tiếng Việt (giao diện) | Tiếng Anh | Trong code |
|---|---|---|
| Khách hàng / chủ đầu tư | Tenant / investor | `tenants`, `tenantId` |
| Tòa, home | Property | `properties`, `propertyId` |
| Loại phòng | Room type | `room_types`, `roomTypeId` |
| Phòng | Room / unit | `rooms`, `roomId` |
| Đặt phòng | Booking / reservation | `bookings`, `kind = 'reservation'` |
| Khóa phòng | Block | `kind = 'block'` |
| Nguồn, kênh bán | Source, channel, OTA | `source`, `channel` |
| Trực tiếp | Direct | `source = 'direct'` |
| Mã đặt phòng trên kênh | OTA booking reference | `externalRef` |
| Nhận phòng / trả phòng | Check-in / check-out | `checkIn`, `checkOut` |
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
