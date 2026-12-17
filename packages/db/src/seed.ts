/**
 * Tạo dữ liệu ban đầu cho môi trường dev:
 *  - 1 tài khoản quản trị hệ thống (super_admin)
 *  - Khách hàng đầu tiên NM Home + tài khoản chủ đầu tư
 *  - Vài tòa và phòng mẫu (chỉ khi NM Home chưa có tòa nào)
 * Chạy lại nhiều lần không tạo trùng.
 */
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { createDb } from './client';
import { properties, rooms, roomTypes, tenants, users } from './schema';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu biến môi trường ${name} (xem apps/api/.env.example)`);
  return v;
}

async function upsertUser(
  db: ReturnType<typeof createDb>['db'],
  input: {
    email: string;
    password: string;
    fullName: string;
    role: 'super_admin' | 'owner';
    tenantId: string | null;
  },
) {
  const email = input.email.trim().toLowerCase();
  const existing = await db.query.users.findFirst({ where: sql`lower(${users.email}) = ${email}` });
  if (existing) {
    console.log(`[seed] Tài khoản ${email} đã tồn tại, bỏ qua`);
    return existing;
  }
  const [created] = await db
    .insert(users)
    .values({
      email,
      passwordHash: await bcrypt.hash(input.password, 10),
      fullName: input.fullName,
      role: input.role,
      tenantId: input.tenantId,
    })
    .returning();
  console.log(`[seed] Đã tạo tài khoản ${input.role}: ${email}`);
  return created!;
}

async function main() {
  const { db, client } = createDb(requireEnv('DATABASE_URL'), { max: 1 });
  try {
    await upsertUser(db, {
      email: requireEnv('SEED_ADMIN_EMAIL'),
      password: requireEnv('SEED_ADMIN_PASSWORD'),
      fullName: 'Quản trị MeStay',
      role: 'super_admin',
      tenantId: null,
    });

    let tenant = await db.query.tenants.findFirst({ where: eq(tenants.slug, 'nmhome') });
    if (!tenant) {
      [tenant] = await db.insert(tenants).values({ name: 'NM Home', slug: 'nmhome' }).returning();
      console.log('[seed] Đã tạo khách hàng NM Home');
    }
    const tenantId = tenant!.id;

    await upsertUser(db, {
      email: requireEnv('SEED_OWNER_EMAIL'),
      password: requireEnv('SEED_OWNER_PASSWORD'),
      fullName: 'Chủ đầu tư NM Home',
      role: 'owner',
      tenantId,
    });

    const hasProperty = await db.query.properties.findFirst({
      where: eq(properties.tenantId, tenantId),
    });
    if (hasProperty) {
      console.log('[seed] NM Home đã có tòa, bỏ qua dữ liệu mẫu');
      return;
    }

    const samples = [
      { name: 'NM Home An Thượng', address: 'An Thượng, Ngũ Hành Sơn', floors: 3 },
      { name: 'NM Home Mỹ Khê', address: 'Võ Nguyên Giáp, Sơn Trà', floors: 2 },
    ];
    for (const s of samples) {
      const [property] = await db
        .insert(properties)
        .values({ tenantId, name: s.name, address: s.address })
        .returning();
      const [studio, family] = await db
        .insert(roomTypes)
        .values([
          { tenantId, propertyId: property!.id, name: 'Studio', capacity: 2, baseRate: 550_000 },
          { tenantId, propertyId: property!.id, name: 'Family', capacity: 4, baseRate: 900_000 },
        ])
        .returning();
      const roomRows = [];
      for (let floor = 1; floor <= s.floors; floor++) {
        for (let n = 1; n <= 4; n++) {
          roomRows.push({
            tenantId,
            propertyId: property!.id,
            roomTypeId: n === 4 ? family!.id : studio!.id,
            name: `${floor}0${n}`,
            sortOrder: floor * 100 + n,
          });
        }
      }
      await db.insert(rooms).values(roomRows);
      console.log(`[seed] Đã tạo ${s.name} với ${roomRows.length} phòng`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[seed] Lỗi:', err);
  process.exit(1);
});
