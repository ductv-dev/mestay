-- Bỏ trạng thái booking (giữ chỗ, đã nhận/trả phòng, hủy, không đến) và số tiền đã trả.
-- Hủy booking giờ là xóa mềm (deleted_at), chủ đầu tư vẫn khôi phục được.

-- 1. Booking đã hủy hoặc không đến chuyển thành đã xóa, để không chiếm phòng sau khi bỏ cột status.
UPDATE "bookings"
SET "deleted_at" = coalesce("cancelled_at", now()),
    "deleted_by_id" = "cancelled_by_id",
    "delete_reason" = coalesce("cancel_reason", CASE WHEN "status" = 'no_show' THEN 'Khách không đến' ELSE 'Đã hủy' END)
WHERE "status" IN ('cancelled', 'no_show') AND "deleted_at" IS NULL;
--> statement-breakpoint

-- 2. Ràng buộc chống trùng lịch: chỉ còn điều kiện chưa xóa.
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_no_overlap";
--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  )
  WHERE ("deleted_at" IS NULL);
--> statement-breakpoint
DROP INDEX "bookings_external_ref_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_external_ref_unique" ON "bookings" USING btree ("tenant_id","channel_id","external_ref","room_id") WHERE "bookings"."external_ref" is not null and "bookings"."deleted_at" is null;--> statement-breakpoint

-- 3. Bỏ các cột không dùng nữa.
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_amounts_check";--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_cancelled_by_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "bookings" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "bookings" DROP COLUMN "hold_until";--> statement-breakpoint
ALTER TABLE "bookings" DROP COLUMN "paid_amount";--> statement-breakpoint
ALTER TABLE "bookings" DROP COLUMN "cancel_reason";--> statement-breakpoint
ALTER TABLE "bookings" DROP COLUMN "cancelled_at";--> statement-breakpoint
ALTER TABLE "bookings" DROP COLUMN "cancelled_by_id";--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_amounts_check" CHECK ("bookings"."total_amount" >= 0 and ("bookings"."nightly_rate" is null or "bookings"."nightly_rate" >= 0));--> statement-breakpoint
DROP TYPE "public"."booking_status";
