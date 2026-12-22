import {
  adminUserInputSchema, adminUserUpdateSchema, resetPasswordSchema, userActiveSchema, loginHistorySchema, revokeSessionsSchema,
  type LoginHistoryQuery, type RevokeSessionsInput, type AdminUserUpdate, type ResetPasswordInput,
} from '@mestay/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { UsersService } from './users.service';

@Controller('admin/tenants/:tenantId/users')
@Roles('super_admin')
export class AdminUsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  async list(@CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.service.directory(await this.service.adminScope(actor, tenantId));
  }

  @Get(':id/sessions')
  async sessions(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.sessions(await this.service.adminScope(actor, tenantId), id);
  }

  @Get(':id/login-history')
  async loginHistory(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(loginHistorySchema)) query: LoginHistoryQuery,
  ) {
    return this.service.loginHistory(await this.service.adminScope(actor, tenantId), id, query);
  }

  @Post(':id/revoke-sessions')
  @HttpCode(204)
  async endSessions(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(revokeSessionsSchema)) body: RevokeSessionsInput,
  ) {
    await this.service.endSessions(await this.service.adminScope(actor, tenantId), id, body);
  }

  @Post()
  async create(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body(new ZodPipe(adminUserInputSchema)) body: z.output<typeof adminUserInputSchema>,
  ) {
    return this.service.create(await this.service.adminScope(actor, tenantId), body);
  }

  @Patch(':id')
  @HttpCode(204)
  async update(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(adminUserUpdateSchema)) body: AdminUserUpdate,
  ) {
    await this.service.update(await this.service.adminScope(actor, tenantId), id, body);
  }

  @Patch(':id/active')
  @HttpCode(204)
  async setActive(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(userActiveSchema)) body: { isActive: boolean },
  ) {
    await this.service.setActive(await this.service.adminScope(actor, tenantId), id, body.isActive);
  }

  @Post(':id/reset-password')
  @HttpCode(204)
  async resetPassword(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(resetPasswordSchema)) body: ResetPasswordInput,
  ) {
    await this.service.resetPassword(await this.service.adminScope(actor, tenantId), id, body.password);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: RequestUser, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.service.remove(await this.service.adminScope(actor, tenantId), id);
  }
}
