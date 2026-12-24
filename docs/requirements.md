# Phân tích yêu cầu (bản nháp để góp ý)

> **Trạng thái: nháp, đã cập nhật theo góp ý lần 1 và 2 (18/12/2026), chưa chốt hết.** Tài liệu này là đầu vào để thiết kế lại database. Góp ý theo mã (ví dụ "F-31: không cần", "Q4: OTA thu hộ cả hai"). Khi chốt, các mục được chấp nhận sẽ chuyển vào [business-rules.md](business-rules.md) và [data-model.md](data-model.md); quyết định ghi vào [decisions.md](decisions.md).

**Cách đọc**
- **Ưu tiên**: **P1** = cần để NM Home vận hành hằng ngày; **P2** = làm sau khi P1 chạy ổn; **P3** = khi bán cho khách khác (SaaS).
- **Hiện trạng**: **Có** = basecode đã làm; **Một phần** = có nhưng thiếu; **Chưa** = chưa có.

## Đã chốt sau góp ý lần 1

1. **Không dùng loại phòng**: NM Home chỉ đặt tên phòng (104, 105…). Mỗi phòng có thông tin riêng: wifi, mật khẩu wifi, mã khóa… (F-11, F-12, D13, D14).
2. **Kênh bán là bảng riêng do quản trị hệ thống cấu hình**; giao diện có sẵn bộ icon để chọn (F-04, F-100, D5).
3. **Mỗi booking lưu người nhập và toàn bộ lịch sử thay đổi** (ai, lúc nào, đổi gì). Nhân viên bấm xóa thì booking vẫn được giữ lại (F-110, F-112, D7, D16).
4. **Quy trình hiện tại**: khách đặt trên kênh nào thì nhân viên khóa ngày đó trên các kênh còn lại rồi nhập vào MeStay (F-39 đề xuất hỗ trợ việc này).
5. **Backend phải chống xâm nhập, có giới hạn tần suất truy cập** (mục 4.1).
6. **App là PWA**, cài được lên điện thoại cho cả chủ đầu tư và nhân viên (NF-17).
7. **Giao diện lịch tham khảo dự án OmniHost** (mục 7).

## Đã chốt sau góp ý lần 2

1. **Ưu tiên số một là lịch tổng quan**: chủ đầu tư nhìn được toàn bộ lịch đặt phòng; lễ tân của các tòa nhìn được lịch để không nhận trùng booking từ nguồn khác (F-80, F-82).
2. **Một booking là một phòng.** Khách đặt nhiều phòng thì nhập nhiều booking; khách đổi phòng hay đổi ngày thì nhân viên tự sửa booking. Không làm tính năng đoàn hay đổi phòng giữa kỳ (Q1, D1).
3. **Nhập ngày đến và ngày đi** (số đêm tự tính, hiện ra cho nhân viên xem). **Tiền chỉ cần tổng tiền**: nhân viên nhập tổng tiền **hoặc** giá mỗi đêm, MeStay tự tính phần còn lại, nên không phải tự chia tổng tiền Airbnb cho số đêm (F-30, F-51, D2).
4. **OTA chưa quan trọng**: hoa hồng, đối soát OTA để sau (F-52 xuống P2).
5. **Lễ tân được hủy, xóa, sửa booking**, nhưng mọi thao tác đều lưu lịch sử và chủ đầu tư xem lại được, kể cả booking đã xóa (F-23).

## 1. Bối cảnh và phạm vi

- **Giai đoạn 1**: NM Home, 10 tòa, khoảng 80 phòng, bán trên Airbnb, Booking.com, Agoda và khách trực tiếp. Lễ tân nhập tay booking từ OTA.
- **Giai đoạn 2**: đồng bộ lịch với OTA, bán cho chủ đầu tư khác.
- **Ngoài phạm vi** (trừ khi anh muốn thêm): hóa đơn điện tử, kế toán thuế, tính lương, trang cho khách tự đặt phòng (xem Q11).

## 2. Tác nhân

| Tác nhân | Làm gì | Hiện trạng |
|---|---|---|
| Quản trị hệ thống (bên MeStay) | Tạo và khóa khách hàng (tenant), cấu hình danh mục kênh bán, hỗ trợ kỹ thuật | Một phần |
| Chủ đầu tư (`owner`) | Thấy mọi tòa, mọi báo cáo, quản lý nhân viên | Có |
| Quản lý tòa (`manager`) | Vận hành các tòa được giao, xem báo cáo các tòa đó | Có |
| Lễ tân (`staff`) | Nhập và cập nhật booking, nhận/trả phòng, thu tiền | Có |
| Kế toán (đề xuất) | Xem và ghi nhận thu chi, xem báo cáo; không sửa booking | Chưa, P2 |
| Buồng phòng (đề xuất) | Xem phòng cần dọn, cập nhật trạng thái vệ sinh | Chưa, P2 |

