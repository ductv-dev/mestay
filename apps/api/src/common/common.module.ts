import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { AuditService } from './audit.service';
import { ImageCleanup } from '../images/image-cleanup.service';
import { ImageStorage } from '../images/image-storage';

@Global()
@Module({
  providers: [AccessService, AuditService, ImageStorage, ImageCleanup],
  exports: [AccessService, AuditService, ImageStorage, ImageCleanup],
})
export class CommonModule {}
