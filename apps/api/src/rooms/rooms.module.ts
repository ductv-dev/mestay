import { Module } from '@nestjs/common';
import { IcalModule } from '../ical/ical.module';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [IcalModule],
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
