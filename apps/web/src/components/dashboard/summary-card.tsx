import { ArrowDownRight, ArrowUpRight, CircleHelp, Minus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** Thay đổi so với kỳ trước: `percent` là tỉ lệ thay đổi, `points` là chênh lệch điểm phần trăm. */
export type Delta = { kind: 'percent' | 'points'; value: number | null };

function deltaText({ kind, value }: Delta & { value: number }) {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const amount = Math.abs(value * 100).toFixed(1).replace('.', ',');
  return kind === 'points' ? `${sign}${amount} điểm` : `${sign}${amount}%`;
}

export function DeltaBadge({ delta }: { delta: Delta }) {
  if (delta.value === null) return null;
  const flat = Math.abs(delta.value) < 0.0005;
  const Icon = flat ? Minus : delta.value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn(
      'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums',
      flat ? 'bg-muted text-muted-foreground' : delta.value > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800',
    )}>
      <Icon className="size-3.5" aria-hidden />
      {flat ? 'Không đổi' : deltaText({ ...delta, value: delta.value })}
    </span>
  );
}

export function HelpButton({ label, help }: { label: string; help: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* Vùng bấm 44px trên điện thoại mà biểu tượng không xê dịch. */}
        <button type="button" aria-label={`Giải thích: ${label}`}
          className="-m-3 shrink-0 rounded-full p-3 text-muted-foreground hover:text-foreground lg:m-0 lg:p-0">
          <CircleHelp className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 text-sm leading-relaxed">{help}</PopoverContent>
    </Popover>
  );
}

/** Một chỉ số của kỳ: số lớn, mức thay đổi và số của kỳ trước. */
export function SummaryCard({ label, help, value, sub, delta, previous, previousLabel }: {
  label: string;
  help: string;
  value: string;
  /** Phần phụ nhỏ sau số chính, ví dụ "/ 2.480". */
  sub?: string;
  delta: Delta;
  previous: string;
  previousLabel: string;
}) {
  return (
    <Card className="min-w-0 gap-0 p-4 sm:p-5">
      <div className="flex min-h-5 items-start justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <HelpButton label={label} help={help} />
      </div>
      <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums wrap-anywhere sm:text-2xl">
        {value}
        {sub && <span className="ml-1 text-sm font-normal text-muted-foreground">{sub}</span>}
      </p>
      <div className="mt-1.5 min-h-6"><DeltaBadge delta={delta} /></div>
      <dl className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 border-t pt-3 text-xs sm:text-sm">
        <dt className="text-muted-foreground">{previousLabel}</dt>
        <dd className="tabular-nums">{previous}</dd>
      </dl>
    </Card>
  );
}

export function SummarySkeleton() {
  return <div className="h-44 animate-pulse rounded-xl bg-card ring-1 ring-foreground/10" />;
}
