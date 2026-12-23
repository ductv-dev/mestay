import { planInputSchema, type LandingStatus, type Plan, type PublicPlan } from '@mestay/shared';
import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Public, Roles } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { LandingPublisher } from './landing-publisher.service';
import { PlansService } from './plans.service';

/** Quản trị hệ thống: gói dịch vụ (giới hạn tòa, phòng, tài khoản và giá tháng). */
@Controller('admin/plans')
@Roles('super_admin')
export class PlansController {
  constructor(
    private readonly plans: PlansService,
    private readonly landing: LandingPublisher,
  ) {}

  @Get()
  list(): Promise<Plan[]> {
    return this.plans.list();
  }

  /** Landing có tự build lại khi gói đổi không, để trang quản trị báo đúng lúc nào bảng giá cập nhật. */
  @Get('landing')
  landingStatus(): LandingStatus {
    return { autoRebuild: this.landing.enabled };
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

/** Bảng giá công khai cho landing (lấy lúc build). Chỉ gói đang bán và bật hiện trên landing. */
@Controller('public/plans')
export class PublicPlansController {
  constructor(private readonly plans: PlansService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  list(): Promise<PublicPlan[]> {
    return this.plans.listPublic();
  }
}
