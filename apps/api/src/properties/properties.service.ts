import {
  and, asc, bookings, count, eq, gt, isNull, leasePeriods, or, properties, rooms, sql, userPropertyAccess,
  type Database, type DbExecutor, type SQL,
} from '@mestay/db';
import { nowLocal, PROPERTY_FEATURE_LABELS, todayIso } from '@mestay/shared';
import type {
  PropertyDetail,
  PropertyFeature,
  PropertySummary,
  Room,
  propertyInputSchema,
  propertyUpdateSchema,
} from '@mestay/shared';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { toDbLocal } from '../common/local-time';
import { occupying } from '../common/occupancy';
import type { z } from 'zod';
import { AccessService } from '../common/access.service';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { PlanLimits } from '../common/plan-limits.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

const DUPLICATE_NAME = 'Đã có tòa cùng tên';

/** Lượt thuê giữ cho tính năng còn cần: booking theo đêm, lượt thuê giờ hoặc hợp đồng tháng. */
function featureStays(feature: PropertyFeature): SQL {
  if (feature === 'monthly') return eq(bookings.kind, 'monthly');
  return and(eq(bookings.kind, 'reservation'), eq(bookings.hourly, feature === 'hourly'))!;
}

export function toRoom(r: typeof rooms.$inferSelect): Room {
  return {
    id: r.id,
    propertyId: r.propertyId,
    name: r.name,
    floor: r.floor,
    capacity: r.capacity,
    basePrice: r.basePrice,
    rentalMode: r.rentalMode,
    wifiName: r.wifiName,
    wifiPassword: r.wifiPassword,
    doorCode: r.doorCode,
    washerFloor: r.washerFloor,
    dryerFloor: r.dryerFloor,
    notes: r.notes,
    extraInfo: r.extraInfo,
    isActive: r.isActive,
    sortOrder: r.sortOrder,
  };
}

/** Bỏ phần giây của cột time ("14:00:00" → "14:00"). */
export const hhmm = (t: string) => t.slice(0, 5);

