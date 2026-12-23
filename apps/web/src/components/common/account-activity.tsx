import type { LoginHistory, RevokeSessionsInput, UserSession, UserSummary } from '@mestay/shared';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, LogOut, MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage, expireSession, tokenStore } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { loginDevice } from '@/lib/login-device';
import { keys } from '@/lib/queries';
import { resumeSync, SESSION_INTERVAL } from '@/lib/sync';
import { useActionMutation } from '@/lib/use-action-mutation';
import { AppDialog } from './app-dialog';
import { useConfirm } from './confirm';
import { ErrorBlock, LoadingBlock, Pill } from './page';

export function OnlineBadge({ online }: { online: boolean }) {
  return (
    <Pill tone={online ? 'green' : 'gray'} className="gap-1.5">
      <span aria-hidden className={online ? 'size-2 rounded-full bg-emerald-600' : 'size-2 rounded-full bg-slate-400'} />
      {online ? 'Trực tuyến' : 'Ngoại tuyến'}
    </Pill>
  );
}

type ActivityProps = { user: UserSummary; tenantId?: string };

export function AccountActivity({ user, tenantId }: ActivityProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <p className="text-xs text-muted-foreground">
        {user.lastActiveAt ? `Hoạt động gần nhất ${formatDateTime(user.lastActiveAt)}`
          : user.lastLoginAt ? `Đăng nhập gần nhất ${formatDateTime(user.lastLoginAt)}` : 'Chưa đăng nhập'}
      </p>
      <Button variant="link" size="sm" className="px-0 max-md:min-h-11" onClick={() => setOpen(true)}>
        <History /> Lịch sử và thiết bị
      </Button>
      {open && <ActivityDialog user={user} tenantId={tenantId} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ActivityDialog({ user, tenantId, onClose }: ActivityProps & { onClose: () => void }) {
  const [showHistory, setShowHistory] = useState(false);
  const me = useUser();
  const client = useQueryClient();
  const { confirm, element } = useConfirm();
  const path = `${tenantId ? '/admin/tenants/' + tenantId : ''}/users/${user.id}`;
  const directoryKey = tenantId ? keys.adminUsers(tenantId) : keys.users;
  const sessions = useQuery({
    queryKey: [...directoryKey, user.id, 'sessions'],
    queryFn: ({ signal }) => api<UserSession[]>(path + '/sessions', { signal }),
    ...resumeSync, refetchInterval: SESSION_INTERVAL, gcTime: 0,
  });
  const revoke = useActionMutation({
    mutationFn: async (session: UserSession | null) => {
      const body: RevokeSessionsInput = session ? { sessionId: session.id } : { all: true };
      const token = tokenStore.get();
      await api<void>(path + '/revoke-sessions', { method: 'POST', body });
      if (session ? session.current : user.id === me.id) expireSession(token);
    },
    onSuccess: async (_, session) => {
      toast.success(session ? 'Đã kết thúc phiên đăng nhập' : 'Đã đăng xuất tất cả thiết bị');
      await client.invalidateQueries({ queryKey: directoryKey });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  async function askToRevoke(session: UserSession | null) {
    const self = session ? session.current : user.id === me.id;
    const ok = await confirm({
      title: session ? 'Đăng xuất phiên này?' : 'Đăng xuất tất cả thiết bị?',
      confirmText: session ? 'Đăng xuất' : 'Đăng xuất tất cả', destructive: true,
      description: <span className="block space-y-2 wrap-anywhere">
        <strong className="block">{user.fullName} · {user.email}</strong>
        {session && <span className="block">{loginDevice(session.userAgent)} · {session.ip ?? 'Không rõ IP'} · {formatDateTime(session.createdAt)}</span>}
        <span className="block">{self ? 'Bạn sẽ phải đăng nhập lại trên thiết bị này.'
          : session ? 'Những phiên khác vẫn có thể tiếp tục sử dụng MeStay.' : 'Người dùng sẽ phải đăng nhập lại trên mọi thiết bị.'}</span>
      </span>,
    });
    if (ok !== null) revoke.mutate(session);
  }

  return (
    <AppDialog open onClose={onClose} busy={revoke.isPending} size="lg" title="Lịch sử và thiết bị"
      description={<span className="wrap-anywhere">{user.fullName} · {user.email}</span>}>
      {element}
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          <Button variant={showHistory ? 'ghost' : 'outline'} aria-pressed={!showHistory}
            className="min-h-11 gap-1 px-1" onClick={() => setShowHistory(false)}>
            <MonitorSmartphone /> Thiết bị{sessions.data && ` (${sessions.data.length})`}
          </Button>
          <Button variant={showHistory ? 'outline' : 'ghost'} aria-pressed={showHistory}
            className="min-h-11 gap-1 px-1" onClick={() => setShowHistory(true)}>
            <History className="max-sm:hidden" /> Lịch sử đăng nhập
          </Button>
        </div>
        {showHistory ? <LoginAttempts path={path} /> : <>
          <p className="text-muted-foreground">
            Mỗi lần đăng nhập tạo một phiên. Trực tuyến nghĩa là MeStay nhận được hoạt động trong 2 phút gần đây.
          </p>
          {sessions.error ? <ErrorBlock error={sessions.error} /> : !sessions.data ? <LoadingBlock /> : <>
            {sessions.data.length ? <ul className="divide-y rounded-lg border">
              {sessions.data.map((session) => (
                <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{loginDevice(session.userAgent)}</strong>
                      <OnlineBadge online={session.online} />
                      {session.current && <Pill tone="blue">Phiên này</Pill>}
                      {session.supportBy && <Pill tone="amber">Hỗ trợ từ MeStay · {session.supportBy}</Pill>}
                    </div>
                    <p>IP {session.ip ?? 'không rõ'}</p>
                    <p className="text-xs text-muted-foreground">Đăng nhập {formatDateTime(session.createdAt)}</p>
                    <p className="text-xs text-muted-foreground">Hoạt động gần nhất {formatDateTime(session.lastUsedAt)}</p>
                  </div>
                  <Button variant="outline" className="max-md:min-h-11" onClick={() => askToRevoke(session)}>
                    <LogOut /> Đăng xuất
                  </Button>
                </li>
              ))}
            </ul> : <p className="rounded-lg border p-4 text-center text-muted-foreground">Chưa ghi nhận phiên còn hiệu lực.</p>}
            {(sessions.data.length > 0 || user.lastLoginAt) && (
              <Button variant="destructive" className="min-h-11 w-full" onClick={() => askToRevoke(null)}>
                <LogOut /> Đăng xuất tất cả thiết bị
              </Button>
            )}
          </>}
        </>}
      </div>
    </AppDialog>
  );
}

function LoginAttempts({ path }: { path: string }) {
  const history = useInfiniteQuery({
    queryKey: ['login-history', path],
    initialPageParam: null as number | null,
    queryFn: ({ signal, pageParam }) => api<LoginHistory>(path + '/login-history', { signal, query: { before: pageParam } }),
    getNextPageParam: (page) => page.nextBefore,
    gcTime: 0,
  });
  const attempts = history.data?.pages.flatMap((page) => page.attempts) ?? [];
  if (history.isLoading) return <LoadingBlock />;
  return (
    <>
      {history.error && <ErrorBlock error={history.error} />}
      {!history.error && !attempts.length && <p className="text-muted-foreground">Chưa có lượt đăng nhập nào.</p>}
      {!!attempts.length && <ul className="divide-y rounded-lg border">
        {attempts.map((item) => (
          <li key={item.id} className="space-y-1 p-3 wrap-anywhere">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{formatDateTime(item.createdAt)}</strong>
              <Pill tone={item.success ? 'green' : 'red'}>{item.success ? 'Thành công' : 'Thất bại'}</Pill>
            </div>
            <p>{loginDevice(item.userAgent)} · IP {item.ip ?? 'không rõ'}</p>
          </li>
        ))}
      </ul>}
      {history.hasNextPage && <Button variant="outline" className="min-h-11 w-full" disabled={history.isFetching}
        onClick={() => void history.fetchNextPage()}>Xem thêm</Button>}
    </>
  );
}
