import { diffDays, isValidIsoDate } from '@mestay/shared';
import { CalendarRange } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormField } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { QUICK_LABELS, QUICK_PERIODS, rangeLabel, type DateRange, type QuickPeriod } from '@/lib/dashboard';

/** Giới hạn của báo cáo doanh thu (dateRangeQuerySchema). */
const MAX_RANGE_DAYS = 400;

export type Period = { quick: QuickPeriod } | { custom: DateRange };

/** Nút chọn nhanh kỳ báo cáo và ô chọn khoảng ngày tùy ý. */
export function PeriodPicker({ value, range, onChange }: {
  value: Period;
  /** Khoảng đang xem, để điền sẵn khi mở ô tùy chọn. */
  range: DateRange;
  onChange: (period: Period) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(range);
  const days = isValidIsoDate(draft.from) && isValidIsoDate(draft.to) ? diffDays(draft.from, draft.to) : null;
  const error = days === null ? 'Chọn đủ hai ngày'
    : days < 0 ? 'Ngày kết thúc phải từ ngày bắt đầu trở đi'
    : days > MAX_RANGE_DAYS ? `Tối đa ${MAX_RANGE_DAYS} ngày` : null;
  const custom = 'custom' in value;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (error) return;
    onChange({ custom: draft });
    setOpen(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chọn kỳ">
      {QUICK_PERIODS.map((key) => {
        const active = 'quick' in value && value.quick === key;
        return (
          <Button key={key} type="button" size="sm" variant={active ? 'default' : 'outline'} aria-pressed={active}
            className="max-md:h-10" onClick={() => onChange({ quick: key })}>
            {QUICK_LABELS[key]}
          </Button>
        );
      })}
      <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) setDraft(range); }}>
        <PopoverTrigger asChild>
          <Button type="button" size="sm" variant={custom ? 'default' : 'outline'} aria-pressed={custom} className="max-md:h-10">
            <CalendarRange /> {custom ? rangeLabel(value.custom) : 'Tùy chọn'}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-3">
          <form className="grid gap-3" onSubmit={submit}>
            <div className="grid grid-cols-2 gap-2">
              <FormField label="Từ ngày">
                <Input type="date" required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
              </FormField>
              <FormField label="Đến ngày">
                <Input type="date" required min={draft.from} value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
              </FormField>
            </div>
            {error && days !== null && <p className="text-xs text-destructive">{error}</p>}
            <Button type="submit" disabled={!!error}>Xem</Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
