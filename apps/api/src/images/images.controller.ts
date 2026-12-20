import { and, bookings, eq, or, privateImages as images, sql, type Database } from '@mestay/db';
import { imageUploadSchema, MAX_IMAGE_BYTES, type ImageUpload } from '@mestay/shared';
import {
  BadRequestException, Controller, ForbiddenException, Get, Header, Inject, Logger, NotFoundException,
  Param, ParseUUIDPipe, Post, Query, StreamableFile, UploadedFile, UseInterceptors,
  type OnModuleDestroy, type OnModuleInit,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import { DuringHomeSetup, TenantUserParam } from '../common/decorators';
import { occupying } from '../common/occupancy';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../db/db.module';
import { ImageStorage, normalizeImage } from './image-storage';

const expired = sql`${images.createdAt} <= now() - interval '24 hours'`;
const expiredDraft = and(eq(images.state, 'draft'), expired);
const disposable = or(eq(images.state, 'retired'), expiredDraft);

@Controller('images')
@DuringHomeSetup()
export class ImagesController implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: ImageStorage,
  ) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 } }))
  async upload(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(imageUploadSchema)) input: ImageUpload,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    if (input.kind === 'logo') {
      if (user.role !== 'owner') throw new ForbiddenException('Chỉ chủ Home được sửa logo');
    } else {
      if (user.homePending) throw new ForbiddenException('Chưa hoàn tất hồ sơ Home');
      await this.access.assertProperty(user, input.propertyId, 'write');
    }
    if (!file?.buffer.length) throw new BadRequestException('Chưa chọn ảnh');
    const backend = this.storage.backend;
    const data = await normalizeImage(file.buffer, input.kind === 'logo');
    const row = await this.db.transaction(async (tx) => {
      const [image] = await tx.insert(images).values({
        ...input, backend, tenantId: user.tenantId, createdById: user.id,
      }).returning();
      await this.audit.log(tx, user, {
        action: 'create', entityType: 'image', entityId: image!.id, propertyId: image!.propertyId,
        snapshot: { kind: input.kind },
      });
      return image!;
    });
    // Ghi bản nháp trước, kể cả khi mất kết nối giữa chừng vẫn dọn được tệp.
    await this.storage.put(row, data);
    return { id: row.id };
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async view(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    const missing = () => new NotFoundException('Không tìm thấy ảnh');
    const image = await this.db.query.privateImages.findFirst({
      where: and(eq(images.tenantId, user.tenantId), eq(images.id, id),
        or(eq(images.state, 'linked'), and(eq(images.state, 'draft'), eq(images.createdById, user.id),
          sql`not (${expired})`))),
    });
    if (!image) throw missing();
    if (image.kind !== 'logo') {
      if (!image.propertyId || user.homePending) throw missing();
      await this.access.assertProperty(user, image.propertyId, 'write');
      if (image.state === 'linked') {
        if (!image.bookingId) throw missing();
        const booking = await this.db.query.bookings.findFirst({
          columns: { id: true }, where: and(eq(bookings.tenantId, user.tenantId),
            eq(bookings.id, image.bookingId), eq(bookings.propertyId, image.propertyId), occupying()),
        });
        if (!booking) throw missing();
      }
    } else if (image.state === 'draft' && user.role !== 'owner') throw missing();
    return new StreamableFile(await this.storage.read(image), { type: 'image/webp' });
  }

  private timer?: NodeJS.Timeout;
  private cleaning = false;

  onModuleInit() {
    this.timer = setInterval(() => void this.cleanup(), 5 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() { clearInterval(this.timer); }

  // Chỉ dọn rác kỹ thuật. Việc gỡ ảnh khỏi hồ sơ đã được ghi nhật ký khi lưu.
  private async cleanup() {
    if (this.cleaning) return;
    this.cleaning = true;
    try {
      const rows = await this.db.select().from(images).where(disposable).limit(100);
      for (const row of rows) {
        try {
          const target = and(eq(images.tenantId, row.tenantId), eq(images.id, row.id));
          // Nếu hồ sơ vừa kịp lưu, không được xóa tệp đang được dùng.
          if (row.state === 'draft') {
            const retired = await this.db.update(images).set({ state: 'retired' })
              .where(and(target, expiredDraft)).returning({ id: images.id });
            if (!retired.length) continue;
          }
          await this.storage.remove(row);
          await this.db.delete(images).where(and(target, eq(images.state, 'retired')));
        } catch {
          Logger.warn('Chưa dọn được ảnh, sẽ thử lại ở lần sau', 'Images');
        }
      }
    } catch {
      Logger.warn('Không đọc được danh sách ảnh cần dọn', 'Images');
    } finally {
      this.cleaning = false;
    }
  }
}