## 3. Yêu cầu chức năng

### 3.1 Quản trị hệ thống

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-01 | Tạo, khóa, mở khóa tenant; tạo tài khoản chủ đầu tư đầu tiên | P1 | Có |
| F-02 | Gói dịch vụ: giới hạn số tòa, phòng, tài khoản; ngày hết hạn, dùng thử; ghi nhận gia hạn | P3 | Có (thu tiền ghi tay, chưa thanh toán trực tuyến) |
| F-03 | Đăng nhập thay người dùng để hỗ trợ, có ghi nhật ký | P3 | Chưa |
| F-04 | **Danh mục kênh bán**: thêm, sửa, ẩn kênh (tên, icon chọn từ bộ có sẵn, màu); dùng chung cho mọi tenant | P1 | Chưa (đã chốt) |

### 3.2 Tòa, loại phòng, phòng

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-10 | Tòa: tên, tên biển hiệu, địa chỉ, link Google Maps, SĐT, giờ nhận/trả phòng mặc định (14:00 / 12:00), mã cổng, wifi sảnh, ghi chú gửi xe, nước uống | P1 | Một phần (mới có tên, địa chỉ) |
| F-11 | ~~Loại phòng~~: **bỏ** (NM Home không dùng). Sức chứa và giá mặc định chuyển sang từng phòng | — | Đang có trong code, sẽ gỡ (D13) |
| F-12 | Phòng: số phòng, tầng, sức chứa, giá mặc định, thứ tự hiển thị, đang bán hoặc ngừng bán; **thông tin phòng**: tên wifi, mật khẩu wifi, mã hộp khóa/khóa cửa, tầng máy giặt, tầng máy sấy, ghi chú; thêm được trường tự do mà không cần sửa code | P1 | Một phần (mới có tên, thứ tự, đang bán) |
| F-13 | Khóa phòng theo khoảng ngày (bảo trì, chủ dùng), kèm lý do | P1 | Có |
| F-14 | **Tin nhắn hướng dẫn nhận phòng**: mẫu tin nhắn theo tòa, tự điền tên khách, ngày, địa chỉ, link bản đồ, mã cổng, wifi, mã khóa phòng; bấm copy để gửi khách qua chat của OTA hoặc Zalo | P1 | Chưa (đề xuất, xem Q12) |

### 3.3 Người dùng và phân quyền

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-20 | Tạo tài khoản, chọn vai trò, gán tòa; khóa tài khoản | P1 | Có |
| F-21 | Sửa vai trò và tòa được gán của nhân viên | P1 | Có |
| F-22 | Tự đổi mật khẩu; chủ đầu tư đặt lại mật khẩu cho nhân viên | P1 | Chưa |
| F-23 | Lễ tân **được** hủy, xóa, sửa booking (đã chốt Q8). Bù lại: mọi thao tác vào nhật ký (F-110); chủ đầu tư có màn hình "booking đã xóa/hủy gần đây" kèm người làm và lý do, xem lại và khôi phục được | P1 | Chưa (đã chốt) |
| F-24 | Vai trò kế toán và buồng phòng | P2 | Chưa |

