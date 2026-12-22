export * from './schema';
export * from './client';
// Re-export các toán tử drizzle để app dùng chung một bản drizzle-orm.
export {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
export { alias } from 'drizzle-orm/pg-core';
/** Transaction hoặc database: dùng cho hàm chạy được trong cả hai. */
export type DbExecutor = Parameters<Parameters<import('./client').Database['transaction']>[0]>[0];
