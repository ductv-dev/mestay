import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { documentExpiry, type Resident } from '@mestay/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookingsService } from '../bookings/bookings.service';
import type { TenantUser } from '../common/request-user';
import { ImageCleanup } from './image-cleanup.service';
import { ImagesController } from './images.controller';
import { residentsForUpdate, visibleResidents, withoutDocuments } from './links';

const user: TenantUser = { id: 'actor', tenantId: 'home', role: 'staff', fullName: 'NV', ip: null, userAgent: null };
const person: Resident = {
  type: 'foreign', name: 'An', registeredOn: null, registeredUntil: null,
  visaNumber: 'visa-number', visaExpiry: '2028-01-01',
};
const guest = { ...person, documents: { passport: 'old', visa: 'visa' } };
const stay = {
  id: 'stay', tenantId: 'home', propertyId: 'property', kind: 'reservation',
  residents: [guest], version: 1, checkOut: '2026-06-21',
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Hạn lưu ảnh theo ngày trả phòng', () => {
  it.each([
    ['2026-08-31', '2027-02-28'],
    ['2023-08-31', '2024-02-29'],
    ['2026-12-31', '2027-06-30'],
    ['2026-01-09', '2026-07-09'],
  ])('tính 6 tháng lịch từ %s đến %s', (start, end) => {
    expect(documentExpiry(start)).toBe(end);
  });

  it('chặn đọc lúc 0 giờ Việt Nam ngay cả khi tệp chưa được dọn', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T16:59:59Z'));
    const db = { query: {
      privateImages: { findFirst: vi.fn().mockResolvedValue({
        kind: 'passport', propertyId: 'property', bookingId: 'stay', state: 'linked',
      }) },
      bookings: { findFirst: vi.fn().mockResolvedValue(stay) },
    } };
    const storage = { read: vi.fn().mockResolvedValue(Buffer.from('webp')) };
    const args = [db, { assertProperty: vi.fn() }, {}, storage] as unknown as ConstructorParameters<typeof ImagesController>;
    const controller = new ImagesController(...args);
    expect(visibleResidents([guest], stay.checkOut)).toEqual([guest]);
    await controller.view(user, 'old');
    vi.setSystemTime(new Date('2026-12-20T17:00:00Z'));
    expect(visibleResidents([guest], stay.checkOut)).toEqual([person]);
    await expect(controller.view(user, 'old')).rejects.toThrow(NotFoundException);
    expect(storage.read).toHaveBeenCalledOnce();
  });

  it('gia hạn đúng lúc giữ ảnh, gia hạn muộn chỉ cho phép ảnh mới, trả sớm dùng ngày trả mới', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T16:59:59Z'));
    expect(residentsForUpdate(stay, '2026-07-01', [guest])).toEqual([guest]);
    expect(residentsForUpdate(stay, '2026-06-20', [guest])).toEqual([person]);
    vi.setSystemTime(new Date('2026-12-20T17:00:00Z'));
    const next = { ...guest, documents: { passport: 'fresh', visa: 'visa' } };
    expect(residentsForUpdate(stay, '2026-07-01', [next])).toEqual([{ ...person, documents: { passport: 'fresh' } }]);
    expect(() => residentsForUpdate(stay, stay.checkOut, [next])).toThrow(BadRequestException);
    expect(withoutDocuments([guest])).toEqual([person]);
    expect(guest.documents.passport).toBe('old');
  });

  it('gỡ cả ảnh visa lịch sử, giữ phần chữ và không khôi phục ảnh khi gia hạn muộn', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T00:00:00Z'));
    const previous = { visaNumber: 'old-number', visaExpiry: '2026-01-01' };
    const resident = { ...guest, visaHistory: [{ ...previous, imageId: 'previous' }] };
    const before = { ...stay, residents: [resident] };
    const textOnly = { ...person, visaHistory: [previous] };
    expect(withoutDocuments([resident])).toEqual([textOnly]);
    expect(visibleResidents([resident], stay.checkOut)).toEqual([textOnly]);
    expect(residentsForUpdate(before, '2027-07-01', [resident])).toEqual([{ ...textOnly, documents: {} }]);
    expect(() => residentsForUpdate(stay, stay.checkOut, [resident])).toThrow(BadRequestException);
    expect(resident.visaHistory[0]!.imageId).toBe('previous');
  });
});

describe('Xóa ảnh sau khi lưu thành công', () => {
  it('xóa mềm booking, gỡ ảnh trong giao dịch, chỉ gọi kho sau khi commit', async () => {
    const tx = {
      update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      returning: vi.fn().mockResolvedValue([{ id: 'stay' }]),
    };
    let committed = false;
    const db = {
      select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), where: vi.fn().mockResolvedValue([stay]),
      transaction: async (task: (tx: unknown) => Promise<number>) => {
        const result = await task(tx);
        committed = true;
        return result;
      },
    };
    const access = { assertProperty: vi.fn(), assertPropertyAccess: vi.fn() };
    const audit = { log: vi.fn().mockRejectedValueOnce(new Error('rollback')) };
    const cleanup = { run: vi.fn(() => expect(committed).toBe(true)) };
    const service = new BookingsService(...[db, access, audit, {}, cleanup] as unknown as ConstructorParameters<typeof BookingsService>);
    await expect(service.remove(user, stay.id, '')).rejects.toThrow('rollback');
    expect(cleanup.run).not.toHaveBeenCalled();
    await service.remove(user, stay.id, '');
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ residents: [person] }));
    expect(tx.set).toHaveBeenCalledWith({ state: 'retired' });
    expect(JSON.stringify(audit.log.mock.calls[1]![2])).not.toContain('visa-number');
    expect(cleanup.run).toHaveBeenCalledOnce();
  });

  it('100 tệp lỗi không chặn trang sau, chỉ bỏ bản ghi khi kho xác nhận xóa', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const failed = Array.from({ length: 100 }, (_, i) => ({ id: String(i), tenantId: 'home' }));
    const db = {
      select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValueOnce(failed)
        .mockResolvedValueOnce([{ id: 'next', tenantId: 'home' }]).mockResolvedValueOnce(failed).mockResolvedValueOnce([]),
      delete: vi.fn().mockReturnThis(),
    };
    let offline = true;
    const storage = { remove: vi.fn(async (row: { id: string }) => {
      if (offline && row.id !== 'next') throw new Error('R2');
    }) };
    const worker = new ImageCleanup(...[db, storage, {}] as unknown as ConstructorParameters<typeof ImageCleanup>);
    await worker.run();
    expect(storage.remove).toHaveBeenCalledTimes(101);
    expect(db.delete).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('100'));
    offline = false;
    await worker.run();
    expect(db.delete).toHaveBeenCalledTimes(101);
  });
});
