import {
  bulkRoomsSchema,
  icalFeedInputSchema,
  roomDeleteSchema,
  roomInputSchema,
  roomListingsInputSchema,
  roomUpdateSchema,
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
} from '@nestjs/common';
import type { z } from 'zod';
import { Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { RoomsService } from './rooms.service';

@Controller()
export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  @Get('rooms/:id')
  get(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(user, id);
  }

  @Post('rooms')
  @Roles('owner', 'manager')
  create(
    @TenantUserParam() user: TenantUser,
    @Body(new ZodPipe(roomInputSchema)) body: z.output<typeof roomInputSchema>,
  ) {
    return this.service.create(user, body);
  }

  @Post('rooms/bulk')
  @Roles('owner', 'manager')
  createBulk(
    @TenantUserParam() user: TenantUser,
    @Body(new ZodPipe(bulkRoomsSchema)) body: z.output<typeof bulkRoomsSchema>,
  ) {
    return this.service.createBulk(user, body);
  }

  @Patch('rooms/:id')
  @Roles('owner', 'manager')
  update(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(roomUpdateSchema)) body: z.output<typeof roomUpdateSchema>,
  ) {
    return this.service.update(user, id, body);
  }

  @Get('rooms/:id/deletion')
  @Roles('owner')
  checkDeletion(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.checkDeletion(user, id);
  }

  @Delete('rooms/:id')
  @Roles('owner')
  @HttpCode(204)
  remove(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(roomDeleteSchema)) body: z.output<typeof roomDeleteSchema>,
  ) {
    return this.service.remove(user, id, body.mode);
  }

  @Put('rooms/:id/listings')
  @Roles('owner', 'manager')
  setListings(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(roomListingsInputSchema)) body: z.output<typeof roomListingsInputSchema>,
  ) {
    return this.service.setListings(user, id, body);
  }

  @Post('rooms/:id/ical-feeds')
  @Roles('owner', 'manager')
  addFeed(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(icalFeedInputSchema)) body: z.output<typeof icalFeedInputSchema>,
  ) {
    return this.service.addFeed(user, id, body);
  }

  @Delete('ical-feeds/:id')
  @Roles('owner', 'manager')
  @HttpCode(204)
  removeFeed(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.removeFeed(user, id);
  }

  @Post('rooms/:id/sync')
  @HttpCode(200)
  syncNow(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.syncNow(user, id);
  }
}
