import {
  ROLE_LABELS,
  SUPPORT_SESSION_MINUTES,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  PLAN_LIMIT_LABELS,
  SUBSCRIPTION_KIND_LABELS,
  renewalAmount,
  renewalPeriod,
  subscriptionState,
  todayIso,
  type PaymentMethod,
  type Plan,
  type PlanLimit,
  type PlanUsage,
  type TenantAdjustmentInput,
  type TenantDetail,
  type TenantRenewalInput,
  type TenantSubscription,
  type AdminUserDirectory,
  type LoginResponse,
  type SupportSessionInput,
} from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronLeft, Headset, Lock, LockOpen, SlidersHorizontal, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { useConfirm } from '@/components/common/confirm';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { DataTable, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, PanelHeader, Pill } from '@/components/common/page';
import {
  ExpiryFields,
  PlanSelect,
  SubscriptionPill,
  UsageMeter,
  expiryText,
  planLimitsText,
  type ExpiryMode,
} from '@/components/common/subscription';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatVND } from '@/lib/format';
import { startSupport } from '@/lib/auth';
import { keys, usePlans, useTenant } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';
import { cn } from '@/lib/utils';

const MAX_KEYS: Record<PlanLimit, 'maxProperties' | 'maxRooms' | 'maxUsers'> = {
  properties: 'maxProperties',
  rooms: 'maxRooms',
  users: 'maxUsers',
};

/** Các giới hạn của gói mà khách đang vượt, ví dụ "12 phòng đang bán (gói cho 10)". */
function exceeded(plan: Plan | undefined, usage: PlanUsage) {
  if (!plan) return [];
  return (Object.keys(MAX_KEYS) as PlanLimit[]).flatMap((limit) => {
    const max = plan[MAX_KEYS[limit]];
    return max !== null && usage[limit] > max ? [`${usage[limit]} ${PLAN_LIMIT_LABELS[limit]} (gói cho ${max})`] : [];
  });
}

function OverLimitWarning({ plan, usage }: { plan: Plan | undefined; usage: PlanUsage }) {
  const over = exceeded(plan, usage);
  if (!over.length) return null;
  return (
    <Alert className="border-amber-300 bg-amber-50 text-amber-950">
      <AlertDescription className="text-amber-950">
        Khách đang dùng {over.join(', ')}. Đổi sang gói này thì khách vẫn xem và sửa được nhưng không thêm mới được cho đến khi giảm bớt.
      </AlertDescription>
    </Alert>
  );
}

type Dialog = 'renew' | 'adjust' | 'support' | null;