### 3.4 Đặt phòng

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-30 | Tạo, sửa booking một phòng: **ngày đến và ngày đi** (số đêm tự tính và hiện ra), giờ nhận/trả dự kiến, khách, số người lớn/trẻ em, kênh, mã OTA, tiền, ghi chú; **lưu người nhập** | P1 | Có (thiếu giờ, số trẻ em) |
| F-31 | ~~Booking nhiều phòng (đoàn)~~: **không làm** (đã chốt Q1). Khách đặt nhiều phòng thì nhập mỗi phòng một booking, dùng chung mã đặt phòng OTA (F-36) | — | — |
| F-32 | ~~Đổi phòng giữa kỳ~~: **không làm**; nhân viên sửa booking (đổi phòng, đổi ngày), lịch sử thay đổi ghi lại | — | — |
| F-33 | Trạng thái: giữ chỗ (có hạn giữ), đã xác nhận, đã nhận phòng, đã trả phòng, đã hủy, không đến (no-show) | P1 | Một phần (thiếu giữ chỗ, no-show) |
| F-34 | Ghi giờ nhận/trả phòng thực tế; nhận sớm/trả muộn kèm phụ thu | P2 | Chưa |
| F-35 | Hủy booking: lý do, phí hủy (số tiền giữ lại). **Xóa booking** (nhập nhầm): booking biến mất khỏi lịch và danh sách nhưng vẫn lưu trong database và nhật ký; chủ đầu tư xem lại và khôi phục được | P1 | Một phần (có hủy, chưa có xóa mềm) |
| F-36 | Mã đặt phòng OTA, chặn nhập trùng mã **trên cùng một phòng**. Cùng mã ở phòng khác được phép (khách đặt nhiều phòng trong một mã) và MeStay hiện nhắc "mã này đã có ở phòng 104" | P1 | Một phần (đang chặn trùng mã trên mọi phòng, D19) |
| F-37 | Tìm phòng trống theo khoảng ngày, số khách, tòa | P1 | Có (trang **Tìm phòng trống**) |
| F-38 | Chặn trùng phòng ở mọi trường hợp | P1 | Có |
| F-39 | **Nhắc khóa lịch trên kênh khác**: khai báo mỗi phòng đang bán trên kênh nào. Khi nhập booking từ một kênh, MeStay hiện danh sách các kênh còn lại để nhân viên tích "đã khóa"; khi hủy thì nhắc mở lại. Màn hình tổng quan hiện những booking chưa khóa đủ | P1 | Chưa (đề xuất, xem Q13) |

### 3.5 Khách lưu trú

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-40 | Hồ sơ khách dùng lại: tên, SĐT, email, quốc tịch; gợi ý khi khách quay lại; lịch sử lưu trú | P2 | Chưa (tên khách đang lưu thẳng trong booking) |
| F-41 | Danh sách người ở từng phòng kèm giấy tờ (CCCD, hộ chiếu) để khai báo lưu trú | P2 | Chưa (xem Q3, NF-07) |
| F-42 | Đánh dấu khách (VIP, khách gây sự, không nhận lại) | P2 | Chưa |

### 3.6 Giá, tiền, thanh toán

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-50 | Tổng tiền booking | P1 | Có |
| F-51 | **Nhập tiền nhanh** (đã chốt Q6): chọn nhập theo "tổng tiền" hoặc "giá mỗi đêm", MeStay tự tính phần còn lại theo số đêm. Gõ tắt được `2tr5`, `850k`, `1.2tr`. Booking từ Airbnb chỉ việc dán tổng tiền, không phải tự chia | P1 | Chưa |
| F-51b | Chi tiết tiền theo dòng (phụ thu thêm người, nhận sớm, trả muộn, phí dọn, giảm giá) | P3 | Chưa |
| F-52 | Hoa hồng kênh: tỷ lệ mặc định theo kênh, số tiền hoa hồng của từng booking, doanh thu sau hoa hồng | P2 | Chưa (OTA chưa quan trọng) |
| F-53 | **Nhiều khoản thu cho một booking**: cọc, thu phần còn lại; phương thức (tiền mặt, chuyển khoản, thẻ, OTA thu hộ); người thu; ngày thu | P1 | Một phần (chỉ có số tiền "đã trả") (xem Q4, D3) |
| F-54 | Hoàn tiền cho khách | P2 | Chưa |
| F-55 | Đối soát tiền OTA chuyển về theo đợt với từng booking | P3 | Chưa |
| F-56 | Bảng giá theo ngày/mùa để gợi ý giá khi tạo booking trực tiếp | P3 | Chưa |

### 3.7 Chi phí vận hành

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-60 | Ghi chi phí theo tòa và danh mục: tiền thuê nhà, điện nước, dọn dẹp, sửa chữa, vật tư, lương; đính kèm ảnh hóa đơn | P2 | Chưa (xem Q2) |
| F-61 | Lợi nhuận từng tòa = doanh thu sau hoa hồng − chi phí | P2 | Chưa |

### 3.8 Buồng phòng

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-70 | Trạng thái vệ sinh phòng: sạch, bẩn, đang dọn, đã kiểm tra | P2 | Chưa (xem Q9) |
| F-71 | Danh sách phòng cần dọn hôm nay (theo khách trả phòng), giao cho nhân viên | P2 | Chưa |

