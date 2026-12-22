# Thiết kế database v2 (bản nháp để duyệt)

> **Trạng thái: đã áp dụng vào code ngày 18/12/2026** (migration `0000_init`, `0001_constraints_and_seed`). Mô tả bảng theo code hiện tại: [data-model.md](data-model.md). Tài liệu này giữ lại lý do thiết kế, theo [requirements.md](requirements.md) (đã chốt góp ý lần 1, 2).

## Giả định cho các câu hỏi chưa trả lời

Anh không đồng ý mục nào thì sửa trực tiếp, thiết kế sẽ chỉnh theo.

| Câu hỏi | Giả định dùng để thiết kế |
|---|---|
| Q4 Thanh toán | Giai đoạn 1 chỉ lưu "đã thu bao nhiêu" trên booking; bảng các lần thu (`payments`) để P2 |
| Q5 Tiền booking OTA | Nhập **số chủ thực nhận** (sau phí OTA). Báo cáo doanh thu là tiền thật, chưa cần hoa hồng |
| Q10 Giữ chỗ | Có trạng thái "giữ chỗ", **có chặn phòng**; hết hạn giữ thì chỉ nhắc, không tự hủy |
| Q12 Mẫu tin nhắn | Có làm (bảng nhỏ, ít rủi ro) |
| Q13 Nhắc khóa lịch kênh khác | Có làm (đúng ưu tiên chống trùng phòng) |
| Q14 Mã khóa cửa | Mọi nhân viên được gán tòa đều xem được |
| Q15 Booking agent | Không thêm vai trò |
| Q16 Lễ tân xem tòa khác | Thiết kế sẵn quyền "chỉ xem" cho từng tòa; mặc định lễ tân chỉ thấy tòa được gán |
| Q2, Q3, Q9 | Chi phí, giấy tờ khách, buồng phòng để P2 (mục 4) |

## 1. Thay đổi so với database hiện tại

| Thay đổi | Lý do |
|---|---|
| Bỏ bảng `room_types` và cột `rooms.room_type_id` | Đã chốt: NM Home không dùng loại phòng |
| Thêm thông tin tòa, phòng (wifi, mã khóa, giờ nhận/trả…) và cột `extra_info` | F-10, F-12 |
| Bỏ enum `channel`, `booking_source`; thêm bảng `sales_channels`, `tenant_channels` | Kênh do quản trị hệ thống cấu hình |
| Booking: thêm `tentative`, `no_show`; giờ đến/đi; số trẻ em; cách nhập tiền; xóa mềm; người sửa; số phiên bản | F-30, F-33, F-35, F-51, F-110 |
| Mã OTA chỉ duy nhất trên cùng một phòng | D19: khách đặt nhiều phòng dùng chung mã |
| Thêm `audit_logs` không sửa, không xóa được | F-110, F-112 |
| Thêm `auth_sessions`, `login_attempts`, cột khóa tài khoản trên `users` | S-02, S-04 |
| Thêm `room_channel_listings`, `booking_channel_closures` | F-39 |
| Thêm `message_templates` | F-14 |
| Quyền theo tòa có mức "chỉ xem" | Q16 |

**Migration**: API chưa chạy production và chưa có dữ liệu thật, nên đề xuất **viết lại migration từ đầu** (gộp `0000`–`0002` thành một bản mới) thay vì chồng thêm các bản sửa.

## 2. Quy ước chung

- Khóa chính `uuid` (`gen_random_uuid()`), trừ bảng ghi nhiều và cần thứ tự (`audit_logs`, `login_attempts`) dùng `bigint` tự tăng.
- Mọi bảng nghiệp vụ có `tenant_id`; khóa ngoại tới bảng con của tenant đi kèm kiểm tra cùng tenant ở tầng ứng dụng.
- `created_at`, `updated_at` kiểu `timestamptz`.
- Tiền: `numeric(14,0)`, đơn vị VND, ký hiệu `money` bên dưới. Ràng buộc `>= 0`.
- Ngày lưu trú: `date`, khoảng `[check_in, check_out)`. Giờ: `time`.
- Không xóa hẳn dữ liệu nghiệp vụ: booking dùng `deleted_at`; người dùng, tòa, phòng, kênh dùng `is_active`.
- `extra_info`: `jsonb`, mảng `[{ "label": "Mã tủ đồ", "value": "1234" }]`, cho trường tự do.

