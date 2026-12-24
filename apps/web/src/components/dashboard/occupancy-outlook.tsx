import { Link } from 'react-router';
import { formatPercent, formatShortDate, weekday } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface OutlookDay {
  date: string;
  occupied: number;
  free: number;
  total: number;
  rate: number;
}

const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

/**
 * Thang một màu chia bậc, nhạt (ít khách) đến đậm (kín). Bỏ qua khoảng giữa
 * (khoảng 50–70% màu chính) vì ở đó cả chữ trắng lẫn chữ đậm đều dưới 4,5:1.
 */
const STEPS = [
  { below: 0.25, mix: 12, dark: false },
  { below: 0.5, mix: 26, dark: false },
  { below: 0.75, mix: 42, dark: false },
  { below: 1, mix: 74, dark: true },
  { below: Infinity, mix: 92, dark: true },
];

function step(rate: number) {
  return rate > 0 ? STEPS.find((s) => rate < s.below)! : null;
}
const shade = (rate: number) => {
  const s = step(rate);
  return s ? `color-mix(in oklab, var(--primary) ${s.mix}%, var(--card))` : undefined;
};

/** Lịch 4 tuần tới theo tuần: màu theo công suất, số là phòng còn trống. Bấm một ngày để tìm phòng đêm đó. */
export function OccupancyOutlook({ days, today, propertyId }: { days: OutlookDay[]; today: string; propertyId: string }) {
  if (!days.length) return null;
  const lead = (new Date(`${days[0]!.date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const average = days.reduce((sum, d) => sum + d.rate, 0) / days.length;
  const query = (date: string) => `/availability?checkIn=${date}${propertyId ? `&propertyId=${propertyId}` : ''}`;
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground sm:gap-1.5">
        {WEEK.map((name) => <div key={name}>{name}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {Array.from({ length: lead }, (_, i) => <div key={`lead-${i}`} aria-hidden />)}
        {days.map((day, index) => {
          const dark = !!step(day.rate)?.dark;
          const label = `${weekday(day.date)} ${formatShortDate(day.date)}: ${day.occupied}/${day.total} phòng có khách, `
            + (day.free ? `còn ${day.free} phòng trống` : 'hết phòng trống');
          return (
            <Link key={day.date} to={query(day.date)} aria-label={label} title={label}
              className={cn(
                'flex min-h-12 flex-col justify-between rounded-md p-1.5 text-left transition-shadow hover:ring-2 hover:ring-ring/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:min-h-14',
                day.rate > 0 ? '' : 'bg-muted/70',
                dark ? 'text-white' : 'text-foreground',
                day.date === today && 'ring-2 ring-ring',
              )}
              style={{ background: shade(day.rate) }}>
              <span className="text-xs font-medium tabular-nums">
                {index === 0 || day.date.endsWith('-01') ? formatShortDate(day.date) : Number(day.date.slice(8))}
              </span>
              <span className={cn('text-[11px] leading-tight tabular-nums sm:text-xs', !day.rate && 'text-muted-foreground', !day.free && 'font-semibold')}>
                {day.free ? <><span className="max-sm:sr-only">còn </span>{day.free}</> : 'Kín'}
              </span>
            </Link>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span>Công suất trung bình <span className="font-medium text-foreground tabular-nums">{formatPercent(average)}</span></span>
        <span className="flex items-center gap-1.5" aria-hidden>
          Vắng
          {[0, 0.1, 0.3, 0.6, 0.9, 1].map((rate) => (
            <span key={rate} className={cn('size-3.5 rounded-sm', !rate && 'bg-muted/70')} style={{ background: shade(rate) }} />
          ))}
          Kín
        </span>
      </div>
    </div>
  );
}

export function OutlookSkeleton() {
  return (
    <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
      {Array.from({ length: 28 }, (_, i) => <div key={i} className="min-h-12 animate-pulse rounded-md bg-muted sm:min-h-14" />)}
    </div>
  );
}