/** Quản trị hệ thống: chi tiết một khách hàng, gói đang dùng, mức dùng và lịch sử gia hạn. */
export function AdminTenantDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const tenant = useTenant(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const { confirm, element } = useConfirm();

  const refresh = async (data: TenantDetail) => {
    qc.setQueryData(keys.tenant(id), data);
    await Promise.all([
      qc.invalidateQueries({ queryKey: keys.tenants, exact: true }),
      qc.invalidateQueries({ queryKey: keys.plans }),
      qc.invalidateQueries({ queryKey: keys.adminOverview }),
    ]);
  };
  const setActive = useActionMutation({
    mutationFn: (body: { isActive: boolean; reason: string }) =>
      api<TenantDetail>(`/admin/tenants/${id}/active`, { method: 'PATCH', body }),
    onSuccess: async (data) => {
      await refresh(data);
      toast.success(data.isActive ? 'Đã mở lại khách hàng' : 'Đã tạm ngưng khách hàng');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const voidRenewal = useActionMutation({
    mutationFn: ({ subscriptionId, reason }: { subscriptionId: string; reason: string }) =>
      api<TenantDetail>(`/admin/tenants/${id}/subscriptions/${subscriptionId}/void`, { method: 'POST', body: { reason } }),
    onSuccess: async (data) => {
      await refresh(data);
      toast.success('Đã hủy lần gia hạn');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (tenant.error) return <ErrorBlock error={tenant.error} />;
  if (!tenant.data) return <LoadingBlock />;
  const t = tenant.data;
  const busy = setActive.isPending || voidRenewal.isPending;

  async function toggleActive() {
    if (t.isActive) {
      const reason = await confirm({
        title: `Tạm ngưng ${t.name}?`,
        description: 'Mọi tài khoản của khách hàng này bị đăng xuất và không đăng nhập được cho đến khi mở lại. Dữ liệu vẫn được giữ.',
        confirmText: 'Tạm ngưng',
        destructive: true,
        reason: 'required',
      });
      if (reason) setActive.mutate({ isActive: false, reason });
    } else {
      const ok = await confirm({ title: `Mở lại ${t.name}?`, description: 'Tài khoản của khách hàng đăng nhập lại được.', confirmText: 'Mở lại' });
      if (ok !== null) setActive.mutate({ isActive: true, reason: '' });
    }
  }

  async function onVoid(item: TenantSubscription) {
    const reason = await confirm({
      title: 'Hủy lần gia hạn này?',
      description: `Khoản ${formatVND(item.amount)} sẽ không tính vào doanh thu. Ngày hết hạn không tự lùi lại; dùng "Điều chỉnh" nếu cần sửa.`,
      confirmText: 'Hủy lần gia hạn',
      destructive: true,
      reason: 'required',
    });
    if (reason) voidRenewal.mutate({ subscriptionId: item.id, reason });
  }

  const state = subscriptionState(t);
  const collected = t.subscriptions.reduce((sum, item) => sum + (item.kind === 'renewal' && !item.voidedAt ? item.amount : 0), 0);

  return (
    <>
      <Link to="/admin/tenants" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-slate-800">
        <ChevronLeft className="size-4" /> Khách hàng
      </Link>
      <PageHeader
        title={t.name}
        description={<>{t.slug} · tạo lúc {formatDateTime(t.createdAt)}</>}
        actions={
          <>
            <Button disabled={busy} onClick={() => setDialog('renew')}><CalendarClock /> Gia hạn</Button>
            <Button variant="outline" disabled={busy} onClick={() => setDialog('adjust')}><SlidersHorizontal /> Điều chỉnh</Button>
            <Button variant="outline" disabled={busy} onClick={toggleActive}
              className={cn(t.isActive && 'text-destructive hover:text-destructive')}>
              {t.isActive ? <><Lock /> Tạm ngưng</> : <><LockOpen /> Mở lại</>}
            </Button>
            <Button variant="outline" asChild><Link to={`/admin/users?tenantId=${t.id}`}><Users /> Người dùng</Link></Button>
            <Button variant="outline" disabled={busy || !t.isActive} title={t.isActive ? undefined : 'Mở lại khách hàng trước khi đăng nhập thay'}
              onClick={() => setDialog('support')}>
              <Headset /> Đăng nhập thay
            </Button>
          </>
        }
      />
      <div className="space-y-4">
        {!t.isActive && (
          <Alert variant="destructive" className="border-rose-300 bg-rose-50">
            <Lock />
            <AlertTitle>Khách hàng đang tạm ngưng</AlertTitle>
            <AlertDescription>{t.suspendedReason ? `Lý do: ${t.suspendedReason}` : 'Không ai trong khách hàng này đăng nhập được.'}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel>
            <PanelHeader title="Gói hiện tại" actions={<SubscriptionPill subscription={t} />} />
            <div className="space-y-1 px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-lg font-semibold">{t.plan.name}</span>
                <span className="text-sm text-muted-foreground">{formatVND(t.plan.priceMonthly)}/tháng</span>
                {!t.plan.isActive && <Pill>Ngừng bán</Pill>}
              </div>
              <div className="text-sm">
                {t.isTrial ? 'Dùng thử đến hết ngày ' : t.expiresOn ? 'Dùng đến hết ngày ' : ''}
                <span className="font-medium">{expiryText(t.expiresOn)}</span>
              </div>
              {state.status === 'grace' && (
                <p className="text-sm text-destructive">Từ ngày {formatDate(state.readOnlyFrom!)} khách chỉ xem được dữ liệu nếu chưa gia hạn.</p>
              )}
              {state.status === 'read_only' && (
                <p className="text-sm text-destructive">Khách chỉ xem được dữ liệu từ ngày {formatDate(state.readOnlyFrom!)}. Gia hạn thì kỳ mới tính từ hôm nay.</p>
              )}
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Mức dùng" description="So với giới hạn của gói" />
            <div className="space-y-3 px-4 py-3">
              <UsageMeter label="Tòa" used={t.usage.properties} max={t.plan.maxProperties} />
              <UsageMeter label="Phòng đang bán" used={t.usage.rooms} max={t.plan.maxRooms} />
              <UsageMeter label="Tài khoản đang hoạt động" used={t.usage.users} max={t.plan.maxUsers} />
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Liên hệ" />
            {t.homePending ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">Chủ đầu tư chưa thiết lập Home nên chưa có thông tin liên hệ.</p>
            ) : (
              <dl className="space-y-2 px-4 py-3 text-sm">
                {([['Điện thoại', t.phone], ['Email', t.email], ['Địa chỉ', t.address]] as const).filter(([, value]) => value).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium wrap-anywhere">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Panel>
        </div>
        <Panel>
          <PanelHeader
            title="Lịch sử gói và thanh toán"
            description={collected ? `Đã thu ${formatVND(collected)}` : 'Chưa có khoản thu nào'}
          />
          {!t.subscriptions.length ? (
            <EmptyState title="Chưa có lịch sử" />
          ) : (
            <History items={t.subscriptions} busy={busy} onVoid={onVoid} />
          )}
        </Panel>
      </div>
      {element}
      {dialog === 'renew' && <RenewDialog tenant={t} onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog === 'adjust' && <AdjustDialog tenant={t} onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog === 'support' && <SupportDialog tenant={t} onClose={() => setDialog(null)} />}
    </>
  );
}

function period(item: TenantSubscription) {
  if (!item.endsOn) return item.startsOn ? `Từ ${formatDate(item.startsOn)}, không hết hạn` : 'Không hết hạn';
  return item.startsOn ? `${formatDate(item.startsOn)} – ${formatDate(item.endsOn)}` : `Đến ${formatDate(item.endsOn)}`;
}

function History({ items, busy, onVoid }: { items: TenantSubscription[]; busy: boolean; onVoid: (item: TenantSubscription) => void }) {
  return (
    <DataTable>
      <thead>
        <tr>
          <th>Lần thay đổi</th>
          <th className="max-sm:hidden">Kỳ</th>
          <th className="text-right">Số tiền</th>
          <th className="max-md:hidden">Ghi chú</th>
          <th><span className="sr-only">Thao tác</span></th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const voided = item.voidedAt !== null;
          return (
            <tr key={item.id} className={cn(voided && 'text-muted-foreground')}>
              <td className="min-w-36 align-top">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('font-medium', voided && 'line-through')}>{SUBSCRIPTION_KIND_LABELS[item.kind]} · {item.planName}</span>
                  {voided && <Pill tone="red">Đã hủy</Pill>}
                  {item.months && <span className="text-xs text-muted-foreground">{item.months} tháng</span>}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(item.createdAt)} · {item.createdByName}</div>
                <div className="mt-0.5 text-xs sm:hidden">{period(item)}</div>
                {item.note && <div className="mt-0.5 text-xs wrap-anywhere md:hidden">{item.note}</div>}
                {voided && (
                  <div className="mt-0.5 text-xs wrap-anywhere text-destructive">
                    Hủy bởi {item.voidedByName}{item.voidReason ? `: ${item.voidReason}` : ''}
                  </div>
                )}
              </td>
              <td className="align-top whitespace-nowrap max-sm:hidden">{period(item)}</td>
              <td className="text-right align-top">
                {item.kind === 'renewal' ? (
                  <>
                    <div className={cn('font-medium tabular-nums', voided && 'line-through')}>{formatVND(item.amount)}</div>
                    <div className="text-xs text-muted-foreground">{item.method ? PAYMENT_LABELS[item.method] : ''}</div>
                    {item.paidOn && <div className="text-xs text-muted-foreground">{formatDate(item.paidOn)}</div>}
                  </>
                ) : <span className="text-muted-foreground">—</span>}
              </td>
              <td className="max-w-72 align-top wrap-anywhere max-md:hidden">{item.note}</td>
              <td className="w-12 text-right align-top">
                {item.kind === 'renewal' && !voided && (
                  <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive max-sm:min-h-11"
                    disabled={busy} aria-label="Hủy lần gia hạn" onClick={() => onVoid(item)}>
                    Hủy
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
}

const MONTH_CHOICES = [1, 3, 6, 12];

function RenewDialog({ tenant, onClose, onSaved }: { tenant: TenantDetail; onClose: () => void; onSaved: (data: TenantDetail) => Promise<void> }) {
  const plans = usePlans();
  const [planId, setPlanId] = useState(tenant.planId);
  const [months, setMonths] = useState('12');
  // Số tiền tự tính theo giá gói cho đến khi người dùng tự sửa.
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const plan = plans.data?.find((item) => item.id === planId) ?? (planId === tenant.planId ? tenant.plan : undefined);
  const count = Number(months);
  const validMonths = Number.isInteger(count) && count >= 1 && count <= 36;
  const suggested = plan && validMonths ? renewalAmount(plan, count) : 0;
  const amountText = amount ?? moneyText(suggested);
  const next = validMonths ? renewalPeriod(tenant.expiresOn, count) : null;
  const restarts = subscriptionState(tenant).status === 'read_only';

  const save = useActionMutation({
    mutationFn: (body: TenantRenewalInput) => api<TenantDetail>(`/admin/tenants/${tenant.id}/renewals`, { method: 'POST', body }),
    onSuccess: async (data) => {
      await onSaved(data);
      toast.success(`Đã gia hạn đến hết ngày ${formatDate(data.expiresOn!)}`);
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    save.mutate({ planId, months: count, amount: moneyValue(amountText) ?? 0, method, paidOn, note });
  }

  return (
    <AppDialog
      open
      size="lg"
      busy={save.isPending}
      onClose={onClose}
      title={`Gia hạn ${tenant.name}`}
      description="Ghi nhận khoản khách đã trả. Kỳ mới nối tiếp ngày hết hạn hiện tại."
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
          <ActionButton loading={save.isPending} disabled={!validMonths} type="submit" form="renew-form">Gia hạn</ActionButton>
        </>
      }
    >
      <form id="renew-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={save.error ? errorMessage(save.error) : plans.error ? errorMessage(plans.error) : null} />
        <PlanSelect plans={plans.data ?? [tenant.plan]} value={planId} currentPlanId={tenant.planId}
          onChange={(item) => setPlanId(item.id)} />
        <OverLimitWarning plan={planId === tenant.planId ? undefined : plan} usage={tenant.usage} />
        <FormField label="Số tháng" hint={next ? <>
          Kỳ mới: <span className="font-medium text-foreground">{formatDate(next.startsOn)} – {formatDate(next.endsOn)}</span>
          {restarts ? ' (đã quá hạn chỉ xem nên tính từ hôm nay)' : ''}
        </> : 'Từ 1 đến 36 tháng'}>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-[repeat(4,auto)_7rem] sm:justify-start">
            {MONTH_CHOICES.map((choice) => (
              <Button key={choice} type="button" variant={count === choice ? 'default' : 'outline'} className="min-h-10 px-2"
                aria-pressed={count === choice} onClick={() => setMonths(String(choice))}>
                {choice} tháng
              </Button>
            ))}
            <Input type="number" inputMode="numeric" min={1} max={36} step={1} aria-label="Số tháng khác"
              className="col-span-4 sm:col-span-1" placeholder="Số tháng khác"
              value={MONTH_CHOICES.includes(count) ? '' : months} onChange={(e) => setMonths(e.target.value)} />
          </div>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Số tiền đã thu" hint={amount !== null && suggested ? `Theo giá gói: ${formatVND(suggested)}` : undefined}>
            <MoneyInput value={amountText} onChange={setAmount} />
          </FormField>
          <FormField label="Hình thức">
            <NativeSelect className="w-full" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((key) => <NativeSelectOption key={key} value={key}>{PAYMENT_LABELS[key]}</NativeSelectOption>)}
            </NativeSelect>
          </FormField>
          <FormField label="Ngày thu">
            <Input type="date" required max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </FormField>
        </div>
        <FormField label="Ghi chú">
          <Textarea rows={2} maxLength={500} placeholder="Không bắt buộc, ví dụ mã giao dịch" value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </form>
    </AppDialog>
  );
}

function expiryMode(tenant: TenantDetail): ExpiryMode {
  return tenant.isTrial ? 'trial' : tenant.expiresOn ? 'until' : 'none';
}

function AdjustDialog({ tenant, onClose, onSaved }: { tenant: TenantDetail; onClose: () => void; onSaved: (data: TenantDetail) => Promise<void> }) {
  const plans = usePlans();
  const [planId, setPlanId] = useState(tenant.planId);
  const [expiry, setExpiry] = useState({ mode: expiryMode(tenant), expiresOn: tenant.expiresOn ?? renewalPeriod(null, 1).endsOn });
  const [note, setNote] = useState('');
  const plan = plans.data?.find((item) => item.id === planId);

  const save = useActionMutation({
    mutationFn: (body: TenantAdjustmentInput) => api<TenantDetail>(`/admin/tenants/${tenant.id}/adjustments`, { method: 'POST', body }),
    onSuccess: async (data) => {
      await onSaved(data);
      toast.success('Đã điều chỉnh gói');
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    save.mutate({
      planId,
      expiresOn: expiry.mode === 'none' ? null : expiry.expiresOn,
      isTrial: expiry.mode === 'trial',
      note,
    });
  }

  return (
    <AppDialog
      open
      size="lg"
      busy={save.isPending}
      onClose={onClose}
      title={`Điều chỉnh gói ${tenant.name}`}
      description="Đổi gói hoặc ngày hết hạn mà không thu tiền: tặng thêm ngày, chuyển gói giữa kỳ, sửa lần ghi nhầm."
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
          <ActionButton loading={save.isPending} type="submit" form="adjust-form">Lưu điều chỉnh</ActionButton>
        </>
      }
    >
      <form id="adjust-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={save.error ? errorMessage(save.error) : plans.error ? errorMessage(plans.error) : null} />
        <p className="text-sm text-muted-foreground">
          Hiện tại: <span className="font-medium text-foreground">{tenant.plan.name}</span> ({planLimitsText(tenant.plan)})
          {' · '}{tenant.expiresOn ? `hết hạn ${formatDate(tenant.expiresOn)}` : 'không hết hạn'}{tenant.isTrial ? ' (dùng thử)' : ''}
        </p>
        <PlanSelect plans={plans.data ?? [tenant.plan]} value={planId} currentPlanId={tenant.planId}
          onChange={(item) => setPlanId(item.id)} />
        <OverLimitWarning plan={planId === tenant.planId ? undefined : plan} usage={tenant.usage} />
        <ExpiryFields mode={expiry.mode} expiresOn={expiry.expiresOn} onChange={setExpiry} />
        <FormField label="Lý do điều chỉnh">
          <Textarea rows={2} maxLength={500} required placeholder="Ví dụ: tặng 1 tháng vì lỗi hệ thống" value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </form>
    </AppDialog>
  );
}

/** Đăng nhập thay một tài khoản của khách hàng để xem đúng màn hình họ thấy và hỗ trợ. */
function SupportDialog({ tenant, onClose }: { tenant: TenantDetail; onClose: () => void }) {
  const directory = useQuery({
    queryKey: keys.adminUsers(tenant.id),
    queryFn: ({ signal }) => api<AdminUserDirectory>(`/admin/tenants/${tenant.id}/users`, { signal }),
  });
  const accounts = (directory.data?.users ?? []).filter((user) => user.isActive);
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const selected = userId || accounts.find((user) => user.role === 'owner')?.id || accounts[0]?.id || '';
  const start = useActionMutation({
    mutationFn: (body: SupportSessionInput) =>
      api<LoginResponse>(`/admin/tenants/${tenant.id}/support-sessions`, { method: 'POST', body }),
    onSuccess: (data) => startSupport(data.accessToken, `/admin/tenants/${tenant.id}`),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!start.isPending && selected) start.mutate({ userId: selected, reason });
  }

  return (
    <AppDialog
      open
      busy={start.isPending}
      onClose={onClose}
      title={`Đăng nhập thay ${tenant.name}`}
      description={`Mở app bằng tài khoản của khách trong ${SUPPORT_SESSION_MINUTES} phút để xem đúng màn hình họ thấy.`}
      footer={
        <>
          <Button variant="outline" disabled={start.isPending} onClick={onClose}>Đóng</Button>
          <ActionButton loading={start.isPending} disabled={!selected} type="submit" form="support-form">Đăng nhập thay</ActionButton>
        </>
      }
    >
      <form id="support-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={start.error ? errorMessage(start.error) : directory.error ? errorMessage(directory.error) : null} />
        <Alert className="border-amber-300 bg-amber-50 text-amber-950">
          <AlertDescription className="text-amber-950">
            Mọi thao tác trong phiên được ghi nhật ký với tên bạn. Người dùng thấy phiên này trong Lịch sử và thiết bị và có thể đăng xuất nó.
            Bấm <strong>Thoát hỗ trợ</strong> trên thanh đỏ để quay lại trang này.
          </AlertDescription>
        </Alert>
        <FormField label="Tài khoản">
          <NativeSelect className="w-full" required value={selected} disabled={!accounts.length} onChange={(e) => setUserId(e.target.value)}>
            {!accounts.length && <NativeSelectOption value="">{directory.isLoading ? 'Đang tải…' : 'Không có tài khoản đang hoạt động'}</NativeSelectOption>}
            {accounts.map((user) => (
              <NativeSelectOption key={user.id} value={user.id}>{user.fullName} · {ROLE_LABELS[user.role]} · {user.email}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Lý do hỗ trợ">
          <Textarea rows={2} maxLength={500} required placeholder="Ví dụ: khách nhờ kiểm tra lịch phòng tòa A" value={reason}
            onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </form>
    </AppDialog>
  );
}
