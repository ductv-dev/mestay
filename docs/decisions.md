# Quyết định đã chốt

Mỗi mục: quyết định, lý do, khi nào xem lại. Thêm mục mới ở cuối, ghi ngày.

### 2026-12-17: Tự xây thay vì thuê Blujay hay channel manager khác
Sếp muốn có sản phẩm riêng, quản trị được mọi thứ và sau này bán cho các home khác. Bắt đầu với NM Home.

### 2026-12-17: Multi-tenant chung một database, lọc theo `tenant_id`
Rẻ và đơn giản khi số khách còn ít. Lọc ở tầng ứng dụng (`AccessService`). **Xem lại** khi có nhiều khách: thêm Postgres Row Level Security làm lớp bảo vệ thứ hai.

### 2026-12-17: Chống trùng lịch bằng ràng buộc EXCLUDE của Postgres
Kiểm tra ở tầng ứng dụng không chống được hai request đồng thời; ràng buộc database thì chống được.

### 2026-12-17: Hạ tầng Railway (API + Postgres) + Cloudflare Pages (web)
- Không vận hành server, deploy từ GitHub, đủ rẻ cho 80 phòng (khoảng $5–10/tháng).
- Không dùng Vercel: gói Hobby cấm dùng thương mại, gói Pro $20/người/tháng; trang quản trị không cần SSR.
- Gộp API và job đồng bộ vào một service; không dùng Redis (khóa advisory của Postgres là đủ).
- Code đóng gói bằng Docker để có thể chuyển sang VPS trong nước khi cần (hóa đơn VAT, dữ liệu cá nhân của khách lưu trong nước).
- **Xem lại** khi bán cho nhiều khách hoặc khi phải lưu dữ liệu CCCD/hộ chiếu của khách.

### 2026-12-17: Tên miền `mestay.io.vn`
Web `app.mestay.io.vn`, API `api.mestay.io.vn`. Mọi khách dùng chung một địa chỉ; tenant xác định qua tài khoản, không dùng subdomain riêng.

### 2026-12-17: Giữ NestJS 11, TypeScript 5.9, Vite 7
Bản mới nhất lúc đó là NestJS 12 (chuyển sang ESM), TypeScript 7, Vite 8; chọn bản ổn định đã quen để giảm rủi ro. Nâng cấp là việc riêng, có kiểm thử.

### 2026-12-17: Booking OTA nhập tay, đồng bộ iCal tạm tắt
- Lễ tân nhập booking từ Airbnb/Booking/Agoda kèm mã đặt phòng; hệ thống chặn trùng lịch và trùng mã.
- Code iCal giữ nguyên, tắt bằng `ICAL_SYNC_ENABLED` / `VITE_ENABLE_ICAL_SYNC`.
- Lý do: chưa xác nhận NM Home có đăng mỗi phòng một listing không (Booking.com chỉ hỗ trợ iCal cho dạng này); cách phân loại sự kiện iCal chưa được thử với lịch thật.
- **Xem lại** khi NM Home muốn tự động đóng ngày trên các kênh.

### 2026-12-17: Lộ trình kết nối OTA: iCal trước, API chính thức sau
API chính thức (Booking Connectivity Partner, Agoda YCS, Airbnb) cần đăng ký làm đối tác, xét duyệt lâu. iCal làm được ngay nhưng có độ trễ và không có giá/tên khách.

### 2026-12-17: Landing page riêng ở `mestay.io.vn`, viết bằng Astro
- Trang giới thiệu tách khỏi app: app là SPA cần đăng nhập, không hợp SEO; Astro xuất HTML tĩnh, tải nhanh, không JS phía client (trừ đảo bảng giá, xem quyết định 2026-12-23 bên dưới).
- Deploy độc lập trên Cloudflare Pages nên có thể mở trước khi app sẵn sàng. Nút "Đăng nhập" chỉ hiện khi đặt `PUBLIC_APP_URL`.
- Dùng Astro 5 (không phải 7, bản mới nhất lúc đó), cùng lý do giữ phiên bản ổn định như các app khác.

