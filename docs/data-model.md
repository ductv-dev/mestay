# Cơ sở dữ liệu

Nguồn chuẩn: [`packages/db/src/schema.ts`](../packages/db/src/schema.ts). Migration trong [`packages/db/drizzle/`](../packages/db/drizzle). Lý do thiết kế từng bảng: [db-design.md](db-design.md) (thiết kế v2, đã áp dụng).

## Sơ đồ

```
sales_channels (dùng chung) ─< tenant_channels >─ tenants
plans (dùng chung) ─< tenants ─< tenant_subscriptions >─ plans
                                                    │
tenants ─┬─< users ─────< user_property_access >──┐ │
         │                                        │ │
         └─< properties ─< rooms ◄────────────────┘ │
                             │
                             ├─< room_channel_listings >─ sales_channels
                             ├─< ical_feeds >─ sales_channels
                             ├─< bookings >─ sales_channels (channel_id)
                             │      ├─< booking_channel_closures >─ sales_channels
                             │      └── leases ─< lease_periods
                             └─< sync_conflicts
properties ─< lease_payment_options
audit_logs, auth_sessions, login_attempts, message_templates
```

Mọi bảng nghiệp vụ có `tenant_id` (xóa tenant thì xóa dây chuyền). Khóa chính là `uuid` (`gen_random_uuid()`), trừ `audit_logs` và `login_attempts` dùng `bigint identity`.

## Bảng

### `tenants`: khách hàng (chủ đầu tư)
`id, name, slug (unique), home_pending, phone, email, address, logo_id, is_active, suspended_reason, plan_id, expires_on, is_trial, settings (jsonb)`. Tenant bị khóa (`is_active=false`) thì không ai trong tenant đăng nhập được và iCal xuất bị tắt; `suspended_reason` ghi lý do. `plan_id` (bắt buộc) là gói đang dùng. `expires_on` (`date`, chuỗi `YYYY-MM-DD`) là ngày cuối được dùng, null là không hết hạn. CHECK: đang dùng thử thì phải có `expires_on`.

### `plans`: gói dịch vụ (dùng chung)
`id, name, description, price_monthly, price_yearly_monthly, max_properties, max_rooms, max_users, is_active, show_on_landing, is_featured, created_at, updated_at`. Giới hạn null là không giới hạn. `show_on_landing` (mặc định false, migration `0019`) bật hiện trên trang Báo giá; gói ngừng bán không hiện dù bật. `price_yearly_monthly` (migration `0020`) là giá mỗi tháng khi trả theo năm, null là chỉ bán theo tháng; CHECK `plans_yearly_price_check` buộc nằm trong `[0, price_monthly]`. `is_featured` là gói đề xuất trên landing; index duy nhất có điều kiện `plans_featured_unique` giữ nhiều nhất một gói. Tên duy nhất không phân biệt hoa thường. Gói ngừng bán (`is_active=false`) không chọn được cho khách mới hoặc khi đổi gói, khách đang dùng vẫn giữ. Không xóa gói. Migration `0016_plans` tạo sẵn Basic, Plus, Pro.

### `tenant_subscriptions`: lịch sử gói và thanh toán
`id, tenant_id, plan_id, kind, starts_on, ends_on, months, amount, method, paid_on, note, created_by_id, created_by_name, created_at, voided_at, voided_by_name, void_reason`. Mỗi lần tạo khách, gia hạn hoặc điều chỉnh thêm một dòng; `ends_on` là ngày hết hạn sau lần đó.
- `kind`: `trial` (dùng thử), `renewal` (gia hạn có thu tiền), `adjustment` (đổi gói hoặc hạn không thu tiền).
- CHECK: `renewal` phải có `months > 0`, `paid_on`, `method`, `starts_on`, `ends_on`; `amount >= 0`; có `voided_at` thì phải có `void_reason` và ngược lại. API ghi `amount = 0` cho dùng thử và điều chỉnh.
- Hủy (`voided_at`) chỉ áp dụng cho `renewal`: không tính vào doanh thu, không đổi `tenants.expires_on`.

### `private_images`

