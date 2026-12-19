import {
  leaseChangeSchema, leaseInputSchema, leasePaymentsQuerySchema, paymentOptionSchema, type PaymentOptionInput,
  type LeaseChange, type LeaseInput, type LeasePaymentsQuery,
} from '@mestay/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { LeasesService } from './leases.service';
import { PaymentOptionsService } from './payment-options.service';

@Controller('leases')
export class LeasesController {
  constructor(private readonly service: LeasesService, private readonly options: PaymentOptionsService) {}

  @Get('payment-options/:propertyId')
  paymentOptions(@TenantUserParam() user: TenantUser, @Param('propertyId', ParseUUIDPipe) propertyId: string) {
    return this.options.list(user, propertyId);
  }

  @Post('payment-options/:propertyId')
  @Roles('owner')
  addOption(
    @TenantUserParam() user: TenantUser, @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Body(new ZodPipe(paymentOptionSchema)) body: PaymentOptionInput,
  ) {
    return this.options.add(user, propertyId, body);
  }

  @Delete('payment-options/:propertyId/:id')
  @Roles('owner')
  @HttpCode(204)
  removeOption(
    @TenantUserParam() user: TenantUser, @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.options.remove(user, propertyId, id);
  }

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
