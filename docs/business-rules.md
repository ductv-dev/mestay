# Quy tắc nghiệp vụ

## Phân cấp dữ liệu

**Tenant** (Home, ví dụ NM Home) → **Property** (tòa) → **Room** (phòng) → **Booking**.

Mỗi phòng có số phòng và thông tin riêng (tầng, sức chứa, giá gốc, wifi, mã cửa, máy giặt/sấy ở tầng nào, thông tin thêm tự do). Khách ngày và khách tháng dùng chung một lịch; tòa và phòng nhận hình thức nào được cài ở [Mô hình kinh doanh và hình thức cho thuê](#mô-hình-kinh-doanh-và-hình-thức-cho-thuê).

Ở Đà Nẵng thường một chủ đầu tư có nhiều tòa, mỗi tòa nhiều phòng. Hệ thống được thiết kế để nhiều chủ đầu tư cùng dùng (multi-tenant), dữ liệu tách theo `tenant_id`.

## Phân quyền

| Vai trò | Thuộc tenant | Phạm vi tòa | Được làm |
|---|---|---|---|
| `super_admin` | Không | — | Quản lý khách hàng, gói dịch vụ và gia hạn, tài khoản thuộc từng khách hàng và danh mục kênh. Không truy cập lịch, hợp đồng, booking hoặc báo cáo của khách hàng, trừ khi **đăng nhập thay để hỗ trợ** (có lý do, ghi nhật ký) |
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

### Quản trị tài khoản khách hàng

Trong **Quản trị hệ thống → Người dùng**, chọn khách hàng hoặc bấm **Người dùng** trên trang chi tiết khách hàng. Tìm theo họ tên, email hoặc vai trò. Trang này chỉ hiển thị tài khoản thuộc khách hàng đã chọn và tên các tòa dùng để phân quyền.

- **Thêm người dùng** hoặc **Sửa** cho phép gán chủ đầu tư, quản lý tòa hoặc lễ tân. Chủ đầu tư có quyền trên mọi tòa. Khi chuyển sang quản lý hay lễ tân, phải chọn ít nhất một tòa. Tài khoản quản trị hệ thống nằm ngoài phạm vi này.
- **Khóa** chặn đăng nhập và thu hồi các phiên cũ. **Mở khóa** cho đăng nhập lại, đồng thời xóa khóa tạm do nhập sai mật khẩu. Nếu khách hàng đang tạm ngưng thì người dùng vẫn chưa thể đăng nhập.
- **Đặt lại mật khẩu** yêu cầu nhập hai lần mật khẩu mới. Thao tác này thu hồi phiên, xóa khóa tạm và giữ nguyên trạng thái khóa thủ công. Gửi mật khẩu qua kênh riêng. Nhật ký chỉ ghi thao tác đặt lại, không lưu mật khẩu hay mã băm.
- **Xóa** thu hồi quyền tòa và phiên đăng nhập, ẩn tài khoản khỏi danh sách và giải phóng email. Booking và nhật ký vẫn giữ liên kết với tài khoản cũ. Tạo lại cùng email sẽ có ID mới.
- Khi khóa, xóa hoặc đổi vai trò của chủ đầu tư đang hoạt động cuối cùng, giao diện cảnh báo trước khi lưu. Quản trị hệ thống vẫn có thể tạo chủ mới trong mục **Người dùng**.

## Gói dịch vụ

Super Admin quản lý ở **Quản trị hệ thống → Gói dịch vụ** và trang chi tiết của từng khách hàng.

- **Gói chỉ khác nhau ở giá và giới hạn**: số tòa, số phòng đang bán và số tài khoản đang hoạt động. Mọi tính năng dùng được ở mọi gói. Để trống giới hạn là không giới hạn. Super Admin tự tạo và sửa gói; sửa giới hạn áp dụng ngay cho mọi khách đang dùng gói. Gói **ngừng bán** không chọn được cho khách mới hoặc khi đổi gói, khách đang dùng vẫn giữ. Không xóa gói.
- **Hiện trên landing**: Super Admin chọn gói nào hiện ở trang Báo giá và mục Bảng giá của `mestay.io.vn` (mặc định không hiện). Chỉ gói đang bán mới hiện (`onLanding`); bỏ "Đang bán" thì bỏ luôn hiện trên landing. Landing chỉ thấy tên, mô tả, giá và giới hạn, không thấy số khách hàng. Landing lấy gói lúc build: lưu gói đang hoặc sắp hiện thì API gọi deploy hook để build lại sau 30 giây (gộp nhiều lần lưu liền nhau); chưa cấu hình hook thì bảng giá đổi ở lần deploy landing sau.
- **Giá trả theo năm** (không bắt buộc): giá mỗi tháng khi khách trả trước 12 tháng, không cao hơn giá tháng. Có gói bán theo năm thì landing hiện chọn **Theo tháng / Theo năm** và mức tiết kiệm (phần trăm làm tròn xuống, lấy mức cao nhất giữa các gói). Gói không có giá năm vẫn hiện giá tháng kèm "Chỉ thanh toán theo tháng".
- **Gói đề xuất**: nhiều nhất một gói, phải đang hiện trên landing. Landing làm nổi bật gói này (nhãn "Đề xuất", viền sáng) và chọn sẵn. Chọn gói khác làm đề xuất thì gói cũ tự thôi; ngừng bán hoặc bỏ hiện trên landing thì bỏ luôn đề xuất.
- **Cách đếm** (giống `countUsage`): tòa chưa xóa (kể cả tòa tạm dừng); phòng đang bán trong tòa đang hoạt động; tài khoản đang hoạt động chưa xóa (gồm cả chủ).
- **Kiểm tra khi thêm**: tạo tòa, tạo phòng (kể cả tạo nhiều phòng), mở lại phòng hoặc tòa có phòng, tạo hoặc mở khóa tài khoản. `PlanLimits.within` khóa dòng tenant (`FOR NO KEY UPDATE`, luôn khóa trước tòa), đếm trước và sau khi ghi trong cùng giao dịch và chỉ từ chối khi vượt giới hạn **và** tăng so với trước. Khách đang vượt sau khi hạ gói vẫn xem, sửa, tạm dừng được, chỉ không thêm được.
- **Thời hạn**: `expires_on` là ngày cuối được dùng (đến hết ngày, giờ Việt Nam); không có thì không hết hạn. Trạng thái theo `subscriptionState`:
  - *Đang dùng*; *Dùng thử* khi `is_trial`; *Sắp hết hạn* khi còn dưới 14 ngày.
  - *Quá hạn*: 7 ngày sau ngày hết hạn vẫn dùng bình thường, có thông báo cho mọi người trong Home.
  - *Chỉ xem*: từ ngày thứ 8 sau ngày hết hạn. API chặn mọi request ghi của người dùng trong Home, trừ đăng xuất, thu hồi phiên và khóa tài khoản nhân viên (để chủ vẫn cắt quyền người đã nghỉ). Dữ liệu không bị xóa.
- **Nhắc gia hạn**: chủ đầu tư thấy thông báo từ 14 ngày trước hạn (dùng thử: từ 7 ngày). Khi quá hạn hoặc chỉ xem, mọi người trong Home thấy thông báo. Chủ xem gói và mức dùng trong **Hồ sơ Home**.
- **Gia hạn** ghi nhận khoản khách đã trả (chưa thanh toán trực tuyến): chọn gói, số tháng, số tiền (mặc định giá × số tháng; trả đủ năm như 12, 24, 36 tháng và gói có giá năm thì dùng giá năm, xem `renewalAmount`), hình thức và ngày thu. Kỳ mới nối tiếp ngày hết hạn cũ, kể cả khi đang quá hạn; nếu đã chỉ xem hoặc chưa có hạn thì tính từ hôm nay (`renewalPeriod`). Gia hạn bỏ trạng thái dùng thử.
- **Điều chỉnh** đổi gói, ngày hết hạn hoặc dùng thử mà không thu tiền (tặng thêm ngày, đổi gói giữa kỳ, sửa lần ghi nhầm), bắt buộc ghi lý do.
- **Hủy lần gia hạn** ghi nhầm cần lý do; khoản đó không tính doanh thu nhưng ngày hết hạn không tự lùi, dùng điều chỉnh nếu cần.
- **Tạm ngưng** khách hàng bắt buộc ghi lý do, hiện trên trang chi tiết. Mọi tài khoản của khách bị chặn ở request kế tiếp.
- Mọi lần tạo khách, gia hạn, điều chỉnh, hủy và sửa gói ghi vào `tenant_subscriptions` và nhật ký (`entityType` `subscription` hoặc `plan`).
- **Tổng quan** (trang đầu của Super Admin): số khách theo trạng thái gói (khách tạm ngưng đếm riêng), danh sách cần nhắc gia hạn (sắp hết hạn, quá hạn, chỉ xem, dùng thử còn dưới 14 ngày), khách theo gói, tiền thu từ gia hạn 12 tháng gần nhất theo ngày thu (không tính lần đã hủy) và các lần thu gần đây. *Ước tính mỗi tháng* là tổng giá gói của khách trả phí: có ngày hết hạn, không dùng thử, chưa chỉ xem, không tạm ngưng; khách không hết hạn không tính.

## Hồ sơ Home

- Super Admin chọn **Tạo Home và tài khoản chủ** trong **Người dùng** hoặc **Thêm khách hàng** trong **Khách hàng**. Mã khách hàng là duy nhất. Có thể gợi ý tên để chủ xác nhận. Chọn gói và thời hạn: dùng thử 14 ngày (mặc định), đến một ngày cụ thể hoặc không hết hạn.
- Trong lần đăng nhập đầu, chủ phải lưu tên Home và điện thoại liên hệ. Email, địa chỉ và logo tùy chọn. Nhân viên chờ chủ hoàn tất hồ sơ. API kiểm tra trạng thái này ở mỗi request.
- Chủ chỉnh sửa trong **Hồ sơ Home**. Tất cả tài khoản cùng Home dùng chung tên và logo. Thêm tài khoản vào Home đã thiết lập không yêu cầu khai lại. Các Home có trước migration 0012 vẫn dùng bình thường.
- Khi thêm hoặc sửa tòa, chủ có thể điền **Mô tả** để giới thiệu vị trí, tiện ích hoặc đặc điểm riêng của tòa. Nội dung này không giới hạn việc nhận khách theo ngày hay tháng; việc đó cài ở [Mô hình kinh doanh và hình thức cho thuê](#mô-hình-kinh-doanh-và-hình-thức-cho-thuê).

## Quản lý tòa và tạo phòng

- Chủ đầu tư có thể **Tạm dừng tòa** rồi **Mở lại tòa**. Khi tạm dừng, tòa ẩn khỏi lịch phòng, ngừng nhập iCal và không nhận lượt thuê mới, khôi phục lịch hay gia hạn. Vẫn xử lý được khách đang ở, trả sớm, hồ sơ, nhắc hạn và thu tiền. Khi mở lại, phòng đã tạm dừng riêng vẫn tạm dừng.
- **Xóa tòa** chỉ dành cho chủ đầu tư. Cần xử lý hết lịch đang ở, lịch sắp tới (kể cả khóa phòng) và các kỳ chưa thu của hợp đồng chưa hủy. Tòa và các phòng được xóa mềm, tên được dùng lại, quyền nhân viên trên tòa được thu hồi. Chủ vẫn xem được lịch sử booking, hợp đồng và doanh thu.
- Trong **Tòa & phòng → chọn tòa → Tạo hàng loạt**, chủ hoặc quản lý có quyền vận hành nhập tiền tố (có thể để trống), tầng bắt đầu, số tầng và số phòng mỗi tầng. Tầng từ 1 đến 99, mỗi tầng từ 1 đến 99 phòng. Số thứ tự phòng có hai chữ số. Ví dụ tầng 1 có P101–P105, tầng 10 có P1001–P1005. Xem trước và bỏ qua tên đã có trong tòa, kể cả phòng tạm dừng.

## Mô hình kinh doanh và hình thức cho thuê

Mỗi tòa có một **mô hình kinh doanh** và các **hình thức cho thuê** đang bật. Chủ đầu tư chọn khi **Thêm tòa** hoặc trong **Sửa thông tin tòa**.

| Mô hình | Bật sẵn |
|---|---|
| Căn hộ dịch vụ (mặc định, gồm các tòa có từ trước) | Thuê ngày và thuê tháng |
| Homestay | Thuê ngày |
| Homestay theo giờ | Thuê ngày và thuê giờ |
| Khách sạn | Thuê ngày |
| Nhà trọ | Thuê tháng |

- Mô hình chỉ để gợi ý: đổi mô hình thì biểu mẫu chọn lại hình thức mặc định của mô hình đó, chủ vẫn bật/tắt từng hình thức trước khi lưu. Tòa phải bật ít nhất thuê ngày hoặc thuê tháng.
- **Thuê giờ** phải bật cùng thuê ngày và dùng chung phòng nhận thuê ngày (bật thuê giờ thì biểu mẫu tự bật thuê ngày, tắt thuê ngày thì tắt luôn thuê giờ). Xem [Thuê giờ và combo](#thuê-giờ-và-combo).
- **Tắt một hình thức** chỉ được khi tòa không còn lượt thuê đó đang ở hoặc sắp tới (với thuê tháng: cả kỳ thuê chưa thu của hợp đồng chưa hủy). Nếu còn, API trả 409 và chủ cần xử lý trước. Bật thêm thì luôn được.
- Khi tòa bật cả hai hình thức, **Sửa phòng** cho chọn phòng nhận *Thuê ngày và tháng* (mặc định), *Chỉ thuê ngày* hoặc *Chỉ thuê tháng*. Tòa chỉ bật một hình thức thì mọi phòng theo tòa, cài đặt riêng của phòng được giữ để dùng lại khi tòa bật lại cả hai.
- Quy tắc áp dụng khi **tạo, khôi phục hoặc chuyển phòng** một lượt thuê: booking ngày cần phòng nhận thuê ngày, hợp đồng tháng cần phòng nhận thuê tháng, lượt thuê giờ cần tòa bật thuê giờ và phòng nhận thuê ngày. Booking và hợp đồng đã có vẫn sửa, đổi ngày, gia hạn và thu tiền như cũ. **Khóa phòng** dùng được ở mọi phòng. Booking kéo về từ iCal luôn được ghi để không mất lịch thật trên OTA.
- Database kiểm tra quy tắc này trong trigger ghi lịch (cùng chỗ kiểm tra tòa/phòng tạm dừng), nên hai người thao tác cùng lúc cũng không lọt. Lỗi trả về: *"Phòng này không nhận thuê ngày…"*, *"…không nhận thuê tháng…"* hoặc *"…không nhận thuê giờ…"*.
- Giao diện chỉ đưa ra những gì phòng nhận: ô trống trên **Lịch phòng** chỉ hiện nút hình thức phòng nhận (luôn có **Khóa phòng**); biểu mẫu booking ngày và hợp đồng tháng chỉ liệt kê phòng phù hợp; trang phòng chỉ hiện nút **Thuê ngày**/**Thuê tháng** tương ứng; **Tìm phòng trống** gắn nhãn *Chỉ thuê ngày*/*Chỉ thuê tháng* và ghi vào tin nhắn gửi khách.
- **Menu**: mục **Booking** và **Kênh bán** chỉ hiện khi có ít nhất một tòa (trong phạm vi được xem) bật thuê ngày (lượt thuê giờ cũng nằm trong **Booking**); **Thuê tháng** chỉ hiện khi có tòa bật thuê tháng. Lúc chưa tải xong danh sách tòa, menu hiện đủ để không ẩn nhầm. Trang chi tiết tòa cũng ẩn lối tắt và thẻ *Hợp đồng cần thu* của hình thức tòa không dùng.

### Chọn tòa và phòng

Khi đặt phòng theo ngày, khóa phòng hoặc tạo hợp đồng tháng, chọn **Tòa** trước rồi chọn **Phòng** trong tòa đó. Danh sách chỉ cho chọn tòa có phòng đang hoạt động, nhận hình thức thuê đang tạo (khóa phòng: mọi phòng) và bạn có quyền vận hành. Đổi tòa sẽ bỏ lựa chọn phòng cũ, kể cả khi hai tòa có phòng trùng tên.

Mở từ ô lịch hoặc trang chi tiết phòng sẽ điền sẵn cả tòa và phòng. Khi tạo mới từ **Lịch phòng**, **Booking** hoặc **Thuê tháng**, biểu mẫu chọn sẵn tòa đang lọc nếu hợp lệ, hoặc tự chọn khi chỉ có một tòa đủ điều kiện.

## Xóa phòng

Chủ đầu tư vào **Tòa & phòng → chọn tòa → menu ⋯ của phòng → Xóa phòng**. Nếu chỉ tạm ngừng nhận khách, chọn **Tạm dừng phòng** để có thể mở lại.

- Phòng còn booking hoặc lịch khóa chưa xóa có `checkOut > todayIso()` thì chưa thể xóa. Chủ đầu tư có thể mở từng mục trong hộp xác nhận để xử lý. Ngày trả phòng là hôm nay được tính là đã kết thúc.
- Phòng chưa từng có booking được xóa vĩnh viễn cùng các liên kết kênh và feed iCal của phòng.
- Phòng từng có booking, kể cả booking đã hủy hoặc đã chuyển phòng, được xóa mềm. Phòng biến mất khỏi danh sách phòng và lịch, tên phòng được dùng lại. Lịch sử booking và doanh thu vẫn được giữ. Không thể mở lại, tạo hay khôi phục booking vào phòng đã xóa.
- Máy chủ kiểm tra lại khi xác nhận. Nếu cách xóa thay đổi hoặc có lịch mới, yêu cầu bị từ chối. Nhật ký ghi người thực hiện, phòng, tòa và cách xóa trong cùng giao dịch.

## Hồ sơ lưu trú và nhắc hạn

Khi mở lượt thuê tháng, chọn **Thông tin khách** để xem liên hệ và quản lý giấy tờ cá nhân, hoặc **Đăng ký lưu trú** để xem các mốc đăng ký và visa. Mỗi mục lưu riêng, không thay đổi đơn giá hay kỳ thu. Khi tạo hợp đồng hoặc nhập booking ngày, hai mục này nằm trong biểu mẫu và được lưu cùng lượt ở.

- Trong **Thông tin khách**, chọn **Thêm hồ sơ khách**, nhập tên và chọn quốc tịch. Có thể tải CCCD hai mặt hoặc hộ chiếu trước khi đăng ký lưu trú. Hồ sơ thuộc về từng người trong lượt ở.
- Trong **Đăng ký lưu trú**, nhập ngày đăng ký và hạn tạm trú cho khách Việt Nam. Với khách nước ngoài, nhập ngày đăng ký, hạn lưu trú, số visa, ngày hết hạn và ảnh visa. Khi đăng ký lại, cập nhật ngày đăng ký và hạn mới.
- Khi khách được gia hạn hoặc cấp lại visa, chọn **Gia hạn visa**, nhập thông tin mới, tải ảnh mới, bấm **Áp dụng** rồi lưu. **Lịch sử visa** giữ số, hạn và ảnh các bản trước, mới nhất ở trên. Nhắc hạn và bộ lọc chỉ xét visa hiện tại. Gia hạn visa giữ nguyên ngày đăng ký và hạn lưu trú.
- Dùng **Sửa visa** để chỉnh thông tin nhập nhầm. Thao tác này không tạo lịch sử. Đóng biểu mẫu mà không lưu sẽ giữ nguyên dữ liệu cũ.

Chủ và người có quyền vận hành tại tòa được mở giấy tờ. Nhân viên chỉ xem và Super Admin không được mở. Khi xem ảnh, **Chia sẻ** gửi tệp ảnh qua menu của thiết bị, **Tải về** lưu tệp WebP. Nếu trình duyệt chưa hỗ trợ chia sẻ tệp, hãy tải ảnh về để gửi. MeStay không tạo liên kết công khai.

Khi chọn ảnh mới hoặc thay ảnh, MeStay mở **Chỉnh ảnh** ngay trên thiết bị. Ban đầu ảnh được giữ trọn. Kéo các góc để cắt tự do hoặc chọn khung vuông, khung thẻ (giấy tờ). Có thể xoay trái/phải từng 90°, dùng hai ngón tay hoặc thanh trượt để phóng, rồi kéo để căn ảnh. **Đặt lại** quay về ảnh ban đầu. Bấm **Xem trước** để kiểm tra, nhất là các góc và dòng chữ trên giấy tờ.

**Dùng ảnh này** tải lên bản đã chọn. **Hủy** đóng trình chỉnh mà không tải tệp lên hay thay ảnh hiện có. Khi lỗi tải lên, giữ vùng cắt để thử lại. Cần lưu hồ sơ Home, booking hoặc hợp đồng để áp dụng thay đổi.

Ảnh đi theo booking khi chuyển tòa. Các quy tắc sau áp dụng cho từng ảnh CCCD, hộ chiếu và visa, kể cả ảnh trong lịch sử visa.

- Khi thay hoặc gỡ ảnh, ảnh cũ bị chặn đọc ngay sau khi lưu và được đưa đi xóa khỏi kho. Logo cũng tuân theo quy tắc này.
- Xóa booking ngày, hủy hợp đồng tháng hoặc hủy qua iCal sẽ xóa vĩnh viễn các ảnh giấy tờ. Khôi phục lịch giữ lại thông tin lưu trú bằng chữ. Cần tải lại ảnh nếu vẫn còn trong hạn lưu.
- Với lượt thuê kết thúc bình thường hoặc trả sớm, ảnh tự hết hạn từ 0 giờ Việt Nam vào ngày tròn **6 tháng lịch sau ngày trả phòng**. Nếu tháng đích thiếu ngày, lấy ngày cuối tháng. Ví dụ trả ngày 31/08/2026 thì ảnh hết hạn ngày 28/02/2027. Gia hạn trước mốc này dời hạn lưu theo ngày trả mới. Gia hạn muộn không khôi phục ảnh đã hết hạn.
- Chỉ xóa ảnh, giữ hồ sơ khách dạng chữ, các mốc nhắc hạn, hóa đơn và lịch sử thanh toán. Logo dùng chung của Home không phụ thuộc ngày khách trả phòng.

**Tổng quan → Nhắc hạn** cho phép lọc theo loại và mở trực tiếp booking hoặc hợp đồng. Ngày tính theo giờ Việt Nam.

- Hợp đồng sắp hết hạn tính từ 7 ngày trước ngày cuối tính tiền đến hết ngày đó.
- Trên **Lịch phòng**, thanh thuê tháng chuyển tím khi sắp hết hạn, vàng từ 3 ngày trước kỳ thu đến ngày đến hạn, cam khi trễ 1–6 ngày và đỏ từ ngày trễ thứ 7. Khi có cả hai mốc, ưu tiên màu tím cho đến ngày đến kỳ. Từ ngày đến kỳ, ưu tiên màu của kỳ cần xử lý. Thanh ngắn rút gọn nhãn.
- Lịch lấy kỳ cần xử lý sớm nhất, kể cả kỳ trước khoảng ngày đang xem. Nhãn phân biệt chưa chốt kỳ, chờ xác nhận và khách chậm trả. Hóa đơn đã tất toán, đã thu đủ sau khi trừ cọc, tiền dư và các lần thu trước hoặc cần hoàn tiền không báo trễ. Sau ngày trả phòng, thanh chuyển về màu lịch sử. Thuê ngày và khóa phòng giữ màu cũ.
- Tiền phòng nhắc từ 3 ngày trước hạn mỗi hóa đơn thuê tháng: ngày bắt đầu với hóa đơn nhận phòng, ngày cuối kỳ với các kỳ khác. Kỳ quá hạn vẫn được nhắc đến khi thu hoặc hủy hợp đồng. Bộ lọc **Sắp đến kỳ** và **Sắp hết hạn** nằm ở trang **Thuê tháng**.
- Visa, đăng ký lưu trú và tạm trú được nhắc trước 7 ngày nếu khách đang ở và hạn đã nhập sớm hơn ngày trả phòng. Khi quá hạn vẫn nhắc đến khi cập nhật hoặc trả phòng. Bỏ trống ngày hết hạn thì không có nhắc hạn tương ứng. Đây là nhắc việc trên giao diện, nhân viên tự liên hệ khách và thực hiện thủ tục bên ngoài.

## Khách lưu trú

Trang **Khách lưu trú** mặc định hiển thị người đang ở. Lọc theo trạng thái, tòa, phòng, tên, điện thoại, hạn visa, hạn đăng ký hoặc thông tin còn thiếu. Tên có thể tìm không dấu. Khách quay lại có một lượt riêng cho mỗi booking. Chọn khách để mở booking hoặc hợp đồng tương ứng. Chỉ chủ và nhân viên vận hành tòa được xem thông tin đăng ký. Trang tổng hợp không trả số visa hay ảnh. Không tính lịch khóa và booking đã xóa.

## Chế độ xem và sắp xếp

Trong **Tòa & phòng**, danh sách phòng của từng tòa, **Booking**, **Thuê tháng** và **Khách lưu trú**, dùng hai nút **Xem dạng danh sách** và **Xem dạng lưới** để đổi cách hiển thị. Bộ lọc và thứ tự sắp xếp được giữ khi chuyển chế độ. Trình duyệt nhớ lựa chọn riêng cho từng tài khoản và từng mục. Các tòa dùng chung tùy chọn xem phòng.

Bấm tên cột để sắp xếp tăng, giảm hoặc trở về thứ tự ban đầu. Danh sách dạng thẻ có hộp chọn sắp xếp. Giá trị trống luôn nằm cuối.

## Thuê tháng

1. Bấm ô trống trên **Lịch phòng** và chọn **Thuê ngày**, **Thuê tháng** hoặc **Khóa phòng** (chỉ hiện hình thức phòng nhận). Biểu mẫu giữ sẵn phòng và ngày đã chọn. Cũng có thể bắt đầu từ trang chi tiết phòng.
2. Trong **Thuê tháng → Tạo hợp đồng**, chọn tòa và phòng, nhập họ tên, điện thoại, WhatsApp nếu có, tổng số người ở và hồ sơ từng người. Tổng số người có thể lớn hơn số hồ sơ đã nhập. Ghi chỉ số điện (và chỉ số nước nếu tính nước theo đồng hồ) lúc bàn giao, đơn giá theo tháng và tiền cọc (mặc định bằng một tháng tiền phòng). Nếu tòa đã đặt [đơn giá mặc định](#đơn-giá-khoản-phí-khác-và-nước-theo-đồng-hồ), biểu mẫu điền sẵn điện, nước, dịch vụ và các khoản phí khi chọn phòng, cho đến khi người dùng tự sửa đơn giá. Chọn ngày bắt đầu rồi nhập số tháng và ngày lẻ, hoặc chọn thẳng ngày kết thúc.
3. Mỗi hợp đồng chiếm một khoảng `[checkIn, checkOut)` trên lịch chung, kể cả khi có nhiều kỳ thu. Lịch tháng, đặt theo ngày và khóa phòng dùng chung ràng buộc chống trùng và nhắc khóa lịch OTA. Quyền sửa theo tòa áp dụng cả với thao tác thu tiền.
4. Kỳ thuê tính cả ngày đầu và ngày cuối ghi trên hóa đơn. Khách vào 09/08, thuê hai tháng có các kỳ 09/08–08/09 và 09/09–08/10, trả phòng 09/10. Tháng ngắn lấy ngày cuối tháng làm mốc bắt đầu kỳ sau nếu không có ngày tương ứng. Từ ngày cuối kỳ theo giờ Việt Nam (hóa đơn nhận phòng từ ngày bắt đầu), **Tổng quan** và bộ lọc **Cần thu** hiển thị các kỳ chưa thu, kể cả khi hợp đồng hết hạn.
5. **Nhập số điện** theo thứ tự kỳ. Chỉ số đầu là chỉ số bàn giao hoặc chỉ số cuối kỳ trước. Số điện cuối phải lớn hơn hoặc bằng số đầu. Kỳ tính nước theo đồng hồ nhập thêm số nước cuối kỳ theo cùng quy tắc. Muốn chỉnh chỉ số đã nhập, mở **Sửa hóa đơn** ở kỳ ghi sai.
6. **Gia hạn** cộng từ ngày trả cũ, kể cả khi hợp đồng đã hết hạn (chọn **Tất cả hợp đồng**). Nhập 0 tháng và số ngày cần thêm để gia hạn theo ngày. Có thể đặt đơn giá cho riêng thời gian gia hạn. Gia hạn sau kỳ lẻ lấy ngày trả cũ làm mốc mới. Hợp đồng thu trước cộng tiền phòng kỳ gia hạn đầu tiên vào hóa đơn cuối kỳ hiện tại. Nếu đã lập hóa đơn trả phòng nhưng chưa thu hoặc hoàn tiền, chọn **Gia hạn và thay hóa đơn**. MeStay giữ nguyên cọc đến ngày trả mới, giữ tiền dư kỳ trước và các khoản điện, nước, dịch vụ đã chốt, bỏ phụ phí trả phòng. Hóa đơn mới có mã mới và ở trạng thái **Chưa gửi**. Gửi hóa đơn mới cho khách xác nhận kể cả khi khách đã xác nhận bản cũ. Nếu đã thu một phần, cần hoàn tác các lần thu đó trước khi thay hóa đơn rồi ghi nhận lại. Nếu đã tất toán, kỳ gia hạn có hóa đơn nhận phòng mới gồm tiền phòng và cọc mới. **Trả phòng sớm** chọn kỳ trả và số ngày ở, giữ các kỳ trước ngày trả kể cả đã thu và bỏ phần còn lại. Chọn được kỳ đã lập hóa đơn nhưng chưa thu: hóa đơn đó bị hủy, chốt lại điện và lập hóa đơn mới. Không cắt được kỳ đã thu hoặc thu một phần, hoàn tác đã thu trước. Sau khi trả sớm, nút đổi thành **Đổi ngày trả**: dời ngày trả sớm hơn hoặc muộn hơn (tối đa tới cuối kỳ đó) khi hóa đơn trả phòng chưa thu, hoặc sau khi hoàn tác đã thu. Ở thêm sang kỳ sau thì dùng **Sửa hợp đồng** hoặc **Gia hạn**. Kỳ bị rút ngắn chọn tính nước và dịch vụ theo ngày (số ngày/30) hoặc đủ tháng. Khoản phí khác theo lựa chọn của dịch vụ. Nước theo đồng hồ tính theo số m³ đã dùng nên không cần chọn. **Hủy hợp đồng** chỉ áp dụng khi chưa lập hóa đơn, xóa mềm và cho phép chủ đầu tư khôi phục.
7. **Đổi ngày kết thúc**: mở **Sửa hợp đồng**, chỉ sửa ngày trả phòng ở mục **Ngày hợp đồng**. MeStay giữ nguyên các hóa đơn trước ngày mới, kể cả đã gửi và đã thu, theo cùng quy tắc với trả phòng sớm. Ngày sớm hơn bỏ các kỳ từ ngày mới. Ngày muộn hơn kéo kỳ cuối đã trả sớm về đủ tháng rồi thêm kỳ theo ngày mốc cũ và đơn giá trong biểu mẫu (khác **Gia hạn**, vốn lấy ngày trả cũ làm mốc mới sau kỳ lẻ). Hợp đồng thu trước thay hóa đơn trả phòng chưa thu hoặc mở hóa đơn nhận phòng mới như khi gia hạn. Hóa đơn chưa thu bị đổi sẽ bị hủy, biểu mẫu báo số hóa đơn và hỏi xác nhận. Không cắt được kỳ đã thu.
8. **Sửa ngày nhập nhầm**: mở **Sửa hợp đồng**, sửa ngày bắt đầu (có thể kèm ngày trả phòng) ở mục **Ngày hợp đồng**. Nếu hợp đồng có các lần thu trước hoặc từng phần, hoàn tác các lần đó trước khi đổi ngày. Khi lưu, MeStay bỏ toàn bộ kỳ thu cũ, kể cả hóa đơn đã gửi và đã thu, rồi lập lại các kỳ từ ngày mới theo đơn giá mặc định. Khoản đã thu bị gỡ khỏi đối soát, cần lập hóa đơn, gửi khách và ghi nhận thu lại. Giá riêng từng kỳ và chỉ số điện đã chốt bị bỏ, chỉ số điện ban đầu sửa được cùng lúc. Hợp đồng thu trước giữ cách thu và số cọc của hóa đơn nhận phòng. Hợp đồng đã ghi nhận cọc và tiền phòng thu bên ngoài trở về thu cuối kỳ, cần ghi nhận lại. Biểu mẫu cảnh báo số hóa đơn sẽ hết hiệu lực và hỏi xác nhận trước khi lưu. Nhật ký lưu bản chụp các kỳ đã bỏ. Không đổi ngày được khi tòa hoặc phòng đang tạm dừng. Ngày mới trùng lịch phòng thì báo lỗi, không thay đổi gì.

### Đơn giá, khoản phí khác và nước theo đồng hồ

1. **Khoản phí khác** (gửi xe, internet, rác…) thêm trong mục đơn giá của hợp đồng, tối đa 10 khoản. Mỗi khoản có tên, số tiền và cách tính: **theo phòng** (cố định mỗi kỳ), **theo người** (nhân số người của kỳ) hoặc **theo số lượng** (nhân số lượng, ví dụ 2 xe). Khoản phí thu cùng điện nước ở hóa đơn cuối kỳ, không có trên hóa đơn nhận phòng. Kỳ lẻ chia theo ngày như phí dịch vụ.
2. **Cách tính nước** chọn theo phòng, theo người hoặc **theo đồng hồ (m³)**. Theo đồng hồ thì đơn giá là giá mỗi m³, tiền nước = (số cuối − số đầu) × đơn giá, không chia theo ngày như điện. Số nước đầu kỳ là số cuối của kỳ gần nhất có chỉ số nước, nếu chưa có thì là chỉ số nước ban đầu của hợp đồng.
3. Đổi sang tính nước theo đồng hồ giữa hợp đồng: mở **Sửa hợp đồng**, chọn **Theo đồng hồ (m³)** và nhập chỉ số nước hiện tại vào ô chỉ số nước ban đầu. Chỉ số này sửa được đến khi có hóa đơn đầu tiên tính nước theo đồng hồ.
4. **Đơn giá thuê tháng mặc định** của tòa: chủ đầu tư mở trang chi tiết tòa (tòa có bật thuê tháng), chọn **Đặt đơn giá** để nhập giá điện, cách tính và giá nước, phí dịch vụ và các khoản phí khác. Tiền phòng nhập theo từng hợp đồng. Đơn giá mặc định chỉ điền sẵn khi tạo hợp đồng mới. Hợp đồng đang chạy giữ đơn giá riêng.
5. Tên khoản phí do chủ đặt được in nguyên văn trên hóa đơn ở mọi ngôn ngữ. Muốn khách nước ngoài dễ hiểu, đặt tên hai thứ tiếng, ví dụ "Gửi xe / Parking".

### Thu tiền phòng trước và tiền cọc

1. Hợp đồng tạo mới thu tiền phòng trước. **Hóa đơn nhận phòng** đến hạn từ ngày bắt đầu, gồm tiền phòng kỳ đầu và tiền cọc, không tính điện nước. Hóa đơn cuối mỗi kỳ gồm điện, nước, dịch vụ đã dùng trong kỳ cộng tiền phòng kỳ sau.
2. Hóa đơn kỳ cuối là **quyết toán trả phòng**: không thu thêm tiền phòng, có thể cộng phụ phí hư hỏng, vệ sinh kèm diễn giải và trừ toàn bộ tiền cọc đang giữ. Phụ phí chỉ áp dụng ở hóa đơn này. Cần lập và thu hóa đơn nhận phòng trước khi lập quyết toán, thu xong mọi hóa đơn trước đó rồi mới ghi nhận quyết toán.
3. Nếu cọc lớn hơn chi phí quyết toán, chọn **Hoàn tiền**, chọn hoàn bằng tiền mặt hoặc chuyển khoản, nhập mã giao dịch hoặc ghi chú để đối soát. Chỉ xác nhận sau khi đã trả khách. Khoản hoàn hiện trong **Đối soát thu tiền** là số âm theo phương thức đã chọn.
4. Hợp đồng tạo trước khi có tính năng này vẫn thu tiền phòng cuối mỗi kỳ. Nếu khách đã trả cọc và tiền phòng bên ngoài MeStay, chọn **Ghi nhận cọc và tiền phòng đã thu bên ngoài**, chọn kỳ chưa lập hóa đơn đầu tiên đã nhận tiền phòng và nhập số cọc đang giữ. Các hóa đơn đã lập giữ nguyên, không ghi thu lần hai. Từ kỳ đã chọn, mỗi hóa đơn chỉ tính điện, nước, dịch vụ và tiền phòng kỳ tiếp theo. Khoản nhận bên ngoài không được cộng vào đối soát.

### Quyền thuê tháng

| Tài khoản | Xem hợp đồng và xuất hóa đơn | Quản lý hợp đồng, sửa điện hai kỳ, gửi, chốt, thu và hoàn tác đã thu | Đối soát thu tiền |
|---|---|---|---|
| Chủ đầu tư | Mọi tòa của chủ | Mọi tòa của chủ | Có |
| Quản lý hoặc lễ tân có quyền vận hành | Tòa được giao | Tòa được giao | Không |
| Quản lý hoặc lễ tân chỉ được xem | Tòa được giao | Không | Không |
| Quản trị hệ thống hoặc nhân viên không được giao tòa | Không | Không | Không |

### Sửa số điện khi đã nhập kỳ sau

Áp dụng như nhau cho số nước khi tính nước theo đồng hồ: đổi số nước cuối kỳ thì kỳ liền sau đã lập hóa đơn và tính nước theo đồng hồ được tính lại, kể cả khi số điện giữ nguyên. Nếu kỳ dùng số nước đó không phải kỳ liền sau (giữa hai kỳ có kỳ không tính theo đồng hồ), xóa hóa đơn các kỳ sau trước.

1. Mở hợp đồng, tìm kỳ ghi sai. Nếu kỳ này hoặc kỳ liền sau đã thu, chọn **Hoàn tác lần cuối** ở từng kỳ đã thu bị ảnh hưởng. Khoản thu sẽ được gỡ khỏi đối soát. Khi ghi nhận lại, nhập đúng thời điểm thực thu của từng khoản để đối soát vào đúng tháng; để trống thì tính theo lúc ghi nhận mới. Nếu chỉ chỉnh giá kỳ trước và giữ nguyên chỉ số, có thể để nguyên khoản thu kỳ sau.
2. Chọn **Sửa hóa đơn** ở kỳ ghi sai, nhập số cuối mới trong khoảng từ số đầu kỳ đến số cuối kỳ sau. Ví dụ thay số cuối ngày 08/09 từ 400 thành 410 thì kỳ 09/09–08/10 bắt đầu từ 410. Số cuối ngày 08/10 giữ nguyên. Mỗi kỳ giữ đơn giá, số người và giảm giá riêng.
3. Xem tổng cũ và mới rồi chọn **Cập nhật 2 hóa đơn**. Cả hai kỳ nhận mã hóa đơn mới và trở về **Chưa gửi**. Gửi lại cho khách xác nhận và ghi nhận lại các khoản đã nhận. Các kỳ xa hơn giữ nguyên. Nếu kỳ sau chưa có hóa đơn, hệ thống chỉ sửa kỳ hiện tại và lấy chỉ số mới khi lập kỳ sau.

### Gửi hóa đơn và đối soát

1. **Lập hóa đơn** sau khi nhập điện. Chọn tiếng Việt, Nga, Anh, Trung giản thể hoặc Hàn. Tải ảnh PNG, in hoặc lưu PDF, sao chép nội dung hoặc dùng nút chia sẻ nếu thiết bị hỗ trợ. Ảnh hóa đơn in logo Home ở góc trên nếu chủ đã tải logo trong **Hồ sơ Home** (chưa có logo thì để trống). Cuối hóa đơn và bản sao chép có dòng ghi hóa đơn được tạo bằng ứng dụng MeStay kèm `mestay.io.vn`.
2. Gửi hóa đơn cho khách qua ứng dụng nhắn tin, bấm **Đã gửi cho khách**. Khi khách phản hồi đồng ý, nhân viên bấm **Khách đã xác nhận → Chốt hóa đơn**. MeStay lưu thời điểm của từng bước. Sửa hóa đơn chưa thu sẽ tạo mã mới, cần gửi và xác nhận lại. Lập nhầm kỳ thì chọn **Xóa hóa đơn** để kỳ quay về chưa lập: bỏ chỉ số điện cuối kỳ, tổng tiền, mã hóa đơn và trạng thái gửi, xác nhận; giữ đơn giá và tiền khách trả trước. Kỳ lẻ lấy lại đơn giá tháng của hợp đồng cho các mục đã chia theo ngày, để lập lại không bị chia hai lần. Chỉ xóa được hóa đơn kỳ đã lập gần nhất, khi chưa thu đồng nào sau khi lập. Hóa đơn nhận phòng không xóa được, dùng **Sửa hóa đơn**. Hóa đơn đã gửi khách sẽ không còn hiệu lực. Nhật ký lưu bản cũ.
3. Trong **Thuê tháng → Phương thức thu**, chủ chọn tòa rồi **Thêm phương thức** để đặt tên riêng hoặc lưu tài khoản nhận. Chuyển khoản bắt buộc có ngân hàng, số tài khoản và tên người thụ hưởng. Muốn thay tài khoản, ngừng dùng thông tin cũ rồi thêm mới. Hóa đơn đã thu giữ thông tin lúc thu. Khi xuất hóa đơn chưa thanh toán, người có quyền vận hành có thể chọn một tài khoản để in cho khách.
4. **Thu tiền** cho phép chọn nhiều khoản trên cùng hóa đơn. Nhập số nhận từng khoản, thêm mã giao dịch hoặc ghi chú nếu cần. Chọn **Thêm khoản thu** để điền sẵn phần còn thiếu. Khi nhận ít hơn số cần thu, chọn **Xác nhận thu một phần** để giữ nợ. Nếu chỉ thiếu dưới 1.000 đ, bỏ chọn ô bỏ qua tiền lẻ để giữ nợ. Mở lại và chọn **Thu nốt** cho lần tiếp theo, kể cả sau hạn. Mỗi khoản thu là một giao dịch riêng, có thời điểm thực thu riêng theo giờ Việt Nam. Nhập đủ năm, ví dụ 2026. Để trống thời điểm nếu vừa nhận tiền. Thời điểm không được sớm hơn lần thu gần nhất hoặc ở tương lai. Khi tất toán bằng nhiều khoản, khoản muộn nhất là lần tất toán, các khoản trước được lưu như thu một phần nên chưa được đủ số cần thu. Lịch sử, biên nhận, tin nhắn gửi chủ và đối soát ghi đúng thời điểm từng giao dịch. Xem từng khoản trong **Lịch sử thanh toán**. Khi nhận phòng, cọc chỉ tính đang giữ sau khi tất toán hóa đơn nhận phòng. Tên người thu, tên nội bộ của phương thức và mã giao dịch chỉ hiển thị nội bộ. Nếu ghi nhầm, chọn **Hoàn tác lần cuối** ở kỳ tương ứng. Nhật ký giữ lịch sử thay đổi.
5. Trước khi tới ngày chốt điện, chọn **Thu trước tiền phòng** ở kỳ sắp tới. Tổng trả trước tối đa bằng tiền phòng sau giảm giá và khấu trừ dư kỳ trước. Đến kỳ vẫn nhập công tơ, tính điện nước rồi gửi hóa đơn đã trừ các khoản nhận trước. Khi khách trả đủ trước, chọn **Tất toán** sau xác nhận. Khoản nhận trước không làm đổi ngày đến hạn.
6. Từ ngày đến hạn, phần còn thiếu hiện vàng. Sau đủ 7 ngày hiện đỏ. Ví dụ hạn 08/09 thì từ 15/09 hiện đỏ. Cả hai trạng thái đều cho thu tiếp.
7. **Hoàn tác lần cuối** gỡ từng lần theo thứ tự ngược, giữ nguyên các lần trước. Mỗi giao dịch là một lần, kể cả khi nhập nhiều khoản trong cùng một lần lưu. Không đổi lịch làm mất khoản thu, sửa điện ảnh hưởng kỳ đã nhận tiền hay chuyển dư vào kỳ đã nhận tiền. Hoàn tác các lần bị ảnh hưởng trước. Hủy hợp đồng khi chưa lập hóa đơn cũng phải hoàn tác tiền trả trước.
8. Chủ chọn **Thuê tháng → Đối soát thu tiền** để lọc theo tháng thực thu ở Việt Nam, tòa, phương thức, tài khoản, mã hóa đơn, khách, phòng, mã giao dịch hoặc người thu. Từng lần thu vào đúng tháng nhận tiền. Lọc theo phương thức chỉ cộng các khoản khớp. Tổng thực thu đã trừ tiền trả lại và tiền hoàn cọc, bao gồm tiền dư nhận ở kỳ gốc. Báo cáo doanh thu vẫn chỉ tính tiền phòng sau giảm giá theo đêm ở.

### Sao chép tin nhắn gửi chủ

Sau khi ghi nhận thanh toán, chọn **Tin nhắn gửi chủ** ở đầu hợp đồng hoặc tại kỳ đã có giao dịch. MeStay điền tên phòng và tòa, khoảng ngày tính điện nước và tiền phòng, chi tiết chi phí, tổng sau khi trừ cọc và tiền dư nếu có, số đã nhận hoặc đã hoàn và phần còn thiếu. Mỗi lần thu ghi phương thức, số tiền và thời điểm theo giờ Việt Nam. Chuyển khoản chỉ hiện bốn số cuối tài khoản nhận khi có thông tin. Tin nhắn không kèm mã giao dịch hay ghi chú nội bộ.

Có thể sửa bản nháp, chẳng hạn thêm giải thích về tiền nước còn thiếu của tháng trước, rồi bấm **Sao chép tin nhắn** để dán vào ứng dụng nhắn tin. Bản nháp chỉ lấy số liệu của kỳ đã chọn. Sửa chữ hoặc số trong tin nhắn không tự tính lại tổng, không thay đổi hóa đơn và không ghi nhận thêm khoản thu.

### Bỏ qua tiền lẻ khi tất toán

- Sau khi khách xác nhận hóa đơn, nhập đúng số tiền thực nhận. Nếu còn thiếu từ 1 đến 999 đ và đã thu đủ cọc, MeStay chọn sẵn **Bỏ qua tiền lẻ**. Ví dụ hóa đơn 200.800 đ, khách chuyển 200.000 đ, bấm **Bỏ qua 800 ₫ và tất toán**. Muốn thu sau thì bỏ chọn ô này. Thiếu từ 1.000 đ trở lên vẫn ghi nhận thu một phần.
- Nếu đã ghi nhận thu một phần và chỉ còn tiền lẻ, chọn **Thu nốt → Bỏ qua tiền lẻ còn lại** rồi xác nhận. Không cần nhập thêm khoản thu. Chỉ áp dụng khi đã có tiền thực nhận. Thu trước khi lập hóa đơn không được bỏ qua tiền lẻ.
- Chi phí gốc và đơn giá không đổi. Lịch sử, biên nhận, tin nhắn gửi chủ và đối soát ghi riêng số đã bỏ qua. Chỉ cộng tiền thực nhận vào đối soát. **Hoàn tác lần cuối** gỡ cả phần bỏ qua khi tất toán và giữ nguyên các lần thu trước đó.

### Tiền dư

- Cần thu bằng tổng chi phí trừ dư kỳ trước, tiền cọc dùng khi quyết toán và các lần đã nhận, tối thiểu 0 đ. Nếu số dư đã đủ, sau khi khách xác nhận chọn **Tất toán** mà không nhập khoản thu mới.
- Dư đến 10.000 đ có thể chấp nhận chênh lệch. Dư trên 10.000 đ phải trả lại bằng tiền mặt hoặc chuyển toàn bộ phần dư sang kỳ liền sau của cùng hợp đồng. Ứng dụng chỉ ghi nhận việc trả lại tiền.
- Ví dụ hóa đơn 3.450.000 đ, khách chuyển khoản 2.000.000 đ và đưa tiền mặt 1.500.000 đ. Nếu trả lại 50.000 đ, đối soát tiền mặt là 1.450.000 đ. Nếu chuyển dư, kỳ này thực thu 3.500.000 đ và kỳ sau giảm số phải thu 50.000 đ.
- Chỉ chuyển được khi kỳ sau tồn tại và chưa thu. Nếu đã lập hóa đơn kỳ sau, chuyển hoặc hoàn tác tiền dư sẽ cấp lại mã và yêu cầu gửi khách xác nhận lại. Nếu đã thu kỳ sau, phải hoàn tác kỳ đó trước. Không được trả phòng sớm làm mất kỳ đang giữ tiền dư.

### Tính tiền

- Tổng = tiền phòng + (điện cuối − điện đầu) × đơn giá điện + nước + phí dịch vụ + khoản phí khác − giảm giá + tiền cọc (chỉ hóa đơn nhận phòng) + phụ phí hư hỏng và vệ sinh (chỉ quyết toán). Số cần thu trừ thêm tiền dư kỳ trước, khoản đã nhận và tiền cọc dùng khi quyết toán. Chỉ số điện, nước là số nguyên (kWh, m³). Tiền nước cố định theo phòng, nhân số người của kỳ, hoặc (nước cuối − nước đầu) × giá mỗi m³. Khoản phí khác lấy số tiền, nhân số người hoặc số lượng tùy cách tính. Giảm giá là số tiền VND. Không cho tổng âm.
- Kỳ lẻ chia từng khoản cố định (gồm đơn giá nước theo phòng hoặc theo người, dịch vụ, khoản phí khác, giảm giá) theo số ngày thực tế / số ngày của kỳ đủ tháng rồi làm tròn đến đồng, sau đó mới nhân số người hoặc số lượng. Điện và nước theo đồng hồ luôn theo số thực dùng.
- **Sửa hợp đồng** cập nhật các mục đơn giá hoặc số người vừa đổi cho mọi kỳ chưa lập hóa đơn. **Đặt giá kỳ này** đặt trước đơn giá theo tháng cho đúng một kỳ. Khi lập hóa đơn, có thể sửa trực tiếp số tiền của kỳ sau khi đã chia ngày. Các kỳ đã lập hóa đơn giữ riêng chỉ số, giá, số người và tổng tiền.
- Theo dõi khoản thu trước, thu từng phần và tất toán riêng theo kỳ. Ghi nhận thanh toán trong ứng dụng không thực hiện chuyển tiền.

## Booking

### Ngày
- Ngày lưu trú là chuỗi `YYYY-MM-DD`. Khoảng lưu trú là **`[checkIn, checkOut)`**: số đêm = `checkOut - checkIn`.
- Khách trả phòng ngày 10 thì khách khác nhận phòng ngày 10 được.
- "Hôm nay" luôn theo giờ Việt Nam (`todayIso()` trong `shared/src/dates.ts`).
- Biểu mẫu tạo booking ngày giới hạn 365 đêm. Hợp đồng tháng cho phép tối đa 3.660 ngày mỗi lần ký hoặc gia hạn.
- [Lượt thuê giờ](#thuê-giờ-và-combo) có giờ nhận, giờ trả là chuỗi giờ Việt Nam `YYYY-MM-DDTHH:mm` (không dùng `Date`). `checkIn` là ngày nhận, `checkOut` luôn là hôm sau do database tự tính, kể cả combo qua đêm; số đêm hiển thị là 0.

- Nhân viên nhập **ngày đến và ngày đi**, số đêm tự tính.
- Một booking là một phòng. Khách đặt nhiều phòng = nhiều booking dùng chung mã đặt phòng; chi tiết booking hiện "Cùng mã đặt phòng với: …". Không có đổi phòng giữa chừng: tách thành hai booking.

### Loại
- `reservation`: khách thật; bắt buộc có tên khách và kênh bán.
- `block`: khóa phòng (bảo trì, chủ dùng); không cần tên khách và kênh; tiền luôn 0; không tính doanh thu và không tính là phòng có khách.
- `monthly` giữ lịch cho hợp đồng thuê tháng, chỉ tạo và sửa qua nghiệp vụ thuê tháng.

### Không có trạng thái
Booking **không có trạng thái** (giữ chỗ, đã nhận phòng, đã trả phòng…): booking tồn tại là chiếm phòng. Khách hủy hoặc không đến thì **xóa** booking (kèm lý do), phòng được mở lại.

### Tiền
- Nhân viên chọn **nhập tổng tiền** (`rate_mode = 'total'`) hoặc **nhập giá mỗi đêm** (`per_night`). Với `per_night`, API tự tính `total_amount = nightly_rate × số đêm` (database cũng kiểm tra); đổi ngày thì tổng tự tính lại.
- Với booking ngày, `total_amount` là **số tiền chủ thực nhận** (với OTA, sau phí kênh). Booking ngày chỉ nhập số tiền, không theo dõi đã thanh toán hay chưa.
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

### Tìm phòng trống

Trang **Tìm phòng trống** (mở từ menu, nút trên Tổng quan và Lịch phòng) giúp trả lời khách hỏi phòng:

- Chọn ngày đến, ngày đi (hoặc chọn nhanh 1, 2, 3 đêm, 1 tuần, 1 tháng), số khách và tòa. Đổi ngày đến giữ nguyên số đêm.
- Phòng trống là phòng đang hoạt động trong tòa đang hoạt động, không có booking, hợp đồng thuê tháng hay khóa phòng chưa xóa nào giao với khoảng `[ngày đến, ngày đi)`. Lượt thuê giờ được xét theo giờ như khi lưu booking: phòng còn trống nếu lượt thuê giờ (cả thời gian dọn) xong trước giờ nhận ngày đến hoặc bắt đầu từ giờ trả ngày đi cộng thời gian dọn. Phòng trống một phần không hiện. Trang này chưa tìm theo giờ; khách hỏi thuê giờ thì xem chế độ **Giờ** của Lịch phòng.
- Nhập số khách thì ẩn phòng có sức chứa nhỏ hơn; phòng chưa nhập sức chứa vẫn hiện. Giá hiện theo giá gốc của phòng × số đêm, chỉ để tham khảo.
- **Đặt** mở biểu mẫu thuê ngày với phòng và ngày đã chọn. Từ 28 đêm trở lên thì hỏi thuê ngày hay thuê tháng; quá 365 đêm thì mở thẳng hợp đồng thuê tháng. Phòng chỉ thuê tháng luôn mở hợp đồng; phòng chỉ thuê ngày không đặt được quá 365 đêm. Tòa chỉ xem không có nút đặt.
- **Sao chép danh sách** (hoặc **Chia sẻ** trên điện thoại) tạo tin nhắn liệt kê phòng trống theo tòa, kèm sức chứa và giá, để gửi khách.
- Mở được với ngày đến và tòa điền sẵn qua `?checkIn=YYYY-MM-DD&propertyId=…` (ngày đã qua hoặc tòa không được xem thì bỏ qua).

### Booking kéo về từ iCal (khi bật đồng bộ)
- Có `externalUid` → `imported = true`.
- Không sửa được ngày và phòng (kênh quyết định); chỉ sửa thông tin khách, tiền, ghi chú, trạng thái.
- Lần đồng bộ sau chỉ cập nhật ngày và `externalSummary`, không ghi đè tên khách hay tiền do lễ tân nhập.

### Thuê giờ và combo

Dành cho homestay cho thuê theo giờ (cặp đôi, nghỉ trưa, qua đêm). Bật **Thuê giờ** trong **Sửa thông tin tòa** (hoặc chọn mô hình *Homestay theo giờ*), rồi bấm **Cài combo** ở thẻ *Thuê giờ* trên trang chi tiết tòa (chỉ chủ đầu tư).

- **Combo do chủ tự đặt**, tối đa 20 combo mỗi tòa, tên không trùng. Mỗi combo có tên, giá và **một** trong hai cách tính giờ trả:
  - *Theo số giờ*: từ 15 phút đến 24 giờ kể từ giờ nhận (ví dụ *Combo 2 giờ*).
  - *Giờ trả cố định*: trả vào lần gần nhất của giờ đó sau giờ nhận (ví dụ *Qua đêm* nhận 21:00, trả 12:00 hôm sau).
  - Tùy chọn: **khung giờ nhận** (*Nhận từ … đến …*, có thể qua nửa đêm như 20:00–02:00) và **phụ thu mỗi giờ thêm**. Khung giờ nhận chỉ để nhắc trên biểu mẫu, không chặn khi lưu.
  - Nút *Dùng combo mẫu* điền sẵn 2 giờ, 3 giờ và qua đêm để chủ sửa lại giá.
- **Thời gian dọn phòng** (mặc định 30 phút, 0–240 phút) đặt theo tòa: sau giờ trả của lượt thuê giờ, phòng bị giữ thêm khoảng này trước khi nhận lượt khác. Lịch hiện phần dọn phòng bằng nền gạch chéo.
- **Tạo lượt thuê giờ**: biểu mẫu booking chọn *Theo giờ* (chỉ khi tòa có phòng nhận thuê giờ), hoặc bấm **Thuê giờ** ở ô lịch, ô giờ trên chế độ xem **Giờ** hay trang phòng. Chọn ngày nhận, combo (hoặc *Tự chọn giờ*), giờ nhận; giờ trả và tổng tiền tự điền theo combo, sửa tay được. Giờ trả không sau giờ nhận nghĩa là hôm sau. Combo có phụ thu thì nhập thêm số giờ ở thêm.
- Lượt thuê giờ là **đặt phòng** (`reservation`) **nhập tổng tiền**, dài từ 15 phút đến 24 giờ, mặc định kênh không phải OTA (thường là *Trực tiếp*). Không có giờ đến dự kiến (đã có giờ nhận). Tên combo được lưu cùng lượt để xem lại, đổi combo của tòa sau đó không ảnh hưởng lượt đã tạo.
- Sửa được ngày, giờ nhận, giờ trả, phòng, tiền như booking khác. **Không đổi qua lại** giữa thuê giờ và theo đêm: xóa và tạo lại.
- **Dùng chung phòng với khách theo đêm.** Khách theo đêm chiếm phòng từ giờ nhận phòng của tòa ngày đến (mặc định 14:00) đến giờ trả phòng ngày đi (mặc định 12:00), cộng thời gian dọn nhưng không quá khoảng giữa giờ trả và giờ nhận, nên hai khách theo đêm nối nhau vẫn luôn được. Ví dụ tòa 14:00/12:00, dọn 30 phút: khách đêm trả 12:00 thì combo 12:30–15:30 được, combo 9:00–11:00 hay 12:00–13:00 bị trùng; combo 9:00–12:00 hôm nay không chặn khách theo đêm nhận 14:00.
- Trùng lịch trả 409 *"Phòng đã có khách hoặc đang dọn phòng trong khung giờ này (trùng lịch)"*.
- **Lịch phòng**: chế độ xem **Ngày** hiện lượt thuê giờ thành ô nhỏ màu tím trong ngày nhận (giờ nhận, hoặc số lượt nếu nhiều); bấm ô mở lượt đó hoặc chuyển sang xem **Giờ** của ngày đó. Chế độ **Giờ** (chỉ có khi có tòa bật thuê giờ) xem một ngày theo 24 cột giờ cho từng phòng: lượt thuê giờ, khách theo đêm, khóa phòng và thời gian dọn, có vạch giờ hiện tại; bấm ô giờ trống để tạo lượt thuê giờ.
- Danh sách **Booking** hiện ngày, khung giờ và tên combo thay cho số đêm.
- **Tắt thuê giờ** chỉ được khi tòa không còn lượt thuê giờ chưa kết thúc (giờ trả sau hiện tại).
- **Khóa lịch OTA**: lượt thuê giờ cũng tạo danh sách kênh cần khóa như booking khác. Link iCal xuất của phòng chặn những đêm bán theo ngày mà lượt thuê giờ (gồm thời gian dọn) chạm vào; lượt nằm gọn giữa giờ trả và giờ nhận của khách đêm (ví dụ 12:30–13:30, dọn xong 14:00) không chạm đêm nào nên không xuất.

## Chống overbooking

Ba lớp:
1. **Database**: ràng buộc `bookings_no_overlap`; hai lượt theo ngày chưa xóa cùng phòng không giao nhau, kể cả khi tạo đồng thời. Vi phạm → 409 *"Phòng đã có booking trong khoảng ngày này"*. Ràng buộc `bookings_no_overlap_time` xét theo giờ (từ giờ nhận đến giờ trả cộng thời gian dọn) để lượt thuê giờ không đè lên nhau hay lên khách theo đêm.
2. **Quy trình** (hiện tại): lễ tân đóng ngày trên các OTA còn lại sau mỗi booking; MeStay nhắc qua [danh sách khóa lịch](#nhắc-khóa-lịch-trên-kênh-khác).
3. **Đồng bộ iCal** (đang tắt): xem mục dưới.

## Doanh thu và báo cáo

- **Doanh thu tính theo đêm**: `totalAmount` của mỗi booking chia đều cho số đêm; mỗi đêm cộng vào ngày của đêm đó. Booking 30/1 → 2/2 được chia vào cả tháng 1 và tháng 2.
- **Lượt thuê giờ** tính trọn tiền vào ngày nhận, không tính đêm đã bán (kể cả combo qua đêm). Báo cáo ghi riêng doanh thu và số lượt thuê giờ.
- Công suất tính cả `reservation` và `monthly` chưa xóa. Thuê tháng có dòng riêng trong báo cáo theo kênh. Chỉ tiền phòng trên hóa đơn đã thu đóng góp doanh thu, tính sau giảm giá (tối thiểu 0), chia đều theo đêm của kỳ mà khoản tiền phòng đó trả cho. Hợp đồng thu trước ghi tiền phòng của kỳ trên hóa đơn nhận phòng hoặc hóa đơn kỳ trước. Tiền cọc và phụ phí không tính vào doanh thu. Điện, nước và dịch vụ chỉ nằm trong tổng thu ở màn hình Thuê tháng.
- Doanh thu theo kênh dùng tên và màu kênh trong `sales_channels`.
- **Đêm phòng sẵn có** = số phòng đang hoạt động (trong phạm vi) × số ngày của khoảng. Bảng **Theo tòa** tính riêng cho từng tòa: tòa tạm dừng không có đêm sẵn có nên không hiện công suất, tòa đang hoạt động chưa có doanh thu vẫn hiện với doanh thu 0.
- **Công suất (occupancy)** = đêm đã bán / đêm sẵn có.
- Hàng **Kín phòng** ở đáy **Lịch phòng** hiển thị tỷ lệ và số phòng có khách trên tổng số phòng đang hoạt động trong các tòa đang xem, theo từng ngày. Tính từ ngày nhận đến trước ngày trả, gồm cả thuê ngày và thuê tháng, không tính lượt thuê giờ. Phòng khóa vẫn nằm trong tổng số phòng nhưng không tính là có khách.
- **ADR** = (doanh thu − doanh thu thuê giờ) / đêm đã bán (làm tròn).
- Booking OTA nhập tay phải nhập số tiền chủ thực nhận thì mới được tính. Chưa tự trừ hoa hồng OTA (`tenant_channels.commission_rate` để dành).
- Tổng quan hôm nay tính khách đến (`checkIn = hôm nay`) và khách đi (`checkOut = hôm nay`) cho cả lượt thuê ngày và tháng chưa xóa. Chỉ số phòng có khách (`checkIn ≤ hôm nay < checkOut`) chỉ tính phòng và tòa đang hoạt động. Lượt thuê giờ tính là khách đến vào ngày nhận, là khách đi khi trả phòng hôm nay sau khi nhận từ hôm trước (qua đêm), và chỉ tính là đang có khách trong khung giờ của lượt. Hiển thị thêm nhắc hạn, hợp đồng cần thu và booking chưa khóa lịch trên kênh khác.
- **Kết quả kinh doanh** trên Tổng quan xem theo kỳ: Tháng này, Tháng trước, 7 ngày qua, 30 ngày qua (không tính hôm nay), 30 ngày tới (từ hôm nay) hoặc khoảng tùy chọn tối đa 400 ngày. Kỳ trọn tháng so với tháng liền trước; kỳ khác so với cùng số ngày ngay trước đó. Bốn chỉ số (doanh thu, công suất, giá trung bình một đêm, đêm đã bán) hiện mức thay đổi so với kỳ trước, công suất tính bằng điểm phần trăm; kỳ trước bằng 0 thì không so. Doanh thu của kỳ có ngày tương lai gồm cả các đêm đã đặt trước. Kèm biểu đồ doanh thu theo ngày (kỳ trước nét đứt, ghép theo thứ tự ngày), doanh thu theo kênh và theo tòa.
- **Kín phòng 4 tuần tới** trên Tổng quan: 28 ngày từ hôm nay, xếp theo tuần, màu theo công suất (cách tính như hàng Kín phòng của Lịch phòng), số trong ô là phòng còn trống (không có khách, không bị khóa). Bấm một ngày mở Tìm phòng trống cho đêm đó (`/availability?checkIn=…&propertyId=…`).
- **Xem theo tòa**: khi xem tất cả và có từ hai tòa trở lên, Tổng quan có bảng **Theo tòa** của kỳ đang xem (công suất, doanh thu và tỉ trọng, kèm phòng có khách hôm nay và hợp đồng cần thu). Trang Tòa & phòng hiện phòng có khách và doanh thu tháng của từng tòa; trang chi tiết tòa có số liệu nhanh và lối tắt sang Lịch, Booking, Thuê tháng, Khách lưu trú, Báo cáo của tòa đó.

## Đăng nhập và bảo mật

- Sai mật khẩu **5 lần liên tiếp** → khóa tài khoản **15 phút** (429). Đăng nhập đúng thì đếm lại từ 0.
- Một IP sai quá **20 lần trong 15 phút** → chặn đăng nhập từ IP đó (429), chống dò mật khẩu nhiều tài khoản.
- Mọi lần đăng nhập ghi vào `login_attempts`. Chủ Home và quản trị hệ thống có thể xem **Lịch sử và thiết bị** của tài khoản trong Home đang quản lý, đăng xuất một phiên hoặc tất cả thiết bị. Tài khoản hiện trực tuyến khi còn phiên hợp lệ có hoạt động trong 2 phút gần nhất.
- Mỗi lần đăng nhập thành công tạo một phiên riêng. Đăng xuất thông thường chỉ kết thúc phiên hiện tại. Nếu mất kết nối, ứng dụng xóa token trên máy và cảnh báo khi chưa xác nhận được việc thu hồi trên máy chủ.
- IP lấy từ header `CF-Connecting-IP` (Cloudflare) nếu có, không thì `req.ip`. Header này giả được nếu gọi thẳng domain Railway; chỉ ảnh hưởng giới hạn theo IP, khóa theo tài khoản vẫn có hiệu lực.
- Đặt lại mật khẩu, đổi vai trò hoặc email, khóa và xóa tài khoản làm token cũ hết hiệu lực bằng `session_version`. Mở khóa không khôi phục phiên cũ. Chưa có chức năng tự đổi mật khẩu hoặc làm mới token.
- Mỗi request ghi IP và trình duyệt vào nhật ký thao tác.

### Đăng nhập thay để hỗ trợ

- Super Admin bấm **Đăng nhập thay** trên trang chi tiết khách hàng, chọn tài khoản (mặc định chủ đầu tư) và bắt buộc ghi lý do. Khách đang tạm ngưng thì không đăng nhập thay được.
- Phiên hỗ trợ hết hạn sau **60 phút**, có cùng quyền với tài khoản đó (kể cả bị chặn khi gói chỉ xem). App hiện thanh đỏ cho biết ai đang đăng nhập thay ai, kèm nút **Thoát hỗ trợ**. Đăng xuất trong phiên hỗ trợ cũng là thoát hỗ trợ. Thoát, hết hạn hoặc bị đăng xuất từ xa thì app quay lại trang khách hàng bằng tài khoản quản trị.
- Người dùng thấy phiên trong **Lịch sử và thiết bị** với nhãn *Hỗ trợ từ MeStay* và có thể đăng xuất phiên đó.
- Nhật ký ghi lần bắt đầu hỗ trợ (người làm là quản trị viên, kèm lý do) và mọi thao tác trong phiên với tên `Người dùng (MeStay hỗ trợ: Quản trị viên)`.
- Khóa hoặc xóa tài khoản quản trị viên làm phiên hỗ trợ hết hiệu lực ngay. Đổi phiên bản đăng nhập của người dùng (khóa, đặt lại mật khẩu, đăng xuất mọi thiết bị) cũng kết thúc phiên hỗ trợ.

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