## 3. Bảng giai đoạn 1

### 3.1 Tenant, người dùng, đăng nhập

**`tenants`**: khách hàng (chủ đầu tư)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| name | text | |
| slug | text, duy nhất | |
| is_active | boolean, mặc định true | Khóa tenant thì mọi tài khoản của tenant không đăng nhập được |
| plan | text, null | P3: gói dịch vụ |
| room_limit | int, null | P3 |
| expires_at | timestamptz, null | P3 |
| settings | jsonb, mặc định `{}` | Cài đặt chung (ví dụ ngôn ngữ mẫu tin nhắn) |
| created_at, updated_at | timestamptz | |

**`users`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid FK `tenants`, null | Null chỉ với `super_admin` |
| email | text | Duy nhất theo `lower(email)` với tài khoản chưa xóa |
| password_hash | text | bcrypt |
| full_name | text | |
| phone | text, null | |
| role | enum `user_role`: `super_admin`, `owner`, `manager`, `staff` | |
| is_active | boolean | Đặt false để khóa tài khoản |
| deleted_at | timestamptz, null | Xóa mềm để giữ tên trong lịch sử và giải phóng email |
| session_version | int, mặc định 0 | Tăng để thu hồi các phiên đăng nhập cũ |
| failed_login_count | int, mặc định 0 | S-02 |
| locked_until | timestamptz, null | S-02: khóa tạm |
| password_changed_at | timestamptz, null | Phiên tạo trước thời điểm này bị từ chối |
| last_login_at | timestamptz, null | |
| created_at, updated_at | timestamptz | |

Ràng buộc: `role = 'super_admin'` khi và chỉ khi `tenant_id is null`.

**`user_property_access`**: tòa được gán

| Cột | Kiểu | Ghi chú |
|---|---|---|
| user_id | uuid FK `users` | Khóa chính (user_id, property_id) |
| property_id | uuid FK `properties` | |
| tenant_id | uuid FK `tenants` | |
| access | enum `property_access`: `edit`, `view` | Q16: `view` = chỉ xem lịch tòa đó |
| created_at | timestamptz | |

`owner` thấy mọi tòa của tenant, không cần dòng ở bảng này.

**`auth_sessions`**: phiên đăng nhập (S-04)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK `users` | |
| token_hash | text, duy nhất | Bản băm của access token JWT |
| user_agent | text, null | Hiện "đăng nhập trên iPhone…" |
| ip | inet, null | |
| created_at, last_used_at, expires_at | timestamptz | |
| revoked_at | timestamptz, null | Đăng xuất, đổi mật khẩu, khóa tài khoản |

**`login_attempts`** (S-02, S-10)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | bigint PK tự tăng | |
| email | text | Đã chuẩn hóa chữ thường |
| ip | inet | |
| user_id | uuid, null | |
| user_agent | text, null | Trình duyệt khi đăng nhập |
| success | boolean | |
| created_at | timestamptz | Chỉ mục (email, created_at), (ip, created_at); xóa dòng quá 90 ngày |

### 3.2 Kênh bán

**`sales_channels`**: danh mục dùng chung, chỉ quản trị hệ thống sửa

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| code | text, duy nhất | `airbnb`, `booking`, `agoda`, `direct`… Không đổi sau khi tạo |
| name | text | Tên hiển thị |
| icon_key | text | Mã icon có sẵn ở giao diện |
| color | text | Mã màu `#RRGGBB` cho báo cáo và biểu tượng kênh không có logo riêng |
| is_ota | boolean | Kênh OTA thì hiện ô mã đặt phòng và nhắc khóa lịch |
| sort_order | int | |
| is_active | boolean | Ẩn kênh, không xóa |
| created_at, updated_at | timestamptz | |

Dữ liệu ban đầu: Airbnb, Booking.com, Agoda, Traveloka, Trip.com, Expedia, Trực tiếp, Điện thoại, Facebook, Zalo, TikTok, Instagram, Google, Cộng tác viên, Khác.

