import {
  leaseChangeSchema, leaseInputSchema, leasePaymentsQuerySchema,
  type LeaseChange, type LeaseInput, type LeasePaymentsQuery,
} from '@mestay/shared';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { LeasesService } from './leases.service';

@Controller('leases')
export class LeasesController {
  constructor(private readonly service: LeasesService) {}

  @Get()
  list(@TenantUserParam() user: TenantUser) {
    return this.service.list(user);
  }

  @Get('payments')
  @Roles('owner')
  payments(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(leasePaymentsQuerySchema)) query: LeasePaymentsQuery,
  ) {
    return this.service.payments(user, query);
  }

  @Get(':id')
  detail(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(user, id);
  }

  @Post()
  create(@TenantUserParam() user: TenantUser, @Body(new ZodPipe(leaseInputSchema)) body: LeaseInput) {
    return this.service.create(user, body);
  }

  @Patch(':id')
  change(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(leaseChangeSchema)) body: LeaseChange,
  ) {
    return this.service.change(user, id, body);
  }
}
