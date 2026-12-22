import { useTableSort } from '@/components/common/table-sort';
import {
  ROLE_LABELS, TENANT_ROLES, adminUserInputSchema, adminUserUpdateSchema, userInputSchema, userUpdateSchema,
  type AdminUserUpdate, type PropertyAccess, type TenantRole, type UserInput, type UserSummary,
} from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { AppDialog } from '@/components/common/app-dialog';
import { AccountActivity, OnlineBadge } from '@/components/common/account-activity';
import { FormError, FormField } from '@/components/common/form';
import { ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { ActionButton } from '@/components/common/action-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { useFormChanged } from '@/lib/form-changes';
import { resumeSync, SESSION_INTERVAL } from '@/lib/sync';
import { keys, useProperties } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

export function UsersPage() {
  const me = useUser();
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({
    queryKey: keys.users, queryFn: ({ signal }) => api<UserSummary[]>('/users', { signal }),
    ...resumeSync, refetchInterval: SESSION_INTERVAL,
  });
  const sort = useTableSort(data, {
    'Họ tên': (u) => u.fullName, 'Email': (u) => u.email, 'Vai trò': (u) => ROLE_LABELS[u.role],
    'Trạng thái': (u) => u.isActive, 'Trực tuyến': (u) => u.online, 'Hoạt động gần nhất': (u) => u.lastActiveAt,
  });
  const properties = useProperties();
  const [dialog, setDialog] = useState<UserSummary | 'create' | null>(null);
  const setActive = useActionMutation({
    mutationFn: (args: { id: string; isActive: boolean }) =>
      api(`/users/${args.id}/active`, { method: 'PATCH', body: { isActive: args.isActive } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.users }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const names = new Map(properties.data?.map((p) => [p.id, p.name]));
  const propertyName = (id: string) => names.get(id) ?? 'Tòa không còn trong danh sách';

  return (
    <>
      <PageHeader
        title="Nhân viên"
        description="Quản lý tòa và lễ tân chỉ thấy các tòa được gán."
        actions={<>
          {sort.picker()}
          <Button className="max-md:min-h-11" disabled={isLoading || properties.isLoading || setActive.isPending} onClick={() => setDialog('create')}>
            <Plus /> Thêm nhân viên
          </Button>
        </>}
      />
      {error || properties.error ? (
        <ErrorBlock error={error ?? properties.error} />
      ) : isLoading || properties.isLoading ? (
        <LoadingBlock />
      ) : (
        <Panel>
          <ul className="divide-y">
            {sort.rows.map((u) => (
              <li key={u.id} className="grid min-w-0 gap-3 p-4 text-sm lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center">
                <div className="min-w-0 wrap-anywhere">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{u.fullName}</span>
                    <Pill>{ROLE_LABELS[u.role]}</Pill>
                    <OnlineBadge online={u.online} />
                    {!u.isActive && <Pill tone="red">Đã khóa</Pill>}
                  </div>
                  <div className="mt-1 text-muted-foreground">{u.email}</div>
                  <AccountActivity user={u} />
                </div>
                <div className="space-y-1.5 wrap-anywhere">
                  {u.role === 'owner' && 'Tất cả các tòa'}
                  {u.propertyIds.length > 0 && (
                    <div><Pill tone="green" className="mr-2">Vận hành</Pill>{u.propertyIds.map(propertyName).join(', ')}</div>
                  )}
                  {u.viewPropertyIds.length > 0 && (
                    <div><Pill tone="blue" className="mr-2">Chỉ xem</Pill>{u.viewPropertyIds.map(propertyName).join(', ')}</div>
                  )}
                </div>
                {u.id !== me.id && (
                  <div className="flex gap-2 lg:justify-end">
                    {(u.role === 'manager' || u.role === 'staff') && (
                      <Button variant="outline" className="max-md:min-h-11 max-md:flex-1" disabled={setActive.isPending} onClick={() => setDialog(u)}>
                        <Pencil /> Sửa và phân tòa
                      </Button>
                    )}
                    <ActionButton
                      loading={setActive.isPending && setActive.variables.id === u.id}
                      variant="ghost"
                      className="max-md:min-h-11"
                      disabled={setActive.isPending}
                      onClick={() => setActive.mutate({ id: u.id, isActive: !u.isActive })}
                    >
                      {u.isActive ? 'Khóa' : 'Mở khóa'}
                    </ActionButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {dialog && <UserDialog properties={properties.data ?? []} employee={dialog === 'create' ? undefined : dialog} onClose={() => setDialog(null)} />}
    </>
  );
}

export function UserDialog({ employee, onClose, properties, tenant, lastOwner }: {
  employee?: UserSummary;
  onClose: () => void;
  properties: { id: string; name: string }[];
  tenant?: { id: string; name: string };
  lastOwner?: boolean;
}) {
  const qc = useQueryClient();
  const path = tenant ? `/admin/tenants/${tenant.id}/users` : '/users';
  const updateSchema = tenant ? adminUserUpdateSchema : userUpdateSchema;
  const [form, setForm] = useState(() => ({
    fullName: employee?.fullName ?? '',
    email: employee?.email ?? '',
    role: (employee?.role ?? (tenant && !properties.length ? 'owner' : 'staff')) as TenantRole,
    propertyIds: employee?.propertyIds ?? [],
    viewPropertyIds: employee?.viewPropertyIds ?? [],
  }));
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string>();
  const save = useActionMutation({
    mutationFn: (body: UserInput | AdminUserUpdate) => employee
      ? api(`${path}/${employee.id}`, { method: 'PATCH', body })
      : api(path, { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: tenant ? keys.adminUsers(tenant.id) : keys.users });
      toast.success(employee ? 'Đã cập nhật tài khoản' : 'Đã tạo tài khoản');
      onClose();
    },
  });

  const fields = form.role === 'owner' ? { ...form, propertyIds: [], viewPropertyIds: [] } : form;
  const changed = useFormChanged(updateSchema, fields);
  const missingProperty = form.role !== 'owner' && !form.propertyIds.length && !form.viewPropertyIds.length;
  const canSubmit = !missingProperty && (!employee || changed);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending || !canSubmit) return;
    const result = employee
      ? updateSchema.safeParse(fields)
      : (tenant ? adminUserInputSchema : userInputSchema).safeParse({ ...fields, password });
    if (!result.success) {
      setValidationError(result.error.issues[0]?.message);
      return;
    }
    setValidationError(undefined);
    save.mutate(result.data);
  }

  function setAccess(id: string, access: '' | PropertyAccess) {
    setForm((f) => {
      const propertyIds = f.propertyIds.filter((p) => p !== id);
      const viewPropertyIds = f.viewPropertyIds.filter((p) => p !== id);
      if (access === 'edit') propertyIds.push(id);
      if (access === 'view') viewPropertyIds.push(id);
      return { ...f, propertyIds, viewPropertyIds };
    });
  }

  return (
    <AppDialog
      open
      busy={save.isPending}
      onClose={onClose}
      title={tenant ? (employee ? 'Sửa người dùng' : 'Thêm người dùng') : (employee ? 'Sửa nhân viên' : 'Thêm nhân viên')}
      description={tenant?.name}
      footer={
        <>
          <FormError message={validationError ?? (save.error ? errorMessage(save.error) : null)} />
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Đóng</Button>
          <ActionButton loading={save.isPending} type="submit" form="user-form" disabled={!canSubmit}>
            {save.isPending ? 'Đang lưu…' : employee ? 'Lưu thay đổi' : 'Tạo tài khoản'}
          </ActionButton>
        </>
      }
    >
      <form id="user-form" onSubmit={onSubmit} className="space-y-4">
        <FormField label="Họ tên">
          <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
        </FormField>
        <FormField label="Email đăng nhập">
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </FormField>
        {!employee && (
          <FormField label="Mật khẩu" hint="Tối thiểu 8 ký tự. Gửi cho nhân viên qua kênh riêng.">
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </FormField>
        )}
        <FormField label="Vai trò">
          <NativeSelect value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as TenantRole })}>
            {TENANT_ROLES.filter((r) => tenant || !employee || r !== 'owner').map((r) => (
              <NativeSelectOption key={r} value={r}>{ROLE_LABELS[r]}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        {form.role === 'owner' && <p className="text-sm text-muted-foreground">Chủ đầu tư có toàn quyền trên mọi tòa của khách hàng này.</p>}
        {lastOwner && form.role !== 'owner' && (
          <p className="text-sm text-destructive">Sau khi đổi vai trò, khách hàng sẽ không còn chủ đầu tư đang hoạt động.</p>
        )}
        {form.role !== 'owner' && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Tòa phụ trách</legend>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Chọn ít nhất một tòa. <b>Chỉ xem</b> cho phép xem doanh thu và xuất hóa đơn đã lập.
              {' '}<b>Vận hành</b> cho phép cả quản lý và lễ tân sửa số điện giữa hai kỳ, thu tiền và hoàn tác khoản thu.
              Chỉ chủ đầu tư xem được bảng đối soát thu tiền.
            </p>
            {!properties.length && <p className="text-sm">Hãy thêm tòa trước khi phân công nhân viên.</p>}
            <div className="divide-y">
              {properties.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <label htmlFor={`grant-${p.id}`} className="min-w-0 wrap-anywhere">{p.name}</label>
                  <NativeSelect
                    id={`grant-${p.id}`}
                    className="w-36 shrink-0"
                    value={form.propertyIds.includes(p.id) ? 'edit' : form.viewPropertyIds.includes(p.id) ? 'view' : ''}
                    onChange={(e) => setAccess(p.id, e.target.value as '' | PropertyAccess)}
                  >
                    <NativeSelectOption value="">Không</NativeSelectOption>
                    <NativeSelectOption value="edit">Vận hành</NativeSelectOption>
                    <NativeSelectOption value="view">Chỉ xem</NativeSelectOption>
                  </NativeSelect>
                </div>
              ))}
            </div>
          </fieldset>
        )}
      </form>
    </AppDialog>
  );
}
