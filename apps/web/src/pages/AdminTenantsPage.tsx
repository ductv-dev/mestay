import { useTableSort } from '@/components/common/table-sort';
import type { TenantInput, TenantSummary } from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Input } from '@/components/ui/input';
import { AppDialog } from '@/components/common/app-dialog';
import { DataTable, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { keys } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

/** Quản trị hệ thống: các khách hàng (chủ đầu tư) đang dùng MeStay. */
export function AdminTenantsPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: keys.tenants, queryFn: () => api<TenantSummary[]>('/admin/tenants') });
  const sort = useTableSort(data, {
    'Tên': (r) => r.name,
    'Mã': (r) => r.slug,
    'Tòa': (r) => r.propertyCount,
    'Phòng': (r) => r.roomCount,
    'Ngày tạo': (r) => r.createdAt,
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
                {sort.header('Mã', 'max-sm:hidden')}
                {sort.header('Tòa', 'text-right max-sm:hidden')}
                {sort.header('Phòng', 'text-right max-sm:hidden')}
                {sort.header('Ngày tạo', 'max-sm:hidden')}
                {sort.header('Trạng thái')}
              </tr>
            </thead>
            <tbody>
              {sort.rows.map((t) => (
                <tr key={t.id}>
                  <td className="font-medium">
                    <span className="wrap-anywhere">{t.name}</span>
                    <div className="mt-1 text-xs font-normal text-muted-foreground sm:hidden">
                      {t.propertyCount} tòa · {t.roomCount} phòng
                    </div>
                    <Link className="block py-1 text-sm text-primary hover:underline" to={`/admin/users?tenantId=${t.id}`}>
                      Người dùng
                    </Link>
                  </td>
                  <td className="text-muted-foreground max-sm:hidden">{t.slug}</td>
                  <td className="text-right tabular-nums max-sm:hidden">{t.propertyCount}</td>
                  <td className="text-right tabular-nums max-sm:hidden">{t.roomCount}</td>
                  <td className="text-muted-foreground max-sm:hidden">{formatDateTime(t.createdAt)}</td>
                  <td>{!t.isActive ? <Pill tone="red">Tạm ngưng</Pill> : t.homePending
                    ? <Pill tone="gray">Chờ thiết lập Home</Pill> : <Pill tone="green">Hoạt động</Pill>}</td>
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

function CreateTenantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const empty: TenantInput = { name: '', slug: '', owner: { email: '', fullName: '', password: '' } };
  const [form, setForm] = useState<TenantInput>(empty);
  const create = useActionMutation({
    mutationFn: (body: TenantInput) => api('/admin/tenants', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.tenants });
      setForm(empty);
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!create.isPending) create.mutate(form);
  }

  const setOwner = (patch: Partial<TenantInput['owner']>) => setForm((f) => ({ ...f, owner: { ...f.owner, ...patch } }));

  return (
    <AppDialog
      open={open}
      busy={create.isPending}
      onClose={onClose}
      title="Thêm khách hàng"
      description="Chủ đầu tư sẽ xác nhận tên Home và nhập điện thoại liên hệ trong lần đăng nhập đầu tiên."
      footer={
        <>
          <Button variant="outline" disabled={create.isPending} onClick={onClose}>
            Đóng
          </Button>
          <ActionButton loading={create.isPending} type="submit" form="tenant-form">
            Tạo
          </ActionButton>
        </>
      }
    >
      <form id="tenant-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={create.error ? errorMessage(create.error) : null} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tên Home gợi ý">
            <Input value={form.name ?? ''} placeholder="Không bắt buộc" maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Mã (a-z, 0-9, -)">
            <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required />
          </FormField>
        </div>
        <div className="border-t border-border pt-4 text-sm font-medium text-slate-700">Tài khoản chủ đầu tư</div>
        <FormField label="Họ tên">
          <Input value={form.owner.fullName} onChange={(e) => setOwner({ fullName: e.target.value })} required />
        </FormField>
        <FormField label="Email">
          <Input type="email" value={form.owner.email} onChange={(e) => setOwner({ email: e.target.value })} required />
        </FormField>
        <FormField label="Mật khẩu">
          <Input type="password" autoComplete="new-password" value={form.owner.password} onChange={(e) => setOwner({ password: e.target.value })} required minLength={8} />
        </FormField>
      </form>
    </AppDialog>
  );
}
