import { asc, sql, tenants, users, type Database } from '@mestay/db';
import { tenantInputSchema, type TenantSummary } from '@mestay/shared';
import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { ChannelsService } from '../channels/channels.service';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service';
import { CurrentUser, Roles } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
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
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(): Promise<TenantSummary[]> {
    const rows = await this.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        homePending: tenants.homePending,
        isActive: tenants.isActive,
        createdAt: tenants.createdAt,
        // Viết tên bảng tường minh: drizzle bỏ tiền tố bảng trong select một bảng.
        propertyCount: sql<number>`(select count(*)::int from "properties" p where p."tenant_id" = "tenants"."id" and p."deleted_at" is null)`,
        roomCount: sql<number>`(select count(*)::int from "rooms" r join "properties" p on p.id = r.property_id and p.tenant_id = r.tenant_id
          where r."tenant_id" = "tenants"."id" and r."is_active" and p.is_active)`,
      })
      .from(tenants)
      .orderBy(asc(tenants.name));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  /** Tạo khách hàng mới kèm tài khoản chủ đầu tư. */
  @Post()
  async create(@CurrentUser() actor: RequestUser, @Body(new ZodPipe(tenantInputSchema)) body: z.output<typeof tenantInputSchema>) {
    const passwordHash = await bcrypt.hash(body.owner.password, 10);
    try {
      return await this.db.transaction(async (tx) => {
        const [tenant] = await tx.insert(tenants).values({
          name: body.name || body.slug, slug: body.slug, homePending: true,
        }).returning();
        const [owner] = await tx.insert(users).values({
          tenantId: tenant!.id,
          email: body.owner.email,
          fullName: body.owner.fullName,
          role: 'owner',
          passwordHash,
        }).returning({ id: users.id });
        await this.channels.enableDefaults(tx, tenant!.id);
        const admin = { ...actor, tenantId: tenant!.id };
        await this.audit.log(tx, admin, {
          action: 'create', entityType: 'tenant', entityId: tenant!.id, snapshot: { name: tenant!.name, slug: body.slug },
        });
        await this.audit.log(tx, admin, {
          action: 'create', entityType: 'user', entityId: owner!.id,
          snapshot: { fullName: body.owner.fullName, email: body.owner.email, role: 'owner' },
        });
        return { ...tenant!, createdAt: tenant!.createdAt.toISOString(), updatedAt: tenant!.updatedAt.toISOString() };
      });
    } catch (e) {
      rethrowPgError(e, { unique: 'Mã khách hàng hoặc email đã tồn tại' });
    }
  }
}
