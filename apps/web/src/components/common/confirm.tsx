import { useState, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';

interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmText?: string;
  destructive?: boolean;
  /** Hiện ô nhập lý do; 'required' thì phải nhập mới bấm được nút xác nhận. */
  reason?: boolean | 'required';
}

/**
 * Hộp xác nhận thay cho window.confirm/prompt (dễ dùng trên điện thoại).
 * const { confirm, element } = useConfirm(); ... const r = await confirm({...}); r === null là bấm hủy.
 */
export function useConfirm() {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [reason, setReason] = useState('');

  const confirm = (opts: ConfirmOptions) =>
    new Promise<string | null>((resolve) => {
      setReason('');
      setState({ ...opts, resolve });
    });

  const close = (value: string | null) => {
    state?.resolve(value);
    setState(null);
  };

  const element = (
    <AlertDialog open={!!state} onOpenChange={(o) => !o && close(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{state?.title}</AlertDialogTitle>
          {state?.description && <AlertDialogDescription>{state.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {state?.reason && (
          <Textarea rows={2} maxLength={500} placeholder={state.reason === 'required' ? 'Lý do' : 'Lý do (không bắt buộc)'}
            aria-label="Lý do" value={reason} onChange={(e) => setReason(e.target.value)} />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Thôi</AlertDialogCancel>
          <AlertDialogAction
            variant={state?.destructive ? 'destructive' : 'default'}
            disabled={state?.reason === 'required' && !reason.trim()}
            onClick={() => close(reason.trim())}
          >
            {state?.confirmText ?? 'Đồng ý'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirm, element };
}
