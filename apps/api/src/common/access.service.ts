import { and, eq, inArray, properties, rooms, userPropertyAccess, type Database } from '@mestay/db';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DB } from '../db/db.module';
import type { TenantUser } from './request-user';

/**
 * Phạm vi dữ liệu theo người dùng:
 *  - owner: mọi tòa của khách hàng
 *  - manager/staff: chỉ các tòa được gán trong user_property_access
 */
@Injectable()
export class AccessService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** null = không giới hạn (thấy mọi tòa của tenant). */
  async propertyScope(user: TenantUser): Promise<string[] | null> {
    if (user.role === 'owner') return null;
    const rows = await this.db
      .select({ propertyId: userPropertyAccess.propertyId })
      .from(userPropertyAccess)
      .where(eq(userPropertyAccess.userId, user.id));
    return rows.map((r) => r.propertyId);
  }

  /** Danh sách tòa cần lọc: theo propertyId yêu cầu (nếu có) giao với phạm vi người dùng. */
  async resolvePropertyFilter(user: TenantUser, propertyId?: string): Promise<string[] | null> {
    const scope = await this.propertyScope(user);
    if (propertyId) {
      if (scope && !scope.includes(propertyId)) throw new NotFoundException('Không tìm thấy tòa');
      return [propertyId];
    }
    return scope;
  }

  async assertProperty(user: TenantUser, propertyId: string) {
    const scope = await this.propertyScope(user);
    if (scope && !scope.includes(propertyId)) throw new NotFoundException('Không tìm thấy tòa');
    const property = await this.db.query.properties.findFirst({
      where: and(eq(properties.id, propertyId), eq(properties.tenantId, user.tenantId)),
    });
    if (!property) throw new NotFoundException('Không tìm thấy tòa');
    return property;
  }

  async assertRoom(user: TenantUser, roomId: string) {
    const room = await this.db.query.rooms.findFirst({
      where: and(eq(rooms.id, roomId), eq(rooms.tenantId, user.tenantId)),
    });
    if (!room) throw new NotFoundException('Không tìm thấy phòng');
    const scope = await this.propertyScope(user);
    if (scope && !scope.includes(room.propertyId)) throw new NotFoundException('Không tìm thấy phòng');
    return room;
  }

  /** Điều kiện SQL lọc theo danh sách tòa (bỏ qua nếu filter = null). */
  propertyCondition(column: Parameters<typeof inArray>[0], filter: string[] | null) {
    if (filter === null) return undefined;
    // Danh sách rỗng → không trả về gì.
    return filter.length ? inArray(column, filter) : inArray(column, ['00000000-0000-0000-0000-000000000000']);
  }
}
