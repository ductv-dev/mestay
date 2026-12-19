import { and, eq, leasePaymentOptions, type Database, type DbExecutor } from '@mestay/db';
import type { PaymentOption, PaymentOptionInput } from '@mestay/shared';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

const activeOptions = (tenantId: string, propertyId: string) => and(
  eq(leasePaymentOptions.tenantId, tenantId), eq(leasePaymentOptions.propertyId, propertyId),
  eq(leasePaymentOptions.isActive, true),
);

export async function readPaymentOptions(
  db: Database | DbExecutor, tenantId: string, propertyId: string, lock = false,
): Promise<PaymentOption[]> {
  const query = db.select({ id: leasePaymentOptions.id, config: leasePaymentOptions.config })
    .from(leasePaymentOptions).where(activeOptions(tenantId, propertyId));
  const rows = await (lock ? query.for('share') : query);
  return rows.map(({ id, config }) => ({ id, ...config })).sort((first, second) => first.label.localeCompare(second.label, 'vi'));
}

@Injectable()
export class PaymentOptionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async list(user: TenantUser, propertyId: string) {
    await this.access.assertProperty(user, propertyId, 'write');
    return readPaymentOptions(this.db, user.tenantId, propertyId);
  }

  async add(user: TenantUser, propertyId: string, config: PaymentOptionInput) {
    await this.access.assertProperty(user, propertyId, 'write');
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx.insert(leasePaymentOptions).values({ tenantId: user.tenantId, propertyId, config })
          .returning({ id: leasePaymentOptions.id });
        const option = { id: row!.id, ...config };
        await this.audit.log(tx, user, {
          action: 'update', entityType: 'property', entityId: propertyId, propertyId,
          changes: { paymentOption: [null, option] },
        });
        return option;
      });
    } catch (error) {
      rethrowPgError(error, { unique: 'Tòa này đã có phương thức trùng tên' });
    }
  }

  async remove(user: TenantUser, propertyId: string, id: string) {
    await this.access.assertProperty(user, propertyId, 'write');
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(leasePaymentOptions).set({ isActive: false })
        .where(and(activeOptions(user.tenantId, propertyId), eq(leasePaymentOptions.id, id))).returning();
      if (!row) throw new NotFoundException('Không tìm thấy phương thức thanh toán');
      await this.audit.log(tx, user, {
        action: 'update', entityType: 'property', entityId: propertyId, propertyId,
        changes: { paymentOption: [{ id, ...row.config }, null] },
      });
    });
  }
}
