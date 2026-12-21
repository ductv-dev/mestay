import {
  and, asc, bookings, eq, gt, isNotNull, or, privateImages as images, sql, type Database,
} from '@mestay/db';
import { DOCUMENT_RETENTION_MONTHS, todayIso } from '@mestay/shared';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuditService, systemActor } from '../common/audit.service';
import { DB } from '../db/db.module';
import { ImageStorage } from './image-storage';
import { retireBookingImages, withoutDocuments } from './links';

const PAGE_SIZE = 100;
const DELETE_CONCURRENCY = 5;

@Injectable()
export class ImageCleanup implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImageCleanup.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private requested = false;
  private checkExpiry = false;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly storage: ImageStorage,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    void this.run(true);
    this.timer = setInterval(() => void this.run(true), 5 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() { clearInterval(this.timer); }

  /** Gọi sau khi lưu thành công. Nếu đang dọn, quét lại để không bỏ sót ảnh vừa gỡ. */
  async run(checkExpiry = false) {
    this.requested = true;
    this.checkExpiry ||= checkExpiry;
    if (this.running) return;
    this.running = true;
    try {
      while (this.requested) {
        this.requested = false;
        if (this.checkExpiry) {
          this.checkExpiry = false;
          try {
            await this.db.update(images).set({ state: 'retired' }).where(and(
              eq(images.state, 'draft'), sql`${images.createdAt} <= now() - interval '24 hours'`,
            ));
          } catch {
            this.logger.error('Chưa đánh dấu được ảnh nháp quá hạn.');
          }
          try {
            await this.expireStays();
          } catch {
            this.logger.error('Chưa gỡ được giấy tờ hết hạn. Sẽ thử lại ở lần sau.');
          }
        }
        try {
          await this.removeRetired();
        } catch {
          this.logger.error('Chưa đọc được danh sách ảnh cần xóa. Sẽ thử lại ở lần sau.');
        }
      }
    } finally {
      this.running = false;
    }
  }

  // Bao gồm booking bị xóa từ trước khi có quy tắc dọn ảnh. Khóa dòng
  // booking trước khi đổi liên kết để không đua với gia hạn hoặc đổi phòng.
  private async expireStays() {
    const today = todayIso();
    let cursor: string | undefined;
    for (;;) {
      const page = await this.db.transaction(async (tx) => {
        const stays = await tx.select({
          id: bookings.id, tenantId: bookings.tenantId, propertyId: bookings.propertyId,
          residents: bookings.residents, deletedAt: bookings.deletedAt,
        }).from(bookings).where(and(
          cursor ? gt(bookings.id, cursor) : undefined,
          or(isNotNull(bookings.deletedAt),
            sql`(${bookings.checkOut} + make_interval(months => ${DOCUMENT_RETENTION_MONTHS}::int))::date <= ${today}::date`),
          sql`exists (select 1 from ${images} where ${images.tenantId} = ${bookings.tenantId}
            and ${images.propertyId} = ${bookings.propertyId} and ${images.bookingId} = ${bookings.id}
            and ${images.state} = 'linked')`,
        )).orderBy(asc(bookings.id)).limit(PAGE_SIZE).for('update', { skipLocked: true });
        for (const stay of stays) {
          const count = await retireBookingImages(tx, stay);
          if (count === 0) continue;
          await tx.update(bookings).set({
            residents: withoutDocuments(stay.residents), version: sql`${bookings.version} + 1`,
          }).where(and(eq(bookings.tenantId, stay.tenantId), eq(bookings.propertyId, stay.propertyId), eq(bookings.id, stay.id)));
          await this.audit.log(tx, systemActor(stay.tenantId), {
            action: 'update', entityType: 'booking', entityId: stay.id, propertyId: stay.propertyId,
            changes: { documentCount: [count, 0] },
            snapshot: { reason: stay.deletedAt ? 'booking_deleted' : 'retention_expired' },
          });
        }
        return stays;
      });
      if (page.length < PAGE_SIZE) break;
      cursor = page.at(-1)!.id;
    }
  }

  private async removeRetired() {
    // Duyệt tiếp theo ID kể cả khi một trang toàn tệp gặp lỗi.
    let cursor: string | undefined;
    let failed = 0;
    for (;;) {
      const rows = await this.db.select().from(images).where(and(
        eq(images.state, 'retired'), cursor ? gt(images.id, cursor) : undefined,
      )).orderBy(asc(images.id)).limit(PAGE_SIZE);
      for (let i = 0; i < rows.length; i += DELETE_CONCURRENCY) {
        await Promise.all(rows.slice(i, i + DELETE_CONCURRENCY).map(async (row) => {
          try {
            // Chỉ bỏ bản ghi sau khi kho xác nhận. Xóa lại cùng mã tệp là an toàn.
            await this.storage.remove(row);
            await this.db.delete(images).where(and(eq(images.tenantId, row.tenantId),
              eq(images.id, row.id), eq(images.state, 'retired')));
          } catch {
            failed++;
          }
        }));
      }
      if (rows.length < PAGE_SIZE) break;
      cursor = rows.at(-1)!.id;
    }
    if (failed) this.logger.warn(`Còn ${failed} ảnh chưa xóa được. Sẽ thử lại ở lần sau.`);
  }
}
