import { describe, expect, it } from 'vitest';
import { supportActorName } from '../common/audit.service';
import type { RequestUser } from '../common/request-user';

const owner: RequestUser = { id: 'u1', tenantId: 't1', role: 'owner', fullName: 'Chủ Home', ip: null, userAgent: null };

describe('Đăng nhập thay để hỗ trợ', () => {
  it('nhật ký ghi tên quản trị viên đang hỗ trợ cạnh tên người dùng', () => {
    expect(supportActorName(owner)).toBe('Chủ Home');
    expect(supportActorName({ ...owner, impersonator: { id: 'a1', name: 'Quản trị MeStay', expiresAt: '2026-12-23T11:00:00.000Z' } }))
      .toBe('Chủ Home (MeStay hỗ trợ: Quản trị MeStay)');
  });
});
