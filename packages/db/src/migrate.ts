import path from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './client';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Thiếu biến môi trường DATABASE_URL');

  const { db, client } = createDb(url, { max: 1, applicationName: 'mestay-migrate' });
  const migrationsFolder = path.resolve(__dirname, '../drizzle');
  console.log(`[migrate] Đang chạy migration từ ${migrationsFolder}`);
  try {
    await migrate(db, { migrationsFolder });
    console.log('[migrate] Xong');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[migrate] Lỗi:', err);
  process.exit(1);
});
