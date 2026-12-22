import { and, eq, inArray, isNull, or, privateImages as images, sql, type DbExecutor } from '@mestay/db';
import { documentExpiry, documentKinds, todayIso, type ImageUpload, type Resident } from '@mestay/shared';
import { BadRequestException } from '@nestjs/common';
import type { TenantUser } from '../common/request-user';

type Ref = { id: string; kind: ImageUpload['kind'] };
type Stay = { id: string; propertyId: string; residents: Resident[]; checkOut: string };

function documents(residents: Resident[]): Ref[] {
  const refs: Ref[] = [];
  for (const person of residents) {
    for (const kind of documentKinds) {
      const id = person.documents?.[kind];
      if (id) refs.push({ kind, id });
    }
    if (person.type === 'foreign') {
      for (const { imageId } of person.visaHistory ?? []) {
        if (imageId) refs.push({ kind: 'visa', id: imageId });
      }
    }
  }
  return refs;
}

// Gia hạn muộn có thể kèm ảnh mới. Chỉ gỡ các mã đã hết hạn, kể cả trong lịch sử visa.
function stripImages(residents: Resident[], expiredIds?: Set<string>): Resident[] {
  return residents.map(({ documents, ...person }) => {
    if (person.type === 'foreign' && person.visaHistory) {
      person.visaHistory = person.visaHistory.map(({ imageId, ...visa }) =>
        imageId && expiredIds && !expiredIds.has(imageId) ? { ...visa, imageId } : visa);
    }
    if (!documents || !expiredIds) return person;
    const remaining = { ...documents };
    for (const kind of documentKinds) {
      const id = remaining[kind];
      if (id && expiredIds.has(id)) delete remaining[kind];
    }
    return { ...person, documents: remaining };
  });
}

export function withoutDocuments(residents: Resident[]) {
  return stripImages(residents);
}

export function visibleResidents(residents: Resident[], checkOut: string) {
  return documentExpiry(checkOut) <= todayIso() ? withoutDocuments(residents) : residents;
}

// Thu ngắn hợp đồng có thể làm ảnh hết hạn ngay. Gia hạn sau hạn lưu
// cũng không được khôi phục ảnh cũ trong lúc tác vụ dọn ảnh chưa chạy.
export function residentsForUpdate(before: Stay, checkOut: string, next: Resident[]) {
  const today = todayIso();
  const expired = documentExpiry(checkOut) <= today;
  if (!expired && documentExpiry(before.checkOut) > today) return next;
  const old = new Set(documents(before.residents).map(({ id }) => id));
  if (expired) {
    if (documents(next).some(({ id }) => !old.has(id))) throw expiredError();
    return withoutDocuments(next);
  }
  return stripImages(next, old);
}

function expiredError() {
  return new BadRequestException('Đã hết thời hạn lưu ảnh giấy tờ của lượt thuê này.');
}

/** Chỉ đưa vào hàng chờ trong transaction. Không xóa tệp trước khi commit. */
export async function retireBookingImages(tx: DbExecutor, stay: { tenantId: string; propertyId: string; id: string }) {
  const retired = await tx.update(images).set({ state: 'retired' }).where(and(
    eq(images.tenantId, stay.tenantId), eq(images.propertyId, stay.propertyId),
    eq(images.bookingId, stay.id), eq(images.state, 'linked'),
  )).returning({ id: images.id });
  return retired.length;
}

export async function linkDocuments(tx: DbExecutor, user: TenantUser, stay: Stay, before?: Stay) {
  const next = documents(stay.residents);
  if (next.length && documentExpiry(stay.checkOut) <= todayIso()) throw expiredError();
  return sync(tx, user, documents(before?.residents ?? []), next, stay, before?.propertyId);
}

export function linkLogo(tx: DbExecutor, user: TenantUser, previous: string | null, next: string | null) {
  const logo = (id: string | null): Ref[] => id ? [{ id, kind: 'logo' }] : [];
  return sync(tx, user, logo(previous), logo(next));
}

// Khóa phiên bản booking hoặc dòng Home trước khi đổi liên kết. Ảnh mới chỉ
// được gắn một lần, đúng loại, đúng tòa và do chính người lưu tải lên.
async function sync(tx: DbExecutor, user: TenantUser, previous: Ref[], next: Ref[], stay?: Stay, from?: string) {
  if (!previous.length && !next.length) return 0;
  const invalid = () => new BadRequestException('Ảnh không hợp lệ hoặc đã hết hạn. Vui lòng tải lại ảnh.');
  const old = new Map(previous.map(({ id, kind }) => [id, kind]));
  const ids = new Set(next.map(({ id }) => id));
  if (ids.size !== next.length || next.some(({ id, kind }) => old.has(id) && old.get(id) !== kind)) throw invalid();

  const tenant = eq(images.tenantId, user.tenantId);
  const linked = and(tenant, eq(images.state, 'linked'),
    stay ? eq(images.bookingId, stay.id) : isNull(images.bookingId),
    from ? eq(images.propertyId, from) : isNull(images.propertyId));
  const removed = [...old.keys()].filter((id) => !ids.has(id));
  if (removed.length) {
    await tx.update(images).set({ state: 'retired' }).where(and(linked, inArray(images.id, removed)));
  }
  if (stay && from && from !== stay.propertyId) {
    await tx.update(images).set({ propertyId: stay.propertyId }).where(linked);
  }
  const added = next.filter(({ id }) => !old.has(id));
  if (!added.length) return removed.length;
  const rows = await tx.update(images).set({ state: 'linked', bookingId: stay?.id ?? null })
    .where(and(tenant, eq(images.state, 'draft'), eq(images.createdById, user.id),
      sql`${images.createdAt} > now() - interval '24 hours'`,
      stay ? eq(images.propertyId, stay.propertyId) : isNull(images.propertyId),
      or(...added.map(({ id, kind }) => and(eq(images.id, id), eq(images.kind, kind))))))
    .returning({ id: images.id });
  if (rows.length !== added.length) throw invalid();
  return removed.length;
}
