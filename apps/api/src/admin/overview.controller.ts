import type { AdminOverview } from '@mestay/shared';
import { Controller, Get } from '@nestjs/common';
import { Roles } from '../common/decorators';
import { OverviewService } from './overview.service';

/** Quản trị hệ thống: trang tổng quan. */
@Controller('admin/overview')
@Roles('super_admin')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  get(): Promise<AdminOverview> {
    return this.overview.overview();
  }
}
