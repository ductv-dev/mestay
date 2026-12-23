import {
  subscriptionVoidSchema, tenantActiveSchema, tenantAdjustmentSchema, tenantInputSchema, tenantRenewalSchema,
  type TenantDetail, type TenantSummary,
} from '@mestay/shared';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { TenantsService } from './tenants.service';

/** Quản trị hệ thống: quản lý các khách hàng (chủ đầu tư) dùng MeStay và gói của họ. */
@Controller('admin/tenants')
@Roles('super_admin')
export class AdminController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  list(): Promise<TenantSummary[]> {
    return this.tenants.list();
  }

  /** Tạo khách hàng mới kèm tài khoản chủ đầu tư. */
  @Post()
  create(@CurrentUser() actor: RequestUser, @Body(new ZodPipe(tenantInputSchema)) body: z.output<typeof tenantInputSchema>) {
    return this.tenants.create(actor, body);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<TenantDetail> {
    return this.tenants.detail(id);
  }

  @Patch(':id/active')
  setActive(
    @CurrentUser() actor: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(tenantActiveSchema)) body: z.output<typeof tenantActiveSchema>,
  ): Promise<TenantDetail> {
    return this.tenants.setActive(actor, id, body);
  }

  @Post(':id/renewals')
  renew(
    @CurrentUser() actor: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(tenantRenewalSchema)) body: z.output<typeof tenantRenewalSchema>,
  ): Promise<TenantDetail> {
    return this.tenants.renew(actor, id, body);
  }

  @Post(':id/adjustments')
  adjust(
    @CurrentUser() actor: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(tenantAdjustmentSchema)) body: z.output<typeof tenantAdjustmentSchema>,
  ): Promise<TenantDetail> {
    return this.tenants.adjust(actor, id, body);
  }

  @Post(':id/subscriptions/:subscriptionId/void')
  voidSubscription(
    @CurrentUser() actor: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('subscriptionId', ParseUUIDPipe) subscriptionId: string,
    @Body(new ZodPipe(subscriptionVoidSchema)) body: z.output<typeof subscriptionVoidSchema>,
  ): Promise<TenantDetail> {
    return this.tenants.voidSubscription(actor, id, subscriptionId, body);
  }
}