### 2026-12-18: Chốt từ góp ý yêu cầu lần 1 (chi tiết ở [requirements.md](requirements.md))
- **Bỏ loại phòng**: NM Home chỉ dùng số phòng; sức chứa, giá mặc định, wifi, mã khóa… nằm trên từng phòng.
- **Kênh bán là danh mục dùng chung** do quản trị hệ thống cấu hình; giao diện có sẵn bộ icon, database chỉ lưu mã icon.
- **Booking không bao giờ bị xóa hẳn**: lưu người nhập, mọi thay đổi (ai, lúc nào, cũ → mới); nhân viên bấm xóa thì chỉ ẩn, vẫn xem lại và khôi phục được.
- **Bảo mật backend là yêu cầu P1**: giới hạn tần suất truy cập, khóa tài khoản khi đăng nhập sai nhiều lần, thu hồi phiên, API đặt sau Cloudflare.
- **App là PWA**, không cho ghi dữ liệu khi offline để tránh trùng phòng.
- Giao diện lịch tham khảo dự án OmniHost của nhóm.

### 2026-12-18: Áp dụng thiết kế database v2, gộp lại migration
- Code theo [db-design.md](db-design.md): bỏ loại phòng, kênh bán thành bảng, xóa mềm và khôi phục booking, nhật ký chỉ-được-thêm, `version` chống sửa đè, nhập tiền theo tổng hoặc theo đêm, nhắc khóa lịch trên kênh khác, quyền chỉ xem tòa, khóa đăng nhập.
- **Gộp các migration cũ thành `0000_init` + `0001_constraints_and_seed`** vì chưa có dữ liệu thật. Database nào đã chạy migration cũ (kể cả production nếu đã tạo) phải tạo lại từ đầu. Từ nay chỉ thêm migration mới.
- **Chưa làm trong đợt này**: lịch kiểu OmniHost, icon thương hiệu kênh, mẫu tin nhắn (đã có bảng `message_templates`), refresh token và thu hồi phiên (đã có bảng `auth_sessions`), rate limit chung, helmet, đổi mật khẩu, nhắc mở lại ngày trên kênh khác khi hủy booking, tự hết hạn giữ chỗ.

### 2026-12-18: Bỏ trạng thái booking và tiền đã trả; giao diện shadcn, ưu tiên điện thoại
- **Không có trạng thái booking** (giữ chỗ, đã nhận/trả phòng, không đến): NM Home không theo dõi. Hủy booking = xóa mềm kèm lý do; chủ đầu tư vẫn khôi phục được. Migration `0002` chuyển booking đã hủy/không đến cũ thành đã xóa.
- **Không theo dõi đã thanh toán**: chỉ nhập số tiền (tổng hoặc theo đêm). Bỏ cột `paid_amount` và số "còn phải thu".
- **Ô tiền chỉ nhận chữ số** (tự thêm dấu chấm hàng nghìn), bỏ cách gõ tắt `2tr5`/`850k` vì dễ nhầm.
- **Giao diện chuyển sang shadcn/ui** và thiết kế lại cho điện thoại: lễ tân thao tác chủ yếu trên điện thoại.


### 2026-12-23: Bottom sheet tự làm trên shadcn, không dùng thư viện ngoài như Astryx
- `AppDialog` trên điện thoại vẫn là `Sheet` của shadcn. Cử chỉ kéo, các mức dừng và hiệu ứng nằm trong `use-bottom-sheet.ts` và `index.css`.
- Không dùng BottomSheet của `@astryxdesign/core`: nó mở bằng `<dialog>` native (`showModal()`) nên phần ngoài bảng bị khóa. Hộp xác nhận `useConfirm` (Radix, render ra `body`) sẽ nằm sau bảng và không bấm được; toast của sonner, kể cả lỗi 409 trùng lịch, bị lớp mờ che. Thư viện còn kéo theo StyleX và khoảng 54 KB CSS (gzip), gần gấp 3 toàn bộ CSS của app.
- Hiệu ứng đóng của dialog bị gỡ khỏi DOM ngay (render có điều kiện, đổi `key` để làm mới biểu mẫu) chạy trên **bản sao tạm** của bảng, thay vì sửa từng nơi gọi để giữ dialog trong DOM. Nhiều màn hình dựa vào việc gỡ dialog để xóa dữ liệu cũ trong biểu mẫu; sửa hết dễ sót chỗ và dễ để lại dữ liệu của lần mở trước.
- **Xem lại** nếu chuyển cả app sang một bộ giao diện dùng top layer, khi đó hộp xác nhận và toast cũng đổi theo.