### 3.9 Lịch, tổng quan, báo cáo

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-80 | **Lịch tổng quan (ưu tiên số một)**: mọi phòng của mọi tòa trên một dòng thời gian, lọc theo tòa, nhìn rõ phòng trống và phòng đã đặt, nhận diện kênh qua logo, xem tốt trên điện thoại | P1 | Có, thanh booking dùng tông xanh ngọc và xám, giữ màu logo kênh |
| F-82 | Lễ tân xem lịch các tòa được giao để tránh nhận trùng; có xem được lịch tòa khác (chỉ xem) hay không: xem Q16 | P1 | Một phần |
| F-81 | Tổng quan hôm nay: khách đến, khách đi, phòng đang có khách, tiền còn phải thu | P1 | Một phần (chưa có tiền còn phải thu) |
| F-90 | Doanh thu theo đêm, theo tòa, theo kênh; công suất phòng; giá trung bình mỗi đêm (ADR) | P1 | Có |
| F-91 | Doanh thu sau hoa hồng; RevPAR; tiền đã thu và chưa thu; tiền thu theo phương thức và theo người thu | P1 | Chưa |
| F-92 | Xuất báo cáo và danh sách booking ra Excel | P1 | Chưa |
| F-93 | So sánh với kỳ trước, xem theo tháng và năm | P2 | Chưa |
| F-94 | Tỷ lệ hủy, no-show, số ngày đặt trước, số đêm trung bình | P3 | Chưa |

### 3.10 Kênh bán

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-100 | Kênh bán lấy từ danh mục do quản trị hệ thống cấu hình (F-04). Giao diện có sẵn bộ icon: Airbnb, Booking.com, Agoda, Traveloka, Trip.com, Expedia, Facebook, TikTok, Zalo, Instagram, Google, khách trực tiếp, điện thoại, cộng tác viên, khác. Mỗi tenant bật những kênh mình dùng và đặt tỷ lệ hoa hồng riêng | P1 | Đã có 15 biểu tượng và bật/tắt kênh theo tenant. Chưa có hoa hồng riêng |
| F-101 | Đồng bộ iCal với OTA | P2 | Có, đang tắt |
| F-102 | Kết nối API chính thức của OTA | P3 | Chưa |

### 3.11 Kiểm soát và nhật ký

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-110 | **Nhật ký thao tác**: ai tạo, sửa, hủy, xóa, khôi phục booking; ai ghi hoặc xóa khoản thu; ai sửa thông tin phòng, tòa, nhân viên. Mỗi dòng lưu người làm, thời điểm, các trường thay đổi (cũ → mới) và bản chụp toàn bộ booking khi xóa | P1 | Chưa (đã chốt) (D7) |
| F-112 | Xem lịch sử thay đổi ngay trong chi tiết booking; xóa tài khoản nhân viên không làm mất tên họ trong booking và lịch sử | P1 | Chưa (đã chốt) |
| F-111 | Chốt ca lễ tân: tổng tiền mặt thu trong ca, bàn giao | P2 | Chưa |

### 3.12 Thông báo và nhập dữ liệu

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| F-120 | Cảnh báo trùng phòng qua Telegram | P2 | Có (đi cùng iCal) |
| F-121 | Báo booking mới, booking hủy; nhắc khách đến hôm nay. Ưu tiên thông báo đẩy của PWA (NF-17), Telegram hoặc Zalo là tùy chọn | P2 | Chưa |
| F-130 | Nhập tòa, phòng và các booking sắp tới từ file Excel khi bắt đầu dùng | P1 | Chưa |

## 4. Yêu cầu phi chức năng

