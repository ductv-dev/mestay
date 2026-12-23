/**
 * Tạo dữ liệu ban đầu:
 *  - 1 tài khoản quản trị hệ thống (super_admin)
 *  - Khách hàng đầu tiên NM Home + tài khoản chủ đầu tư
 *  - Bật các kênh bán mặc định cho NM Home
 *  - Vài tòa và phòng mẫu: chỉ khi NM Home chưa có tòa nào và `wantsSampleData()` cho phép
 * Chạy lại nhiều lần không tạo trùng.
 */
import bcrypt from 'bcryptjs';
import { DEFAULT_TENANT_CHANNEL_CODES } from '@mestay/shared';
import { eq, inArray, sql } from 'drizzle-orm';
import { createDb } from './client';
import {
  plans,
  properties,
  roomChannelListings,
  rooms,
  salesChannels,
  tenantChannels,
  tenants,
  users,
} from './schema';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu biến môi trường ${name} (xem apps/api/.env.example)`);
  return v;
}

/**
 * Có tạo tòa/phòng mẫu không. `SEED_SAMPLE_DATA=true|false` quyết định; không đặt thì chỉ tạo
 * khi database ở máy local, để seed production (chạy từ máy local, đọc chung apps/api/.env)
 * không bao giờ dính phòng giả.
 */
function wantsSampleData(databaseUrl: string): boolean {
  const flag = process.env.SEED_SAMPLE_DATA?.trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  const host = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, '');
  return ['localhost', '127.0.0.1', '::1'].includes(host);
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
  const existing = await db.query.users.findFirst({ where: sql`lower(${users.email}) = ${email} and ${users.deletedAt} is null` });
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
  const databaseUrl = requireEnv('DATABASE_URL');
  const { db, client } = createDb(databaseUrl, { max: 1 });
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
      // Migration 0016 tạo sẵn các gói; NM Home dùng gói có giá cao nhất, không hết hạn.
      const [plan] = await db.select({ id: plans.id }).from(plans).orderBy(sql`${plans.priceMonthly} desc`).limit(1);
      if (!plan) throw new Error('Chưa có gói dịch vụ nào, hãy chạy migration trước');
      [tenant] = await db.insert(tenants).values({ name: 'NM Home', slug: 'nmhome', planId: plan.id }).returning();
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

    // Kênh bán mặc định (danh mục kênh được tạo trong migration).
    const defaults = await db
      .select({ id: salesChannels.id, code: salesChannels.code })
      .from(salesChannels)
      .where(inArray(salesChannels.code, [...DEFAULT_TENANT_CHANNEL_CODES]));
    await db
      .insert(tenantChannels)
      .values(defaults.map((c) => ({ tenantId, channelId: c.id })))
      .onConflictDoNothing();
    const otaIds = defaults.filter((c) => c.code !== 'direct').map((c) => c.id);

    if (!wantsSampleData(databaseUrl)) {
      console.log('[seed] Không tạo tòa mẫu (database không ở máy local hoặc SEED_SAMPLE_DATA=false)');
      return;
    }
    const hasProperty = await db.query.properties.findFirst({
      where: eq(properties.tenantId, tenantId),
    });
    if (hasProperty) {
      console.log('[seed] NM Home đã có tòa, bỏ qua dữ liệu mẫu');
      return;
    }

    const samples = [
      { name: 'NM Home An Thượng', address: 'An Thượng, Ngũ Hành Sơn', floors: 3, gate: '2580' },
      { name: 'NM Home Mỹ Khê', address: 'Võ Nguyên Giáp, Sơn Trà', floors: 2, gate: '1357' },
    ];
    for (const [i, s] of samples.entries()) {
      const [property] = await db
        .insert(properties)
        .values({
          tenantId,
          name: s.name,
          signName: s.name.toUpperCase(),
          address: s.address,
          gateCode: s.gate,
          lobbyWifiName: `${s.name.replace(/\s+/g, '')}_Lobby`,
          lobbyWifiPassword: '12345678',
          sortOrder: i,
        })
        .returning();
      const roomRows = [];
      for (let floor = 1; floor <= s.floors; floor++) {
        for (let n = 1; n <= 4; n++) {
          const name = `${floor}0${n}`;
          roomRows.push({
            tenantId,
            propertyId: property!.id,
            name,
            floor,
            capacity: n === 4 ? 4 : 2,
            basePrice: n === 4 ? 900_000 : 550_000,
            wifiName: `NMHome_${name}`,
            wifiPassword: `nm${name}${name}`,
            doorCode: `${name}9`,
            washerFloor: s.floors,
            sortOrder: floor * 100 + n,
          });
        }
      }
      const created = await db.insert(rooms).values(roomRows).returning({ id: rooms.id });
      // Mỗi phòng mẫu đăng trên cả 3 kênh OTA.
      await db.insert(roomChannelListings).values(
        created.flatMap((r) => otaIds.map((channelId) => ({ tenantId, roomId: r.id, channelId }))),
      );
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
