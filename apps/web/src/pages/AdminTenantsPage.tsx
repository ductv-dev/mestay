import { useTableSort } from '@/components/common/table-sort';
import { DEFAULT_TRIAL_DAYS, addDays, todayIso, type TenantInput, type TenantSummary } from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ExpiryFields, PlanSelect, SubscriptionPill, expiryText, type ExpiryMode } from '@/components/common/subscription';
import { Input } from '@/components/ui/input';
import { AppDialog } from '@/components/common/app-dialog';
import { DataTable, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { keys, usePlans } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

/** Quản trị hệ thống: các khách hàng (chủ đầu tư) đang dùng MeStay. */
export function AdminTenantsPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: keys.tenants, queryFn: () => api<TenantSummary[]>('/admin/tenants') });
  const sort = useTableSort(data, {
    'Tên': (r) => r.name,
    'Mã': (r) => r.slug,
    'Gói': (r) => r.planName,
    'Hết hạn': (r) => r.expiresOn ?? '9999-12-31',
    'Tòa': (r) => r.propertyCount,
    'Phòng': (r) => r.roomCount,
    'Tài khoản': (r) => r.userCount,
    'Trạng thái': (r) => r.isActive ? Number(!r.homePending) : -1,
  });
  const [params, setParams] = useSearchParams();
  const open = params.has('create');

  return (
    <>
      <PageHeader
        title="Khách hàng"
        description="Mỗi khách hàng là một chủ đầu tư, có các tòa và phòng riêng."
        actions={
            <Button disabled={isLoading} onClick={() => setParams({ create: '1' })}>
            <Plus className="size-4" /> Thêm khách hàng
          </Button>
        }
      />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Panel>
          <DataTable>
            <thead>
              <tr>
                {sort.header('Tên')}
                {sort.header('Gói', 'max-sm:hidden')}
                {sort.header('Hết hạn', 'max-sm:hidden')}
                {sort.header('Tòa', 'text-right max-md:hidden')}
                {sort.header('Phòng', 'text-right max-md:hidden')}
                {sort.header('Tài khoản', 'text-right max-md:hidden')}
                {sort.header('Trạng thái')}
              </tr>
            </thead>
            <tbody>
              {sort.rows.map((t) => (
                <tr key={t.id}>
                  <td className="font-medium">
                    <Link className="wrap-anywhere text-primary hover:underline" to={`/admin/tenants/${t.id}`}>{t.name}</Link>
                    <div className="text-xs font-normal text-muted-foreground">{t.slug}</div>
                    <div className="mt-1 text-xs font-normal text-muted-foreground sm:hidden">
                      {t.planName} · {expiryText(t.expiresOn)}
                    </div>
                    <div className="text-xs font-normal text-muted-foreground md:hidden">
                      {t.propertyCount} tòa · {t.roomCount} phòng · {t.userCount} tài khoản
                    </div>
                  </td>
                  <td className="max-sm:hidden">{t.planName}</td>
                  <td className="whitespace-nowrap text-muted-foreground max-sm:hidden">{expiryText(t.expiresOn)}</td>
                  <td className="text-right tabular-nums max-md:hidden">{t.propertyCount}</td>
                  <td className="text-right tabular-nums max-md:hidden">{t.roomCount}</td>
                  <td className="text-right tabular-nums max-md:hidden">{t.userCount}</td>
                  <td><TenantStatus tenant={t} /></td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Panel>
      )}
      <CreateTenantDialog open={open} onClose={() => setParams({}, { replace: true })} />
    </>
  );
}

/** Tạm ngưng và chờ thiết lập Home ưu tiên hơn trạng thái gói. */
export function TenantStatus({ tenant }: { tenant: TenantSummary }) {
  if (!tenant.isActive) return <Pill tone="red">Tạm ngưng</Pill>;
  if (tenant.homePending) return <Pill tone="gray">Chờ thiết lập Home</Pill>;
  return <SubscriptionPill subscription={tenant} />;
}

