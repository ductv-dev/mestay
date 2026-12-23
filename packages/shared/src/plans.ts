import {
  PLAN_LIMIT_LABELS,
  SUBSCRIPTION_GRACE_DAYS,
  SUBSCRIPTION_WARNING_DAYS,
  type PlanLimit,
  type SubscriptionStatus,
} from './constants';
import { addDays, diffDays, todayIso } from './dates';
import { addLeaseMonths } from './leases';

export interface SubscriptionState {
  status: SubscriptionStatus;
  /** Số ngày còn lại đến hết ngày hết hạn (0 là hết hạn cuối hôm nay, âm là đã quá hạn). null khi không hết hạn. */
  daysLeft: number | null;
  /** Ngày bắt đầu chỉ xem. null khi không hết hạn. */
  readOnlyFrom: string | null;
}

/**
 * Trạng thái gói theo ngày hết hạn (tính đến hết ngày, giờ Việt Nam).
 * Quá hạn thì còn SUBSCRIPTION_GRACE_DAYS ngày dùng bình thường, sau đó chỉ xem được dữ liệu.
 */
export function subscriptionState(
  { expiresOn, isTrial }: { expiresOn: string | null; isTrial: boolean },
  today: string = todayIso(),
): SubscriptionState {
  if (!expiresOn) return { status: 'active', daysLeft: null, readOnlyFrom: null };
  const daysLeft = diffDays(today, expiresOn);
  const readOnlyFrom = addDays(expiresOn, SUBSCRIPTION_GRACE_DAYS + 1);
  const status: SubscriptionStatus = today >= readOnlyFrom ? 'read_only'
    : daysLeft < 0 ? 'grace'
      : isTrial ? 'trial'
        : daysLeft < SUBSCRIPTION_WARNING_DAYS ? 'expiring'
          : 'active';
  return { status, daysLeft, readOnlyFrom };
}

/**
 * Kỳ gia hạn `months` tháng. Nối tiếp ngày hết hạn cũ nếu chưa chuyển sang chỉ xem (kể cả khi đang quá hạn),
 * ngược lại tính từ hôm nay. Tháng thiếu ngày lấy ngày cuối tháng.
 */
export function renewalPeriod(expiresOn: string | null, months: number, today: string = todayIso()) {
  const continues = expiresOn !== null && subscriptionState({ expiresOn, isTrial: false }, today).status !== 'read_only';
  const startsOn = continues ? addDays(expiresOn, 1) : today;
  return { startsOn, endsOn: addDays(addLeaseMonths(startsOn, months), -1) };
}

/** Thông báo khi vượt giới hạn của gói. */
export function planLimitMessage(planName: string, limit: PlanLimit, max: number) {
  return `Gói ${planName} cho phép tối đa ${max} ${PLAN_LIMIT_LABELS[limit]}. Liên hệ MeStay để nâng gói.`;
}

/** Gói hiện trên landing: bật hiện và còn đang bán. */
export function onLanding(plan: { isActive: boolean; showOnLanding: boolean }) {
  return plan.isActive && plan.showOnLanding;
}

/** Tiền gia hạn gợi ý: trả đủ từng năm (12, 24, 36 tháng) thì dùng giá năm nếu gói có, còn lại theo giá tháng. */
export function renewalAmount(plan: { priceMonthly: number; priceYearlyMonthly: number | null }, months: number) {
  const yearly = months % 12 === 0 && plan.priceYearlyMonthly !== null;
  return (yearly ? plan.priceYearlyMonthly! : plan.priceMonthly) * months;
}
