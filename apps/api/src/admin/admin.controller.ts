import { asc, sql, tenants, users, type Database } from '@mestay/db';
import { tenantInputSchema, type TenantSummary } from '@mestay/shared';
import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { ChannelsService } from '../channels/channels.service';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { Roles } from '../common/decorators';
import { rethrowPgError } from '../common/pg-errors';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../db/db.module';

/** Quản trị hệ thống: quản lý các khách hàng (chủ đầu tư) dùng MeStay. */
@Controller('admin/tenants')
@Roles('super_admin')
export class AdminController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly channels: ChannelsService,
  ) {}

  @Get()
  async list(): Promise<TenantSummary[]> {
    const rows = await this.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        isActive: tenants.isActive,
        createdAt: tenants.createdAt,
        // Viết tên bảng tường minh: drizzle bỏ tiền tố bảng trong select một bảng.
        propertyCount: sql<number>`(select count(*)::int from "properties" p where p."tenant_id" = "tenants"."id")`,
        roomCount: sql<number>`(select count(*)::int from "rooms" r where r."tenant_id" = "tenants"."id" and r."is_active")`,
      })
      .from(tenants)
      .orderBy(asc(tenants.name));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  /** Tạo khách hàng mới kèm tài khoản chủ đầu tư. */
  @Post()
  async create(@Body(new ZodPipe(tenantInputSchema)) body: z.output<typeof tenantInputSchema>) {
    const passwordHash = await bcrypt.hash(body.owner.password, 10);
    try {
      return await this.db.transaction(async (tx) => {
        const [tenant] = await tx.insert(tenants).values({ name: body.name, slug: body.slug }).returning();
        await tx.insert(users).values({
          tenantId: tenant!.id,
          email: body.owner.email,
          fullName: body.owner.fullName,
          role: 'owner',
          passwordHash,
        });
        await this.channels.enableDefaults(tx, tenant!.id);
        return tenant!;
      });
    } catch (e) {
      rethrowPgError(e, { unique: 'Mã khách hàng hoặc email đã tồn tại' });
    }
  }
}
