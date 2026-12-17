import { ConflictException } from '@nestjs/common';
import { PG_EXCLUSION_VIOLATION, PG_UNIQUE_VIOLATION, pgErrorCode } from '@mestay/db';

/** Chuyển lỗi ràng buộc Postgres thành lỗi HTTP dễ hiểu. */
export function rethrowPgError(error: unknown, messages: { overlap?: string; unique?: string } = {}): never {
  const code = pgErrorCode(error);
  if (code === PG_EXCLUSION_VIOLATION) {
    throw new ConflictException(
      messages.overlap ?? 'Phòng đã có booking trong khoảng ngày này (trùng lịch)',
    );
  }
  if (code === PG_UNIQUE_VIOLATION) {
    throw new ConflictException(messages.unique ?? 'Dữ liệu đã tồn tại');
  }
  throw error;
}
