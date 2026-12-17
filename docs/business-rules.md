# Quy tắc nghiệp vụ

## Phân cấp dữ liệu

**Tenant** (chủ đầu tư, ví dụ NM Home) → **Property** (tòa/home) → **Room type** (loại phòng) → **Room** (phòng) → **Booking**.

Ở Đà Nẵng thường một chủ đầu tư có nhiều tòa, mỗi tòa nhiều phòng. Hệ thống được thiết kế để nhiều chủ đầu tư cùng dùng (multi-tenant), dữ liệu tách theo `tenant_id`.

## Phân quyền

| Vai trò | Thuộc tenant | Phạm vi tòa | Được làm |
|---|---|---|---|
| `super_admin` | Không | — | Chỉ trang quản trị hệ thống: xem/tạo tenant kèm tài khoản owner. Không truy cập dữ liệu nghiệp vụ |
| `owner` (chủ đầu tư) | Có | Tất cả tòa | Mọi thứ trong tenant: tạo/sửa tòa, quản lý nhân viên |
| `manager` (quản lý tòa) | Có | Tòa được gán | Thêm loại phòng, phòng, link iCal; booking |
| `staff` (lễ tân) | Có | Tòa được gán | Xem lịch, tạo/sửa/hủy booking, đánh dấu đã xử lý cảnh báo |

Cài đặt:
- Phạm vi tòa: `AccessService.propertyScope(user)` trả `null` (owner, không giới hạn) hoặc danh sách `propertyId`.
- Dữ liệu ngoài phạm vi trả **404** (không phải 403) để không lộ sự tồn tại.
- Tạo manager/staff bắt buộc gán ít nhất một tòa. Owner không tự khóa được tài khoản của mình.
- Khóa user hoặc tenant có hiệu lực ngay ở request kế tiếp (guard tải lại user mỗi request).

## Booking

### Ngày
- Ngày lưu trú là chuỗi `YYYY-MM-DD`. Khoảng lưu trú là **`[checkIn, checkOut)`**: số đêm = `checkOut - checkIn`.
- Khách trả phòng ngày 10 thì khách khác nhận phòng ngày 10 được.
- "Hôm nay" luôn theo giờ Việt Nam (`todayIso()` trong `shared/src/dates.ts`).
- Tối đa 365 đêm một booking.

### Loại
- `reservation`: khách thật; bắt buộc có tên khách khi tạo.
- `block`: khóa phòng (bảo trì, chủ dùng); không cần tên khách; tiền luôn 0; không tính doanh thu và không tính là phòng có khách.

### Trạng thái
`confirmed` → `checked_in` → `checked_out`; hoặc `cancelled` bất kỳ lúc nào. Hủy = đặt `status='cancelled'` và `cancelled_at`, **không xóa** booking. Booking đã hủy không chiếm phòng.

### Nhập booking từ OTA (cách làm hiện tại)
- Lễ tân tạo booking với `source` là kênh và `externalRef` là mã đặt phòng của kênh (tự in hoa).
- Cùng `(tenant, source, externalRef)` không tồn tại hai booking chưa hủy → API trả 409 *"Mã đặt phòng này đã được nhập cho kênh đó"*.
- Sau khi nhận booking ở một kênh, lễ tân **phải tự đóng ngày trên các kênh còn lại**. Hệ thống chưa tự làm việc này khi iCal đang tắt.

### Booking kéo về từ iCal (khi bật đồng bộ)
- Có `externalUid` → `imported = true`.
- Không sửa được ngày và phòng (kênh quyết định); chỉ sửa thông tin khách, tiền, ghi chú, trạng thái.
- Lần đồng bộ sau chỉ cập nhật ngày và `externalSummary`, không ghi đè tên khách hay tiền do lễ tân nhập.

## Chống overbooking

Ba lớp:
1. **Database**: ràng buộc `bookings_no_overlap`; hai booking chưa hủy cùng phòng không giao nhau, kể cả khi tạo đồng thời. Vi phạm → 409 *"Phòng đã có booking trong khoảng ngày này"*.
2. **Quy trình** (hiện tại): lễ tân đóng ngày trên các OTA còn lại sau mỗi booking.
3. **Đồng bộ iCal** (đang tắt): xem mục dưới.

## Doanh thu và báo cáo

- **Doanh thu tính theo đêm**: `totalAmount` của mỗi booking chia đều cho số đêm; mỗi đêm cộng vào ngày của đêm đó. Booking 30/1 → 2/2 được chia vào cả tháng 1 và tháng 2.
- Chỉ tính `kind = 'reservation'` và `status <> 'cancelled'`.
- **Đêm phòng sẵn có** = số phòng đang hoạt động (trong phạm vi) × số ngày của khoảng.
- **Công suất (occupancy)** = đêm đã bán / đêm sẵn có.
- **ADR** = doanh thu / đêm đã bán (làm tròn).
- Booking OTA nhập tay phải nhập số tiền khách trả trên kênh thì mới được tính. Hiện chưa trừ hoa hồng OTA.
- Tổng quan hôm nay: khách đến (`checkIn = hôm nay`), khách đi (`checkOut = hôm nay`), đang ở (`checkIn ≤ hôm nay < checkOut`), chỉ tính reservation chưa hủy.

## Đồng bộ iCal (viết sẵn, đang tắt)

Bật bằng `ICAL_SYNC_ENABLED=true` (API) và `VITE_ENABLE_ICAL_SYNC=true` (web).

**Xuất** (MeStay → OTA): `GET /api/ical/rooms/<token>.ics?channel=<kênh>`
- Gồm mọi booking chưa hủy của phòng, trả phòng từ 7 ngày trước trở đi.
- `?channel=airbnb` bỏ các booking **kéo về** từ chính Airbnb (tránh vòng lặp).
- Không chứa thông tin khách (`SUMMARY: MeStay - Not available`).

**Nhập** (OTA → MeStay): mỗi `ICAL_SYNC_INTERVAL_MINUTES` phút (mặc định 5):
- Chỉ xét sự kiện chưa kết thúc (`end > hôm nay`).
- Sự kiện mới → tạo booking; đổi ngày → cập nhật; biến mất khỏi lịch → hủy booking (nếu chưa trả phòng).
- Ghi vào lịch bị trùng phòng:
  - Sự kiện loại `block` mới → bỏ qua (thường là chính booking của mình bị OTA chặn lại rồi xuất ngược về).
  - Còn lại → ghi `sync_conflicts`, gửi Telegram **một lần**, tô đỏ trên lịch, hiện ở Tổng quan.
- Cảnh báo tự đóng khi sự kiện ghi được vào lịch hoặc biến mất khỏi lịch OTA; lễ tân cũng có thể bấm "Đã xử lý".
- Phân loại `reservation`/`block` theo `SUMMARY` nằm trong `apps/api/src/ical/classify.ts`. **Chưa kiểm tra với lịch thật** của từng kênh.
- Link iCal trỏ vào mạng nội bộ bị chặn (`url-guard.ts`, chống SSRF cơ bản).

Giới hạn của iCal: OTA tự kéo lịch theo chu kỳ riêng (khoảng 30 phút đến vài giờ) nên vẫn có khoảng hở; iCal không có giá và tên khách; Booking.com chỉ hỗ trợ iCal cho chỗ nghỉ mỗi phòng một listing.
