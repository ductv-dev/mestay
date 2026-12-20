import { and, eq, inArray, isNull, or, privateImages as images, sql, type DbExecutor } from '@mestay/db';
import { documentKinds, type ImageUpload, type Resident } from '@mestay/shared';
import { BadRequestException } from '@nestjs/common';
import type { TenantUser } from '../common/request-user';

type Ref = { id: string; kind: ImageUpload['kind'] };
type Stay = { id: string; propertyId: string; residents: Resident[] };

function documents(residents: Resident[]): Ref[] {
  return residents.flatMap(({ documents }) => documentKinds.flatMap((kind) => {
    const id = documents?.[kind];
    return id ? [{ kind, id }] : [];
  }));
}

export function linkDocuments(tx: DbExecutor, user: TenantUser, stay: Stay, before?: Stay) {
  return sync(tx, user, documents(before?.residents ?? []), documents(stay.residents), stay, before?.propertyId);
}

export function linkLogo(tx: DbExecutor, user: TenantUser, previous: string | null, next: string | null) {
  const logo = (id: string | null): Ref[] => id ? [{ id, kind: 'logo' }] : [];
  return sync(tx, user, logo(previous), logo(next));
}

// Khóa phiên bản booking hoặc dòng Home trước khi đổi liên kết. Ảnh mới chỉ
// được gắn một lần, đúng loại, đúng tòa và do chính người lưu tải lên.
async function sync(tx: DbExecutor, user: TenantUser, previous: Ref[], next: Ref[], stay?: Stay, from?: string) {
  if (!previous.length && !next.length) return;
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
  if (!added.length) return;
  const rows = await tx.update(images).set({ state: 'linked', bookingId: stay?.id ?? null })
    .where(and(tenant, eq(images.state, 'draft'), eq(images.createdById, user.id),
      sql`${images.createdAt} > now() - interval '24 hours'`,
      stay ? eq(images.propertyId, stay.propertyId) : isNull(images.propertyId),
      or(...added.map(({ id, kind }) => and(eq(images.id, id), eq(images.kind, kind))))))
    .returning({ id: images.id });
  if (rows.length !== added.length) throw invalid();
}