Mỗi ảnh có UUID riêng, `tenant_id`, `created_by_id`, `created_at`, loại `kind`, kho `backend` và trạng thái `state`. Giấy tờ có thêm `property_id` và khi lưu xong có `booking_id`. Tệp WebP lưu tại `<tenant_id>/<id>.webp` trong kho riêng tư. PostgreSQL chỉ lưu siêu dữ liệu.

Bản nháp `draft` được chuyển thành `linked` trong giao dịch gắn UUID vào `tenants.logo_id`, `bookings.residents[].documents` hoặc `bookings.residents[].visaHistory[].imageId`. Khi thay hoặc gỡ ảnh, xóa booking hoặc hủy hợp đồng, API chuyển ảnh sang `retired` cùng giao dịch gỡ liên kết rồi bắt đầu xóa tệp sau khi commit. Dòng `retired` chỉ bị xóa sau khi kho xác nhận đã xóa tệp.

Tác vụ `ImageCleanup` cũng xử lý booking đã xóa từ phiên bản cũ và ảnh hết hạn sau 6 tháng kể từ ngày trả phòng. Tác vụ khóa dòng booking, kiểm tra cùng tenant và tòa, chỉ bỏ `documents` và `visaHistory[].imageId`, tăng phiên bản và ghi nhật ký hệ thống. Không ghi nội dung giấy tờ vào nhật ký.