| Mã | Nhóm | Yêu cầu | Hiện trạng |
|---|---|---|---|
| NF-01 | Quy mô | Giai đoạn 1: khoảng 80 phòng, 20 người dùng, khoảng 8.000 booking/năm. Thiết kế đủ cho một tenant 300 phòng và 50 tenant mà không đổi kiến trúc | Đáp ứng |
| NF-02 | Hiệu năng | Lịch 1 tháng của tất cả phòng tải dưới 1 giây; lưu booking dưới 0,5 giây; báo cáo 1 năm dưới 3 giây | Chưa đo |
| NF-03 | Toàn vẹn | Không thể trùng phòng kể cả khi hai người lưu cùng lúc (ràng buộc ở database); tiền là số nguyên VND; thay đổi tiền và booking nằm trong cùng giao dịch | Có |
| NF-04 | Toàn vẹn | Không xóa hẳn dữ liệu nghiệp vụ (booking, khoản thu, chi phí): chỉ hủy hoặc ẩn | Một phần |
| NF-05 | Bảo mật | Cách ly tenant: mọi truy vấn lọc theo tenant; thêm Row Level Security của Postgres trước khi có khách thứ hai | Một phần (mới lọc ở tầng ứng dụng) |
| NF-06 | Bảo mật | Chống xâm nhập, giới hạn tần suất truy cập: chi tiết ở mục 4.1 | Một phần |
| NF-07 | Dữ liệu cá nhân | Chỉ thu dữ liệu khách cần thiết; giấy tờ tùy thân lưu tách bảng, mã hóa, chỉ vai trò được phép mới xem; có thời hạn lưu và xóa. Cần xem quy định về bảo vệ dữ liệu cá nhân của Việt Nam, kể cả việc lưu ở Singapore, trước khi lưu CCCD/hộ chiếu | Chưa |
| NF-08 | Sao lưu | Sao lưu hằng ngày, giữ 30 ngày, mất tối đa 24 giờ dữ liệu, khôi phục trong 4 giờ; thử khôi phục mỗi quý | Chưa |
| NF-09 | Sẵn sàng | 99,5%/tháng (mất tối đa khoảng 3,6 giờ); deploy ngoài giờ cao điểm nhận/trả phòng | Phụ thuộc Railway |
| NF-10 | Giám sát | Cảnh báo khi API ngừng hoặc lỗi nhiều; lưu log lỗi | Chưa |
| NF-11 | Sử dụng | Dùng tốt trên điện thoại (lễ tân), tiếng Việt, ngày dd/MM/yyyy, tiền VND | Có |
| NF-12 | Thời gian | Múi giờ Asia/Ho_Chi_Minh; ngày lưu trú không lệch theo múi giờ | Có |
| NF-13 | Kiểm toán | Nhật ký thao tác giữ ít nhất 2 năm, không ai sửa hoặc xóa được, kể cả chủ đầu tư | Chưa |
| NF-14 | Bảo trì | Tài liệu cho người và AI; test tự động cho nghiệp vụ tiền và chống trùng; CI | Một phần |
| NF-15 | Chi phí | Hạ tầng giai đoạn 1 không quá khoảng 15 USD/tháng | Đáp ứng |
| NF-16 | Mở rộng | Thêm kênh, danh mục chi phí, phụ thu, trường thông tin phòng bằng cấu hình, không cần sửa code | Một phần: mô hình kinh doanh và bật/tắt thuê ngày, thuê tháng theo tòa; hình thức cho thuê theo phòng; khoản phí khác của hợp đồng thuê tháng, nước theo đồng hồ, đơn giá thuê tháng mặc định theo tòa (24/12/2026). Chưa có danh mục chi phí, phụ thu cho thuê ngày |
| NF-17 | PWA | Cài lên màn hình chính iOS và Android, mở như app, icon riêng. Khi mất mạng hiện màn hình báo mất kết nối, **không cho tạo hoặc sửa booking khi offline** (tránh trùng phòng). Không lưu dữ liệu nghiệp vụ trong cache của trình duyệt. Thông báo đẩy ở P2 (iPhone cần iOS 16.4 trở lên và phải cài app ra màn hình chính) | Đã có cài đặt và chặn ghi khi mất mạng. Chưa có thông báo đẩy |
| NF-18 | Giao diện | Thiết kế cho điện thoại trước: biểu mẫu mở từ đáy màn hình trên điện thoại, lịch cuộn ngang mượt, cột phòng và hàng ngày cố định khi cuộn | Một phần |

### 4.1 Bảo mật backend

