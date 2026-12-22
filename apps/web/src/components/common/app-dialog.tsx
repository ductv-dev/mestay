import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/lib/use-mobile';
import { cn } from '@/lib/utils';
import { useBottomSheet } from './use-bottom-sheet';

const SIZES = {
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-3xl',
};

/** Trên điện thoại chỉ cuộn phần nội dung, giữ tiêu đề và nút lưu trong vùng nhìn thấy. */
export function AppDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  busy = false,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  busy?: boolean;
  size?: keyof typeof SIZES;
}) {
  const mobile = useIsMobile();
  const { setSheet, header, scroller, expanded, canToggle, toggle } = useBottomSheet(mobile && open, busy, onClose);

  const body = (
    <div
      ref={scroller}
      className="min-h-0 min-w-0 scroll-py-5 overflow-y-auto overscroll-contain p-4"
      onFocusCapture={(e) => {
        if (mobile && e.target.matches('input:not([type=radio]), textarea, select')) {
          e.target.scrollIntoView({ block: 'nearest' });
        }
      }}
    >
      <fieldset disabled={busy} className="min-w-0">
        {children}
      </fieldset>
    </div>
  );
  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && !busy && onClose()}>
        <SheetContent
          aria-busy={busy}
          showCloseButton={!busy}
          ref={setSheet}
          data-expanded={expanded}
          side="bottom"
          className="app-bottom-sheet gap-0 rounded-t-3xl [&>button]:size-11"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <SheetHeader ref={header} className="shrink-0 touch-none select-none border-b px-4 pt-0 pb-3">
            <button type="button" disabled={!canToggle} aria-expanded={expanded}
              aria-label={expanded ? 'Thu gọn biểu mẫu' : 'Mở rộng biểu mẫu'} onClick={toggle}
              className="mx-auto grid h-6 w-24 place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none">
              <span className="h-1.5 w-12 rounded-full bg-muted-foreground/45" />
            </button>
            <SheetTitle className="pr-12 text-lg font-semibold">{title}</SheetTitle>
            <SheetDescription className={description ? 'pr-12' : 'sr-only'}>
              {description ?? 'Biểu mẫu'}
            </SheetDescription>
          </SheetHeader>
          {body}
          {footer && (
            <SheetFooter className="shrink-0 flex-row flex-wrap justify-end border-t pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&>button]:min-h-11 [&>button]:text-base [&>button[type=submit]]:flex-1">
              {footer}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        aria-busy={busy}
        showCloseButton={!busy}
        className={cn('flex max-h-[90dvh] flex-col gap-0 p-0', SIZES[size])}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b px-4 py-3 pr-12">
          <DialogTitle className="text-base">{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{typeof title === 'string' ? title : 'Hộp thoại'}</DialogDescription>
          )}
        </DialogHeader>
        {body}
        {footer && (
          <DialogFooter className="m-0 flex-row flex-wrap justify-end gap-2 rounded-b-xl border-t bg-muted/50 px-4 py-3">
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
