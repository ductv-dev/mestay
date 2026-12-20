import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { BookingsModule } from './bookings/bookings.module';
import { CalendarModule } from './calendar/calendar.module';
import { ChannelsModule } from './channels/channels.module';
import { CommonModule } from './common/common.module';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthController } from './health.controller';
import { HomeController } from './home/home.controller';
import { ImageStorage } from './images/image-storage';
import { ImagesController } from './images/images.controller';
import { IcalModule } from './ical/ical.module';
import { LeasesModule } from './leases/leases.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PropertiesModule } from './properties/properties.module';
import { ReportsModule } from './reports/reports.module';
import { RoomsModule } from './rooms/rooms.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    CommonModule,
    NotificationsModule,
    ChannelsModule,
    AuthModule,
    PropertiesModule,
    RoomsModule,
    BookingsModule,
    LeasesModule,
    CalendarModule,
    ReportsModule,
    IcalModule,
    UsersModule,
    AdminModule,
  ],
  controllers: [HealthController, HomeController, ImagesController],
  providers: [ImageStorage],
})
export class AppModule {}