### 2026-12-23: Gói dịch vụ chỉ giới hạn số lượng, hết hạn thì chỉ xem sau 7 ngày, gia hạn ghi tay
- **Gói chỉ khác nhau ở giá và giới hạn** số tòa, phòng đang bán, tài khoản đang hoạt động; không khóa tính năng theo gói. Super Admin tự tạo và sửa gói trong app (bảng `plans`), không cố định trong code. Mở đầu với Basic, Plus, Pro; NM Home chuyển sang Pro không hết hạn.
- **Hết hạn**: 7 ngày gia hạn mềm, sau đó chỉ xem (chặn request ghi ở `JwtAuthGuard`), không khóa đăng nhập và không xóa dữ liệu, để khách vẫn tra cứu booking và hợp đồng đang chạy.
- **Thanh toán ghi tay** kèm lịch sử (`tenant_subscriptions`), chưa tích hợp cổng thanh toán. Hủy lần gia hạn ghi nhầm thay vì xóa.
- Khách đang vượt giới hạn sau khi hạ gói vẫn sửa được, chỉ không thêm mới, để hạ gói không làm hỏng việc đang chạy.
- **Xem lại** khi có cổng thanh toán hoặc khi cần khóa tính năng theo gói.

### 2026-12-23: Hỗ trợ khách bằng phiên đăng nhập thay ngắn hạn, không dùng mật khẩu khách
- Super Admin không xem được dữ liệu khách theo mặc định. Khi cần hỗ trợ, tạo một **phiên riêng 60 phút** cho tài khoản của khách (bắt buộc lý do), thay vì đặt lại hay hỏi mật khẩu khách.
- Phiên nằm trong `auth_sessions` của chính người dùng nên dùng lại toàn bộ kiểm tra quyền, chỉ xem và thu hồi phiên; khách thấy và đăng xuất được phiên này.
- Nhật ký ghi tên người dùng kèm tên quản trị viên để phân biệt thao tác hỗ trợ với thao tác của khách.
- Web cất token quản trị trong `localStorage` (`mestay.supportReturn`) và tải lại trang khi vào hoặc thoát hỗ trợ để không lẫn dữ liệu giữa hai tài khoản.

### 2026-12-23: Logo mới là ba viên nghiêng như thanh booking trên lịch
- Chữ M ghép từ ba thanh bo tròn nghiêng như thanh booking trên lịch phòng, thanh cuối ngắn và nhạt hơn như booking mới được gom vào. Thay logo cũ (tờ lịch, ngôi nhà, ổ khóa) vì ở 16px trên tab trình duyệt logo cũ nhòe thành một khối.
- Màu: navy `#153b68` (trùng màu chủ đạo của app), kem `#f6efd8`, xanh xám cho thanh cuối. Landing dùng thêm nền kem (màu `cream-*`, `dusty-*` trong `global.css`).
- Nguồn là `favicon.svg` (giống nhau ở `apps/web/public` và `apps/landing/public`). Trên landing, logo không nền là `components/Mark.astro`, dùng cả làm họa tiết. Các PNG (`apple-touch-icon`, `icon-192`, `icon-512`, `icon-maskable`, `mestay-logo`, `mestay-share`) và ảnh chụp `lich-phong.png` vẽ từ cùng hình này: đổi logo thì làm lại cả bộ.

