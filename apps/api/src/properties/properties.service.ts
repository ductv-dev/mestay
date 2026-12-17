import {
  and,
  asc,
  count,
  eq,
  properties,
  rooms,
  roomTypes,
  type Database,
} from '@mestay/db';
import type {
  PropertyDetail,
  PropertySummary,
  RoomType,
  propertyInputSchema,
  propertyUpdateSchema,
  roomTypeInputSchema,
} from '@mestay/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { AccessService } from '../common/access.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

@Injectable()
export class PropertiesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
  ) {}

  async list(user: TenantUser): Promise<PropertySummary[]> {
    const scope = await this.access.propertyScope(user);
    return this.db
      .select({
        id: properties.id,
        name: properties.name,
        address: properties.address,
        city: properties.city,
        isActive: properties.isActive,
        roomCount: count(rooms.id),
      })
      .from(properties)
      .leftJoin(rooms, and(eq(rooms.propertyId, properties.id), eq(rooms.isActive, true)))
      .where(
        and(eq(properties.tenantId, user.tenantId), this.access.propertyCondition(properties.id, scope)),
      )
      .groupBy(properties.id)
      .orderBy(asc(properties.name));
  }

  async get(user: TenantUser, id: string): Promise<PropertyDetail> {
    const property = await this.access.assertProperty(user, id);
    const types = await this.db
      .select()
      .from(roomTypes)
      .where(eq(roomTypes.propertyId, id))
      .orderBy(asc(roomTypes.name));
    const roomRows = await this.db
      .select({
        id: rooms.id,
        propertyId: rooms.propertyId,
        roomTypeId: rooms.roomTypeId,
        roomTypeName: roomTypes.name,
        name: rooms.name,
        isActive: rooms.isActive,
        sortOrder: rooms.sortOrder,
      })
      .from(rooms)
      .leftJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
      .where(eq(rooms.propertyId, id))
      .orderBy(asc(rooms.sortOrder), asc(rooms.name));
    return {
      id: property.id,
      name: property.name,
      address: property.address,
      city: property.city,
      isActive: property.isActive,
      roomCount: roomRows.filter((r) => r.isActive).length,
      roomTypes: types.map(toRoomType),
      rooms: roomRows,
    };
  }

  async create(user: TenantUser, input: z.output<typeof propertyInputSchema>) {
    const [row] = await this.db
      .insert(properties)
      .values({ ...input, tenantId: user.tenantId })
      .returning();
    return row!;
  }

  async update(user: TenantUser, id: string, input: z.output<typeof propertyUpdateSchema>) {
    await this.access.assertProperty(user, id);
    const [row] = await this.db
      .update(properties)
      .set(input)
      .where(and(eq(properties.id, id), eq(properties.tenantId, user.tenantId)))
      .returning();
    return row!;
  }

  async createRoomType(
    user: TenantUser,
    propertyId: string,
    input: z.output<typeof roomTypeInputSchema>,
  ): Promise<RoomType> {
    await this.access.assertProperty(user, propertyId);
    try {
      const [row] = await this.db
        .insert(roomTypes)
        .values({ ...input, propertyId, tenantId: user.tenantId })
        .returning();
      return toRoomType(row!);
    } catch (e) {
      rethrowPgError(e, { unique: 'Tòa này đã có loại phòng cùng tên' });
    }
  }
}

function toRoomType(r: typeof roomTypes.$inferSelect): RoomType {
  return {
    id: r.id,
    propertyId: r.propertyId,
    name: r.name,
    capacity: r.capacity,
    baseRate: r.baseRate,
  };
}
