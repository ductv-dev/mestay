import type { BookingStatus, ChannelRef } from '@mestay/shared';
import { STATUS_LABELS } from '@mestay/shared';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  gray: 'bg-slate-100 text-slate-700 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};
export type Tone = keyof typeof tones;

export function Badge({ tone = 'gray', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>
      {children}
    </span>
  );
}

/** Kênh bán: chấm màu theo cấu hình kênh + tên kênh. */
export function ChannelBadge({ channel, className }: { channel: ChannelRef | null; className?: string }) {
  if (!channel) return <Badge className={className}>Khóa phòng</Badge>;
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 ring-inset', className)}
    >
      <span className="size-2 rounded-full" style={{ backgroundColor: channel.color }} />
      {channel.name}
    </span>
  );
}

const STATUS_TONES: Record<BookingStatus, Tone> = {
  tentative: 'amber',
  confirmed: 'blue',
  checked_in: 'green',
  checked_out: 'gray',
  cancelled: 'red',
  no_show: 'rose',
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}
