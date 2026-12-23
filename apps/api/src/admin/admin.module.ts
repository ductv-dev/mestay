import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { TenantsService } from './tenants.service';

@Module({ controllers: [AdminController, PlansController], providers: [TenantsService, PlansService] })
export class AdminModule {}
