import {
  bookingClosureSchema,
  guestQuerySchema,
  type GuestQuery,
  bookingInputSchema,
  bookingListQuerySchema,
  bookingReasonSchema,
  bookingUpdateSchema,
  deletedBookingsQuerySchema,
  type BookingListQuery,
  type DeletedBookingsQuery,
} from '@mestay/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import { Roles, TenantUserParam } from '../common/decorators';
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

  /** Booking đã xóa (chủ đầu tư xem lại và khôi phục). Khai báo trước ':id'. */
  @Get('deleted')
  @Roles('owner')
  deleted(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(deletedBookingsQuerySchema)) query: DeletedBookingsQuery,
  ) {
    return this.service.listDeleted(user, query.limit);
  }

  @Get('guests')
  guests(@TenantUserParam() user: TenantUser, @Query(new ZodPipe(guestQuerySchema)) query: GuestQuery) {
    return this.service.guests(user, query);
  }

  @Get('requests/:requestId')
  receipt(@TenantUserParam() user: TenantUser, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.service.receipt(user, requestId);
  }

  @Get(':id')
  get(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(user, id);
  }

  @Get(':id/history')
  history(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.history(user, id);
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

  /** Xóa mềm. Lễ tân cũng xóa được; mọi lần xóa được ghi nhật ký. */
  @Delete(':id')
  @HttpCode(204)
  remove(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(bookingReasonSchema)) body: z.output<typeof bookingReasonSchema>,
  ) {
    return this.service.remove(user, id, body.reason);
  }

  @Post(':id/restore')
  @Roles('owner')
  @HttpCode(200)
  restore(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.restore(user, id);
  }

  @Put(':id/closures/:channelId')
  setClosure(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body(new ZodPipe(bookingClosureSchema)) body: z.output<typeof bookingClosureSchema>,
  ) {
    return this.service.setClosure(user, id, channelId, body.closed);
  }
}
