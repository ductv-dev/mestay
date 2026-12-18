-- Phần drizzle-kit không sinh được: chống trùng lịch, khóa nhật ký, dữ liệu kênh bán ban đầu.

-- 1. Chống overbooking ngay tại database:
-- hai booking còn hiệu lực của cùng một phòng không được giao nhau về ngày.
-- Khoảng lưu trú là [check_in, check_out): khách trước đi ngày 10 thì khách sau đến được ngày 10.
-- Không chiếm phòng: đã hủy, không đến (no_show), đã xóa (deleted_at). Giữ chỗ (tentative) vẫn chiếm phòng.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  )
  WHERE ("status" NOT IN ('cancelled', 'no_show') AND "deleted_at" IS NULL);
--> statement-breakpoint

-- 2. Nhật ký chỉ được thêm: chặn sửa và xóa kể cả khi code có lỗi.
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs chỉ được thêm, không được sửa hoặc xóa';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
--> statement-breakpoint

-- 3. Danh mục kênh bán ban đầu (quản trị hệ thống sửa được sau).
INSERT INTO "sales_channels" ("code", "name", "icon_key", "color", "is_ota", "sort_order") VALUES
  ('airbnb',    'Airbnb',         'airbnb',    '#FF385C', true,  10),
  ('booking',   'Booking.com',    'booking',   '#003580', true,  20),
  ('agoda',     'Agoda',          'agoda',     '#7B3FE4', true,  30),
  ('traveloka', 'Traveloka',      'traveloka', '#0194F3', true,  40),
  ('tripcom',   'Trip.com',       'tripcom',   '#1F4FBF', true,  50),
  ('expedia',   'Expedia',        'expedia',   '#191E3B', true,  60),
  ('direct',    'Khách trực tiếp', 'direct',   '#059669', false, 70),
  ('phone',     'Điện thoại',     'phone',     '#0D9488', false, 80),
  ('facebook',  'Facebook',       'facebook',  '#1877F2', false, 90),
  ('zalo',      'Zalo',           'zalo',      '#0068FF', false, 100),
  ('tiktok',    'TikTok',         'tiktok',    '#111827', false, 110),
  ('instagram', 'Instagram',      'instagram', '#E1306C', false, 120),
  ('google',    'Google',         'google',    '#EA4335', false, 130),
  ('agent',     'Cộng tác viên',  'agent',     '#D97706', false, 140),
  ('other',     'Khác',           'other',     '#6B7280', false, 150);
