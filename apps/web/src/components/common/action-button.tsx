import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Spinner } from './page';

/** Giữ nhãn thao tác, thay biểu tượng bằng vòng xoay trong lúc chờ API. */
export function ActionButton({
  loading, disabled, children, className, ...props
}: ComponentProps<typeof Button> & { loading: boolean }) {
  return (
    <Button
      {...props}
      disabled={loading || disabled}
      aria-busy={loading}
      className={cn(className, loading && '[&>svg]:hidden')}
    >
      {loading && <span aria-hidden><Spinner className="text-current" /></span>}
      {children}
    </Button>
  );
}
