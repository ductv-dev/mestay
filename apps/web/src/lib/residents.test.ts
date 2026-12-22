import { residentsSchema, stayReminders } from '@mestay/shared';
import { describe, expect, it } from 'vitest';
import { currentVisa, setVisa, type ForeignResident } from './residents';

const guest: ForeignResident = {
  type: 'foreign', name: 'An', registeredOn: '2026-12-10', registeredUntil: '2027-02-10',
  documents: { passport: 'b87f89b9-8efa-4da6-aeac-99281bed1d70', visa: '26d654b0-8913-4f11-8d36-bdd632761ad2' },
  visaNumber: 'V1', visaExpiry: '2026-12-30',
};

describe('Visa theo từng người trong lượt ở', () => {
  it('giữ số, hạn và ảnh qua nhiều lần cấp lại nhưng chỉ nhắc visa hiện tại', () => {
    const second = { visaNumber: 'V2', visaExpiry: '2027-01-30', imageId: '823ad641-31b9-45fe-b9b4-58ed6c15ef2a' };
    const renewed = setVisa(guest, second, true);
    expect(residentsSchema.parse([renewed])).toEqual([{
      ...guest, visaNumber: 'V2', visaExpiry: second.visaExpiry, documents: { ...guest.documents, visa: second.imageId },
      visaHistory: [currentVisa(guest)],
    }]);
    const stay = { id: 'b', roomName: '1', propertyName: 'A', guestName: 'An', kind: 'monthly',
      checkIn: '2026-12-01', checkOut: '2027-03-01' };
    expect(stayReminders('2026-12-29', stay, [renewed])).toEqual([]);
    expect(stayReminders('2027-01-29', stay, [renewed])).toMatchObject([{ kind: 'visa', date: second.visaExpiry }]);
    const third = setVisa(renewed, { visaNumber: 'V3', visaExpiry: null }, true);
    expect(third.visaHistory).toEqual([second, currentVisa(guest)]);
    expect(third.documents).toEqual({ passport: guest.documents!.passport });
    expect(renewed.documents?.visa).toBe(second.imageId);
  });

  it('sửa lỗi nhập không tạo lịch sử, không nhận mã ảnh cũ sai định dạng', () => {
    const corrected = setVisa(guest, { ...currentVisa(guest), visaNumber: 'V1A' });
    expect(corrected).toEqual({ ...guest, visaNumber: 'V1A' });
    expect(residentsSchema.safeParse([{ ...guest, visaHistory: [{ ...currentVisa(guest), imageId: 'invalid' }] }]).success).toBe(false);
  });
});
