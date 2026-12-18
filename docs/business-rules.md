# Quy tắc nghiệp vụ

## Phân cấp dữ liệu

**Tenant** (chủ đầu tư, ví dụ NM Home) → **Property** (tòa/home) → **Room** (phòng) → **Booking**.

Không có loại phòng: mỗi phòng có số phòng và thông tin riêng (tầng, sức chứa, giá gốc, wifi, mã cửa, máy giặt/sấy ở tầng nào, thông tin thêm tự do).

Ở Đà Nẵng thường một chủ đầu tư có nhiều tòa, mỗi tòa nhiều phòng. Hệ thống được thiết kế để nhiều chủ đầu tư cùng dùng (multi-tenant), dữ liệu tách theo `tenant_id`.

## Phân quyền

| Vai trò | Thuộc tenant | Phạm vi tòa | Được làm |
|---|---|---|---|
| `super_admin` | Không | — | Chỉ trang quản trị hệ thống: xem/tạo tenant kèm tài khoản owner. Không truy cập dữ liệu nghiệp vụ |
| `owner` (chủ đầu tư) | Có | Tất cả tòa | Mọi thứ trong tenant: tạo/sửa tòa, quản lý nhân viên, chọn kênh bán, xem và khôi phục booking đã xóa |
| `manager` (quản lý tòa) | Có | Tòa được gán | Thêm/sửa phòng, kênh phòng đang bán, link iCal; booking |
| `staff` (lễ tân) | Có | Tòa được gán | Xem lịch, tạo/sửa/xóa booking, đánh dấu đã khóa lịch kênh khác, đánh dấu đã xử lý cảnh báo |

Quyền trên từng tòa được gán (`user_property_access.access`):
- `edit` (vận hành): làm được mọi việc của vai trò trên tòa đó.
- `view` (chỉ xem): thấy lịch và booking để tránh nhận trùng khách, không tạo/sửa được. Ghi thử → 403 *"Bạn chỉ có quyền xem tòa này"*. API trả cờ `readOnly` trên tòa, phòng và lịch để giao diện ẩn nút sửa.

Cài đặt:
- Phạm vi tòa: `AccessService.propertyScope(user)` trả `null` (owner, không giới hạn) hoặc danh sách `propertyId` (cả `edit` lẫn `view`). Thao tác ghi gọi `assertRoom/assertProperty/assertPropertyAccess(user, id, 'write')`.
- Dữ liệu ngoài phạm vi trả **404** (không phải 403) để không lộ sự tồn tại.
- Tạo hoặc sửa manager/staff bắt buộc gán ít nhất một tòa cùng tenant. Mỗi tòa có một mức quyền. Owner không tự khóa được tài khoản của mình.
- API sửa nhân viên không cho sửa tài khoản owner hoặc chuyển nhân viên thành owner. Thay đổi vai trò và tòa có hiệu lực ở yêu cầu API tiếp theo. Nhật ký ghi giá trị cũ và mới cùng giao dịch với thay đổi.
- Khóa user hoặc tenant có hiệu lực ngay ở request kế tiếp (guard tải lại user mỗi request).

Chủ đầu tư vào **Nhân viên → Sửa và phân tòa** để sửa họ tên, email đăng nhập, chuyển giữa vai trò quản lý tòa và lễ tân, hoặc thay đổi quyền từng tòa. Chọn **Không** để thu hồi quyền tại tòa đó. **Chỉ xem** vẫn cho phép xem báo cáo doanh thu của tòa. Thao tác này giữ nguyên mật khẩu và trạng thái khóa tài khoản.

## Xóa phòng

Chủ đầu tư vào **Tòa & phòng → chọn tòa → chọn phòng → Xóa phòng**. Nếu chỉ tạm ngừng nhận khách, chọn **Ngừng** trong danh sách phòng để có thể mở lại.

