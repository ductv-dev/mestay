import { useEffect, useRef, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/lib/use-mobile';
import { cn } from '@/lib/utils';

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
  const sheet = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!mobile || !open || !viewport) return;
    // Bàn phím trên iOS có thể thu nhỏ vùng nhìn thấy mà không thay đổi 100dvh.
    function resize() {
      if (!sheet.current || !viewport || viewport.scale !== 1) return;
      sheet.current.style.maxHeight = `${viewport.height * 0.93}px`;
      sheet.current.style.bottom = `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`;
    }
    function keepInputVisible() {
      resize();
      if (scroller.current?.contains(document.activeElement)) {
        document.activeElement?.scrollIntoView({ block: 'nearest' });
      }
    }
    resize();
    viewport.addEventListener('resize', keepInputVisible);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', keepInputVisible);
      viewport.removeEventListener('scroll', resize);
    };
  }, [mobile, open]);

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
          ref={sheet}
          side="bottom"
          className="max-h-[93dvh] gap-0 rounded-t-3xl [&>button]:size-11"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <SheetHeader className="shrink-0 border-b px-4 pt-2 pb-3">
            <div aria-hidden className="mx-auto mb-1 h-1 w-10 rounded-full bg-border" />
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
