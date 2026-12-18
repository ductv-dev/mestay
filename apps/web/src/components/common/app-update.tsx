import { useIsMutating, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useConfirm } from './confirm';

const entry = document.querySelector('script[type="module"][src]')?.getAttribute('src');

export function AppUpdate() {
  const [dismissed, setDismissed] = useState('');
  const pending = useIsMutating();
  const { confirm, element } = useConfirm();
  const { data } = useQuery({
    queryKey: ['app-version'],
    enabled: import.meta.env.PROD && !!entry,
    queryFn: async () => {
      const res = await fetch('/version.json', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error('Không kiểm tra được phiên bản.');
      const version = await res.json();
      return typeof version.entry === 'string' ? version.entry as string : '';
    },
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: 5 * 60_000,
  });
  if (!data || data === entry || data === dismissed) return null;

  async function update() {
    if (document.querySelector('[role=dialog],[role=alertdialog],[data-unsaved=true]')) {
      toast.info('Hãy hoàn tất các thay đổi trước khi cập nhật.');
      return;
    }
    if (document.querySelector('form') && await confirm({
      title: 'Cập nhật MeStay?',
      description: 'Trang sẽ tải lại. Các nội dung chưa lưu trong biểu mẫu sẽ bị mất.',
      confirmText: 'Tải lại',
    }) === null) return;
    window.location.reload();
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 bg-primary/10 px-2 text-sm">
      {element}
      <span>Có phiên bản mới</span>
      <Button variant="link" className="min-h-11" disabled={pending > 0} onClick={update}>Cập nhật</Button>
      <Button variant="ghost" className="min-h-11" onClick={() => setDismissed(data)}>Để sau</Button>
    </div>
  );
}