### 2026-12-24: Màn chào khi mở app, landing chỉ ráp logo tại chỗ
- App có màn chào navy viết thẳng trong `apps/web/index.html` (HTML và CSS thuần) để hiện ngay, che lúc tải JS và kiểm tra đăng nhập. Ba viên của logo bay từ ba phía về chỗ, như booking từ các kênh được gom về một lịch, rồi hiện chữ MeStay.
- Hiệu ứng đầy đủ (khoảng 1,3 giây) chỉ chạy lần đầu trong phiên (`sessionStorage` `mestay.intro`); tải lại hoặc người dùng tắt chuyển động thì hiện logo đứng yên và vào app ngay khi sẵn sàng. Lễ tân mở app nhiều lần mỗi ngày nên không bắt chờ hiệu ứng mỗi lần.
- Màn chào tắt khi `AuthProvider` biết đã đăng nhập hay chưa, hoặc đang mất kết nối (`hideSplash` trong `lib/splash.ts`); chậm quá 4 giây sau khi React chạy thì vẫn tắt để app tự hiện trạng thái tải. JS không tải được thì màn chào hiện nút **Thử lại**. `background_color` của manifest đổi sang navy để màn mở PWA trên Android nối liền màn chào.
- Landing không có màn che vì làm chậm lần hiển thị nội dung đầu tiên (Google đo tốc độ này) và khách có thể thoát trước khi thấy nội dung. Thay vào đó logo trên thanh đầu trang và hai họa tiết ở hero ráp lại tại chỗ (`Mark` với `intro`, CSS trong `global.css`), một lần mỗi phiên.

### 2026-12-23: Bảng giá trên landing lấy từ API lúc build, tự build lại bằng deploy hook
- Super Admin chọn gói nào hiện trên landing (`plans.show_on_landing`, mặc định ẩn) thay vì viết giá cứng trong landing, để giá trên web luôn khớp giá trong app.
- Landing vẫn là HTML tĩnh: lấy gói qua `GET /public/plans` lúc build, giá nằm sẵn trong HTML cho Google (kèm `offers` trong JSON-LD). Không gọi API từ trình duyệt vì sẽ phải thêm JS, mở CORS cho landing và trang chậm hơn.
- Gói trên landing đổi thì API gọi deploy hook của Cloudflare Pages, chờ 30 giây để gộp nhiều lần lưu. Đánh đổi: bảng giá cập nhật sau vài phút chứ không tức thì.
- API không trả lời lúc build thì build lỗi để giữ bản đang chạy, thay vì xuất trang thiếu bảng giá.

### 2026-12-23: Bảng giá landing là đảo React (Pricing Plan Tilt), có giá năm và gói đề xuất
- Bảng giá dùng nguyên component Pricing Plan Tilt (21st.dev) để giữ hiệu ứng: thẻ nghiêng 3D theo con trỏ, viền sáng chạy quanh gói đề xuất, số lăn khi đổi tháng/năm. Viết lại bằng Astro thuần sẽ mất các hiệu ứng này.
- Chỉ bảng giá là React (`client:visible`): HTML và giá vẫn có sẵn lúc build cho Google, JS (React + framer-motion, khoảng 140 KB gzip) chỉ tải khi cuộn tới bảng giá. Phần còn lại của landing vẫn không JS.
- Component nằm ở `apps/landing/src/components/ui/` theo quy ước shadcn/ui, dùng `cn` ở `src/lib/utils.ts` và token màu (`--primary` là xanh navy của logo) trong `global.css`. Giữ màu cam của component làm điểm nhấn đi cùng navy.
- Giá năm và gói đề xuất do Super Admin nhập ở gói (`price_yearly_monthly`, `is_featured`) để landing và số tiền gia hạn gợi ý trong app dùng cùng một giá. Thanh toán vẫn ghi nhận tay.