@Injectable()
export class PropertiesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly limits: PlanLimits,
  ) {}

  async list(user: TenantUser): Promise<PropertySummary[]> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    const rows = await this.db
      .select({
        id: properties.id,
        name: properties.name,
        businessType: properties.businessType,
        features: properties.features,
        leaseDefaults: properties.leaseDefaults,
        turnoverMinutes: properties.turnoverMinutes,
        hourlyCombos: properties.hourlyCombos,
        purpose: properties.purpose,
        signName: properties.signName,
        address: properties.address,
        city: properties.city,
        isActive: properties.isActive,
        roomCount: count(rooms.id),
      })
      .from(properties)
      .leftJoin(rooms, and(eq(rooms.tenantId, user.tenantId), eq(rooms.propertyId, properties.id), eq(rooms.isActive, true)))
      .where(
        and(eq(properties.tenantId, user.tenantId), isNull(properties.deletedAt), this.access.propertyCondition(properties.id, scope)),
      )
      .groupBy(properties.id)
      .orderBy(asc(properties.sortOrder), asc(properties.name));
    return rows.map((r) => ({ ...r, readOnly: readOnly.has(r.id) }));
  }

  async get(user: TenantUser, id: string): Promise<PropertyDetail> {
    const p = await this.access.assertProperty(user, id);
    const readOnly = await this.access.readOnlyProperties(user);
    const roomRows = await this.db
      .select()
      .from(rooms)
      .where(and(eq(rooms.tenantId, user.tenantId), eq(rooms.propertyId, id), isNull(rooms.deletedAt)))
      .orderBy(asc(rooms.sortOrder), asc(rooms.name));
    return {
      id: p.id,
      name: p.name,
      businessType: p.businessType,
      features: p.features,
      leaseDefaults: p.leaseDefaults,
      turnoverMinutes: p.turnoverMinutes,
      hourlyCombos: p.hourlyCombos,
      purpose: p.purpose,
      signName: p.signName,
      address: p.address,
      city: p.city,
      isActive: p.isActive,
      roomCount: roomRows.filter((r) => r.isActive).length,
      readOnly: readOnly.has(p.id),
      mapUrl: p.mapUrl,
      phone: p.phone,
      checkInTime: hhmm(p.checkInTime),
      checkOutTime: hhmm(p.checkOutTime),
      gateCode: p.gateCode,
      lobbyWifiName: p.lobbyWifiName,
      lobbyWifiPassword: p.lobbyWifiPassword,
      parkingNote: p.parkingNote,
      notes: p.notes,
      extraInfo: p.extraInfo,
      sortOrder: p.sortOrder,
      rooms: roomRows.map(toRoom),
    };
  }

  async create(user: TenantUser, input: z.output<typeof propertyInputSchema>) {
    try {
      const id = await this.db.transaction((tx) => this.limits.within(tx, user.tenantId, 'properties', async () => {
        const [row] = await tx
          .insert(properties)
          .values({ ...input, tenantId: user.tenantId })
          .returning();
        await this.audit.log(tx, user, {
          action: 'create',
          entityType: 'property',
          entityId: row!.id,
          propertyId: row!.id,
          snapshot: snapshotOf(row!),
        });
        return row!.id;
      }));
      return this.get(user, id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
  }

  /**
   * Chỉ tắt thuê ngày hoặc thuê tháng khi tòa không còn lượt thuê đó đang ở, sắp tới hay kỳ thuê chưa thu,
   * để không bỏ dở lượt đang chạy (menu của tính năng bị ẩn khi không tòa nào bật).
   */
  private async assertFeaturesRemovable(tx: DbExecutor, tenantId: string, id: string, features: PropertyFeature[]) {
    // Khóa dòng tòa trước khi kiểm tra: trigger tạo booking giữ FOR SHARE trên dòng này nên lượt mới không lọt qua.
    const [current] = await tx.select({ features: properties.features }).from(properties)
      .where(and(eq(properties.tenantId, tenantId), eq(properties.id, id), isNull(properties.deletedAt)))
      .for('no key update');
    if (!current) throw new NotFoundException('Không tìm thấy tòa');
    for (const feature of current.features.filter((f) => !features.includes(f))) {
      const [pending] = await tx.select({ id: bookings.id }).from(bookings)
        .leftJoin(leasePeriods, and(eq(leasePeriods.bookingId, bookings.id), eq(leasePeriods.tenantId, tenantId),
          eq(leasePeriods.propertyId, id), isNull(leasePeriods.paidAt)))
        .where(and(eq(bookings.tenantId, tenantId), eq(bookings.propertyId, id), featureStays(feature), occupying(),
          feature === 'hourly' ? sql`${bookings.endsAt} > ${toDbLocal(nowLocal())}`
            : or(gt(bookings.checkOut, todayIso()), eq(leasePeriods.bookingId, bookings.id))))
        .limit(1);
      if (pending) {
        const label = PROPERTY_FEATURE_LABELS[feature].label.toLowerCase();
        throw new ConflictException(feature === 'monthly'
          ? `Tòa còn hợp đồng ${label} đang chạy, sắp tới hoặc kỳ chưa thu. Xử lý xong rồi mới tắt ${label}.`
          : feature === 'hourly' ? `Tòa còn lượt ${label} đang ở hoặc sắp tới. Xử lý xong rồi mới tắt ${label}.`
          : `Tòa còn booking ${label} đang ở hoặc sắp tới. Xử lý xong rồi mới tắt ${label}.`);
      }
    }
  }

  async remove(user: TenantUser, id: string) {
    const { tenantId } = user;
    await this.db.transaction(async (tx) => {
      await this.access.assertPropertyAccess(user, id, 'write', tx);
      const target = and(eq(properties.tenantId, tenantId), eq(properties.id, id), isNull(properties.deletedAt));
      const [property] = await tx.select().from(properties).where(target).for('update');
      if (!property) throw new NotFoundException('Không tìm thấy tòa');
      const [pending] = await tx.select({ id: bookings.id }).from(bookings)
        .leftJoin(leasePeriods, and(eq(leasePeriods.bookingId, bookings.id), eq(leasePeriods.tenantId, tenantId),
          eq(leasePeriods.propertyId, id), isNull(leasePeriods.paidAt)))
        .where(and(eq(bookings.tenantId, tenantId), eq(bookings.propertyId, id), occupying(),
          or(gt(bookings.checkOut, todayIso()), eq(leasePeriods.bookingId, bookings.id)))).limit(1);
      if (pending) throw new ConflictException('Tòa còn lịch đang ở, lịch sắp tới hoặc kỳ thuê chưa thu. Hãy xử lý trước hoặc tạm dừng tòa.');
      const deletedAt = new Date();
      await tx.update(properties).set({ deletedAt, isActive: false }).where(target);
      const archived = await tx.update(rooms).set({ deletedAt, isActive: false })
        .where(and(eq(rooms.tenantId, tenantId), eq(rooms.propertyId, id), isNull(rooms.deletedAt)))
        .returning({ id: rooms.id, name: rooms.name });
      const grants = await tx.delete(userPropertyAccess)
        .where(and(eq(userPropertyAccess.tenantId, tenantId), eq(userPropertyAccess.propertyId, id)))
        .returning({ userId: userPropertyAccess.userId, access: userPropertyAccess.access });
      await this.audit.log(tx, user, {
        action: 'delete', entityType: 'property', propertyId: id, entityId: id,
        snapshot: { name: property.name, rooms: archived, grants },
      });
    });
  }

  async update(user: TenantUser, id: string, input: Partial<z.output<typeof propertyUpdateSchema>>) {
    const before = await this.access.assertProperty(user, id, 'write');
    try {
      await this.db.transaction(async (tx) => {
        const write = async () => {
          // Chạy sau PlanLimits.within: luôn khóa dòng tenant trước dòng tòa.
          if (input.features) await this.assertFeaturesRemovable(tx, user.tenantId, id, input.features);
          const [after] = await tx
            .update(properties)
            .set(input)
            .where(and(eq(properties.id, id), eq(properties.tenantId, user.tenantId), isNull(properties.deletedAt)))
            .returning();
          if (!after) throw new NotFoundException('Không tìm thấy tòa');
          const changes = diffRecords(before, after!);
          if (changes) {
            await this.audit.log(tx, user, {
              action: 'update',
              entityType: 'property',
              entityId: id,
              propertyId: id,
              changes,
            });
          }
        };
        // Mở lại tòa thì các phòng đang bán của tòa được tính lại vào giới hạn phòng.
        await (input.isActive ? this.limits.within(tx, user.tenantId, 'rooms', write) : write());
      });
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
    return this.get(user, id);
  }
}
