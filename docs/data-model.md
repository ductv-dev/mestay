# Cơ sở dữ liệu

Nguồn chuẩn: [`packages/db/src/schema.ts`](../packages/db/src/schema.ts). Migration trong [`packages/db/drizzle/`](../packages/db/drizzle).

## Sơ đồ

```
tenants ─┬─< users ─────< user_property_access >──┐
         │                                        │
         └─< properties ─┬─< room_types           │
                         │        │ (set null)    │
                         └─< rooms ◄──────────────┘ (property_id)
                               │
                               ├─< ical_feeds
                               ├─< bookings  (cũng có property_id, ical_feed_id)
                               └─< sync_conflicts
```

Mọi bảng nghiệp vụ có `tenant_id` (xóa tenant thì xóa dây chuyền). Khóa chính là `uuid` (`gen_random_uuid()`).

## Bảng

### `tenants`: khách hàng (chủ đầu tư)
`id, name, slug (unique), is_active, created_at, updated_at`. Tenant bị khóa (`is_active=false`) thì không ai trong tenant đăng nhập được và iCal xuất bị tắt.

### `users`
`id, tenant_id (null với super_admin), email, password_hash (bcrypt), full_name, role, is_active, last_login_at`.
- Email unique không phân biệt hoa thường (index trên `lower(email)`); API luôn lưu email chữ thường.
- CHECK: `super_admin` ⇔ `tenant_id is null`.

### `user_property_access`
`(user_id, property_id)`: tòa mà manager/staff được làm việc. Owner không cần dòng nào (thấy tất cả).

### `properties`: tòa / home
`id, tenant_id, name, address, city (mặc định 'Đà Nẵng'), is_active`.

### `room_types`
`id, tenant_id, property_id, name, capacity, base_rate (VND)`. Unique `(property_id, name)`.

### `rooms`
`id, tenant_id, property_id, room_type_id (nullable), name, sort_order, is_active, ical_export_token`.
- Unique `(property_id, name)`.
- `ical_export_token`: chuỗi hex 64 ký tự ngẫu nhiên, nằm trong link iCal xuất cho OTA.
- Không xóa phòng; ngừng hoạt động bằng `is_active=false` (phòng ngừng không hiện trên lịch, không tính công suất, không tạo booking mới được).

### `bookings`
| Cột | Ý nghĩa |
|---|---|
| `room_id`, `property_id` | `property_id` lưu thừa để lọc theo tòa nhanh; luôn bằng tòa của phòng |
| `kind` | `reservation` (khách thật) hoặc `block` (khóa phòng: bảo trì, chủ dùng) |
| `source` | `direct`, `airbnb`, `booking`, `agoda`, `other` |
| `status` | `confirmed`, `checked_in`, `checked_out`, `cancelled` |
| `check_in`, `check_out` | `date`; khoảng `[check_in, check_out)`; CHECK `check_out > check_in` |
| `guest_name`, `guest_phone`, `guest_email`, `guests_count` | Thông tin khách |
| `total_amount`, `paid_amount` | `numeric(14,0)` VND |
| `external_ref` | Mã đặt phòng trên OTA, nhập tay, chữ in hoa |
| `external_uid`, `external_summary`, `ical_feed_id` | Chỉ có với booking kéo về từ iCal |
| `created_by_id`, `cancelled_at`, `notes` | |

Ràng buộc quan trọng:
- **`bookings_no_overlap`** (migration [0001](../packages/db/drizzle/0001_booking_no_overlap.sql), viết tay): `EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out, '[)') WITH &&) WHERE status <> 'cancelled'`. Cần extension `btree_gist`.
- **`bookings_external_ref_unique`**: unique `(tenant_id, source, external_ref)` khi `external_ref is not null and status <> 'cancelled'`.
- **`bookings_feed_uid_unique`**: unique `(ical_feed_id, external_uid)`.

### `ical_feeds`
Link iCal của OTA cho từng phòng: `room_id, channel, url, is_active, last_synced_at, last_status (never|ok|error), last_error`. Unique `(room_id, url)`.

### `sync_conflicts`
Sự kiện iCal từ OTA không ghi được vì phòng đã có booking: `room_id, ical_feed_id, external_uid, check_in, check_out, summary, conflicting_booking_id, detected_at, resolved_at, resolved_by_id`. Unique `(ical_feed_id, external_uid, check_in, check_out)` để không báo trùng hai lần.

## Kiểu dữ liệu khi đọc ra (Drizzle + postgres.js)

| Cột Postgres | Kiểu trong TypeScript |
|---|---|
| `date` | `string` `'YYYY-MM-DD'` (`mode: 'string'`) |
| `timestamptz` | `Date` (`mode: 'date'`); đổi sang ISO trước khi trả API |
| `numeric(14,0)` | `number` (`mode: 'number'`) |
| `count(*)` trong SQL thô | `bigint` → chuỗi; luôn ép `::int` |

## Migration

1. Sửa `packages/db/src/schema.ts`.
2. `pnpm --filter @mestay/db build` rồi `pnpm db:generate` → sinh file SQL mới trong `drizzle/`.
3. Đọc lại file SQL sinh ra trước khi commit.
4. Thứ Drizzle không biểu diễn được (EXCLUDE, trigger, extension) thì tạo migration rỗng: `pnpm --filter @mestay/db exec drizzle-kit generate --custom --name <tên>` rồi viết SQL tay.
5. `pnpm db:migrate`. Production chạy tự động trước mỗi lần deploy (pre-deploy command của Railway).

**Không sửa migration đã chạy trên production**; luôn thêm migration mới.
