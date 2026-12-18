import type { TenantInput, TenantSummary } from '@mestay/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { AppDialog } from '@/components/common/app-dialog';
import { DataTable, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { keys } from '@/lib/queries';

/** Quản trị hệ thống: các khách hàng (chủ đầu tư) đang dùng MeStay. */
export function AdminTenantsPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: keys.tenants, queryFn: () => api<TenantSummary[]>('/admin/tenants') });
  const [open, setOpen] = useState(false);

  return (
    <>
      <PageHeader
        title="Khách hàng"
        description="Mỗi khách hàng là một chủ đầu tư, có các tòa và phòng riêng."
        actions={
          <Button onClick={() => setOpen(true)}>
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
                <th>Tên</th>
                <th className="max-sm:hidden">Mã</th>
                <th className="text-right">Tòa</th>
                <th className="text-right">Phòng</th>
                <th className="max-sm:hidden">Ngày tạo</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {data.map((t) => (
                <tr key={t.id}>
                  <td className="font-medium">{t.name}</td>
                  <td className="text-muted-foreground max-sm:hidden">{t.slug}</td>
                  <td className="text-right tabular-nums">{t.propertyCount}</td>
                  <td className="text-right tabular-nums">{t.roomCount}</td>
                  <td className="text-muted-foreground max-sm:hidden">{formatDateTime(t.createdAt)}</td>
                  <td>{t.isActive ? <Pill tone="green">Hoạt động</Pill> : <Pill tone="red">Tạm ngưng</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Panel>
      )}
      <CreateTenantDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function CreateTenantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const empty: TenantInput = { name: '', slug: '', owner: { email: '', fullName: '', password: '' } };
  const [form, setForm] = useState<TenantInput>(empty);
  const create = useMutation({
    mutationFn: (body: TenantInput) => api('/admin/tenants', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.tenants });
      setForm(empty);
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    create.mutate(form);
  }

  const setOwner = (patch: Partial<TenantInput['owner']>) => setForm((f) => ({ ...f, owner: { ...f.owner, ...patch } }));

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="Thêm khách hàng"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" form="tenant-form" disabled={create.isPending}>
            Tạo
          </Button>
        </>
      }
    >
      <form id="tenant-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={create.error ? errorMessage(create.error) : null} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tên khách hàng">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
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