**`tenant_channels`**: kênh mỗi tenant dùng

| Cột | Kiểu | Ghi chú |
|---|---|---|
| tenant_id | uuid FK | Khóa chính (tenant_id, channel_id) |
| channel_id | uuid FK `sales_channels` | |
| is_enabled | boolean | Chỉ kênh bật mới hiện trong form |
| commission_rate | numeric(5,2), null | P2 |

### 3.3 Tòa và phòng

**`properties`**: tòa

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid FK | |
| name | text | Tên nội bộ, duy nhất trong tenant |
| sign_name | text, null | Tên biển hiệu cho khách |
| address | text, null | |
| city | text, mặc định 'Đà Nẵng' | |
| map_url | text, null | Link Google Maps |
| phone | text, null | |
| check_in_time | time, mặc định 14:00 | Điền sẵn vào booking mới |
| check_out_time | time, mặc định 12:00 | |
| gate_code | text, null | Mã cổng |
| lobby_wifi_name, lobby_wifi_password | text, null | |
| parking_note | text, null | |
| notes | text, null | Ghi chú vận hành |
| extra_info | jsonb, mặc định `[]` | Trường tự do |
| sort_order | int | |
| is_active | boolean | |
| created_at, updated_at | timestamptz | |

**`rooms`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id, property_id | uuid FK | |
| name | text | Số phòng (104, 105); duy nhất trong tòa |
| floor | smallint, null | |
| capacity | smallint, null | |
| base_price | money, null | Gợi ý giá khi tạo booking trực tiếp |
| wifi_name, wifi_password | text, null | |
| door_code | text, null | Mã hộp khóa hoặc khóa cửa |
| washer_floor, dryer_floor | smallint, null | |
| notes | text, null | |
| extra_info | jsonb, mặc định `[]` | |
| sort_order | int | Thứ tự trên lịch |
| is_active | boolean | Ngừng bán thì ẩn khỏi lịch, giữ booking cũ |
| ical_export_token | text, duy nhất | Giữ cho đồng bộ iCal sau này |
| created_at, updated_at | timestamptz | |

**`room_channel_listings`**: phòng đang bán trên kênh nào (F-39)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id, room_id | uuid FK | |
| channel_id | uuid FK `sales_channels` | Duy nhất (room_id, channel_id) |
| listing_ref | text, null | Mã hoặc link listing để bấm mở nhanh |
| is_active | boolean | |
| created_at | timestamptz | |

### 3.4 Booking

**`bookings`**: một booking là một phòng; khóa phòng cũng nằm ở đây (`kind = 'block'`) để dùng chung ràng buộc chống trùng

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id, property_id, room_id | uuid FK | |
| kind | enum `booking_kind`: `reservation`, `block` | |
| status | enum `booking_status`: `tentative`, `confirmed`, `checked_in`, `checked_out`, `cancelled`, `no_show` | Khóa phòng chỉ dùng `confirmed`, `cancelled` |
| channel_id | uuid FK `sales_channels`, null | Bắt buộc với `reservation`, null với `block` |
| external_ref | text, null | Mã đặt phòng trên kênh |
| check_in, check_out | date | Ngày đến, ngày đi; số đêm = `check_out - check_in` |
| arrival_time, departure_time | time, null | Giờ dự kiến; mặc định lấy từ tòa |
| hold_until | timestamptz, null | Chỉ với `tentative` |
| guest_name, guest_phone, guest_email | text, null | P2 chuyển sang bảng `guests` |
| adults | smallint, mặc định 1 | |
| children | smallint, mặc định 0 | |
| rate_mode | enum `rate_mode`: `total`, `per_night` | Cách nhân viên đã nhập tiền; mở lại form đúng kiểu đó |
| nightly_rate | money, null | Chỉ có khi `rate_mode = 'per_night'` |
| total_amount | money | Số chủ thực nhận (Q5). Nguồn duy nhất cho báo cáo |
| paid_amount | money, mặc định 0 | Đã thu; P2 tính từ `payments` |
| notes | text, null | Ghi chú; với khóa phòng là lý do |
| cancel_reason | text, null | |
| cancelled_at | timestamptz, null | |
| cancelled_by_id | uuid FK `users`, null | |
| deleted_at | timestamptz, null | Xóa mềm |
| deleted_by_id | uuid FK `users`, null | |
| delete_reason | text, null | |
| created_by_id, updated_by_id | uuid FK `users`, null | |
| version | int, mặc định 1 | Hai người sửa cùng lúc: người lưu sau nhận thông báo "booking vừa được người khác sửa" thay vì ghi đè |
| external_uid, external_summary, ical_feed_id | | Giữ cho đồng bộ iCal |
| created_at, updated_at | timestamptz | |

