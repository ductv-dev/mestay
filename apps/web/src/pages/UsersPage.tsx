import { ROLE_LABELS, TENANT_ROLES, type TenantRole, type UserInput, type UserSummary } from '@mestay/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { keys, useProperties } from '@/lib/queries';

export function UsersPage() {
  const me = useUser();
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({ queryKey: keys.users, queryFn: () => api<UserSummary[]>('/users') });
  const { data: properties = [] } = useProperties();
  const [open, setOpen] = useState(false);
  const setActive = useMutation({
    mutationFn: (args: { id: string; isActive: boolean }) => api(`/users/${args.id}/active`, { method: 'PATCH', body: { isActive: args.isActive } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.users }),
  });
  const propertyName = (id: string) => properties.find((p) => p.id === id)?.name ?? '';

  return (
    <>
      <PageHeader
        title="Nhân viên"
        description="Quản lý tòa và lễ tân chỉ thấy các tòa được gán."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> Thêm nhân viên
          </Button>
        }
      />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <th>Họ tên</th>
                <th>Vai trò</th>
                <th>Tòa phụ trách</th>
                <th>Đăng nhập gần nhất</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="font-medium">{u.fullName}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td>{ROLE_LABELS[u.role]}</td>
                  <td className="text-slate-600">{u.role === 'owner' ? 'Tất cả' : u.propertyIds.map(propertyName).join(', ')}</td>
                  <td className="text-slate-600">{formatDateTime(u.lastLoginAt)}</td>
                  <td className="text-right">
                    {!u.isActive && <Badge tone="red" className="mr-2">Đã khóa</Badge>}
                    {u.id !== me.id && (
                      <Button size="sm" variant="ghost" onClick={() => setActive.mutate({ id: u.id, isActive: !u.isActive })}>
                        {u.isActive ? 'Khóa' : 'Mở khóa'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      <CreateUserDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: properties = [] } = useProperties();
  const empty = { email: '', fullName: '', password: '', role: 'staff' as TenantRole, propertyIds: [] as string[] };
  const [form, setForm] = useState(empty);
  const create = useMutation({
    mutationFn: (body: UserInput) => api('/users', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.users });
      setForm(empty);
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    create.mutate(form);
  }

  function toggleProperty(id: string) {
    setForm((f) => ({
      ...f,
      propertyIds: f.propertyIds.includes(id) ? f.propertyIds.filter((p) => p !== id) : [...f.propertyIds, id],
    }));
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Thêm nhân viên"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" form="user-form" disabled={create.isPending}>
            Tạo tài khoản
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={create.error ? errorMessage(create.error) : null} />
        <Field label="Họ tên">
          <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
        </Field>
        <Field label="Email đăng nhập">
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </Field>
        <Field label="Mật khẩu" hint="Tối thiểu 8 ký tự. Gửi cho nhân viên qua kênh riêng.">
          <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} />
        </Field>
        <Field label="Vai trò">
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as TenantRole })}>
            {TENANT_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
        {form.role !== 'owner' && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">Tòa phụ trách</legend>
            {properties.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-brand-700" checked={form.propertyIds.includes(p.id)} onChange={() => toggleProperty(p.id)} />
                {p.name}
              </label>
            ))}
          </fieldset>
        )}
      </form>
    </Dialog>
  );
}
