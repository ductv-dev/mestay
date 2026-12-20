import {
  adminUserInputSchema, adminUserUpdateSchema, resetPasswordSchema, userActiveSchema,
  type AdminUserUpdate, type ResetPasswordInput,
} from '@mestay/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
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
