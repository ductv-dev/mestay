import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { compactVND, niceTicks } from '@/lib/dashboard';
import { formatDate, formatShortDate, formatVND, weekday } from '@/lib/format';

export interface ChartDay {
  date: string;
  revenue: number;
  roomNights: number;
}

const HEIGHT = 240;
/** Bề rộng ô số liệu khi rê chuột (w-56). */
const TIP_WIDTH = 224;
const PAD = { top: 20, right: 8, bottom: 26, left: 46 };
const CURRENT = 'var(--primary)';
const PREVIOUS = 'var(--chart-3)';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Doanh thu từng ngày của kỳ đang xem (nét liền) và kỳ trước (nét đứt), ghép theo thứ tự ngày.
 * Rê chuột hoặc chạm để xem số của từng ngày.
 */
export function RevenueChart({ current, previous, today, currentLabel, previousLabel }: {
  current: ChartDay[];
  previous: ChartDay[];
  today: string;
  currentLabel: string;
  previousLabel: string;
}) {
  const [ref, width] = useWidth();
  const [hover, setActive] = useState<number | null>(null);
  const gradient = `revenue-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const n = current.length;
  // Ngày đang chọn có thể vượt quá kỳ mới ngắn hơn (đổi kỳ khi vẫn giữ chạm).
  const active = hover !== null && hover < n ? hover : null;
  const prev = previous.slice(0, n);
  const plotW = Math.max(width - PAD.left - PAD.right, 1);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const max = Math.max(0, ...current.map((d) => d.revenue), ...prev.map((d) => d.revenue));
  const ticks = niceTicks(max);
  const yMax = ticks.at(-1) || 1;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (value: number) => PAD.top + plotH - (value / yMax) * plotH;
  const line = (days: ChartDay[]) => days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.revenue).toFixed(1)}`).join('');
  const bottom = PAD.top + plotH;
  const area = n > 1 ? `${line(current)}L${x(n - 1).toFixed(1)},${bottom}L${x(0).toFixed(1)},${bottom}Z` : '';

  const labelCount = Math.max(2, Math.min(7, Math.floor(plotW / 72)));
  const labelIndexes = n <= 1 ? [0] : [...new Set(Array.from({ length: labelCount }, (_, k) => Math.round((k * (n - 1)) / (labelCount - 1))))];
  const todayIndex = current.findIndex((d) => d.date === today);
  const total = (days: ChartDay[]) => days.reduce((sum, d) => sum + d.revenue, 0);

  function point(event: PointerEvent<SVGSVGElement>) {
    if (!n) return;
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const index = n <= 1 ? 0 : Math.round(((left - PAD.left) / plotW) * (n - 1));
    setActive(Math.min(Math.max(index, 0), n - 1));
  }

  const day = active === null ? null : current[active];
  const before = active === null ? null : prev[active];
  // Đặt ô số liệu bên phải hoặc trái đường dọc, không cho tràn khỏi khung.
  const tipX = active === null ? 0
    : Math.min(Math.max(x(active) < width / 2 ? x(active) + 12 : x(active) - 12 - TIP_WIDTH, 0), Math.max(width - TIP_WIDTH, 0));

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={HEIGHT} className="block touch-pan-y select-none"
          role="img" aria-label={`Doanh thu theo ngày. ${currentLabel}: ${formatVND(total(current))}. ${previousLabel}: ${formatVND(total(prev))}.`}
          onPointerMove={point} onPointerDown={point}
          // Chạm trên điện thoại: giữ số của ngày vừa chạm, không ẩn khi nhấc tay.
          onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}>
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={CURRENT} stopOpacity={0.14} />
              <stop offset="100%" stopColor={CURRENT} stopOpacity={0} />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" />
              <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {compactVND(tick)}
              </text>
            </g>
          ))}
          {labelIndexes.map((i, k) => (
            <text key={i} x={x(i)} y={HEIGHT - 6} className="fill-muted-foreground text-[11px] tabular-nums"
              textAnchor={n <= 1 ? 'middle' : k === 0 ? 'start' : k === labelIndexes.length - 1 ? 'end' : 'middle'}>
              {formatShortDate(current[i]!.date)}
            </text>
          ))}
          {todayIndex >= 0 && n > 1 && (
            <g className="text-muted-foreground">
              <line x1={x(todayIndex)} x2={x(todayIndex)} y1={PAD.top - 4} y2={bottom} stroke="currentColor" strokeDasharray="2 3" />
              <text x={x(todayIndex)} y={PAD.top - 8} textAnchor={x(todayIndex) > width - 40 ? 'end' : x(todayIndex) < PAD.left + 30 ? 'start' : 'middle'}
                className="fill-muted-foreground text-[11px]">Hôm nay</text>
            </g>
          )}
          {area && <path d={area} fill={`url(#${gradient})`} />}
          {prev.length > 1 && <path d={line(prev)} fill="none" stroke={PREVIOUS} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" />}
          {n > 1 && <path d={line(current)} fill="none" stroke={CURRENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {n === 1 && <circle cx={x(0)} cy={y(current[0]!.revenue)} r={4} fill={CURRENT} />}
          {active !== null && (
            <g pointerEvents="none">
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={bottom} stroke="var(--foreground)" strokeOpacity={0.25} />
              {before && <circle cx={x(active)} cy={y(before.revenue)} r={4} fill={PREVIOUS} stroke="var(--card)" strokeWidth={2} />}
              <circle cx={x(active)} cy={y(current[active]!.revenue)} r={4.5} fill={CURRENT} stroke="var(--card)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {width === 0 && <div style={{ height: HEIGHT }} />}
      {max === 0 && width > 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted-foreground">
          Chưa có doanh thu trong kỳ này
        </p>
      )}
      {day && (
        <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-lg border bg-popover p-2.5 text-xs shadow-md"
          style={{ left: tipX, width: TIP_WIDTH }}>
          <div className="mb-1.5 font-medium">{weekday(day.date)} {formatDate(day.date)}</div>
          <TipRow swatch={<span className="h-0.5 w-4 rounded-full" style={{ background: CURRENT }} />}
            label={currentLabel} value={formatVND(day.revenue)} />
          <div className="pl-6 text-muted-foreground">{day.roomNights} đêm phòng</div>
          {before && (
            <TipRow swatch={<span className="w-4 border-t-2 border-dashed" style={{ borderColor: PREVIOUS }} />}
              label={`${weekday(before.date)} ${formatShortDate(before.date)}`} value={formatVND(before.revenue)} />
          )}
        </div>
      )}
    </div>
  );
}

function TipRow({ swatch, label, value }: { swatch: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      <span className="flex w-4 shrink-0 items-center">{swatch}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

/** Chú thích hai đường của biểu đồ. */
export function RevenueLegend({ currentLabel, previousLabel }: { currentLabel: string; previousLabel: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-2"><span className="h-0.5 w-5 rounded-full" style={{ background: CURRENT }} />{currentLabel}</span>
      <span className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed" style={{ borderColor: PREVIOUS }} />{previousLabel}</span>
    </div>
  );
}