- Phòng còn booking hoặc lịch khóa chưa xóa có `checkOut > todayIso()` thì chưa thể xóa. Chủ đầu tư có thể mở từng mục trong hộp xác nhận để xử lý. Ngày trả phòng là hôm nay được tính là đã kết thúc.
- Phòng chưa từng có booking được xóa vĩnh viễn cùng các liên kết kênh và feed iCal của phòng.
- Phòng từng có booking, kể cả booking đã hủy hoặc đã chuyển phòng, được xóa mềm. Phòng biến mất khỏi danh sách phòng và lịch, tên phòng được dùng lại. Lịch sử booking và doanh thu vẫn được giữ. Không thể mở lại, tạo hay khôi phục booking vào phòng đã xóa.
- Máy chủ kiểm tra lại khi xác nhận. Nếu cách xóa thay đổi hoặc có lịch mới, yêu cầu bị từ chối. Nhật ký ghi người thực hiện, phòng, tòa và cách xóa trong cùng giao dịch.

## Booking

### Ngày
- Ngày lưu trú là chuỗi `YYYY-MM-DD`. Khoảng lưu trú là **`[checkIn, checkOut)`**: số đêm = `checkOut - checkIn`.
- Khách trả phòng ngày 10 thì khách khác nhận phòng ngày 10 được.
- "Hôm nay" luôn theo giờ Việt Nam (`todayIso()` trong `shared/src/dates.ts`).
- Tối đa 365 đêm một booking.

- Nhân viên nhập **ngày đến và ngày đi**, số đêm tự tính.
- Một booking là một phòng. Khách đặt nhiều phòng = nhiều booking dùng chung mã đặt phòng; chi tiết booking hiện "Cùng mã đặt phòng với: …". Không có đổi phòng giữa chừng: tách thành hai booking.

### Loại
- `reservation`: khách thật; bắt buộc có tên khách và kênh bán.
- `block`: khóa phòng (bảo trì, chủ dùng); không cần tên khách và kênh; tiền luôn 0; không tính doanh thu và không tính là phòng có khách.

### Không có trạng thái
Booking **không có trạng thái** (giữ chỗ, đã nhận phòng, đã trả phòng…): booking tồn tại là chiếm phòng. Khách hủy hoặc không đến thì **xóa** booking (kèm lý do), phòng được mở lại.

### Tiền
- Nhân viên chọn **nhập tổng tiền** (`rate_mode = 'total'`) hoặc **nhập giá mỗi đêm** (`per_night`). Với `per_night`, API tự tính `total_amount = nightly_rate × số đêm` (database cũng kiểm tra); đổi ngày thì tổng tự tính lại.
- `total_amount` là **số tiền chủ thực nhận** (với OTA: sau phí kênh). Báo cáo doanh thu chỉ dùng cột này.
- Chỉ nhập số tiền, **không theo dõi đã thanh toán hay chưa**.
- Ô nhập tiền chỉ nhận chữ số, tự thêm dấu chấm hàng nghìn khi gõ (gõ `2500000` hiện `2.500.000`).

### Sửa, xóa, khôi phục
- Mọi thao tác ghi vào `audit_logs` trong cùng transaction: ai, lúc nào, trường nào đổi từ gì sang gì. Nhật ký không sửa/xóa được (trigger database). Xem trong chi tiết booking → "Xem lịch sử thay đổi".
- **Chống sửa đè**: mỗi lần sửa gửi kèm `version` lúc mở form. Người khác đã sửa trước → 409 *"Booking vừa được người khác sửa…"*, giao diện tải lại bản mới nhất.
- **Xóa là xóa mềm** và cũng là cách hủy booking: lễ tân cũng xóa được (kèm lý do). Booking đã xóa ẩn khỏi lịch, danh sách, báo cáo và nhả phòng.
- Chủ đầu tư xem booking đã xóa ở mục **Booking đã xóa** và **khôi phục** được. Khôi phục bị từ chối (409) nếu phòng đã có booking khác trong những ngày đó, mã đặt phòng đã được nhập lại hoặc phòng đã bị xóa.