| Mã | Yêu cầu | Ưu tiên | Hiện trạng |
|---|---|---|---|
| S-01 | Giới hạn tần suất toàn API theo IP (ví dụ 300 request/phút), trả lỗi 429 khi vượt | P1 | Chưa |
| S-02 | Giới hạn riêng cho đăng nhập: tối đa 5 lần sai trong 15 phút theo cặp IP + email; sau 10 lần sai khóa tài khoản 30 phút và báo chủ đầu tư | P1 | Chưa |
| S-03 | Không để lộ email có tồn tại hay không khi đăng nhập sai; mật khẩu tối thiểu 8 ký tự, băm bcrypt | P1 | Có |
| S-04 | Phiên đăng nhập: token truy cập ngắn hạn kèm token làm mới lưu trong database; đăng xuất, đổi mật khẩu, khóa tài khoản thì mọi phiên cũ hết hiệu lực ngay | P1 | Một phần (khóa tài khoản có tác dụng ngay vì mỗi request đọc lại người dùng; token sống 7 ngày, chưa thu hồi từng phiên) |
| S-05 | Xác thực hai lớp (mã OTP từ app) cho quản trị hệ thống và chủ đầu tư | P2 | Chưa |
| S-06 | HTTP security headers (helmet), CORS chỉ cho `app.mestay.io.vn`, giới hạn kích thước request, không trả chi tiết lỗi nội bộ ra ngoài | P1 | Một phần (có CORS) |
| S-07 | Kiểm tra mọi dữ liệu vào bằng zod; truy vấn tham số hóa qua Drizzle (chống SQL injection); giao diện không chèn HTML từ dữ liệu người dùng (chống XSS) | P1 | Có |
| S-08 | Phân quyền ở API theo tenant, tòa, vai trò; thêm Row Level Security của Postgres làm lớp thứ hai | P1 (RLS: P2) | Một phần |
| S-09 | Đặt API sau proxy của Cloudflare (tường lửa WAF, chống DDoS, ẩn địa chỉ máy chủ thật) thay vì chỉ trỏ DNS | P1 | Chưa |
| S-10 | Nhật ký bảo mật: đăng nhập thành công/thất bại, IP, thiết bị; cảnh báo khi đăng nhập từ thiết bị lạ | P2 | Chưa |
| S-11 | Khóa bí mật chỉ nằm trong biến môi trường; CI quét lỗ hổng thư viện (Dependabot hoặc `pnpm audit`) | P1 | Một phần |
| S-12 | Thông tin nhạy cảm của phòng (mã khóa cửa, mã cổng) chỉ người được gán tòa đó mới xem được | P1 | Chưa |

## 5. Ảnh hưởng tới thiết kế database (đề xuất)

