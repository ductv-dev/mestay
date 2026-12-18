import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { z, ZodType } from 'zod';

/** Kiểm tra body/query bằng zod schema dùng chung với frontend (@mestay/shared). */
export class ZodPipe<T extends ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    // Request không có body (vd: DELETE) → coi như object rỗng.
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const issues = result.error.issues.map((i) => ({
      path: i.path.join('.'),
      message: i.message,
    }));
    throw new BadRequestException({
      statusCode: 400,
      message: issues[0]?.message ?? 'Dữ liệu không hợp lệ',
      issues,
    });
  }
}
