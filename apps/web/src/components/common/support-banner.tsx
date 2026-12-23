import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { endSupport, useUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';

/** Đang đăng nhập thay để hỗ trợ: luôn hiện trên cùng để quản trị viên không quên mình đang thao tác thay khách. */
export function SupportBanner() {
  const user = useUser();
  const [leaving, setLeaving] = useState(false);
  const support = user.impersonation;
  if (!support) return null;
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-rose-800 bg-rose-700 px-3 py-2 text-sm text-white sm:px-6 lg:px-8">
      <ShieldAlert className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <strong>{support.by}</strong> đang đăng nhập thay <strong>{user.fullName}</strong>
        {user.tenantName ? <> ({user.tenantName})</> : null} để hỗ trợ, đến {formatDateTime(support.expiresAt)}.        <span className="max-sm:hidden"> Mọi thao tác được ghi nhật ký kèm tên bạn.</span>
      </span>
      <Button size="sm" variant="secondary" className="max-sm:min-h-10" disabled={leaving}
        onClick={() => { setLeaving(true); void endSupport(); }}>
        Thoát hỗ trợ
      </Button>
    </div>
  );
}
