import { Loader2 } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-primary sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-4 animate-spin text-muted-foreground', className)} />;
}

export function LoadingBlock() {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
      <Spinner className="mr-2" /> Đang tải…
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="text-sm font-medium">{title}</div>
      {description && <div className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBlock({ error }: { error: unknown }) {
  return (
    <Alert className="border-rose-400 bg-rose-50 font-medium" variant="destructive">
      <AlertDescription>{error instanceof Error ? error.message : 'Không tải được dữ liệu'}</AlertDescription>
    </Alert>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <Card size="sm" className={cn(tone === 'danger' && 'bg-destructive/5 ring-destructive/30')}>
      <CardContent>
        <div className={cn('text-sm text-muted-foreground', tone === 'danger' && 'text-destructive')}>{label}</div>
        <div className={cn('mt-1 text-xl font-semibold tabular-nums sm:text-2xl', tone === 'danger' && 'text-destructive')}>
          {value}
        </div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

/** Dòng "nhãn: giá trị" trong Panel, bỏ qua giá trị trống. */
export function InfoList({ items }: { items: [string, ReactNode][] }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined && v !== '');
  if (!shown.length) return <div className="px-4 py-3 text-sm text-muted-foreground">Chưa có thông tin.</div>;
  return (
    <dl className="grid gap-x-6 gap-y-2 px-4 py-3 text-sm sm:grid-cols-2">
      {shown.map(([label, v]) => (
        <div key={label} className="flex gap-2">
          <dt className="w-28 shrink-0 text-muted-foreground sm:w-32">{label}</dt>
          <dd className="min-w-0 font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Khung nội dung có tiêu đề: thẻ shadcn không có khoảng đệm trong, phần thân tự trình bày. */
export function Panel({ className, ...props }: ComponentProps<typeof Card>) {
  return <Card className={cn('gap-0 py-0', className)} {...props} />;
}

export function PanelHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
      <div className="min-w-0">
        <h2 className="font-medium">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Bảng đơn giản viết bằng thẻ table/thead/tr gốc, theo kiểu bảng của shadcn; cuộn ngang trên điện thoại. */
export function DataTable({ children }: { children: ReactNode }) {
  return (
    // relative: chữ sr-only (position absolute) trong bảng không làm trang cuộn ngang.
    <div className="relative overflow-x-auto">
      <table className="w-full caption-bottom text-left [&_thead]:bg-muted/70 text-sm [&_tbody_tr]:border-t [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/50 [&_td]:px-3 [&_td]:py-2.5 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th]:h-10 [&_th]:px-3 [&_th]:font-medium [&_th]:whitespace-nowrap [&_th]:text-muted-foreground [&_th:first-child]:pl-4 [&_th:last-child]:pr-4 [&_thead_tr]:border-b">
        {children}
      </table>
    </div>
  );
}

const PILL_TONES = {
  gray: 'bg-muted text-muted-foreground',
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 ring-inset',
  red: 'bg-rose-100 text-rose-900 ring-1 ring-rose-400 ring-inset',
  amber: 'bg-amber-100 text-amber-950 ring-1 ring-amber-400 ring-inset',
  blue: 'bg-blue-50 text-blue-900 ring-1 ring-blue-200 ring-inset',
};

/** Nhãn trạng thái có màu (hoạt động, ngừng, lỗi…). */
export function Pill({ tone = 'gray', children, className }: { tone?: keyof typeof PILL_TONES; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex min-h-6 items-center rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap', PILL_TONES[tone], className)}>
      {children}
    </span>
  );
}
