import { useTableSort } from '@/components/common/table-sort';
import {
  ROLE_LABELS, resetPasswordSchema, type AdminUserDirectory, type TenantSummary, type UserSummary,
} from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AccountActivity, OnlineBadge } from '@/components/common/account-activity';
import { AppDialog } from '@/components/common/app-dialog';
import { useConfirm } from '@/components/common/confirm';
import { FormError, FormField } from '@/components/common/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { keys } from '@/lib/queries';
import { resumeSync, SESSION_INTERVAL } from '@/lib/sync';
import { useActionMutation } from '@/lib/use-action-mutation';
import { UserDialog } from './UsersPage';

export function AdminUsersPage() {
  const [params, setParams] = useSearchParams();
  const tenants = useQuery({ queryKey: keys.tenants, queryFn: () => api<TenantSummary[]>('/admin/tenants') });
  const selection = params.get('tenantId') ?? tenants.data?.[0]?.id;
  const tenant = tenants.data?.find((item) => item.id === selection);

  return (
    <>
      <PageHeader title="Người dùng" description="Thêm người dùng vào Home đang chọn hoặc tạo Home riêng cho chủ mới."
        actions={<Button asChild variant="outline"><Link to="/admin/tenants?create=1"><Plus /> Tạo Home và tài khoản chủ</Link></Button>} />
      {tenants.error ? <ErrorBlock error={tenants.error} /> : tenants.isLoading ? <LoadingBlock /> : !tenants.data?.length ? (
        <EmptyState title="Chưa có khách hàng" description="Tạo khách hàng cùng tài khoản chủ đầu tư trước."
          action={<Button asChild><Link to="/admin/tenants">Khách hàng</Link></Button>} />
      ) : <>
        <FormField label="Khách hàng">
          <NativeSelect className="w-full sm:max-w-md" value={tenant?.id ?? ''}
            onChange={(event) => setParams({ tenantId: event.target.value })}>
            {!tenant && <NativeSelectOption value="">Chọn khách hàng</NativeSelectOption>}
            {tenants.data.map((item) => (
              <NativeSelectOption key={item.id} value={item.id}>{item.name} · {item.slug}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        {tenant && <Directory key={tenant.id} tenant={tenant} />}
      </>}
    </>
  );
}

const usersPath = (tenantId: string) => `/admin/tenants/${tenantId}/users`;
type AccountAction = 'lock' | 'unlock' | 'delete';

function Directory({ tenant }: { tenant: TenantSummary }) {
  const client = useQueryClient();
  const path = usersPath(tenant.id);
  const queryKey = keys.adminUsers(tenant.id);
  const query = useQuery({
    queryKey, queryFn: ({ signal }) => api<AdminUserDirectory>(path, { signal }),
    ...resumeSync, refetchInterval: SESSION_INTERVAL,
  });
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<UserSummary | 'create' | null>(null);
  const [reset, setReset] = useState<UserSummary | null>(null);
  const { confirm, element } = useConfirm();
  const change = useActionMutation({
    mutationFn: ({ id, action }: { id: string; action: AccountAction }) => action === 'delete'
      ? api(`${path}/${id}`, { method: 'DELETE' })
      : api(`${path}/${id}/active`, { method: 'PATCH', body: { isActive: action === 'unlock' } }),
    onSuccess: async (_, { action }) => {
      await client.invalidateQueries({ queryKey });
      toast.success(action === 'delete' ? 'Đã xóa tài khoản' : action === 'lock' ? 'Đã khóa tài khoản' : 'Đã mở khóa');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const sort = useTableSort(query.data?.users ?? [], {
    'Họ tên': (u) => u.fullName, 'Email': (u) => u.email, 'Vai trò': (u) => ROLE_LABELS[u.role],
    'Trạng thái': (u) => u.isActive, 'Trực tuyến': (u) => u.online, 'Hoạt động gần nhất': (u) => u.lastActiveAt,
  });
  if (query.error) return <ErrorBlock error={query.error} />;
  if (!query.data) return <LoadingBlock />;
  const { users, properties } = query.data;
  const names = new Map(properties.map((property) => [property.id, property.name]));
  const owners = users.filter((user) => user.isActive && user.role === 'owner');
  const lastOwner = (user: UserSummary) => owners.length === 1 && owners[0]?.id === user.id;
  const term = search.trim().toLowerCase();
  const matches = sort.rows.filter((user) => [user.fullName, user.email, ROLE_LABELS[user.role]]
    .some((field) => field.toLowerCase().includes(term)));

  async function confirmAction(user: UserSummary, action: AccountAction) {
    const label = { lock: 'Khóa tài khoản', unlock: 'Mở khóa', delete: 'Xóa tài khoản' }[action];
    const note = action === 'delete' ? 'Tài khoản sẽ bị xóa khỏi danh sách. Lịch sử booking và nhật ký vẫn được giữ.'
      : action === 'lock' ? 'Các phiên đăng nhập hiện tại sẽ hết hiệu lực.' : 'Người dùng có thể đăng nhập lại nếu khách hàng đang hoạt động.';
    const result = await confirm({
      title: `${label}?`, confirmText: label, destructive: action !== 'unlock',
      description: <span className="block space-y-2 wrap-anywhere">
        <strong className="block">{tenant.name} · {user.fullName} · {user.email}</strong>
        <span className="block">{note}</span>
        {action !== 'unlock' && lastOwner(user) && <span className="block text-destructive">
          Đây là tài khoản chủ đầu tư duy nhất còn hoạt động. Bạn có thể thêm chủ mới trong mục Người dùng.
        </span>}
      </span>,
    });
    if (result !== null) change.mutate({ id: user.id, action });
  }

  return (
    <div className="mt-4 space-y-3">
      {element}
      {!tenant.isActive && <p className="text-sm text-destructive">Khách hàng đang tạm ngưng. Các tài khoản chưa thể đăng nhập.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Input className="min-w-44 flex-1" type="search" aria-label="Tìm người dùng" placeholder="Họ tên, email, vai trò…"
          value={search} onChange={(event) => setSearch(event.target.value)} />
        {sort.picker()}
        <Button size="lg" disabled={change.isPending} onClick={() => setEdit('create')}><Plus /> Thêm người dùng</Button>
      </div>
      <Panel>
        {!matches.length ? <EmptyState title={users.length ? 'Không tìm thấy người dùng' : 'Chưa có người dùng'}
          description={users.length ? 'Hãy kiểm tra tên, email hoặc vai trò.' : 'Thêm tài khoản chủ đầu tư để bắt đầu.'} />
          : <ul className="divide-y">
            {matches.map((user) => {
              const temporaryLock = user.lockedUntil && Date.parse(user.lockedUntil) > Date.now();
              const locked = !user.isActive || temporaryLock;
              return (
                <li key={user.id} className="grid min-w-0 gap-3 p-4 text-sm xl:grid-cols-[1fr_auto] xl:items-center">
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2">
                      <b>{user.fullName}</b><Pill>{ROLE_LABELS[user.role]}</Pill>
                      <OnlineBadge online={user.online} />
                      {locked && <Pill tone="red">{user.isActive ? 'Tạm khóa' : 'Đã khóa'}</Pill>}
                    </div>
                    <p>{user.email}</p>
                    {user.role === 'owner' && <p>Tất cả các tòa</p>}
                    {!!user.propertyIds.length && <p>Vận hành · {user.propertyIds.map((id) => names.get(id)).join(', ')}</p>}
                    {!!user.viewPropertyIds.length && <p>Chỉ xem · {user.viewPropertyIds.map((id) => names.get(id)).join(', ')}</p>}
                    <AccountActivity user={user} tenantId={tenant.id} />
                    {temporaryLock && <p className="text-xs text-destructive">Tạm khóa đến {formatDateTime(user.lockedUntil)}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>button]:min-h-11">
                    <Button variant="outline" disabled={change.isPending} onClick={() => setEdit(user)}><Pencil /> Sửa</Button>
                    <Button variant="outline" disabled={change.isPending} onClick={() => confirmAction(user, locked ? 'unlock' : 'lock')}>
                      {locked ? <LockOpen /> : <Lock />}{locked ? 'Mở khóa' : 'Khóa'}
                    </Button>
                    <Button variant="outline" className="col-span-2 max-sm:row-start-2" disabled={change.isPending}
                      onClick={() => setReset(user)}><KeyRound /> Đặt lại mật khẩu</Button>
                    <Button variant="ghost" className="col-span-2 text-destructive" disabled={change.isPending}
                      onClick={() => confirmAction(user, 'delete')}><Trash2 /> Xóa</Button>
                  </div>
                </li>
              );
            })}
          </ul>}
      </Panel>
      {edit && <UserDialog tenant={tenant} properties={properties} employee={edit === 'create' ? undefined : edit}
        lastOwner={edit !== 'create' && lastOwner(edit)} onClose={() => setEdit(null)} />}
      {reset && <ResetPasswordDialog tenant={tenant} user={reset} onClose={() => setReset(null)} />}
    </div>
  );
}

function ResetPasswordDialog({ tenant, user, onClose }: { tenant: TenantSummary; user: UserSummary; onClose: () => void }) {
  const client = useQueryClient();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const parsed = resetPasswordSchema.safeParse({ password });
  const save = useActionMutation({
    mutationFn: () => api(`${usersPath(tenant.id)}/${user.id}/reset-password`, { method: 'POST', body: { password } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.adminUsers(tenant.id) });
      toast.success('Đã đặt lại mật khẩu và kết thúc các phiên đăng nhập cũ');
      onClose();
    },
  });
  const blocked = !parsed.success || password !== repeat || save.isPending;
  return (
    <AppDialog open title="Đặt lại mật khẩu" description={tenant.name} busy={save.isPending} onClose={onClose}
      footer={<>
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Hủy</Button>
        <ActionButton type="submit" form="reset-password" loading={save.isPending} disabled={blocked}>Lưu mật khẩu mới</ActionButton>
      </>}>
      <form id="reset-password" className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) save.mutate();
      }}>
        <p className="wrap-anywhere text-sm font-semibold">{user.fullName} · {user.email}</p>
        <p className="text-sm text-muted-foreground">
          Các phiên đăng nhập cũ sẽ hết hiệu lực. Gửi mật khẩu mới cho người dùng qua kênh riêng.
          {!user.isActive && ' Tài khoản này vẫn bị khóa cho đến khi bạn mở khóa.'}
        </p>
        <FormField label="Mật khẩu mới" hint="Từ 8 đến 128 ký tự">
          <Input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password}
            onChange={(event) => setPassword(event.target.value)} />
        </FormField>
        <FormField label="Nhập lại mật khẩu" error={repeat && password !== repeat ? 'Mật khẩu chưa khớp' : undefined}>
          <Input type="password" autoComplete="new-password" required maxLength={128} value={repeat}
            onChange={(event) => setRepeat(event.target.value)} />
        </FormField>
        <FormError message={save.error && errorMessage(save.error)} />
      </form>
    </AppDialog>
  );
}
