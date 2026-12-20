DROP INDEX "properties_tenant_name_unique";--> statement-breakpoint
ALTER TABLE "rooms" ALTER COLUMN "rental_mode" SET DEFAULT 'flexible';--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "residents" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "properties_tenant_name_unique" ON "properties" USING btree ("tenant_id","name") WHERE "properties"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_deleted_inactive" CHECK ("properties"."deleted_at" is null or not "properties"."is_active");
--> statement-breakpoint
UPDATE rooms SET rental_mode = 'flexible' WHERE rental_mode <> 'flexible';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION check_booking_room_exists() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  property_active boolean;
  room_active boolean;
BEGIN
  SELECT is_active INTO property_active FROM properties
  WHERE id = NEW.property_id AND tenant_id = NEW.tenant_id AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tòa không còn tồn tại' USING ERRCODE = 'MS002';
  END IF;
  SELECT is_active INTO room_active FROM rooms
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
  RETURN NEW;
END;
$$;
