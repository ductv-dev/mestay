import {
  SUBSCRIPTION_STATUS_LABELS,
  subscriptionState,
  type Plan,
  type SubscriptionStatus,
} from '@mestay/shared';
import { TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { FormField } from '@/components/common/form';
import { Pill } from '@/components/common/page';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useUser } from '@/lib/auth';
import { formatDate, formatNumber, formatVND } from '@/lib/format';
import { cn } from '@/lib/utils';

const TONES: Record<SubscriptionStatus, 'green' | 'blue' | 'amber' | 'red'> = {
  active: 'green',
  trial: 'blue',
  expiring: 'amber',
  grace: 'red',
  read_only: 'red',
};

type Subscription = { expiresOn: string | null; isTrial: boolean };

/** Trạng thái gói kèm số ngày còn lại hoặc đã quá hạn. */
export function SubscriptionPill({ subscription, className }: { subscription: Subscription; className?: string }) {
  const { status, daysLeft } = subscriptionState(subscription);
  const days = daysLeft === null || status === 'read_only' ? ''
    : daysLeft >= 0 ? ` · còn ${daysLeft + 1} ngày` : ` · ${-daysLeft} ngày`;
  return <Pill tone={TONES[status]} className={className}>{SUBSCRIPTION_STATUS_LABELS[status]}{status === 'active' ? '' : days}</Pill>;
}

/** "31/01/2027" hoặc "Không hết hạn". */
export function expiryText(expiresOn: string | null) {
  return expiresOn ? formatDate(expiresOn) : 'Không hết hạn';
}

/** Thanh mức dùng so với giới hạn của gói. Vượt giới hạn (sau khi hạ gói) hiện màu đỏ. */
export function UsageMeter({ label, used, max }: { label: string; used: number; max: number | null }) {
  const ratio = max ? Math.min(1, used / max) : 0;
  const over = max !== null && used > max;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className={cn('font-medium tabular-nums', over && 'text-destructive')}>
          {formatNumber(used)} / {max === null ? 'Không giới hạn' : formatNumber(max)}
        </span>
      </div>
      {max !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
          <div
            className={cn('h-full rounded-full', over ? 'bg-destructive' : ratio >= 0.9 ? 'bg-amber-500' : 'bg-primary')}
            style={{ width: `${Math.max(ratio * 100, used ? 4 : 0)}%` }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Nhắc gia hạn cho người dùng của Home. Chủ đầu tư thấy nhắc từ 14 ngày trước hạn;
 * khi đã quá hạn hoặc chỉ xem thì mọi người đều thấy, để lễ tân biết vì sao không lưu được.
 */
export function SubscriptionBanner() {
  const user = useUser();
  const subscription = user.subscription;
  if (!subscription?.expiresOn) return null;
  const { status, daysLeft, readOnlyFrom } = subscriptionState(subscription);
  const owner = user.role === 'owner';
  const until = formatDate(subscription.expiresOn);
  let message: string;
  if (status === 'read_only') {
    message = `Gói ${subscription.planName} đã hết hạn ngày ${until}. Bạn vẫn xem được dữ liệu nhưng không thêm hay sửa được. Liên hệ MeStay để gia hạn.`;
  } else if (status === 'grace') {
    message = `Gói ${subscription.planName} đã hết hạn ngày ${until}. Nếu chưa gia hạn, từ ngày ${formatDate(readOnlyFrom!)} app chỉ cho xem dữ liệu.`;
  } else if (owner && status === 'expiring') {
    message = `Gói ${subscription.planName} hết hạn ngày ${until} (còn ${daysLeft! + 1} ngày). Liên hệ MeStay để gia hạn.`;
  } else if (owner && status === 'trial' && daysLeft! < 7) {
    message = `Bạn đang dùng thử gói ${subscription.planName} đến hết ngày ${until} (còn ${daysLeft! + 1} ngày). Liên hệ MeStay để chọn gói.`;
  } else {
    return null;
  }
  const severe = status === 'read_only' || status === 'grace';
  return (
    <div role="status" className={cn(
      'flex shrink-0 items-start gap-2 border-b px-3 py-2 text-sm sm:px-6 lg:px-8',
      severe ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-amber-300 bg-amber-50 text-amber-950',
    )}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export type ExpiryMode = 'trial' | 'until' | 'none';

const EXPIRY_MODES: { value: ExpiryMode; label: string; hint: string }[] = [
  { value: 'trial', label: 'Dùng thử', hint: 'Nhắc chọn gói khi sắp hết hạn' },
  { value: 'until', label: 'Đến ngày', hint: 'Đã thỏa thuận ngày hết hạn' },
  { value: 'none', label: 'Không hết hạn', hint: 'Dùng cho khách đặc biệt' },
];

/** Chọn kiểu thời hạn (dùng thử, đến ngày, không hết hạn) và ngày cuối được dùng. */
export function ExpiryFields({ mode, expiresOn, onChange, error }: {
  mode: ExpiryMode;
  expiresOn: string;
  onChange: (next: { mode: ExpiryMode; expiresOn: string }) => void;
  error?: string;
}) {
  const name = useId();
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium">Thời hạn</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {EXPIRY_MODES.map((option) => (
          <label key={option.value} className={cn(
            'flex min-h-12 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 text-sm has-focus-visible:ring-2 has-focus-visible:ring-ring',
            mode === option.value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-input bg-card hover:bg-muted',
          )}>
            <input type="radio" name={name} value={option.value} checked={mode === option.value} className="sr-only"
              onChange={() => onChange({ mode: option.value, expiresOn })} />
            <span className={cn('font-medium', mode === option.value && 'text-primary')}>{option.label}</span>
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </label>
        ))}
      </div>
      {mode !== 'none' && (
        <FormField label="Dùng đến hết ngày" error={error}>
          <Input type="date" required value={expiresOn} onChange={(e) => onChange({ mode, expiresOn: e.target.value })} />
        </FormField>
      )}
    </fieldset>
  );
}

/** "3 tòa · 40 phòng · 10 tài khoản" */
export function planLimitsText(plan: { maxProperties: number | null; maxRooms: number | null; maxUsers: number | null }) {
  const part = (max: number | null, unit: string) => `${max === null ? 'Không giới hạn' : formatNumber(max)} ${unit}`;
  return [part(plan.maxProperties, 'tòa'), part(plan.maxRooms, 'phòng'), part(plan.maxUsers, 'tài khoản')].join(' · ');
}

/** Chọn gói: chỉ gói đang bán, cộng gói hiện tại của khách (kể cả khi đã ngừng bán). */
export function PlanSelect({ plans, value, currentPlanId, onChange }: {
  plans: Plan[];
  value: string;
  currentPlanId?: string;
  onChange: (plan: Plan) => void;
}) {
  const options = plans.filter((plan) => plan.isActive || plan.id === currentPlanId);
  const selected = plans.find((plan) => plan.id === value);
  return (
    <FormField label="Gói dịch vụ" hint={selected ? planLimitsText(selected) : undefined}>
      <NativeSelect className="w-full" required value={value}
        onChange={(e) => { const plan = plans.find((item) => item.id === e.target.value); if (plan) onChange(plan); }}>
        {!selected && <NativeSelectOption value="">Chọn gói</NativeSelectOption>}
        {options.map((plan) => (
          <NativeSelectOption key={plan.id} value={plan.id}>
            {plan.name} · {formatVND(plan.priceMonthly)}/tháng{plan.isActive ? '' : ' (ngừng bán)'}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </FormField>
  );
}
