import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { LeasesController } from './leases.controller';
import { LeasesService } from './leases.service';

@Module({
  imports: [BookingsModule],
  controllers: [LeasesController],
  providers: [LeasesService],
})
export class LeasesModule {}
