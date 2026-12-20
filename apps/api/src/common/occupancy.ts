import { bookings, isNull } from '@mestay/db';

/** Booking chưa bị hủy vẫn chiếm phòng. */
export const occupying = () => isNull(bookings.deletedAt);