### `users`
`id, tenant_id (null với super_admin), email, password_hash (bcrypt), full_name, phone, role, is_active, deleted_at, session_version, failed_login_count, locked_until, password_changed_at, last_login_at`.
- Email duy nhất không phân biệt hoa thường trên các dòng `deleted_at IS NULL`. API luôn lưu email chữ thường.
- CHECK: `super_admin` ⇔ `tenant_id is null`.
- Khóa đặt `is_active=false`. Xóa mềm đặt thêm `deleted_at`, gỡ phân quyền tòa và giữ liên kết với booking và nhật ký. CHECK yêu cầu tài khoản đã xóa phải ngừng hoạt động.
- JWT chứa phiên bản `session_version`. Tăng giá trị này để thu hồi mọi phiên cũ, kể cả token cấp trong cùng giây. Token trước migration có phiên bản mặc định 0.
- `failed_login_count`, `locked_until`: khóa tạm sau nhiều lần sai mật khẩu ([quy tắc](business-rules.md#đăng-nhập-và-bảo-mật)).
- `password_changed_at`: token phát hành trước thời điểm này bị từ chối.

### `user_property_access`
`(user_id, property_id), tenant_id, access`: tòa mà manager/staff được làm việc. `access = 'edit'` (vận hành) hoặc `'view'` (chỉ xem lịch). Owner không cần dòng nào (thấy và sửa tất cả).

### `auth_sessions`, `login_attempts`
- `login_attempts` ghi kết quả đăng nhập, email, IP và trình duyệt. Migration `0014_user_sessions` thêm `user_agent` và chỉ mục theo `user_id, id` để phân trang lịch sử của từng tài khoản.
- `auth_sessions` lưu bản băm JWT trong `token_hash`, thiết bị, IP, lần hoạt động gần nhất, hạn dùng và thời điểm thu hồi. JWT cũ chưa có `jti` còn hiệu lực được đăng ký khi truy cập lại. Phiên hỗ trợ có `impersonator_id` (quản trị viên đăng nhập thay, xóa thì phiên mất theo) và `support_reason`; CHECK: có người hỗ trợ thì phải có lý do.

### `sales_channels`: danh mục kênh bán (dùng chung)
`id, code (unique, không đổi), name, icon_key, color (#RRGGBB), is_ota, sort_order, is_active`. Chỉ super_admin sửa. `icon_key` là một mã trong `CHANNEL_ICON_KEYS` (giao diện có sẵn icon). Migration `0001` tạo sẵn 15 kênh: Airbnb, Booking.com, Agoda, Traveloka, Trip.com, Expedia, Khách trực tiếp, Điện thoại, Facebook, Zalo, TikTok, Instagram, Google, Cộng tác viên, Khác.

### `tenant_channels`
`(tenant_id, channel_id), is_enabled, commission_rate`: kênh mỗi tenant đang dùng. Tenant mới được bật sẵn `DEFAULT_TENANT_CHANNEL_CODES` (Airbnb, Booking.com, Agoda, Khách trực tiếp). `commission_rate` để dành cho tính hoa hồng (P2).

### `properties`: tòa
`id, tenant_id, name, business_type, features, purpose, sign_name, address, city (mặc định 'Đà Nẵng'), map_url, phone, check_in_time (14:00), check_out_time (12:00), turnover_minutes (30), hourly_combos, gate_code, lobby_wifi_name, lobby_wifi_password, parking_note, notes, extra_info, lease_defaults, sort_order, is_active, deleted_at`. Unique `(tenant_id, name)` khi `deleted_at IS NULL`. Tòa tạm dừng có `is_active=false`. Xóa mềm còn đặt `deleted_at` trên tòa và các phòng, gỡ phân quyền trên tòa trong cùng giao dịch.
- `business_type` (enum `property_type`: `apartment`, `homestay`, `hourly_homestay`, `hotel`, `boarding_house`, mặc định `apartment`) là mô hình kinh doanh, chỉ dùng để gợi ý tính năng mặc định (`DEFAULT_PROPERTY_FEATURES`).
- `features` (mảng enum `property_feature`: `daily`, `monthly`, `hourly`; mặc định `{daily,monthly}`) là tính năng tòa đang bật. CHECK `properties_rental_check` buộc có ít nhất `daily` hoặc `monthly`, `properties_hourly_check` buộc `hourly` đi cùng `daily` (so sánh qua `features::text[]` vì giá trị enum mới không dùng được trong cùng transaction tạo ra nó). API lưu mảng đã bỏ trùng, theo thứ tự `PROPERTY_FEATURES`.
- `turnover_minutes` (`smallint`, 0–240, CHECK `properties_turnover_check`) là thời gian dọn phòng giữ thêm sau mỗi lượt. `hourly_combos` (JSONB, mặc định `[]`) là danh sách combo thuê giờ `{ name, price, minutes, endTime, startFrom, startTo, extraHourPrice }`, validate bằng `hourlyCombosSchema` (đúng một trong `minutes`/`endTime`).
- `lease_defaults` (JSONB, `NULL` = chưa đặt) là đơn giá thuê tháng mặc định của tòa: `electricityRate`, `waterRate`, `waterPerPerson`, `waterMetered`, `serviceFee`, `otherFees`. Không có tiền phòng. Chỉ dùng để điền sẵn form hợp đồng mới, validate bằng `leaseDefaultsSchema`. Hợp đồng lưu bản sao riêng nên đổi đơn giá mặc định không ảnh hưởng hợp đồng đang chạy.

### `rooms`
`id, tenant_id, property_id, name, floor, capacity, base_price, rental_mode, wifi_name, wifi_password, door_code, washer_floor, dryer_floor, notes, extra_info, sort_order, is_active, deleted_at, ical_export_token`.
- `rental_mode` (`flexible`, `daily`, `monthly`; mặc định `flexible`) chỉ có tác dụng khi tòa bật cả `daily` lẫn `monthly`. Tòa chỉ bật một hình thức thì mọi phòng theo tòa (`effectiveRentalMode` trong `@mestay/shared`). Loại lượt thuê thực tế nằm ở `bookings.kind`.
- Unique `(property_id, name)` khi `deleted_at IS NULL`. Phòng bị xóa mềm phải có `is_active=false`.
- `extra_info` (cả ở `properties`): `jsonb` dạng `[{ label, value }]` cho thông tin tự do.
- `ical_export_token`: chuỗi hex 64 ký tự ngẫu nhiên, nằm trong link iCal xuất cho OTA.
- Ngừng hoạt động đặt `is_active=false` và vẫn mở lại được. Xóa phòng có lịch sử đặt thêm `deleted_at`. Chỉ phòng chưa có lịch sử mới xóa hẳn. Khóa ngoại từ booking sang phòng dùng `ON DELETE NO ACTION`.
- Khi xóa, API khóa dòng tòa hoặc phòng bằng `FOR UPDATE` trước khi kiểm tra booking. Trigger `bookings_room_not_deleted` lấy khóa `FOR SHARE` trên tòa rồi phòng cùng tenant khi ghi lịch hoặc khôi phục. Tòa hoặc phòng đã xóa không nhận lịch. Tạm dừng chặn thêm, khôi phục, chuyển vào và mở rộng ngày thuê. Từ migration `0021`, trigger còn kiểm tra hình thức cho thuê khi tạo, khôi phục hoặc chuyển phòng: `reservation` cần phòng nhận thuê ngày (lỗi `MS003`), `monthly` cần phòng nhận thuê tháng (lỗi `MS004`). Lịch khóa và booking kéo về từ iCal (`ical_feed_id` có giá trị) không bị kiểm tra; đổi ngày hay gia hạn lượt đã có cũng không. API đổi hai mã lỗi này thành 409.

### `room_channel_listings`
`room_id, channel_id, listing_ref, is_active`: phòng đang đăng bán trên kênh nào. Unique `(room_id, channel_id)`. Dùng để nhắc khóa lịch trên các kênh khác khi có booking.

### `bookings`
Một booking là **một phòng**. Khách đặt nhiều phòng = nhiều booking dùng chung `external_ref`.

| Cột | Ý nghĩa |
|---|---|
| `room_id`, `property_id` | `property_id` lưu thừa để lọc theo tòa nhanh; luôn bằng tòa của phòng |
| `kind` | `reservation` (khách thuê ngày), `monthly` (hợp đồng tháng) hoặc `block` (khóa phòng) |
| `residents` | Mảng JSONB hồ sơ lưu trú, mặc định `[]`. Mỗi phần tử có tên, loại khách, ngày đăng ký và hạn. Khách nước ngoài có thêm số và hạn visa hiện tại, ảnh ở `documents.visa`. Mảng tùy chọn `visaHistory` lưu số, hạn và mã ảnh của từng visa cũ trong lượt ở, mới nhất trước. Nhật ký chỉ ghi số hồ sơ khi thay đổi. |
| `channel_id` | FK `sales_channels`. Bắt buộc với `reservation`, null với `monthly` và khóa phòng thủ công |
| `external_ref` | Mã đặt phòng trên kênh, nhập tay, chữ in hoa |
| `check_in`, `check_out` | `date`; ngày đến, ngày đi; khoảng `[check_in, check_out)` |
| `arrival_time`, `departure_time` | Giờ đến/đi dự kiến (`time`) |
| `hourly`, `combo_name` | Lượt thuê giờ (`reservation` nhập tổng tiền, tối đa 24 giờ, CHECK `bookings_hourly_check`) và tên combo lúc tạo |
| `starts_at`, `ends_at`, `blocked_until` | `timestamp` không múi giờ = giờ Việt Nam. Lượt thuê giờ: API ghi `starts_at`/`ends_at`. Lượt theo ngày: trigger tính `check_in + check_in_time` và `check_out + least(check_out_time, check_in_time)` của tòa. `blocked_until` = `ends_at` + thời gian dọn (lượt theo ngày: không quá `check_in_time − check_out_time` để hai khách đêm nối nhau không trùng). CHECK `bookings_times_check`: `starts_at < ends_at ≤ blocked_until` |
| `guest_name`, `guest_phone`, `guest_email`, `adults`, `children` | Thông tin khách |
| `rate_mode`, `nightly_rate` | Cách nhân viên nhập tiền: `total` hoặc `per_night` (kèm giá mỗi đêm) |
| `total_amount` | `numeric(14,0)` VND, **số tiền chủ thực nhận** của booking ngày. Hợp đồng tháng lưu tiền theo kỳ, cột này bằng 0. |
| `deleted_at`, `deleted_by_id`, `delete_reason` | Xóa mềm, cũng là hủy booking. `deleted_by_id` trống = đồng bộ iCal tự xóa |
| `created_by_id`, `updated_by_id`, `version` | Người tạo/sửa; `version` tăng mỗi lần sửa |
| `external_uid`, `external_summary`, `ical_feed_id` | Chỉ có với booking kéo về từ iCal |

Ràng buộc quan trọng:
- **`bookings_no_overlap`** (migration [0001](../packages/db/drizzle/0001_constraints_and_seed.sql), viết tay): `EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out, '[)') WITH &&) WHERE deleted_at IS NULL AND NOT hourly` (điều kiện từ migration [0002](../packages/db/drizzle/0002_remove_booking_status.sql) và [0023](../packages/db/drizzle/0023_hourly_stays.sql)). Cần extension `btree_gist`.
- **`bookings_no_overlap_time`** (migration 0023): `EXCLUDE USING gist (room_id WITH =, tsrange(starts_at, blocked_until, '[)') WITH &&) WHERE deleted_at IS NULL`. Bắt trùng giữa lượt thuê giờ với nhau và với lượt theo ngày. Giữa hai lượt theo ngày ràng buộc này không bắt thêm gì so với `bookings_no_overlap`.
- Trigger **`bookings_room_not_deleted`** (hàm `check_booking_room_exists`) chạy trước khi ghi: chặn phòng đã xóa (`MS001`), tòa/phòng tạm dừng (`MS002`), phòng không nhận thuê ngày/tháng/giờ (`MS003`/`MS004`/`MS005`), và tính `starts_at`, `ends_at`, `blocked_until`, cùng `check_in`/`check_out` của lượt thuê giờ (`check_out = check_in + 1`). Đổi giờ nhận/trả hoặc thời gian dọn của tòa không tính lại booking đã có.
- **`bookings_external_ref_unique`**: unique `(tenant_id, channel_id, external_ref, room_id)` khi `external_ref is not null` và chưa xóa.
- **`bookings_rate_check`**: khi `rate_mode = 'per_night'` thì `total_amount = nightly_rate × số đêm`.
- **`bookings_channel_check`**: `reservation` phải có `channel_id`.
- **`bookings_feed_uid_unique`**: unique `(ical_feed_id, external_uid)`.

### `leases`, `lease_periods` và `lease_payment_options`

- `leases.booking_id` là khóa chính, đồng thời tham chiếu booking giữ lịch. Booking lưu ngày bắt đầu, ngày kết thúc, người thuê chính, tổng số người trong `adults`, ghi chú và phiên bản. Hợp đồng lưu WhatsApp, danh sách người ở dạng JSON, chỉ số điện đầu, ngày mốc, đơn giá mặc định, `advance_from` (ngày bắt đầu thu tiền phòng trước, `NULL` là thu cuối kỳ) và `external_deposit` (cọc đã nhận ngoài MeStay). Cả hai bảng thuê tháng được lọc theo `tenant_id`, `property_id`.
- `lease_periods` có khóa chính `(booking_id, start_date, opening)`: hóa đơn nhận phòng (`opening = true`) trùng ngày đầu với kỳ đầu. Mỗi lần ký hoặc gia hạn sinh các kỳ liên tiếp. `end_date` là ngày đầu sau kỳ, `full_end` là mốc tương ứng nếu thuê đủ tháng. Ngày cuối trên hóa đơn bằng `end_date - 1`. Trước khi lập hóa đơn, API trả `monthlyPrices` gốc và `prices` đã chia theo số ngày. Khi lập, lưu giá thực tế của kỳ, chỉ số đầu/cuối, số người và tổng tiền. Ràng buộc SQL kiểm tra công thức.
- Từ `0011_advance_rent_and_checkout`, `rent_start`, `rent_end`, `rent_full_end` là khoảng thuê mà tiền phòng trên hóa đơn trả cho. Thu cuối kỳ thì trùng kỳ, thu trước thì là kỳ sau (bắt đầu tại `end_date`), `NULL` ở quyết toán trả phòng và khi đó `rent = discount = 0`. Mỗi `rent_start` chỉ xuất hiện một lần trong hợp đồng. `deposit_charge` chỉ có ở hóa đơn nhận phòng, `deposit_used` là cọc trừ khi quyết toán. Hóa đơn nhận phòng không tính điện, nước, dịch vụ. `checkout_fees` lưu cách tính nước, dịch vụ của kỳ bị rút ngắn, `checkout_extras` lưu phụ phí hư hỏng, vệ sinh khi quyết toán. Migration gán khoảng thuê bằng chính kỳ cho dữ liệu cũ nên hợp đồng cũ vẫn thu cuối kỳ.
- Sửa ngày hợp đồng yêu cầu hoàn tác hết các lần thu trong `installments`, sau đó xóa mọi `lease_periods` của hợp đồng và lập lại. Bản cũ chỉ còn trong `audit_logs.snapshot.removedPeriods`.
- `total IS NULL` là chưa lập hóa đơn. `invoice` lưu mã, ngày lập, tên tòa, phòng và khách tại thời điểm lập. `invoice_language` và `sent_at` ghi nhận bản gửi, `confirmed_at` ghi nhận đã chốt theo phản hồi khách. `paid_at`, `payment_method`, `payment_reference`, `collected_by` dùng đối soát. Các thao tác ghi khóa booking bằng `FOR UPDATE`, kiểm tra `version` và ghi nhật ký cùng giao dịch.
- Migration `0007_lease_invoices` giữ nguyên số tiền và trạng thái đã thu của kỳ cũ, không tự gán phương thức hay ngày xác nhận. Kỳ cũ chưa thu phải gửi và xác nhận trước khi thu.
- Từ `0022_lease_fees_water_meter`, cả `leases` và `lease_periods` có `water_metered` (mặc định `false`) và `other_fees` (JSONB, mặc định `[]`). `leases.initial_water` là chỉ số nước lúc bàn giao, `lease_periods.start_water`, `end_water` là chỉ số nước của kỳ.
  - Nước theo đồng hồ: `water_rate` là giá mỗi m³, không chia theo ngày. Không đồng thời `water_per_person` (CHECK `leases_prices_check`, `lease_periods_prices_check`).
  - Kỳ tính nước theo đồng hồ (trừ hóa đơn nhận phòng) phải có cả hai chỉ số nước khi lập hóa đơn. Kỳ khác để `NULL`. Số nước đầu kỳ là số cuối của kỳ gần nhất có chỉ số nước, nếu chưa có thì là `initial_water`.
  - `other_fees` là mảng `{ name, amount, per, quantity }` với `per` là `room` (cố định mỗi phòng), `person` (nhân số người của kỳ) hoặc `unit` (nhân `quantity`, ví dụ số xe). Tối đa 10 khoản. Hàm SQL `lease_fees_valid(jsonb)` kiểm tra hợp lệ, `lease_fees_total(jsonb, people)` tính tổng. CHECK không chạy được truy vấn con nên phải dùng hàm `IMMUTABLE`.
  - `lease_periods_bill_check` cộng tiền nước theo cách tính của kỳ và `lease_fees_total(other_fees, people)`. Hóa đơn nhận phòng phải có tổng khoản phí khác bằng 0. Dữ liệu cũ có `other_fees = []` và `water_metered = false` nên công thức không đổi.
- `lease_payment_options` lưu cấu hình phương thức nhận tiền theo `tenant_id` và `property_id`. Tên đang hoạt động là duy nhất trong tòa, không phân biệt hoa thường. Chuyển khoản có tên ngân hàng, số tài khoản dạng chuỗi và người thụ hưởng. Ngừng dùng đặt `is_active = false`.
- Migration `0013_lease_installments` thêm `installments` dạng mảng JSONB mặc định rỗng. Mỗi lần thu trước hoặc thu một phần lưu `paidAt` ISO UTC, `collectedBy`, `lines` chụp phương thức, `received` và `advance`. Không ghi đè tổng hóa đơn hoặc số cọc. Khi tất toán, `paid_at` của kỳ là thời điểm lần cuối và `collection` là tổng hợp toàn kỳ. Tất toán bằng nhiều giao dịch lưu các giao dịch trước vào `installments` (mỗi giao dịch một phần tử, giờ riêng), `paid_at` là giao dịch muộn nhất. Đối soát tách dòng và trừ số đã nhận trước khỏi lần cuối. Dữ liệu cũ giữ nguyên.
- Từ `0015_lease_rounding`, `collection.waived` lưu tiền lẻ được bỏ qua khi tất toán (1–999 đ). Nếu thiếu trường này thì tính là 0. Khoản này không được tính vào `received`.
- Từ `0008_lease_collections`, `lease_periods.credit` lưu tiền dư nhận từ kỳ trước, mặc định 0. `collection` lưu các khoản thu cùng thông tin phương thức tại lúc thu và phần trả lại, chuyển tiếp hoặc chấp nhận. Tiền thực thu cộng số dư đầu kỳ, cọc dùng khi quyết toán và tiền lẻ được bỏ qua bằng chi phí kỳ này cộng phần chuyển tiếp và phần dư được chấp nhận. Hoàn cọc lưu `received` âm, `returned` và `refund` (phương thức, mã giao dịch). SQL giới hạn phần dư được giữ lại từ 0 đến 10.000 đ. Khi chuyển dư hoặc hoàn tác, cả hai kỳ được cập nhật và ghi nhật ký trong một giao dịch. Các khoản thu cũ giữ nguyên với `collection IS NULL`.

### `booking_channel_closures`
`(booking_id, channel_id), closed_at, closed_by_id, reopened_at, reopened_by_id`: với mỗi booking, các kênh khác cần khóa lịch và đã khóa chưa. API tạo lại danh sách khi tạo booking hoặc khi đổi phòng/ngày/kênh.

### `audit_logs`: nhật ký
`id (bigint), tenant_id, actor_id, request_id, actor_name, actor_role, impersonator_id, action, entity_type, entity_id, property_id, changes, snapshot, ip, user_agent, created_at`.
- Ghi trong cùng transaction với thay đổi.
- Khi tạo hoặc sửa booking, `request_id` là UUID tùy chọn. Chỉ mục duy nhất trên `(tenant_id, actor_id, request_id)` khi mã khác NULL khiến giao dịch ghi trùng phải rollback. Kể cả khi chỉ tăng phiên bản, yêu cầu có mã vẫn ghi nhật ký để xác nhận kết quả.
- `changes`: `{ field: [cũ, mới] }`; `snapshot`: bản chụp đầy đủ khi tạo hoặc xóa.
- Tên và vai trò người thao tác lưu cố định tại thời điểm thao tác. Trong phiên hỗ trợ, `actor_name` có dạng `Tên người dùng (MeStay hỗ trợ: Tên quản trị viên)` và `impersonator_id` là quản trị viên (không có khóa ngoại vì bảng chỉ được thêm).
- **Chỉ được thêm**: trigger `audit_logs_no_update_delete` (migration 0001) chặn UPDATE và DELETE.

### `message_templates`
`tenant_id, property_id (null = mọi tòa), name, body, sort_order, is_active`: mẫu tin nhắn gửi khách với biến như `{guest_name}`, `{wifi_password}`. **Chưa có API và giao diện.**

### `ical_feeds`
Link iCal của OTA cho từng phòng: `room_id, channel_id, url, is_active, last_synced_at, last_status (never|ok|error), last_error`. Unique `(room_id, url)`.

### `sync_conflicts`
Sự kiện iCal từ OTA không ghi được vì phòng đã có booking: `room_id, ical_feed_id, external_uid, check_in, check_out, summary, conflicting_booking_id, detected_at, resolved_at, resolved_by_id`. Unique `(ical_feed_id, external_uid, check_in, check_out)` để không báo trùng hai lần.

## Kiểu dữ liệu khi đọc ra (Drizzle + postgres.js)

| Cột Postgres | Kiểu trong TypeScript |
|---|---|
| `date` | `string` `'YYYY-MM-DD'` (`mode: 'string'`) |
| `time` | `string` `'HH:mm:ss'`; API cắt còn `'HH:mm'` |
| `timestamp` (không múi giờ, giờ Việt Nam) | `string` `'YYYY-MM-DD HH:mm:ss'` (`mode: 'string'`); API đổi qua lại `'YYYY-MM-DDTHH:mm'` bằng `common/local-time.ts` |
| `timestamptz` | `Date` (`mode: 'date'`); đổi sang ISO trước khi trả API |
| `numeric(14,0)` | `number` (`mode: 'number'`) |
| `jsonb` | Kiểu khai báo bằng `$type<…>()` |
| `count(*)` trong SQL thô | `bigint` → chuỗi; luôn ép `::int` |

## Migration

1. Sửa `packages/db/src/schema.ts`.
2. `pnpm --filter @mestay/db build` rồi `pnpm db:generate` → sinh file SQL mới trong `drizzle/`.
3. Đọc lại file SQL sinh ra trước khi commit.
4. Thứ Drizzle không biểu diễn được (EXCLUDE, trigger, extension, dữ liệu ban đầu) thì tạo migration rỗng: `pnpm --filter @mestay/db exec drizzle-kit generate --custom --name <tên>` rồi viết SQL tay.
5. `pnpm db:migrate`. Production chạy tự động trước mỗi lần deploy (pre-deploy command của Railway).

Các migration gồm `0000_init` (khởi tạo), `0001_constraints_and_seed` (chống trùng lịch, trigger nhật ký, 15 kênh bán), `0002_remove_booking_status` (bỏ trạng thái và tiền đã trả, chuyển booking đã hủy/không đến thành đã xóa), `0003_booking_request_id` (mã lần lưu booking), `0004_room_deletion` (xóa phòng), `0005_guard_deleted_rooms` (bảo vệ khi ghi lịch đồng thời), `0006_monthly_leases` (hình thức cho thuê, hợp đồng và kỳ thu), `0007_lease_invoices` (hóa đơn, xác nhận và đối soát) và `0008_lease_collections` (thu nhiều phương thức và chuyển dư). Migration `0009_admin_user_management` bổ sung xóa mềm người dùng và phiên bản đăng nhập. Migration `0010_flexible_rooms_and_residence` chuyển toàn bộ phòng sang `flexible`, thêm hồ sơ lưu trú, xóa mềm tòa và kiểm tra tạm dừng khi ghi lịch. Migration `0011_advance_rent_and_checkout` thêm thu tiền phòng trước, hóa đơn nhận phòng, tiền cọc và quyết toán trả phòng. Migration `0012_home_and_guest_images` bổ sung hồ sơ Home, mô tả từng tòa và kho ảnh. Migration `0013_lease_installments` bổ sung lịch sử từng lần thu. Migration `0016_plans` thêm gói dịch vụ, lịch sử gói và chuyển các Home có sẵn sang gói Pro không hết hạn. Migration `0017_drop_reserved_tenant_plan` bỏ các cột để dành `plan`, `room_limit`, `expires_at` của `tenants`. Migration `0018_support_sessions` thêm phiên hỗ trợ vào `auth_sessions` và `impersonator_id` vào `audit_logs`. Migration `0021_property_business_models` thêm `properties.business_type`, `properties.features` và kiểm tra hình thức cho thuê trong trigger `check_booking_room_exists`. Migration `0022_lease_fees_water_meter` thêm khoản phí khác, nước theo đồng hồ, đơn giá mặc định của tòa và hai hàm SQL `lease_fees_valid`, `lease_fees_total`. Migration `0023_hourly_stays` (viết tay) thêm thuê giờ: `hourly_homestay`, tính năng `hourly`, `turnover_minutes`, `hourly_combos`, các cột giờ của booking (điền sẵn cho booking cũ, không cộng thời gian dọn), ràng buộc `bookings_no_overlap_time` và cập nhật trigger `check_booking_room_exists`. Ngày 18/12/2026 các migration cũ đã được gộp lại khi áp dụng thiết kế v2, vì chưa có dữ liệu thật ([quyết định](decisions.md)).

**Từ khi có dữ liệu thật trên production: không sửa migration đã chạy**; luôn thêm migration mới.
