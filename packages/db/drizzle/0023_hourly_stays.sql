-- Thuê giờ và combo theo tòa (docs/business-rules.md#thuê-giờ-và-combo).
-- Mọi booking có giờ chiếm phòng theo giờ địa phương của tòa: [starts_at, blocked_until).
-- Ràng buộc chống trùng theo ngày giữ nguyên cho booking theo đêm; thêm ràng buộc chống trùng theo giờ cho mọi booking.

-- 1. Tính năng thuê giờ và mô hình "Homestay theo giờ". Giá trị enum mới chỉ dùng được sau khi migration commit,
--    nên các ràng buộc dưới đây so sánh dạng text.
ALTER TYPE "public"."property_feature" ADD VALUE 'hourly';--> statement-breakpoint
ALTER TYPE "public"."property_type" ADD VALUE 'hourly_homestay';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "turnover_minutes" smallint DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "hourly_combos" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_hourly_check" CHECK (not ('hourly' = any("properties"."features"::text[])) or 'daily' = any("properties"."features"::text[]));--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_turnover_check" CHECK ("properties"."turnover_minutes" between 0 and 240);--> statement-breakpoint

-- 2. Giờ chiếm phòng của booking. Booking có sẵn: ngày đến + giờ nhận, ngày đi + giờ trả của tòa, chưa cộng thời gian dọn,
--    nên trùng giờ đúng khi trùng ngày và dữ liệu cũ thỏa ràng buộc mới. Giờ trả không muộn hơn giờ nhận
--    để hai booking nối tiếp theo ngày không bao giờ trùng giờ.
ALTER TABLE "bookings" ADD COLUMN "hourly" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "starts_at" timestamp;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "ends_at" timestamp;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "blocked_until" timestamp;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "combo_name" text;--> statement-breakpoint
UPDATE "bookings" b
SET "starts_at" = b."check_in" + p."check_in_time",
    "ends_at" = b."check_out" + least(p."check_out_time", p."check_in_time"),
    "blocked_until" = b."check_out" + least(p."check_out_time", p."check_in_time")
FROM "properties" p
WHERE p."id" = b."property_id";--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "starts_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "ends_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "blocked_until" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_times_check" CHECK ("bookings"."ends_at" > "bookings"."starts_at" and "bookings"."blocked_until" >= "bookings"."ends_at");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_hourly_check" CHECK (not "bookings"."hourly" or ("bookings"."kind" = 'reservation' and "bookings"."rate_mode" = 'total' and "bookings"."ends_at" <= "bookings"."starts_at" + interval '24 hours'));--> statement-breakpoint

-- 3. Trigger ghi lịch: tính giờ chiếm phòng, kiểm tra tòa/phòng còn hoạt động và hình thức thuê.
--    Lượt thuê giờ: API ghi starts_at/ends_at; ngày đến = ngày nhận, ngày đi = hôm sau (hiện trong ô ngày nhận trên lịch).
--    Booking khác: giờ theo cài đặt của tòa lúc ghi. Thời gian dọn của booking theo đêm không vượt khoảng trống giữa
--    giờ trả và giờ nhận, để hai booking theo đêm nối tiếp vẫn hợp lệ như trước.
CREATE OR REPLACE FUNCTION check_booking_room_exists() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  property_active boolean;
  property_features property_feature[];
  check_in_at time;
  check_out_at time;
  turnover smallint;
  room_active boolean;
  room_mode rental_mode;
  wanted text;
BEGIN
  SELECT is_active, features, check_in_time, least(check_out_time, check_in_time), turnover_minutes
  INTO property_active, property_features, check_in_at, check_out_at, turnover
  FROM properties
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

  IF NEW.hourly THEN
    NEW.check_in := NEW.starts_at::date;
    NEW.check_out := NEW.check_in + 1;
    NEW.blocked_until := NEW.ends_at + make_interval(mins => turnover);
  ELSE
    NEW.starts_at := NEW.check_in + check_in_at;
    NEW.ends_at := NEW.check_out + check_out_at;
    NEW.blocked_until := NEW.ends_at + make_interval(mins => least(turnover::int,
      (extract(epoch FROM check_in_at - check_out_at) / 60)::int));
  END IF;

  IF (NOT property_active OR NOT room_active) AND
     (TG_OP = 'INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.room_id <> NEW.room_id
      OR (NEW.hourly AND (NEW.starts_at < OLD.starts_at OR NEW.ends_at > OLD.ends_at))
      OR (NOT NEW.hourly AND (NEW.check_in < OLD.check_in OR NEW.check_out > OLD.check_out))) THEN
    RAISE EXCEPTION 'Tòa hoặc phòng đang tạm dừng' USING ERRCODE = 'MS002';
  END IF;
  IF NEW.kind <> 'block' AND NEW.ical_feed_id IS NULL AND
     (TG_OP = 'INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.room_id <> NEW.room_id) THEN
    wanted := CASE WHEN NEW.kind = 'monthly' THEN 'monthly' WHEN NEW.hourly THEN 'hourly' ELSE 'daily' END;
    -- Thuê giờ dùng phòng nhận thuê ngày: cài đặt riêng của phòng chỉ phân biệt thuê tháng với thuê ngắn hạn.
    IF NOT (wanted = ANY (property_features::text[])) OR
       (property_features @> '{daily,monthly}'::property_feature[]
        AND room_mode <> 'flexible'
        AND room_mode::text <> CASE WHEN wanted = 'monthly' THEN 'monthly' ELSE 'daily' END) THEN
      IF wanted = 'monthly' THEN
        RAISE EXCEPTION 'Phòng không nhận thuê tháng' USING ERRCODE = 'MS004';
      ELSIF wanted = 'hourly' THEN
        RAISE EXCEPTION 'Phòng không nhận thuê giờ' USING ERRCODE = 'MS005';
      END IF;
      RAISE EXCEPTION 'Phòng không nhận thuê ngày' USING ERRCODE = 'MS003';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
DROP TRIGGER "bookings_room_not_deleted" ON "bookings";--> statement-breakpoint
CREATE TRIGGER "bookings_room_not_deleted"
BEFORE INSERT OR UPDATE OF room_id, property_id, tenant_id, check_in, check_out, deleted_at, hourly, starts_at, ends_at ON "bookings"
FOR EACH ROW WHEN (NEW.deleted_at IS NULL) EXECUTE FUNCTION check_booking_room_exists();--> statement-breakpoint

-- 4. Chống trùng lịch. Ràng buộc theo ngày giữ cho booking theo đêm (lượt giờ có ngày đi = hôm sau nên không dùng được).
--    Ràng buộc theo giờ áp cho mọi booking, gồm cả thời gian dọn phòng; lỗi vẫn là 23P01 nên API trả 409 như cũ.
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_no_overlap";--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  )
  WHERE ("deleted_at" IS NULL AND NOT "hourly");--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap_time"
  EXCLUDE USING gist (
    "room_id" WITH =,
    tsrange("starts_at", "blocked_until", '[)') WITH &&
  )
  WHERE ("deleted_at" IS NULL);
