import {
  propertyInputSchema,
  propertyUpdateSchema,
  roomTypeInputSchema,
} from '@mestay/shared';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';
import { Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { PropertiesService } from './properties.service';

@Controller('properties')
export class PropertiesController {
  constructor(private readonly service: PropertiesService) {}

  @Get()
  list(@TenantUserParam() user: TenantUser) {
    return this.service.list(user);
  }

  @Get(':id')
  get(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @Roles('owner')
  create(
    @TenantUserParam() user: TenantUser,
    @Body(new ZodPipe(propertyInputSchema)) body: z.output<typeof propertyInputSchema>,
  ) {
    return this.service.create(user, body);
  }

  @Patch(':id')
  @Roles('owner')
  update(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(propertyUpdateSchema)) body: z.output<typeof propertyUpdateSchema>,
  ) {
    return this.service.update(user, id, body);
  }

  @Post(':id/room-types')
  @Roles('owner', 'manager')
  createRoomType(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(roomTypeInputSchema)) body: z.output<typeof roomTypeInputSchema>,
  ) {
    return this.service.createRoomType(user, id, body);
  }
}
