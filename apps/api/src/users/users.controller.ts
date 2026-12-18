import { userInputSchema, userUpdateSchema, type UserUpdate } from '@mestay/shared';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { UsersService } from './users.service';

const activeSchema = z.object({ isActive: z.boolean() });

@Controller('users')
@Roles('owner')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  list(@TenantUserParam() user: TenantUser) {
    return this.service.list(user);
  }

  @Post()
  create(
    @TenantUserParam() user: TenantUser,
    @Body(new ZodPipe(userInputSchema)) body: z.output<typeof userInputSchema>,
  ) {
    return this.service.create(user, body);
  }

  @Patch(':id')
  @HttpCode(204)
  update(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(userUpdateSchema)) body: UserUpdate,
  ) {
    return this.service.update(user, id, body);
  }

  @Patch(':id/active')
  @HttpCode(204)
  setActive(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(activeSchema)) body: z.output<typeof activeSchema>,
  ) {
    return this.service.setActive(user, id, body.isActive);
  }
}
