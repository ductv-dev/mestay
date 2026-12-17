import { Module } from '@nestjs/common';
import { ConflictsController } from './conflicts.controller';
import { IcalExportController } from './ical-export.controller';
import { IcalSyncService } from './ical-sync.service';

@Module({
  controllers: [IcalExportController, ConflictsController],
  providers: [IcalSyncService],
  exports: [IcalSyncService],
})
export class IcalModule {}
