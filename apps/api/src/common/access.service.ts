import { and, eq, inArray, isNull, properties, rooms, userPropertyAccess, type Database, type DbExecutor } from '@mestay/db';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DB } from '../db/db.module';
import type { TenantUser } from './request-user';

/** read = xem; write = tạo/sửa booking, phòng (cần quyền edit trên tòa). */
export type AccessMode = 'read' | 'write';

const READ_ONLY_MESSAGE = 'Bạn chỉ có quyền xem tòa này';

/**
 * Phạm vi dữ liệu theo người dùng:
 *  - owner: mọi tòa của khách hàng, toàn quyền
 *  - manager/staff: chỉ các tòa được gán trong user_property_access (edit = vận hành, view = chỉ xem)
 */
@Injectable()
export class AccessService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Tòa được gán và quyền trên từng tòa. null = không giới hạn (owner). */
  async grants(
    user: Pick<TenantUser, 'id' | 'role' | 'tenantId'>,
    db: Database | DbExecutor = this.db,
  ): Promise<Map<string, 'edit' | 'view'> | null> {
    if (user.role === 'owner') return null;
    const rows = await db
      .select({ propertyId: userPropertyAccess.propertyId, access: userPropertyAccess.access })
      .from(userPropertyAccess)
      .where(
        and(eq(userPropertyAccess.userId, user.id), eq(userPropertyAccess.tenantId, user.tenantId)),
      );
    return new Map(rows.map((r) => [r.propertyId, r.access]));
  }

  /** Các tòa người dùng được xem. null = không giới hạn (thấy mọi tòa của tenant). */
  async propertyScope(user: TenantUser): Promise<string[] | null> {
    const grants = await this.grants(user);
    return grants ? [...grants.keys()] : null;
  }

  /** Lấy phạm vi và quyền chỉ xem trong cùng một lần đọc phân quyền. */
  async propertyAccess(user: TenantUser, propertyId?: string) {
    const grants = await this.grants(user);
    const scope = this.filterScope(grants ? [...grants.keys()] : null, propertyId);
    const readOnly = new Set<string>();
    grants?.forEach((access, id) => {
      if (access === 'view') readOnly.add(id);
    });
    return { scope, readOnly };
  }

  async readOnlyProperties(user: TenantUser): Promise<Set<string>> {
    return (await this.propertyAccess(user)).readOnly;
  }

  /** Danh sách tòa cần lọc: theo propertyId yêu cầu (nếu có) giao với phạm vi người dùng. */
  async resolvePropertyFilter(user: TenantUser, propertyId?: string): Promise<string[] | null> {
    return this.filterScope(await this.propertyScope(user), propertyId);
  }

  private filterScope(scope: string[] | null, propertyId?: string) {
    if (propertyId) {
      if (scope && !scope.includes(propertyId)) throw new NotFoundException('Không tìm thấy tòa');
      return [propertyId];
    }
    return scope;
  }

  /** Kiểm tra quyền trên một tòa đã biết id. */
  async assertPropertyAccess(user: TenantUser, propertyId: string, mode: AccessMode = 'read', tx?: DbExecutor) {
    const grants = await this.grants(user, tx);
    if (!grants) return;
    const access = grants.get(propertyId);
    if (!access) throw new NotFoundException('Không tìm thấy tòa');
    if (mode === 'write' && access !== 'edit') throw new ForbiddenException(READ_ONLY_MESSAGE);
  }

  async assertProperty(user: TenantUser, propertyId: string, mode: AccessMode = 'read') {
    await this.assertPropertyAccess(user, propertyId, mode);
    const property = await this.db.query.properties.findFirst({
      where: and(eq(properties.id, propertyId), eq(properties.tenantId, user.tenantId), isNull(properties.deletedAt)),
    });
    if (!property) throw new NotFoundException('Không tìm thấy tòa');
    return property;
  }

  async assertRoom(user: TenantUser, roomId: string, mode: AccessMode = 'read') {
    const room = await this.db.query.rooms.findFirst({
      where: and(eq(rooms.id, roomId), eq(rooms.tenantId, user.tenantId), isNull(rooms.deletedAt)),
    });
    if (!room) throw new NotFoundException('Không tìm thấy phòng');
    const grants = await this.grants(user);
    if (grants) {
      const access = grants.get(room.propertyId);
      if (!access) throw new NotFoundException('Không tìm thấy phòng');
      if (mode === 'write' && access !== 'edit') throw new ForbiddenException(READ_ONLY_MESSAGE);
    }
    return room;
  }

  /** Điều kiện SQL lọc theo danh sách tòa (bỏ qua nếu filter = null). */
  propertyCondition(column: Parameters<typeof inArray>[0], filter: string[] | null) {
    if (filter === null) return undefined;
    // Danh sách rỗng → không trả về gì.
    return filter.length ? inArray(column, filter) : inArray(column, ['00000000-0000-0000-0000-000000000000']);
  }
}
