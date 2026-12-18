import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { ActionButton } from '@/components/common/action-button';
import { FormError, FormField } from '@/components/common/form';
import { InstallAppButton } from '@/components/common/install-app';
import { LoadingBlock } from '@/components/common/page';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);

  if (loading) return <LoadingBlock />;
  if (user) return <Navigate to={user.role === 'super_admin' ? '/admin/tenants' : '/'} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const u = await login({ email, password });
      navigate(u.role === 'super_admin' ? '/admin/tenants' : '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-muted px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/favicon.svg" alt="" className="size-12" />
          <h1 className="mt-3 text-xl font-semibold">MeStay</h1>
          <p className="mt-1 text-sm text-muted-foreground">Quản lý lịch phòng tập trung, chống overbooking</p>
        </div>
        <Card>
          <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <FormError message={error} />
          <FormField label="Email" htmlFor="email">
            <Input disabled={pending} id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </FormField>
          <FormField label="Mật khẩu" htmlFor="password">
            <Input disabled={pending} id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </FormField>
          <ActionButton loading={pending} type="submit" size="lg" className="w-full">
            {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </ActionButton>
        </form>
          </CardContent>
        </Card>
        <InstallAppButton className="mx-auto mt-4 flex min-h-11 text-primary" />
      </div>
    </div>
  );
}
