import type { AuthUser, LoginInput, LoginResponse } from '@mestay/shared';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ConnectionDialog } from '@/components/common/connection-dialog';
import { api, tokenStore } from './api';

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
  const [loading, setLoading] = useState(() => !!tokenStore.get());
  const [failed, setFailed] = useState(false);
  const online = useSyncExternalStore(onlineManager.subscribe, () => onlineManager.isOnline());

  useEffect(() => {
    if (!online) {
      setFailed(false);
      return;
    }
    if (!loading || failed) return;
    let cancelled = false;
    api<AuthUser>('/auth/me')
      .then((currentUser) => {
        if (cancelled) return;
        setUser(currentUser);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        // api() đã xóa token nếu nhận 401. Lỗi mạng không làm mất phiên đăng nhập.
        if (!tokenStore.get()) setLoading(false);
        else setFailed(true);
      });
    return () => { cancelled = true; };
  }, [loading, online, failed]);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    const onUnauthorized = () => {
      setLoading(false);
      setFailed(false);
      setUser(null);
      queryClient.clear();
    };
    window.addEventListener('mestay:unauthorized', onUnauthorized);
    return () => window.removeEventListener('mestay:unauthorized', onUnauthorized);
  }, [queryClient]);

  const login = useCallback(async (input: LoginInput) => {
    const res = await api<LoginResponse>('/auth/login', { method: 'POST', body: input });
    tokenStore.set(res.accessToken);
    setUser(res.user);
    return res.user;
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return (
    <AuthContext.Provider value={value}>
      {children}
      {(!online || failed) && <ConnectionDialog online={online} retry={() => setFailed(false)} />}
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