### 2026-12-24: Mô hình kinh doanh và tính năng bật theo từng tòa, kiểm tra trong trigger
- Để bán cho căn hộ dịch vụ, homestay, khách sạn, nhà trọ, mỗi **tòa** (không phải cả Home) có `business_type` và `features`. Một chủ có thể vừa có tòa căn hộ vừa có dãy trọ. Mô hình chỉ gợi ý tính năng mặc định; tính năng là thứ hệ thống thực sự xét.
- `features` là mảng enum để thêm tính năng sau này (buồng phòng, loại phòng…) mà không đổi cấu trúc. Hiện có `daily` và `monthly`, bắt buộc ít nhất một.
- Bỏ quy tắc cũ "mọi phòng nhận cả ngày và tháng" (migration `0010`): khi tòa bật cả hai, `rooms.rental_mode` cho phép từng phòng chỉ nhận một hình thức. Tòa chỉ bật một hình thức thì phòng theo tòa và giữ cài đặt riêng để dùng lại, thay vì sửa hàng loạt phòng khi tòa đổi.
- Kiểm tra ở trigger `check_booking_room_exists` (như kiểm tra tạm dừng) để không lọt khi ghi đồng thời; API khóa dòng tòa trước khi kiểm tra lượt thuê còn chạy lúc tắt tính năng. Chỉ xét khi tạo, khôi phục, chuyển phòng: lượt đã có vẫn sửa và gia hạn được. Bỏ qua booking iCal vì đó là lịch thật trên OTA, từ chối sẽ mất dấu và dễ trùng phòng.
- Tắt tính năng bị từ chối khi tòa còn lượt thuê đó chưa xong, vì menu của tính năng sẽ ẩn khi không tòa nào bật.
- **Xem lại** khi thêm tính năng theo mô hình (buồng phòng, loại phòng cho khách sạn) hoặc khi cần khóa tính năng theo gói dịch vụ.

### 2026-12-24: Dời ngày trả giữ hóa đơn trước ngày mới, chỉ đổi ngày bắt đầu mới lập lại toàn bộ
- Trước đây sửa bất kỳ ngày nào trong **Sửa hợp đồng** cũng bỏ mọi kỳ, kể cả hóa đơn đã thu. Đổi ngày kết thúc thường là thỏa thuận mới với khách chứ không phải nhập nhầm, nên giờ chỉ đổi các kỳ từ ngày mới. Đổi ngày bắt đầu vẫn lập lại toàn bộ vì mọi kỳ đều lệch mốc.
- Trả phòng sớm, đổi lại ngày trả và đổi ngày kết thúc dùng chung quy tắc `checkoutMove` trong `@mestay/shared`: kỳ bị cắt, bỏ hay nối dài phải chưa thu; hóa đơn chưa thu thì tự hủy để lập lại thay vì bắt xóa hóa đơn trước. Web dùng cùng hàm để báo trước lỗi và số hóa đơn bị hủy.
- Nối dài sau khi trả sớm kéo kỳ cuối về đủ tháng và giữ ngày mốc cũ, như chưa từng trả sớm. **Gia hạn** giữ cách cũ (lấy ngày trả làm mốc mới) vì dùng cho lượt ở thêm sau khi đã kết thúc.
- Hóa đơn kỳ lẻ lưu đơn giá đã chia theo ngày (ràng buộc tổng tiền cần vậy). Khi hủy hóa đơn, các mục đã chia lấy lại đơn giá tháng của hợp đồng; mất giá riêng của kỳ nếu có, nhưng tránh chia hai lần. Không thêm cột lưu đơn giá tháng gốc.
- Web gửi riêng `checkOut` khi chỉ đổi ngày kết thúc. API cũ bắt buộc gửi cả hai ngày nên trả 400, không lập lại toàn bộ kỳ khi web deploy trước API.