Quy tắc tiền khi sửa ngày:
- `rate_mode = 'per_night'`: đổi ngày thì `total_amount = nightly_rate × số đêm` tính lại.
- `rate_mode = 'total'`: đổi ngày thì tổng giữ nguyên, giá mỗi đêm hiển thị thay đổi.

Ràng buộc:
- `check_out > check_in`; tiền và số người `>= 0`.
- `rate_mode = 'per_night'` thì `nightly_rate is not null` và `total_amount = nightly_rate * (check_out - check_in)`.
- `kind = 'reservation'` thì `channel_id is not null`.
- **Chống trùng** `bookings_no_overlap`: `EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out, '[)') WITH &&) WHERE (status NOT IN ('cancelled', 'no_show') AND deleted_at IS NULL)`. Giữ chỗ (`tentative`) **có** chiếm phòng.
- **Mã OTA**: duy nhất (tenant_id, channel_id, external_ref, room_id) với booking chưa hủy, chưa xóa.
- Chỉ mục: (tenant_id, check_in), (room_id, check_in), (tenant_id, deleted_at) cho màn hình "đã xóa gần đây", (tenant_id, external_ref).

**`booking_channel_closures`**: đã khóa lịch trên kênh khác chưa (F-39)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| booking_id | uuid FK `bookings` | Khóa chính (booking_id, channel_id) |
| channel_id | uuid FK `sales_channels` | |
| tenant_id | uuid FK | |
| closed_at, closed_by_id | timestamptz, uuid | Lúc tích "đã khóa" |
| reopened_at, reopened_by_id | timestamptz, uuid, null | Khi hủy booking và đã mở lại lịch trên kênh |

Booking mới từ kênh A tạo sẵn các dòng cho những kênh khác mà phòng đang bán (theo `room_channel_listings`), `closed_at` để trống. Booking còn dòng trống thì hiện ở tổng quan.

### 3.5 Nhật ký

**`audit_logs`**: chỉ được thêm, database chặn sửa và xóa

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | bigint PK tự tăng | |
| tenant_id | uuid, null | Null với thao tác của quản trị hệ thống |
| actor_id | uuid, null | |
| actor_name, actor_role | text | Lưu cố định, đổi tên sau này không ảnh hưởng |
| action | text | `create`, `update`, `cancel`, `delete`, `restore`, `check_in`, `check_out`… |
| entity_type | text | `booking`, `room`, `property`, `user`, `channel`, `template`… |
| entity_id | uuid | |
| property_id | uuid, null | Lọc nhật ký theo tòa |
| changes | jsonb, null | `{ "total_amount": [2500000, 2300000], "check_out": ["2026-12-27", "2026-12-28"] }` |
| snapshot | jsonb, null | Bản chụp đầy đủ khi xóa |
| ip | inet, null | |
| user_agent | text, null | |
| created_at | timestamptz | |

- Ghi **trong cùng giao dịch** với thao tác: lưu booking thất bại thì không có nhật ký, và ngược lại.
- Trigger `BEFORE UPDATE OR DELETE` báo lỗi, để kể cả lỗi code cũng không sửa được nhật ký.
- Chỉ mục: (tenant_id, entity_type, entity_id, created_at), (tenant_id, created_at).
- Giữ ít nhất 2 năm (NF-13). Khoảng 50.000 dòng/năm với NM Home, không đáng kể.

### 3.6 Mẫu tin nhắn

