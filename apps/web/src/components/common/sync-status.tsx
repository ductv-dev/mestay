import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useRef, useState, type TouchEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const time = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', timeStyle: 'medium' });

export function SyncStatus({ query, compact = false }: {
  query: Pick<UseQueryResult, 'dataUpdatedAt' | 'isFetching' | 'isError' | 'refetch'>;
  compact?: boolean;
}) {
  const { dataUpdatedAt, isFetching, isError } = query;
  return (
    <div className={cn('flex items-center text-xs text-muted-foreground', !compact && 'mb-2 justify-between gap-2')}>
      <span className={cn(isError && 'text-destructive')}>
        {isError && 'Lỗi đồng bộ. '}
        {dataUpdatedAt ? (
          <>
            <span className={compact ? 'max-md:sr-only' : undefined}>Đồng bộ lúc </span>
            {time.format(dataUpdatedAt)}
          </>
        ) : isFetching && 'Đang đồng bộ…'}
      </span>
      <Button variant="ghost" className="min-h-11 min-w-11 text-primary" aria-busy={isFetching} disabled={isFetching} onClick={() => void query.refetch({ cancelRefetch: false })}>
        <RefreshCw className={cn(isFetching && 'animate-spin')} />
        <span className={compact ? 'max-md:sr-only' : undefined}>Làm mới</span>
      </Button>
    </div>
  );
}

/** Chỉ nhận động tác kéo dọc từ đầu trang, kể cả khi lịch có vùng cuộn riêng. */
export function usePullToRefresh() {
  const client = useQueryClient();
  const start = useRef<Pick<Touch, 'clientX' | 'clientY'> | null>(null);
  const [ready, setReady] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  function cancel() {
    start.current = null;
    setReady(false);
  }

  function onTouchStart(e: TouchEvent<HTMLElement>) {
    cancel();
    if (refreshing || e.touches.length !== 1 || !(e.target instanceof HTMLElement)) return;
    if (e.target.closest('input,textarea,select,[role=dialog],[data-no-pull]')) return;
    for (let node: HTMLElement | null = e.target; node; node = node.parentElement) {
      if (node.scrollTop > 0) return;
      if (node === e.currentTarget) break;
    }
    start.current = e.touches[0]!;
  }

  function onTouchMove(e: TouchEvent<HTMLElement>) {
    if (!start.current || e.touches.length !== 1) return cancel();
    const point = e.touches[0]!;
    const dy = point.clientY - start.current.clientY;
    if (dy < -5 || Math.abs(point.clientX - start.current.clientX) > 30) {
      cancel();
      return;
    }
    setReady(dy >= 80);
  }

  function onTouchEnd() {
    if (ready && start.current && !refreshing) {
      setRefreshing(true);
      void client.refetchQueries({ type: 'active' }, { cancelRefetch: false }).finally(() => setRefreshing(false));
    }
    cancel();
  }

  return { ready, refreshing, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: cancel } };
}