| Mã | Đề xuất | Vì sao | Ưu tiên |
|---|---|---|---|
| D1 | ~~Tách "đơn đặt" khỏi "phòng lưu trú"~~ **Không làm (đã chốt Q1)**: giữ một booking là một phòng. Ghi chú cũ:: `reservations` (khách, kênh, mã OTA, tiền, trạng thái) có nhiều `stays` (phòng, ngày nhận, ngày trả). Ràng buộc chống trùng chuyển sang `stays` | Làm được booking đoàn (F-31) và đổi phòng (F-32). Đổi cấu trúc sau khi đã có dữ liệu thật sẽ rất tốn công, nên nên làm ngay | P1 |
| D2 | **Không làm bảng `charges`** (đã chốt Q6). Booking lưu `total_amount`; số đêm tính từ ngày; giá mỗi đêm hiển thị = tổng ÷ số đêm. Nhập theo giá mỗi đêm thì tổng = giá × số đêm, lưu đúng tổng | Đơn giản, báo cáo theo đêm vẫn chia đều như hiện tại | P1 |
| D3 | Bảng `payments`: mỗi lần thu hoặc hoàn tiền (loại, phương thức, ai thu: khách sạn hay OTA, người ghi, thời điểm) | Cọc nhiều lần, công nợ, đối chiếu tiền mặt (F-53, F-91, F-111). Số tiền "đã trả" sẽ tính từ bảng này | P1 |
| D4 | Hoa hồng: tỷ lệ mặc định trên kênh; số tiền hoa hồng lưu cố định vào đơn lúc tạo | Đổi tỷ lệ sau này không làm sai báo cáo cũ (F-52) | P2 |
| D5 | **Kênh bán thành bảng `sales_channels` dùng chung** (quản trị hệ thống quản lý: mã, tên, mã icon, màu, thứ tự, bật/tắt) và bảng `tenant_channels` (tenant bật kênh nào, tỷ lệ hoa hồng). Icon lưu dạng mã (`airbnb`, `agoda`…), hình nằm sẵn ở giao diện | Đã chốt (F-04, F-100) | P1 |
| D6 | `guests` theo tenant, đơn trỏ tới khách đại diện; `stay_guests` cho người ở từng phòng; giấy tờ tùy thân để bảng riêng | Hồ sơ khách dùng lại (F-40); khai báo lưu trú (F-41); bảo vệ dữ liệu nhạy cảm (NF-07) | P2 (bảng `guests` có thể làm từ P1) |
| D7 | `audit_logs`: tenant, người làm (lưu cả tên tại thời điểm đó), đối tượng, mã đối tượng, hành động (tạo, sửa, hủy, xóa, khôi phục), các trường thay đổi (JSON cũ → mới), bản chụp khi xóa, IP, thời điểm. Ghi trong cùng giao dịch với thao tác; database chặn sửa và xóa bảng này | Đã chốt (F-110, F-112, NF-13) | P1 |
| D8 | `expense_categories` và `expenses` theo tòa | Lợi nhuận từng tòa (F-60, F-61) | P2 |
| D9 | Trạng thái vệ sinh trên phòng, bảng `housekeeping_tasks` | F-70, F-71 | P2 |
| D10 | Tenant thêm gói, giới hạn phòng, ngày hết hạn, cài đặt (giờ nhận/trả mặc định) | F-02, F-10 | P3 (thêm cột thì rẻ) |
| D11 | Trạng thái đơn thêm "giữ chỗ" (kèm hạn giữ) và "không đến" | F-33 | P1 |
| D12 | File đính kèm (ảnh giấy tờ, hóa đơn chi phí) lưu trên Cloudflare R2, database chỉ lưu đường dẫn | Không làm phình database | P2 |
| D13 | **Bỏ bảng `room_types`**; sức chứa và giá mặc định nằm trên `rooms`. Nếu sau này khách SaaS cần loại phòng thì thêm lại | Đã chốt (F-11) | P1 |
| D14 | `rooms` và `properties` thêm các cột thông tin cố định (wifi, mã khóa, tầng máy giặt…) và một cột `extra_info` (JSON, danh sách nhãn + giá trị) cho trường tự do | Đã chốt (F-10, F-12) | P1 |
| D15 | `room_channel_listings` (phòng đang bán trên kênh nào, mã hoặc link listing) và `channel_closures` (với mỗi đơn: kênh nào đã khóa, ai khóa, lúc nào) | F-39 | P1 nếu chốt Q13 |
| D16 | **Xóa mềm**: đơn đặt và khoản thu có `deleted_at`, `deleted_by`; đơn đã xóa hoặc hủy không chiếm phòng. Tài khoản nhân viên không xóa hẳn, chỉ vô hiệu hóa | Đã chốt (F-35, F-112) | P1 |
| D17 | `message_templates` theo tenant hoặc theo tòa, có biến điền sẵn (`{ten_khach}`, `{wifi}`…) | F-14 | P1 nếu chốt Q12 |
| D18 | `auth_sessions` (token làm mới, thiết bị, IP, thu hồi) và `login_attempts` (đếm lần đăng nhập sai) | S-02, S-04, S-10 | P1 |
| D19 | Đổi chỉ mục duy nhất của mã OTA từ (tenant, kênh, mã) thành (tenant, kênh, mã, phòng) | F-36: khách đặt nhiều phòng dùng chung một mã | P1 |

Sơ đồ quan hệ dự kiến nếu chấp nhận các đề xuất trên (chưa có cột):

```mermaid
erDiagram
    sales_channels ||--o{ tenant_channels : "tenant bật"
    tenants ||--o{ tenant_channels : "cấu hình"
    tenants ||--o{ properties : "có"
    tenants ||--o{ users : "có"
    tenants ||--o{ guests : "có"
    users }o--o{ properties : "được gán"
    properties ||--o{ rooms : "có"
    properties ||--o{ message_templates : "mẫu tin nhắn"
    rooms ||--o{ room_channel_listings : "bán trên kênh"
    sales_channels ||--o{ bookings : "nguồn"
    guests ||--o{ bookings : "người đặt"
    rooms ||--o{ bookings : "được đặt"
    bookings ||--o{ channel_closures : "đã khóa kênh"
    bookings ||--o{ payments : "các lần thu (P2)"
    rooms ||--o{ room_blocks : "khóa phòng"
    properties ||--o{ expenses : "chi phí"
    tenants ||--o{ audit_logs : "nhật ký"
    users ||--o{ auth_sessions : "phiên đăng nhập"
```

Khóa phòng hiện nằm chung bảng `bookings` (`kind = 'block'`) nên dùng luôn ràng buộc chống trùng; đề xuất giữ nguyên cách này, sơ đồ vẽ `room_blocks` riêng chỉ để dễ nhìn.

