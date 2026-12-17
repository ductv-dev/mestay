import type { BookingSource, BookingStatus } from '@mestay/shared';
import { SOURCE_LABELS, STATUS_LABELS } from '@mestay/shared';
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

/** Màu của từng kênh, dùng chung cho badge và thanh booking trên lịch. */
export const SOURCE_STYLES: Record<BookingSource, { tone: Tone; bar: string }> = {
  direct: { tone: 'green', bar: 'bg-emerald-500 border-emerald-600 text-white' },
  airbnb: { tone: 'rose', bar: 'bg-rose-500 border-rose-600 text-white' },
  booking: { tone: 'blue', bar: 'bg-sky-600 border-sky-700 text-white' },
  agoda: { tone: 'violet', bar: 'bg-violet-500 border-violet-600 text-white' },
  other: { tone: 'gray', bar: 'bg-slate-500 border-slate-600 text-white' },
};

export function SourceBadge({ source }: { source: BookingSource }) {
  return <Badge tone={SOURCE_STYLES[source].tone}>{SOURCE_LABELS[source]}</Badge>;
}

const STATUS_TONES: Record<BookingStatus, Tone> = {
  confirmed: 'blue',
  checked_in: 'green',
  checked_out: 'gray',
  cancelled: 'red',
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}
