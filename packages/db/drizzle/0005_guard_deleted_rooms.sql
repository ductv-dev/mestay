-- Cùng khóa trên dòng phòng với thao tác xóa (FOR UPDATE). Kiểm tra cả khi
-- khôi phục, đổi ngày, chuyển phòng hay đồng bộ iCal đã bắt đầu trước khi xóa.
CREATE FUNCTION check_booking_room_exists() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM rooms
  WHERE id = NEW.room_id AND tenant_id = NEW.tenant_id AND property_id = NEW.property_id
    AND deleted_at IS NULL
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Phòng không còn tồn tại' USING ERRCODE = 'MS001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER bookings_room_not_deleted
BEFORE INSERT OR UPDATE OF room_id, property_id, tenant_id, check_in, check_out, deleted_at ON bookings
FOR EACH ROW WHEN (NEW.deleted_at IS NULL) EXECUTE FUNCTION check_booking_room_exists();
