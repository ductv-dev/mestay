import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { LeasesController } from './leases.controller';
import { LeasesService } from './leases.service';
import { PaymentOptionsService } from './payment-options.service';

@Module({
  imports: [BookingsModule],
  controllers: [LeasesController],
  providers: [LeasesService, PaymentOptionsService],
})
export class LeasesModule {}
