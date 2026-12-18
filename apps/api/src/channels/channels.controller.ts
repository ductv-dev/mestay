import {
  salesChannelInputSchema,
  salesChannelUpdateSchema,
  tenantChannelsInputSchema,
} from '@mestay/shared';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles, TenantUserParam } from '../common/decorators';
import type { RequestUser, TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { ChannelsService } from './channels.service';

/** Kênh bán của khách hàng đang đăng nhập. */
@Controller('channels')
export class ChannelsController {
  constructor(private readonly service: ChannelsService) {}

  @Get()
  list(@TenantUserParam() user: TenantUser) {
    return this.service.listForTenant(user.tenantId);
  }

  @Put('enabled')
  @Roles('owner')
  setEnabled(
    @TenantUserParam() user: TenantUser,
    @Body(new ZodPipe(tenantChannelsInputSchema)) body: z.output<typeof tenantChannelsInputSchema>,
  ) {
    return this.service.setEnabled(user, body.enabledChannelIds);
  }
}

/** Quản trị hệ thống: danh mục kênh bán dùng chung. */
@Controller('admin/channels')
@Roles('super_admin')
export class AdminChannelsController {
  constructor(private readonly service: ChannelsService) {}

  @Get()
  list() {
    return this.service.listAll();
  }

  @Post()
  create(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(salesChannelInputSchema)) body: z.output<typeof salesChannelInputSchema>,
  ) {
    return this.service.create(user, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(salesChannelUpdateSchema)) body: z.output<typeof salesChannelUpdateSchema>,
  ) {
    return this.service.update(user, id, body);
  }
}
