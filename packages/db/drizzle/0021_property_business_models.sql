CREATE TYPE "public"."property_feature" AS ENUM('daily', 'monthly');--> statement-breakpoint
CREATE TYPE "public"."property_type" AS ENUM('apartment', 'homestay', 'hotel', 'boarding_house');--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "business_type" "property_type" DEFAULT 'apartment' NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "features" "property_feature"[] DEFAULT '{daily,monthly}'::property_feature[] NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_rental_check" CHECK ("properties"."features" && '{daily,monthly}'::property_feature[]);--> statement-breakpoint
-- Hình thức cho thuê theo tòa và phòng (cùng quy tắc với effectiveRentalMode trong @mestay/shared):
-- tòa chỉ bật một hình thức thì mọi phòng theo tòa; tòa bật cả hai thì theo rooms.rental_mode.
-- Chỉ kiểm tra khi tạo, khôi phục hoặc chuyển phòng: lượt thuê đã có vẫn sửa và gia hạn được.
-- Bỏ qua lịch khóa và booking kéo về từ iCal (kênh đã bán thật, phải hiện trên lịch để chống trùng).
CREATE OR REPLACE FUNCTION check_booking_room_exists() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  property_active boolean;
  property_features property_feature[];
  room_active boolean;
  room_mode rental_mode;
  wanted property_feature;
BEGIN
  SELECT is_active, features INTO property_active, property_features FROM properties
  WHERE id = NEW.property_id AND tenant_id = NEW.tenant_id AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tòa không còn tồn tại' USING ERRCODE = 'MS002';
  END IF;
  SELECT is_active, rental_mode INTO room_active, room_mode FROM rooms
  WHERE id = NEW.room_id AND tenant_id = NEW.tenant_id AND property_id = NEW.property_id
    AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Phòng không còn tồn tại' USING ERRCODE = 'MS001';
  END IF;
  IF (NOT property_active OR NOT room_active) AND
     (TG_OP = 'INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.room_id <> NEW.room_id
      OR NEW.check_in < OLD.check_in OR NEW.check_out > OLD.check_out) THEN
    RAISE EXCEPTION 'Tòa hoặc phòng đang tạm dừng' USING ERRCODE = 'MS002';
  END IF;
  IF NEW.kind <> 'block' AND NEW.ical_feed_id IS NULL AND
     (TG_OP = 'INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.room_id <> NEW.room_id) THEN
    wanted := CASE WHEN NEW.kind = 'monthly' THEN 'monthly' ELSE 'daily' END;
    IF NOT (wanted = ANY (property_features)) OR
       (property_features @> '{daily,monthly}'::property_feature[]
        AND room_mode <> 'flexible' AND room_mode::text <> wanted::text) THEN
      IF wanted = 'monthly' THEN
        RAISE EXCEPTION 'Phòng không nhận thuê tháng' USING ERRCODE = 'MS004';
      END IF;
      RAISE EXCEPTION 'Phòng không nhận thuê ngày' USING ERRCODE = 'MS003';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