const trialEnd = () => addDays(todayIso(), DEFAULT_TRIAL_DAYS - 1);
type CreateForm = Omit<TenantInput, 'expiresOn' | 'isTrial'> & { mode: ExpiryMode; expiresOn: string };

function CreateTenantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const plans = usePlans();
  const empty = (): CreateForm => ({
    name: '', slug: '', owner: { email: '', fullName: '', password: '' },
    planId: '', mode: 'trial', expiresOn: trialEnd(),
  });
  const [form, setForm] = useState<CreateForm>(empty);
  // Mặc định là gói đang bán rẻ nhất (danh sách đã sắp theo giá).
  const planId = form.planId || plans.data?.find((plan) => plan.isActive)?.id || '';
  const create = useActionMutation({
    mutationFn: (body: TenantInput) => api<{ id: string }>('/admin/tenants', { method: 'POST', body }),
    onSuccess: async (tenant) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.tenants }),
        qc.invalidateQueries({ queryKey: keys.plans }),
        qc.invalidateQueries({ queryKey: keys.adminOverview }),
      ]);
      setForm(empty());
      onClose();
      navigate(`/admin/tenants/${tenant.id}`);
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (create.isPending) return;
    const { mode, expiresOn, ...rest } = form;
    create.mutate({ ...rest, planId, expiresOn: mode === 'none' ? null : expiresOn, isTrial: mode === 'trial' });
  }

  const setOwner = (patch: Partial<TenantInput['owner']>) => setForm((f) => ({ ...f, owner: { ...f.owner, ...patch } }));
  const noPlans = plans.isSuccess && !plans.data.some((plan) => plan.isActive);

  return (
    <AppDialog
      open={open}
      busy={create.isPending}
      onClose={onClose}
      size="lg"
      title="Thêm khách hàng"
      description="Chủ đầu tư sẽ xác nhận tên Home và nhập điện thoại liên hệ trong lần đăng nhập đầu tiên."
      footer={
        <>
          <Button variant="outline" disabled={create.isPending} onClick={onClose}>
            Đóng
          </Button>
          <ActionButton loading={create.isPending} disabled={!planId} type="submit" form="tenant-form">
            Tạo
          </ActionButton>
        </>
      }
    >
      <form id="tenant-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={create.error ? errorMessage(create.error) : plans.error ? errorMessage(plans.error) : null} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tên Home gợi ý">
            <Input value={form.name ?? ''} placeholder="Không bắt buộc" maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Mã (a-z, 0-9, -)">
            <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required />
          </FormField>
        </div>
        <div className="border-t border-border" />
        {noPlans ? (
          <p className="text-sm text-muted-foreground">
            Chưa có gói nào đang bán. <Link className="text-primary hover:underline" to="/admin/plans">Tạo gói</Link> trước khi thêm khách hàng.
          </p>
        ) : (
          <PlanSelect plans={plans.data ?? []} value={planId} onChange={(plan) => setForm({ ...form, planId: plan.id })} />
        )}
        <ExpiryFields mode={form.mode} expiresOn={form.expiresOn}
          onChange={(next) => setForm({ ...form, ...next, expiresOn: next.mode === 'trial' && form.mode !== 'trial' ? trialEnd() : next.expiresOn })} />
        <div className="border-t border-border pt-4 text-sm font-medium text-slate-700">Tài khoản chủ đầu tư</div>
        <FormField label="Họ tên">
          <Input value={form.owner.fullName} onChange={(e) => setOwner({ fullName: e.target.value })} required />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Email">
            <Input type="email" value={form.owner.email} onChange={(e) => setOwner({ email: e.target.value })} required />
          </FormField>
          <FormField label="Mật khẩu">
            <Input type="password" autoComplete="new-password" value={form.owner.password} onChange={(e) => setOwner({ password: e.target.value })} required minLength={8} />
          </FormField>
        </div>
      </form>
    </AppDialog>
  );
}
