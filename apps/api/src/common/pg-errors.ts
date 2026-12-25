import { ConflictException } from '@nestjs/common';
import { PG_EXCLUSION_VIOLATION, PG_UNIQUE_VIOLATION, pgErrorCode } from '@mestay/db';

/** Chuyển lỗi ràng buộc Postgres thành lỗi HTTP dễ hiểu. */
export function rethrowPgError(error: unknown, messages: { overlap?: string; unique?: string } = {}): never {
  const code = pgErrorCode(error);
  if (code === 'MS002') {
    throw new ConflictException('Tòa hoặc phòng đã ngừng hoạt động. Không thể nhận thêm lịch hoặc gia hạn.');
  }
  if (code === 'MS003') {
    throw new ConflictException('Phòng này không nhận thuê ngày. Đổi hình thức cho thuê của phòng hoặc tòa nếu cần.');
  }
  if (code === 'MS004') {
    throw new ConflictException('Phòng này không nhận thuê tháng. Đổi hình thức cho thuê của phòng hoặc tòa nếu cần.');
  }
  if (code === 'MS005') {
    throw new ConflictException('Phòng này không nhận thuê giờ. Bật thuê giờ cho tòa hoặc chọn phòng nhận thuê ngày.');
  }
  if (code === 'MS001') {
    throw new ConflictException('Phòng đã bị xóa. Không thể ghi hoặc khôi phục booking vào phòng này.');
  }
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