### Mã đặt phòng
- `externalRef` là mã đặt phòng của kênh (tự in hoa). Chỉ lưu khi booking có kênh.
- Cùng `(tenant, kênh, mã, phòng)` không tồn tại hai booking chưa xóa → 409 *"Mã đặt phòng này đã được nhập cho phòng này"*. Cùng mã ở phòng khác thì được (khách đặt nhiều phòng).

### Kênh bán
- Danh mục kênh do super_admin quản lý (`/admin/channels`): tên, mã, icon (chọn từ bộ có sẵn ở giao diện), màu, có phải OTA không. Mã kênh không đổi sau khi tạo; ẩn kênh thay vì xóa.
- Chủ đầu tư chọn kênh đang dùng ở mục **Kênh bán**. Booking mới chỉ chọn được kênh đã bật; booking cũ giữ kênh dù kênh sau đó bị tắt.
- Màu kênh dùng cho báo cáo và biểu tượng của các nguồn không có logo riêng. Trên lịch, logo nhận diện nguồn đặt phòng. Thanh booking chuyển sang xám từ ngày sau ngày trả phòng theo giờ Việt Nam.

### Nhắc khóa lịch trên kênh khác
Booking OTA đang được lễ tân nhập tay, nên sau khi nhận khách ở một kênh, lễ tân phải tự đóng ngày trên các kênh còn lại. MeStay nhắc việc này:
- Mỗi phòng khai báo **kênh đang đăng bán** (trang phòng → "Kênh đang đăng bán").
- Khi tạo booking (cả khóa phòng), API tạo danh sách "cần khóa lịch" gồm mọi kênh phòng đang bán, trừ kênh của chính booking. Booking đã qua ngày đi thì không cần.
- Đổi phòng, ngày hoặc kênh → danh sách tạo lại từ đầu (ngày mới phải khóa lại).
- Lễ tân bấm từng kênh trong chi tiết booking khi đã khóa xong (ghi người và giờ khóa, có nhật ký).
- Lịch hiện chấm vàng trên booking còn kênh chưa khóa; trang Tổng quan liệt kê các booking này.
- Chưa có nhắc **mở lại** ngày trên kênh khác khi booking bị xóa (`reopened_at` để dành).

### Booking kéo về từ iCal (khi bật đồng bộ)
- Có `externalUid` → `imported = true`.
- Không sửa được ngày và phòng (kênh quyết định); chỉ sửa thông tin khách, tiền, ghi chú, trạng thái.
- Lần đồng bộ sau chỉ cập nhật ngày và `externalSummary`, không ghi đè tên khách hay tiền do lễ tân nhập.

## Chống overbooking

