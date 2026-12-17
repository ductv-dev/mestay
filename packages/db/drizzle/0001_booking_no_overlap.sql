-- Chống overbooking ngay tại database:
-- hai booking chưa hủy của cùng một phòng không được giao nhau về ngày.
-- Khoảng lưu trú là [check_in, check_out): khách trước trả phòng ngày 10 thì khách sau nhận được ngày 10.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  )
  WHERE ("status" <> 'cancelled');
