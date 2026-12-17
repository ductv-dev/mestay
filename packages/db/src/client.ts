import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Schema = typeof schema;
export type Database = PostgresJsDatabase<Schema>;
export type SqlClient = postgres.Sql;

export interface DbConnection {
  db: Database;
  /** Client postgres.js gốc, dùng cho advisory lock / đóng kết nối. */
  client: SqlClient;
}

export function createDb(
  url: string,
  options: { max?: number; applicationName?: string } = {},
): DbConnection {
  const client = postgres(url, {
    max: options.max ?? 10,
    connection: { application_name: options.applicationName ?? 'mestay' },
    onnotice: () => {},
  });
  const db = drizzle(client, { schema });
  return { db, client };
}

/** Lấy mã lỗi Postgres (drizzle bọc lỗi gốc trong `cause`). */
export function pgErrorCode(error: unknown): string | undefined {
  let e: unknown = error;
  for (let i = 0; i < 3 && e && typeof e === 'object'; i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

export const PG_EXCLUSION_VIOLATION = '23P01';
export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';
