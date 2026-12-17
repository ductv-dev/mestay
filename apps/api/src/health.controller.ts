import { sql, type Database } from '@mestay/db';
import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { Public } from './common/decorators';
import { DB } from './db/db.module';

@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Public()
  @Get()
  async check() {
    try {
      await this.db.execute(sql`select 1`);
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException({ ok: false, db: 'down' });
    }
  }
}
