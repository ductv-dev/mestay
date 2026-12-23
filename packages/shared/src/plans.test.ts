import { describe, expect, it } from 'vitest';
import { onLanding, planLimitMessage, renewalAmount, renewalPeriod, subscriptionState } from './plans';
import { planInputSchema, tenantActiveSchema, tenantAdjustmentSchema, tenantInputSchema } from './schemas';

describe('Gói dịch vụ', () => {
  it('không hết hạn thì luôn dùng được', () => {
    expect(subscriptionState({ expiresOn: null, isTrial: false }, '2027-01-10')).toEqual({
      status: 'active', daysLeft: null, readOnlyFrom: null,
    });
  });

  it('nhắc trước 14 ngày, dùng hết ngày hết hạn rồi ân hạn 7 ngày mới chỉ xem', () => {
    const plan = { expiresOn: '2027-01-31', isTrial: false };
    expect(subscriptionState(plan, '2027-01-17').status).toBe('active');
    expect(subscriptionState(plan, '2027-01-18')).toMatchObject({ status: 'expiring', daysLeft: 13 });
    expect(subscriptionState(plan, '2027-01-31')).toMatchObject({ status: 'expiring', daysLeft: 0 });
    expect(subscriptionState(plan, '2027-02-01')).toMatchObject({ status: 'grace', daysLeft: -1 });
    expect(subscriptionState(plan, '2027-02-07').status).toBe('grace');
    expect(subscriptionState(plan, '2027-02-08')).toMatchObject({ status: 'read_only', readOnlyFrom: '2027-02-08' });
  });

  it('dùng thử hiện là dùng thử cho đến khi quá hạn', () => {
    const trial = { expiresOn: '2027-01-14', isTrial: true };
    expect(subscriptionState(trial, '2027-01-10').status).toBe('trial');
    expect(subscriptionState(trial, '2027-01-15').status).toBe('grace');
    expect(subscriptionState(trial, '2027-01-22').status).toBe('read_only');
  });

  it('gia hạn nối tiếp ngày hết hạn, kể cả khi đang quá hạn', () => {
    expect(renewalPeriod('2027-01-31', 1, '2027-01-20')).toEqual({ startsOn: '2027-02-01', endsOn: '2027-02-28' });
    expect(renewalPeriod('2027-01-31', 12, '2027-02-05')).toEqual({ startsOn: '2027-02-01', endsOn: '2028-01-31' });
    // Tháng thiếu ngày lấy ngày cuối tháng.
    expect(renewalPeriod('2027-01-30', 1, '2027-01-20')).toEqual({ startsOn: '2027-01-31', endsOn: '2027-02-27' });
  });

  it('đã chỉ xem hoặc không có hạn thì gia hạn tính từ hôm nay', () => {
    expect(renewalPeriod('2027-01-31', 3, '2027-03-10')).toEqual({ startsOn: '2027-03-10', endsOn: '2027-06-09' });
    expect(renewalPeriod(null, 1, '2027-03-10')).toEqual({ startsOn: '2027-03-10', endsOn: '2027-04-09' });
  });

  it('báo vượt giới hạn bằng tên gói và loại giới hạn', () => {
    expect(planLimitMessage('Basic', 'rooms', 10)).toBe('Gói Basic cho phép tối đa 10 phòng đang bán. Liên hệ MeStay để nâng gói.');
  });

  it('dùng thử phải có ngày hết hạn, tạm ngưng phải có lý do', () => {
    const owner = { email: 'a@b.vn', fullName: 'A', password: '12345678' };
    const base = { slug: 'home-a', owner, planId: crypto.randomUUID() };
    expect(tenantInputSchema.safeParse({ ...base, expiresOn: null, isTrial: true }).success).toBe(false);
    expect(tenantInputSchema.safeParse({ ...base, expiresOn: '2027-01-14', isTrial: true }).success).toBe(true);
    expect(tenantAdjustmentSchema.safeParse({ planId: base.planId, expiresOn: null, isTrial: false, note: '' }).success).toBe(false);
    expect(tenantActiveSchema.safeParse({ isActive: false }).success).toBe(false);
    expect(tenantActiveSchema.safeParse({ isActive: true }).success).toBe(true);
  });
});

describe('Gói trên landing', () => {
  it('mặc định không hiện, chỉ hiện khi bật và gói còn đang bán', () => {
    const plan = planInputSchema.parse({ name: 'Basic', priceMonthly: 0, maxProperties: 1, maxRooms: 10, maxUsers: 3 });
    expect(plan.showOnLanding).toBe(false);
    expect(onLanding(plan)).toBe(false);
    expect(onLanding({ isActive: true, showOnLanding: true })).toBe(true);
    expect(onLanding({ isActive: false, showOnLanding: true })).toBe(false);
  });

  it('giá năm tùy chọn, không cao hơn giá tháng; gói đề xuất mặc định tắt', () => {
    const base = { name: 'Plus', priceMonthly: 699_000, maxProperties: 3, maxRooms: 40, maxUsers: 10 };
    expect(planInputSchema.parse(base)).toMatchObject({ priceYearlyMonthly: null, isFeatured: false });
    expect(planInputSchema.safeParse({ ...base, priceYearlyMonthly: 559_000 }).success).toBe(true);
    expect(planInputSchema.safeParse({ ...base, priceYearlyMonthly: 699_000 }).success).toBe(true);
    const tooHigh = planInputSchema.safeParse({ ...base, priceYearlyMonthly: 700_000 });
    expect(tooHigh.success).toBe(false);
    expect(tooHigh.error?.issues[0]?.path).toEqual(['priceYearlyMonthly']);
  });

  it('gia hạn đủ năm thì gợi ý theo giá năm', () => {
    const plan = { priceMonthly: 699_000, priceYearlyMonthly: 559_000 };
    expect(renewalAmount(plan, 12)).toBe(6_708_000);
    expect(renewalAmount(plan, 24)).toBe(13_416_000);
    expect(renewalAmount(plan, 6)).toBe(4_194_000);
    expect(renewalAmount({ priceMonthly: 699_000, priceYearlyMonthly: null }, 12)).toBe(8_388_000);
  });
});
