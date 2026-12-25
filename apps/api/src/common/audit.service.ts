import { auditLogs, type AuditChanges, type DbExecutor } from '@mestay/db';
import type { AuditAction } from '@mestay/shared';
import { Injectable } from '@nestjs/common';
import { rethrowPgError } from './pg-errors';
import type { RequestUser } from './request-user';

type AuditActor = RequestUser | {
  id: null; tenantId: string; fullName: string; role: 'system'; ip: null; userAgent: null;
};

export function systemActor(tenantId: string): AuditActor {
  return { id: null, tenantId, fullName: 'Hệ thống', role: 'system', ip: null, userAgent: null };
}

/** Thao tác trong phiên hỗ trợ ghi tên người dùng kèm tên quản trị viên MeStay đang đăng nhập thay. */
export function supportActorName(user: AuditActor) {
  const impersonator = 'impersonator' in user ? user.impersonator : undefined;
  return impersonator ? `${user.fullName} (MeStay hỗ trợ: ${impersonator.name})` : user.fullName;
}

export type AuditEntity = 'booking' | 'room' | 'property' | 'user' | 'tenant' | 'sales_channel' | 'image' | 'plan' | 'subscription';

export interface AuditEntry {
  action: AuditAction | 'set_listings' | 'close_channel' | 'reopen_channel' | 'set_channels';
  entityType: AuditEntity;
  entityId: string;
  requestId?: string;
  propertyId?: string | null;
  changes?: AuditChanges | null;
  snapshot?: Record<string, unknown> | null;
}

/** Các trường không đưa vào nhật ký (kỹ thuật hoặc tự đổi theo trường khác). */
const IGNORED_FIELDS = new Set(['updatedAt', 'createdAt', 'version', 'updatedById', 'blockedUntil']);
/** Giờ chiếm phòng của booking theo đêm do trigger tính từ ngày: chỉ ghi nhật ký với lượt thuê giờ. */
const DERIVED_TIMES = new Set(['startsAt', 'endsAt']);

/** So sánh hai bản ghi, trả về các trường đã đổi: { field: [cũ, mới] }. null nếu không đổi gì. */
export function diffRecords(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): AuditChanges | null {
  const changes: AuditChanges = {};
  for (const key of Object.keys(after)) {
    if (IGNORED_FIELDS.has(key) || !(key in before)) continue;
    if (DERIVED_TIMES.has(key) && after.hourly !== true) continue;
    const a = normalize(before[key]);
    const b = normalize(after[key]);
    if (stableJson(a) !== stableJson(b)) {
      changes[key] = key === 'residents'
        ? [Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0]
        : [a, b];
    }
  }
  return Object.keys(changes).length ? changes : null;
}

/** JSONB của PostgreSQL tự xếp lại khóa: so sánh theo thứ tự khóa cố định để không ghi thay đổi giả. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

function normalize(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  return v === undefined ? null : v;
}

/** Bỏ các trường kỹ thuật khỏi bản chụp. */
export function snapshotOf(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'icalExportToken' || k === 'residents') continue;
    out[k] = normalize(v);
  }
  return out;
}

/**
 * Ghi nhật ký thao tác. Gọi trong cùng transaction với thay đổi dữ liệu,
 * để không có thay đổi nào thiếu nhật ký (và ngược lại).
 */
@Injectable()
export class AuditService {
  async log(tx: DbExecutor, user: AuditActor, entry: AuditEntry) {
    await this.logMany(tx, user, [entry]);
  }

  async logMany(tx: DbExecutor, user: AuditActor, entries: AuditEntry[]) {
    if (!entries.length) return;
    try {
      await tx.insert(auditLogs).values(entries.map((entry) => ({
        tenantId: user.tenantId,
        actorId: user.id,
        requestId: entry.requestId,
        actorName: supportActorName(user),
        actorRole: user.role,
        impersonatorId: 'impersonator' in user ? user.impersonator?.id ?? null : null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        propertyId: entry.propertyId ?? null,
        changes: entry.changes ?? null,
        snapshot: entry.snapshot ?? null,
        ip: user.ip,
        userAgent: user.userAgent?.slice(0, 500) ?? null,
      })));
    } catch (error) {
      if (!entries.some((entry) => entry.requestId)) throw error;
      rethrowPgError(error, { unique: 'Yêu cầu này đã được ghi nhận. Vui lòng kiểm tra lại kết quả lưu.' });
    }
  }
}
