import {
  bookingInputSchema,
  bookingListQuerySchema,
  bookingUpdateSchema,
  type BookingListQuery,
} from '@mestay/shared';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import { TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { BookingsService } from './bookings.service';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly service: BookingsService) {}

  @Get()
  list(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(bookingListQuerySchema)) query: BookingListQuery,
  ) {
    return this.service.list(user, query);
  }

  @Get(':id')
  get(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  create(
    @TenantUserParam() user: TenantUser,
    @Body(new ZodPipe(bookingInputSchema)) body: z.output<typeof bookingInputSchema>,
  ) {
    return this.service.create(user, body);
  }

  @Patch(':id')
  update(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(bookingUpdateSchema)) body: z.output<typeof bookingUpdateSchema>,
  ) {
    return this.service.update(user, id, body);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(user, id);
  }
}
