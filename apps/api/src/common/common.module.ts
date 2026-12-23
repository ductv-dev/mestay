import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { AuditService } from './audit.service';
import { PlanLimits } from './plan-limits.service';
import { ImageCleanup } from '../images/image-cleanup.service';
import { ImageStorage } from '../images/image-storage';

@Global()
@Module({
  providers: [AccessService, AuditService, PlanLimits, ImageStorage, ImageCleanup],
  exports: [AccessService, AuditService, PlanLimits, ImageStorage, ImageCleanup],
})
export class CommonModule {}
