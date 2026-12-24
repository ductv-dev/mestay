import type { AuthUser, LoginInput, LoginResponse } from '@mestay/shared';
import { onlineManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ConnectionDialog } from '@/components/common/connection-dialog';
import { toast } from 'sonner';
import { api, ApiError, restoreSupportReturn, supportReturn, tokenStore } from './api';
import { hideSplash } from './splash';
import { resumeSync, SESSION_INTERVAL } from './sync';

const sessionKey = ['session'] as const;

export function accessScope(user: AuthUser) {
  return JSON.stringify([user.id, user.tenantId, user.role, user.propertyAccess]);
}

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [signedIn, setSignedIn] = useState(() => !!tokenStore.get());
  const online = useSyncExternalStore(onlineManager.subscribe, () => onlineManager.isOnline());
  const session = useQuery({
    queryKey: sessionKey,
    queryFn: () => api<AuthUser>('/auth/me'),
    enabled: signedIn,
    retry: false,
    ...resumeSync,
    staleTime: SESSION_INTERVAL,
    refetchInterval: SESSION_INTERVAL,
  });
  const loading = signedIn && !user;

  useEffect(() => {
    if (!signedIn || !session.data || session.data === user) return;
    if (user && accessScope(user) !== accessScope(session.data)) {
      // Gỡ cả dữ liệu các màn hình đang đóng trước khi hiển thị phạm vi mới.
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== sessionKey[0] });
      queryClient.getMutationCache().clear();
      toast.info('Quyền truy cập đã thay đổi. MeStay đã tải lại dữ liệu.');
    }
    setUser(session.data);
  }, [session.data, user, signedIn, queryClient]);

  const reset = useCallback(() => {
    setUser(null);
    setSignedIn(!!tokenStore.get());
    queryClient.clear();
  }, [queryClient]);

  const logout = useCallback(() => {
    if (supportReturn.get()) {
      void endSupport();
      return;
    }
    // Gửi yêu cầu bằng token hiện tại trước khi xóa trên máy, kể cả khi mất kết nối.
    void api<void>('/auth/logout', { method: 'POST' }).catch((error) => {
      if (!(error instanceof ApiError && error.status === 401)) {
        toast.warning('Đã thoát trên máy này. Chưa xác nhận được việc kết thúc phiên trên máy chủ.');
      }
    });
    tokenStore.clear();
    reset();
  }, [reset]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'mestay.token' || e.key === null) reset();
    };
    window.addEventListener('mestay:unauthorized', reset);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('mestay:unauthorized', reset);
      window.removeEventListener('storage', onStorage);
    };
  }, [reset]);

  const login = useCallback(async (input: LoginInput) => {
    const res = await api<LoginResponse>('/auth/login', { method: 'POST', body: input });
    tokenStore.set(res.accessToken);
    queryClient.setQueryData(sessionKey, res.user);
    setSignedIn(true);
    setUser(res.user);
    return res.user;
  }, [queryClient]);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  // Biết đã đăng nhập hay chưa (hoặc đang mất kết nối) thì bỏ màn chào.
  useEffect(() => {
    if (!loading || !online || session.isError) hideSplash();
  }, [loading, online, session.isError]);
  return (
    <AuthContext.Provider value={value}>
      {children}
      {(!online || (loading && session.isError)) && (
        <ConnectionDialog online={online} retrying={session.isFetching} retry={() => void session.refetch()} />
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider');
  return ctx;
}

/** Người dùng chắc chắn đã đăng nhập (dùng trong các trang đã được bảo vệ). */
export function useUser(): AuthUser {
  const { user } = useAuth();
  if (!user) throw new Error('Chưa đăng nhập');
  return user;
}

/** Bắt đầu phiên hỗ trợ: cất token quản trị và trang để quay lại, rồi mở app bằng tài khoản của khách hàng. */
export function startSupport(accessToken: string, returnPath: string) {
  const adminToken = tokenStore.get();
  if (!adminToken) return;
  supportReturn.set({ token: adminToken, path: returnPath });
  tokenStore.set(accessToken);
  window.location.assign('/');
}

/** Thoát hỗ trợ: kết thúc phiên hỗ trợ trên máy chủ rồi quay lại tài khoản quản trị. */
export async function endSupport() {
  await api<void>('/auth/logout', { method: 'POST' }).catch(() => {});
  if (!restoreSupportReturn()) {
    tokenStore.clear();
    window.location.assign('/login');
  }
}
