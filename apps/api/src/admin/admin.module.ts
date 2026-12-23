import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { OverviewController } from './overview.controller';
import { OverviewService } from './overview.service';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { TenantsService } from './tenants.service';

@Module({
  controllers: [AdminController, PlansController, OverviewController],
  providers: [TenantsService, PlansService, OverviewService],
})
export class AdminModule {}
