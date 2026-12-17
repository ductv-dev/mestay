import { dateRangeQuerySchema, type DateRangeQuery } from '@mestay/shared';
import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('revenue')
  revenue(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(dateRangeQuerySchema)) q: DateRangeQuery,
  ) {
    return this.service.revenue(user, q);
  }

  @Get('today')
  today(
    @TenantUserParam() user: TenantUser,
    @Query('propertyId', new ParseUUIDPipe({ optional: true })) propertyId?: string,
  ) {
    return this.service.today(user, propertyId);
  }
}
