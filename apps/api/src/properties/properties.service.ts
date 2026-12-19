import { and, asc, count, eq, isNull, properties, rooms, type Database } from '@mestay/db';
import type {
  PropertyDetail,
  PropertySummary,
  Room,
  propertyInputSchema,
  propertyUpdateSchema,
} from '@mestay/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { AccessService } from '../common/access.service';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

const DUPLICATE_NAME = 'Đã có tòa cùng tên';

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
  ) {}

  async list(user: TenantUser): Promise<PropertySummary[]> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    const rows = await this.db
      .select({
        id: properties.id,
        name: properties.name,
        signName: properties.signName,
        address: properties.address,
        city: properties.city,
        isActive: properties.isActive,
        roomCount: count(rooms.id),
      })
      .from(properties)
      .leftJoin(rooms, and(eq(rooms.tenantId, user.tenantId), eq(rooms.propertyId, properties.id), eq(rooms.isActive, true)))
      .where(
        and(eq(properties.tenantId, user.tenantId), this.access.propertyCondition(properties.id, scope)),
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
      const id = await this.db.transaction(async (tx) => {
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
      });
      return this.get(user, id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
  }

  async update(user: TenantUser, id: string, input: Partial<z.output<typeof propertyUpdateSchema>>) {
    const before = await this.access.assertProperty(user, id, 'write');
    try {
      await this.db.transaction(async (tx) => {
        const [after] = await tx
          .update(properties)
          .set(input)
          .where(and(eq(properties.id, id), eq(properties.tenantId, user.tenantId)))
          .returning();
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
      });
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
    return this.get(user, id);
  }
}