## 6. Câu hỏi cần anh chốt

Đã trả lời: Q1 (không làm đoàn/đổi phòng), Q6 (tổng tiền hoặc giá mỗi đêm), Q7 (kênh bán do quản trị hệ thống cấu hình), Q8 (lễ tân có quyền, có lịch sử).

| Mã | Câu hỏi | Ảnh hưởng |
|---|---|---|
| Q2 | Có cần theo dõi chi phí và lợi nhuận từng tòa không? Các tòa là nhà sở hữu hay đi thuê lại? | D8, F-60 |
| Q3 | Lễ tân có muốn nhập CCCD/hộ chiếu khách vào MeStay để khai báo lưu trú, hay vẫn làm riêng trên ứng dụng của công an? | D6, F-41, NF-07 |
| Q4 | Với từng kênh: OTA thu tiền khách rồi chuyển lại, hay khách trả tại chỗ? Lễ tân có thu tiền mặt không, có cần đối chiếu tiền theo ca? | D3, F-53, F-111 |
| Q5 | Với booking OTA, lễ tân nhập số tiền nào: **khách trả** hay **chủ thực nhận** (sau phí OTA)? Đề xuất: số chủ thực nhận, để báo cáo doanh thu là tiền thật, không cần tính hoa hồng | F-51, F-90 |
| Q9 | Có đội buồng phòng riêng cần dùng app không? | D9, F-70 |
| Q10 | Giữ chỗ chưa cọc có chặn phòng không? Hết hạn giữ thì tự hủy hay chỉ nhắc? | D11, F-33 |
| Q11 | Sau này có làm trang cho khách tự đặt phòng và thanh toán online không? | Phạm vi, giá, thanh toán |
| Q12 | Có cần tính năng tạo tin nhắn hướng dẫn nhận phòng từ mẫu như OmniHost không? | F-14, D17 |
| Q13 | Có muốn MeStay nhắc và đánh dấu "đã khóa lịch trên kênh khác" cho từng booking không? Mỗi phòng của NM Home có đăng trên cả 3 kênh không? | F-39, D15 |
| Q14 | Ai được xem mã khóa cửa, mã cổng: mọi nhân viên của tòa, hay chỉ quản lý trở lên? | S-12 |
| Q15 | Vai trò "booking agent" (người chỉ nhập booking, không thu tiền, không xem báo cáo) như OmniHost có cần không? | F-24 |
| Q16 | Lễ tân tòa A có cần **xem** (không sửa) lịch tòa B không? Ví dụ để giới thiệu khách sang tòa khác khi tòa mình hết phòng | F-82, phân quyền |

## 7. Tham khảo giao diện: OmniHost

Dự án cũ `~/Workspace/ductv/OmniHost` (Next.js + Supabase, cùng nghiệp vụ). Những phần sẽ học theo khi làm lại giao diện lịch của `apps/web`:

- **Lịch timeline** (`components/calendar/TimelineCalendar.tsx`): cột số phòng và hàng ngày cố định khi cuộn; mỗi ngày rộng 64px, mỗi phòng cao 56px; tô nền hôm nay và cuối tuần; booking đã qua làm mờ; tên khách bám theo khi cuộn ngang; ô trống hiện giá của đêm đó.
- **Thao tác trên lịch**: bấm ô trống mở lựa chọn (tạo booking, khóa phòng, đặt giá); bấm booking mở ngăn chi tiết rồi mới sửa (`ActionChoiceDrawer`, `BookingDetailDrawer`, `EditBookingDrawer`, `BlockRoomDrawer`, `SetRateDrawer`).
- **Icon kênh** (`components/booking/SourceIcon.tsx`): dùng thư viện `simple-icons` cho logo thương hiệu, kênh không có sẵn thì tự vẽ SVG.
- **Thông tin tòa và phòng** (`supabase/migrations/000_base_tables.sql`): mã cổng, wifi sảnh, ghi chú gửi xe, nước uống, mã hộp khóa, tầng máy giặt/máy sấy.
- **Mẫu tin nhắn gửi khách** (trang `generator`, `templates`).
- **Nhật ký booking** (bảng `booking_history`, có bản chụp booking khi xóa) và giữ booking khi xóa nhân viên.
- **PWA**: màn hình mất kết nối, không cache dữ liệu ứng dụng.

Không mang sang: Supabase (MeStay dùng NestJS + Drizzle), RLS viết theo `auth.uid()` của Supabase.
