import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { LandingPublisher } from './landing-publisher.service';
import { OverviewController } from './overview.controller';
import { OverviewService } from './overview.service';
import { PlansController, PublicPlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { TenantsService } from './tenants.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController, PlansController, PublicPlansController, OverviewController],
  providers: [TenantsService, PlansService, OverviewService, LandingPublisher],
})
export class AdminModule {}