### 2026-12-24: Khoản phí khác lưu JSONB trên hợp đồng và từng kỳ, tổng kiểm tra bằng hàm SQL
- Nhà trọ thu thêm các khoản như gửi xe, internet, rác. Mỗi khoản là `{ name, amount, per, quantity }` trong `other_fees` (JSONB) của `leases` và `lease_periods`, giống cách kỳ thu đã lưu đơn giá riêng. Không tạo bảng con vì kỳ thu bị xóa và lập lại khi sửa ngày, trả phòng sớm. Kỳ đã lập hóa đơn cũng phải giữ đúng bản chụp khoản phí lúc lập.
- Ràng buộc tổng tiền `lease_periods_bill_check` vẫn kiểm tra trong database, cộng thêm `lease_fees_total(other_fees, people)`. CHECK không chạy được truy vấn con nên dùng hàm SQL `IMMUTABLE`. `lease_fees_valid` kiểm tra dạng JSON để dữ liệu sai không lọt qua ngoài API.
- Ba cách tính (theo phòng, theo người, theo số lượng) đủ cho các khoản thường gặp. Kỳ lẻ chia theo ngày như phí dịch vụ, trả phòng sớm theo lựa chọn của dịch vụ, để không thêm lựa chọn cho từng khoản.
- Nước theo đồng hồ là một cách tính nước (`water_metered`), không phải khoản phí, vì cần chỉ số đầu, cuối nối tiếp giữa các kỳ và tính lại hai hóa đơn khi sửa như điện. Kỳ không tính theo đồng hồ không lưu chỉ số nước. Số đầu kỳ lấy từ kỳ gần nhất có chỉ số, nên đổi cách tính giữa hợp đồng vẫn đúng.
- `waterMetered`, `otherFees` trong API không bắt buộc: bản web cũ không gửi thì máy chủ giữ giá trị đang lưu, tránh xóa mất khoản phí trong lúc web và API deploy lệch nhau.
- Đơn giá mặc định theo tòa (`properties.lease_defaults`) chỉ điền sẵn form tạo hợp đồng. Hợp đồng giữ bản sao riêng, đổi giá tòa không đổi hợp đồng đang chạy.

### 2026-12-25: Thuê giờ dùng chung bảng booking, chống trùng bằng thêm một ràng buộc theo giờ
- Homestay cặp đôi ở Đà Nẵng bán combo theo giờ (2 giờ, 3 giờ, qua đêm) xen với khách theo đêm trên cùng phòng. Lượt thuê giờ là một `reservation` có `hourly = true`, không tạo bảng riêng, để danh sách booking, kênh bán, khóa lịch OTA, nhật ký, xóa mềm và báo cáo dùng lại nguyên.
- Giữ `bookings_no_overlap` theo ngày cho lượt theo ngày (lỗi quen thuộc, dữ liệu cũ không đổi) và thêm `bookings_no_overlap_time` trên `tsrange(starts_at, blocked_until)` cho mọi lượt. Trigger tính giờ cho lượt theo ngày từ giờ nhận/trả của tòa nên cả hai loại so được với nhau trong cùng một ràng buộc, vẫn chặn được khi ghi đồng thời.
- Giờ lưu bằng `timestamp` không múi giờ và truyền qua API bằng chuỗi `YYYY-MM-DDTHH:mm` giờ Việt Nam, giống cách làm với ngày lưu trú: không có lệch múi giờ giữa trình duyệt, máy chủ và database.
- Thời gian dọn đặt theo tòa (mặc định 30 phút). Với lượt theo ngày, thời gian dọn không vượt quá khoảng giữa giờ trả và giờ nhận để hai khách đêm nối nhau không bao giờ bị báo trùng như trước.
- Lượt thuê giờ có `check_out = check_in + 1` (kể cả qua đêm) để các truy vấn theo ngày hiện có (lịch, danh sách, nhắc hạn) vẫn lấy được lượt này mà không cần sửa; chỗ cần số đêm thật (doanh thu, ADR, kín phòng, khách đi hôm nay) xét riêng cờ `hourly`.
- Thuê giờ bắt buộc đi cùng thuê ngày và dùng phòng nhận thuê ngày, không thêm lựa chọn riêng cho phòng: homestay thuê giờ luôn bán cả theo đêm, thêm lựa chọn chỉ làm rối màn Sửa phòng.
- Combo lưu JSONB trên tòa vì chủ tự đặt, số lượng ít và chỉ dùng để điền sẵn giờ trả, giá. Lượt thuê giờ lưu giờ, tổng tiền và tên combo riêng nên sửa combo không đổi lượt đã tạo. Khung giờ nhận của combo chỉ nhắc, không chặn, để lễ tân xử lý ngoại lệ.
- **Xem lại** khi cần giá combo theo ngày trong tuần/lễ, tìm phòng trống theo giờ, hoặc tính lại giờ của booking đã có khi chủ đổi giờ nhận/trả của tòa (hiện chỉ áp dụng cho lượt tạo hoặc sửa sau đó).