Ba lớp:
1. **Database**: ràng buộc `bookings_no_overlap`; hai booking chưa xóa cùng phòng không giao nhau, kể cả khi tạo đồng thời. Vi phạm → 409 *"Phòng đã có booking trong khoảng ngày này"*.
2. **Quy trình** (hiện tại): lễ tân đóng ngày trên các OTA còn lại sau mỗi booking; MeStay nhắc qua [danh sách khóa lịch](#nhắc-khóa-lịch-trên-kênh-khác).
3. **Đồng bộ iCal** (đang tắt): xem mục dưới.

## Doanh thu và báo cáo

- **Doanh thu tính theo đêm**: `totalAmount` của mỗi booking chia đều cho số đêm; mỗi đêm cộng vào ngày của đêm đó. Booking 30/1 → 2/2 được chia vào cả tháng 1 và tháng 2.
- Chỉ tính `kind = 'reservation'` chưa xóa.
- Doanh thu theo kênh dùng tên và màu kênh trong `sales_channels`.
- **Đêm phòng sẵn có** = số phòng đang hoạt động (trong phạm vi) × số ngày của khoảng.
- **Công suất (occupancy)** = đêm đã bán / đêm sẵn có.
- **ADR** = doanh thu / đêm đã bán (làm tròn).
- Booking OTA nhập tay phải nhập số tiền chủ thực nhận thì mới được tính. Chưa tự trừ hoa hồng OTA (`tenant_channels.commission_rate` để dành).
- Tổng quan hôm nay: khách đến (`checkIn = hôm nay`), khách đi (`checkOut = hôm nay`), đang ở (`checkIn ≤ hôm nay < checkOut`), chỉ tính reservation chưa xóa. Thêm: **booking chưa khóa lịch trên kênh khác** (chưa đến ngày đi).

## Đăng nhập và bảo mật

- Sai mật khẩu **5 lần liên tiếp** → khóa tài khoản **15 phút** (429). Đăng nhập đúng thì đếm lại từ 0.
- Một IP sai quá **20 lần trong 15 phút** → chặn đăng nhập từ IP đó (429), chống dò mật khẩu nhiều tài khoản.
- Mọi lần đăng nhập ghi vào `login_attempts`.
- IP lấy từ header `CF-Connecting-IP` (Cloudflare) nếu có, không thì `req.ip`. Header này giả được nếu gọi thẳng domain Railway; chỉ ảnh hưởng giới hạn theo IP, khóa theo tài khoản vẫn có hiệu lực.
- Đổi mật khẩu (đặt `password_changed_at`) làm mọi token cũ hết hiệu lực. **Chưa có** API đổi mật khẩu, refresh token, rate limit chung, helmet.
- Mỗi request ghi IP và trình duyệt vào nhật ký thao tác.

## Đồng bộ iCal (viết sẵn, đang tắt)

Bật bằng `ICAL_SYNC_ENABLED=true` (API) và `VITE_ENABLE_ICAL_SYNC=true` (web).

**Xuất** (MeStay → OTA): `GET /api/ical/rooms/<token>.ics?channel=<kênh>`
- Gồm mọi booking còn hiệu lực của phòng, ngày đi từ 7 ngày trước trở đi.
- `?channel=airbnb` (mã kênh) bỏ các booking **kéo về** từ chính Airbnb (tránh vòng lặp).
- Không chứa thông tin khách (`SUMMARY: MeStay - Not available`).

**Nhập** (OTA → MeStay): mỗi `ICAL_SYNC_INTERVAL_MINUTES` phút (mặc định 5):
- Chỉ xét sự kiện chưa kết thúc (`end > hôm nay`).
- Sự kiện mới → tạo booking; đổi ngày → cập nhật; biến mất khỏi lịch → xóa mềm booking với lý do *"Đã hủy trên <kênh>"* (nếu chưa qua ngày đi). Sự kiện xuất hiện lại thì booking được khôi phục (chỉ khi do đồng bộ tự xóa, không khôi phục booking nhân viên đã xóa).
- Ghi vào lịch bị trùng phòng:
  - Sự kiện loại `block` mới → bỏ qua (thường là chính booking của mình bị OTA chặn lại rồi xuất ngược về).
  - Còn lại → ghi `sync_conflicts`, gửi Telegram **một lần**, viền đỏ trên lịch, hiện ở Tổng quan.
- Cảnh báo tự đóng khi sự kiện ghi được vào lịch hoặc biến mất khỏi lịch OTA; lễ tân cũng có thể bấm "Đã xử lý".
- Phân loại `reservation`/`block` theo `SUMMARY` nằm trong `apps/api/src/ical/classify.ts`. **Chưa kiểm tra với lịch thật** của từng kênh.
- Link iCal trỏ vào mạng nội bộ bị chặn (`url-guard.ts`, chống SSRF cơ bản).

Giới hạn của iCal: OTA tự kéo lịch theo chu kỳ riêng (khoảng 30 phút đến vài giờ) nên vẫn có khoảng hở; iCal không có giá và tên khách; Booking.com chỉ hỗ trợ iCal cho chỗ nghỉ mỗi phòng một listing.
