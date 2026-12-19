import { leaseChangeSchema, leaseInputSchema, type LeaseChange, type LeaseInput } from '@mestay/shared';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { TenantUserParam } from '../common/decorators';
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
