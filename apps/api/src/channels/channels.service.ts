import { and, asc, eq, inArray, salesChannels, sql, tenantChannels, type Database, type DbExecutor } from '@mestay/db';
import {
  DEFAULT_TENANT_CHANNEL_CODES,
  type ChannelIconKey,
  type ChannelRef,
  type SalesChannel,
  type TenantChannel,
  type salesChannelInputSchema,
  type salesChannelUpdateSchema,
} from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { RequestUser, TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

/** Cột cần lấy để dựng ChannelRef (dùng chung khi join vào bảng khác). */
export const channelRefColumns = {
  id: salesChannels.id,
  code: salesChannels.code,
  name: salesChannels.name,
  iconKey: salesChannels.iconKey,
  color: salesChannels.color,
};

type ChannelRefRow = { id: string | null; code: string | null; name: string | null; iconKey: string | null; color: string | null };

export function toChannelRef(r: ChannelRefRow | null): ChannelRef | null {
  if (!r?.id) return null;
  return {
    id: r.id,
    code: r.code!,
    name: r.name!,
    iconKey: r.iconKey as ChannelIconKey,
    color: r.color!,
  };
}

function toSalesChannel(r: typeof salesChannels.$inferSelect): SalesChannel {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    iconKey: r.iconKey as ChannelIconKey,
    color: r.color,
    isOta: r.isOta,
    sortOrder: r.sortOrder,
    isActive: r.isActive,
  };
}

@Injectable()
export class ChannelsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** Kênh đang hoạt động kèm trạng thái bật của khách hàng. */
  async listForTenant(tenantId: string): Promise<TenantChannel[]> {
    const rows = await this.db
      .select({
        channel: salesChannels,
        enabled: sql<boolean>`coalesce(${tenantChannels.isEnabled}, false)`,
      })
      .from(salesChannels)
      .leftJoin(
        tenantChannels,
        and(eq(tenantChannels.channelId, salesChannels.id), eq(tenantChannels.tenantId, tenantId)),
      )
      .where(eq(salesChannels.isActive, true))
      .orderBy(asc(salesChannels.sortOrder), asc(salesChannels.name));
    return rows.map((r) => ({ ...toSalesChannel(r.channel), enabled: r.enabled }));
  }

  /** Chủ đầu tư chọn các kênh dùng cho khách hàng của mình. */
  async setEnabled(user: TenantUser, channelIds: string[]): Promise<TenantChannel[]> {
    const ids = [...new Set(channelIds)];
    const all = await this.listForTenant(user.tenantId);
    const known = new Set(all.map((c) => c.id));
    if (ids.some((id) => !known.has(id))) throw new BadRequestException('Có kênh không tồn tại');
    if (!ids.length) throw new BadRequestException('Cần bật ít nhất một kênh');
    const before = all.filter((c) => c.enabled).map((c) => c.code).sort();

    await this.db.transaction(async (tx) => {
      await tx
        .update(tenantChannels)
        .set({ isEnabled: false })
        .where(eq(tenantChannels.tenantId, user.tenantId));
      await tx
        .insert(tenantChannels)
        .values(ids.map((channelId) => ({ tenantId: user.tenantId, channelId, isEnabled: true })))
        .onConflictDoUpdate({
          target: [tenantChannels.tenantId, tenantChannels.channelId],
          set: { isEnabled: true },
        });
      const after = all.filter((c) => ids.includes(c.id)).map((c) => c.code).sort();
      await this.audit.log(tx, user, {
        action: 'set_channels',
        entityType: 'tenant',
        entityId: user.tenantId,
        changes: { channels: [before, after] },
      });
    });
    return this.listForTenant(user.tenantId);
  }

  /** Kiểm tra kênh dùng được cho booking mới hoặc khi đổi kênh. */
  async assertUsable(tenantId: string, channelId: string) {
    const [row] = await this.db
      .select({ channel: salesChannels, enabled: tenantChannels.isEnabled })
      .from(salesChannels)
      .leftJoin(
        tenantChannels,
        and(eq(tenantChannels.channelId, salesChannels.id), eq(tenantChannels.tenantId, tenantId)),
      )
      .where(eq(salesChannels.id, channelId));
    if (!row || !row.channel.isActive || !row.enabled) {
      throw new BadRequestException('Kênh bán không hợp lệ hoặc chưa được bật');
    }
    return row.channel;
  }

  /** Bật các kênh mặc định cho khách hàng mới. */
  async enableDefaults(tx: DbExecutor, tenantId: string) {
    const defaults = await tx
      .select({ id: salesChannels.id })
      .from(salesChannels)
      .where(inArray(salesChannels.code, [...DEFAULT_TENANT_CHANNEL_CODES]));
    if (!defaults.length) return;
    await tx
      .insert(tenantChannels)
      .values(defaults.map((c) => ({ tenantId, channelId: c.id })))
      .onConflictDoNothing();
  }

  // ---------- Quản trị hệ thống ----------

  async listAll(): Promise<SalesChannel[]> {
    const rows = await this.db
      .select()
      .from(salesChannels)
      .orderBy(asc(salesChannels.sortOrder), asc(salesChannels.name));
    return rows.map(toSalesChannel);
  }

  async create(user: RequestUser, input: z.output<typeof salesChannelInputSchema>): Promise<SalesChannel> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx.insert(salesChannels).values(input).returning();
        await this.audit.log(tx, user, {
          action: 'create',
          entityType: 'sales_channel',
          entityId: row!.id,
          snapshot: { ...input },
        });
        return toSalesChannel(row!);
      });
    } catch (e) {
      rethrowPgError(e, { unique: 'Mã kênh đã tồn tại' });
    }
  }

  async update(
    user: RequestUser,
    id: string,
    input: Partial<z.output<typeof salesChannelUpdateSchema>>,
  ): Promise<SalesChannel> {
    return this.db.transaction(async (tx) => {
      const before = await tx.query.salesChannels.findFirst({ where: eq(salesChannels.id, id) });
      if (!before) throw new NotFoundException('Không tìm thấy kênh');
      const [row] = await tx.update(salesChannels).set(input).where(eq(salesChannels.id, id)).returning();
      const changes: Record<string, [unknown, unknown]> = {};
      for (const [k, v] of Object.entries(input)) {
        const old = before[k as keyof typeof before];
        if (old !== v) changes[k] = [old, v];
      }
      if (Object.keys(changes).length) {
        await this.audit.log(tx, user, {
          action: 'update',
          entityType: 'sales_channel',
          entityId: id,
          changes,
        });
      }
      return toSalesChannel(row!);
    });
  }
}
