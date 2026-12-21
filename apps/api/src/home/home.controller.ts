import { eq, tenants, type Database } from '@mestay/db';
import { homeInputSchema, type HomeInput } from '@mestay/shared';
import { Body, Controller, Get, Inject, NotFoundException, Put } from '@nestjs/common';
import { AuditService, diffRecords } from '../common/audit.service';
import { DuringHomeSetup, Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../db/db.module';
import { linkLogo } from '../images/links';
import { ImageCleanup } from '../images/image-cleanup.service';

@Controller('home')
@Roles('owner')
@DuringHomeSetup()
export class HomeController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly cleanup: ImageCleanup,
  ) {}

  @Get()
  async get(@TenantUserParam() user: TenantUser): Promise<HomeInput> {
    const home = await this.db.query.tenants.findFirst({ where: eq(tenants.id, user.tenantId) });
    if (!home) throw new NotFoundException('Không tìm thấy Home');
    return {
      name: home.homePending && home.name === home.slug ? '' : home.name,
      phone: home.phone ?? '', email: home.email ?? '', address: home.address ?? '', logoId: home.logoId,
    };
  }

  @Put()
  async save(@TenantUserParam() user: TenantUser, @Body(new ZodPipe(homeInputSchema)) input: HomeInput) {
    const target = eq(tenants.id, user.tenantId);
    const removed = await this.db.transaction(async (tx) => {
      const [before] = await tx.select().from(tenants).where(target).for('update');
      if (!before) throw new NotFoundException('Không tìm thấy Home');
      const retired = await linkLogo(tx, user, before.logoId, input.logoId);
      const fields = { ...input, email: input.email || null, address: input.address || null, homePending: false };
      await tx.update(tenants).set(fields).where(target);
      await this.audit.log(tx, user, {
        entityType: 'tenant', entityId: user.tenantId, action: 'update', changes: diffRecords(before, fields),
      });
      return retired;
    });
    if (removed) void this.cleanup.run();
    return input;
  }
}
