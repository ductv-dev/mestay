import { createDb, type Database, type SqlClient } from '@mestay/db';
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

export const DB = Symbol('DB');
export const SQL_CLIENT = Symbol('SQL_CLIENT');
const CONNECTION = Symbol('CONNECTION');

@Global()
@Module({
  providers: [
    {
      provide: CONNECTION,
      inject: [ENV],
      useFactory: (env: Env) => createDb(env.DATABASE_URL, { applicationName: 'mestay-api' }),
    },
    { provide: DB, inject: [CONNECTION], useFactory: (c: { db: Database }) => c.db },
    { provide: SQL_CLIENT, inject: [CONNECTION], useFactory: (c: { client: SqlClient }) => c.client },
  ],
  exports: [DB, SQL_CLIENT],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(SQL_CLIENT) private readonly client: SqlClient) {}

  async onApplicationShutdown() {
    await this.client.end({ timeout: 5 });
  }
}
