import { planInputSchema, type Plan } from '@mestay/shared';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { PlansService } from './plans.service';

/** Quản trị hệ thống: gói dịch vụ (giới hạn tòa, phòng, tài khoản và giá tháng). */
@Controller('admin/plans')
@Roles('super_admin')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  list(): Promise<Plan[]> {
    return this.plans.list();
  }

  @Post()
  create(@CurrentUser() actor: RequestUser, @Body(new ZodPipe(planInputSchema)) body: z.output<typeof planInputSchema>): Promise<Plan> {
    return this.plans.create(actor, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(planInputSchema)) body: z.output<typeof planInputSchema>,
  ): Promise<Plan> {
    return this.plans.update(actor, id, body);
  }
}