**`message_templates`** (F-14)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid FK | |
| property_id | uuid FK, null | Null = dùng cho mọi tòa |
| name | text | "Hướng dẫn nhận phòng", "Check-in guide (EN)" |
| body | text | Có biến: `{guest_name}`, `{check_in}`, `{check_out}`, `{property_sign_name}`, `{address}`, `{map_url}`, `{gate_code}`, `{room_name}`, `{wifi_name}`, `{wifi_password}`, `{door_code}`… |
| sort_order | int | |
| is_active | boolean | |
| created_at, updated_at | timestamptz | |

### 3.7 Đồng bộ iCal (giữ nguyên, đang tắt)

`ical_feeds` và `sync_conflicts` giữ cấu trúc cũ, chỉ đổi cột `channel` (enum) thành `channel_id` (FK `sales_channels`).

## 4. Bảng giai đoạn 2 (chỉ phác, chưa chi tiết)

| Bảng | Dùng cho | Cột chính |
|---|---|---|
| `payments` | F-53: cọc, thu nhiều lần, hoàn tiền | booking_id, type (cọc/thu/hoàn), method (tiền mặt/chuyển khoản/thẻ/OTA thu hộ), amount, paid_at, received_by_id, deleted_at |
| `guests` | F-40: hồ sơ khách dùng lại | tenant_id, full_name, phone, email, country, tags, notes; booking thêm `guest_id` |
| `guest_documents` | F-41: CCCD/hộ chiếu | Bảng riêng, mã hóa, quyền xem hạn chế, có hạn xóa (NF-07) |
| `expense_categories`, `expenses` | F-60: chi phí theo tòa | property_id, category_id, amount, spent_on, note, attachment_key, created_by_id |
| `housekeeping_tasks` + `rooms.housekeeping_status` | F-70, F-71 | room_id, task_date, assignee_id, status |

## 5. Sơ đồ quan hệ

```mermaid
erDiagram
    tenants ||--o{ users : ""
    tenants ||--o{ properties : ""
    tenants ||--o{ tenant_channels : ""
    sales_channels ||--o{ tenant_channels : ""
    users ||--o{ user_property_access : ""
    properties ||--o{ user_property_access : ""
    users ||--o{ auth_sessions : ""
    properties ||--o{ rooms : ""
    properties ||--o{ message_templates : ""
    rooms ||--o{ room_channel_listings : ""
    sales_channels ||--o{ room_channel_listings : ""
    rooms ||--o{ bookings : ""
    sales_channels ||--o{ bookings : ""
    bookings ||--o{ booking_channel_closures : ""
    sales_channels ||--o{ booking_channel_closures : ""
    tenants ||--o{ audit_logs : ""
    rooms ||--o{ ical_feeds : ""
    ical_feeds ||--o{ sync_conflicts : ""

    bookings {
        uuid id PK
        uuid room_id FK
        uuid channel_id FK
        enum kind
        enum status
        date check_in
        date check_out
        enum rate_mode
        numeric nightly_rate
        numeric total_amount
        numeric paid_amount
        text external_ref
        timestamptz deleted_at
        int version
    }
    rooms {
        uuid id PK
        uuid property_id FK
        text name
        smallint floor
        text wifi_name
        text wifi_password
        text door_code
        jsonb extra_info
    }
    sales_channels {
        uuid id PK
        text code UK
        text name
        text icon_key
        text color
        boolean is_ota
    }
    audit_logs {
        bigint id PK
        uuid actor_id
        text action
        text entity_type
        uuid entity_id
        jsonb changes
        jsonb snapshot
    }
```

## 6. Những chỗ cần anh xem kỹ

1. **Booking đã xóa có chiếm phòng không?** Thiết kế: không. Xóa xong phòng trống ngay; khôi phục lại mà phòng đã có người đặt thì báo trùng, không cho khôi phục.
2. **No-show có trả phòng lại không?** Thiết kế: có, đánh dấu no-show thì phòng trống từ lúc đó.
3. **Giữ chỗ có chặn phòng?** Thiết kế: có (giả định Q10).
4. **"Xóa nhân viên"** chỉ khóa tài khoản, tên vẫn hiện trong booking và nhật ký.
5. **Thông tin nhạy cảm** (mã cổng, mã khóa cửa, mật khẩu wifi) lưu dạng chữ thường để hiện cho nhân viên và chèn vào tin nhắn; bảo vệ bằng phân quyền theo tòa, không mã hóa.
