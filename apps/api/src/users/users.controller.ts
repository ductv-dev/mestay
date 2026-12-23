import { userActiveSchema, loginHistorySchema, revokeSessionsSchema, userInputSchema, userUpdateSchema, type LoginHistoryQuery, type RevokeSessionsInput, type UserUpdate } from '@mestay/shared';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AllowWhenReadOnly, Roles, TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { UsersService } from './users.service';

@Controller('users')
@Roles('owner')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  list(@TenantUserParam() user: TenantUser) {
    return this.service.list(user);
  }

  @Get(':id/sessions')
  async sessions(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.sessions(user, id);
  }

  @Get(':id/login-history')
  async loginHistory(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(loginHistorySchema)) query: LoginHistoryQuery,
  ) {
    return this.service.loginHistory(user, id, query);
  }

  @Post(':id/revoke-sessions')
  @HttpCode(204)
  // Gói hết hạn vẫn thu hồi phiên và khóa được nhân viên đã nghỉ.
  @AllowWhenReadOnly()
  async endSessions(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(revokeSessionsSchema)) body: RevokeSessionsInput,
  ) {
    await this.service.endSessions(user, id, body);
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
  @AllowWhenReadOnly((req) => (req.body as { isActive?: unknown } | undefined)?.isActive === false)
  setActive(
    @TenantUserParam() user: TenantUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(userActiveSchema)) body: z.output<typeof userActiveSchema>,
  ) {
    return this.service.setActive(user, id, body.isActive);
  }
}
