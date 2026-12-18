import { WifiOff } from 'lucide-react';
import { ActionButton } from '@/components/common/action-button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

/** Giữ biểu mẫu đang nhập trong bộ nhớ, chặn cả bàn phím và thao tác chạm khi mất mạng. */
export function ConnectionDialog({ online, retry, retrying }: { online: boolean; retrying: boolean; retry: () => void }) {
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="z-[100] h-dvh max-w-none content-center justify-items-center rounded-none bg-background px-6 text-center sm:max-w-none"
      >
        <div className="rounded-full bg-primary/10 p-4 text-primary">
          <WifiOff className="size-7" />
        </div>
        <DialogTitle className="text-xl">{online ? 'Không kết nối được với MeStay' : 'Mất kết nối'}</DialogTitle>
        <DialogDescription className="max-w-xs">
          {online
            ? 'Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại.'
            : 'Bạn có thể xem lịch phòng và lưu booking khi có mạng trở lại. MeStay sẽ tự kết nối lại.'}
        </DialogDescription>
        {online && <ActionButton loading={retrying} className="min-h-11 px-6" onClick={retry}>Thử lại</ActionButton>}
      </DialogContent>
    </Dialog>
  );
}
