import { LayoutGrid, List } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useUser } from '@/lib/auth';

const modes = [
  { value: 'list', title: 'Xem dạng danh sách', Icon: List },
  { value: 'grid', title: 'Xem dạng lưới', Icon: LayoutGrid },
] as const;
type Mode = typeof modes[number]['value'];
type Section = 'properties' | 'rooms' | 'leases' | 'bookings' | 'guests';

export function useListView(section: Section) {
  const user = useUser();
  const key = `mestay.view.${user.id}.${section}`;
  const [mode, setMode] = useState<Mode>(() => {
    const fallback = section === 'properties' ? 'grid' : 'list';
    try {
      const saved = localStorage.getItem(key);
      return saved === 'grid' || saved === 'list' ? saved : fallback;
    } catch {
      return fallback;
    }
  });

  function select(value: Mode) {
    setMode(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Vẫn đổi được chế độ khi trình duyệt không cho lưu tùy chọn.
    }
  }

  const toggle = (
    <div role="group" aria-label="Chế độ xem" className="inline-flex shrink-0 rounded-lg bg-card ring-1 ring-border ring-inset">
      {modes.map(({ value, title, Icon }) => (
        <Button key={value} type="button" size="icon" variant={mode === value ? 'default' : 'ghost'}
          className="first:rounded-r-none last:rounded-l-none focus-visible:z-10 max-md:h-[46px] max-md:w-11"
          aria-label={title} title={title} aria-pressed={mode === value} onClick={() => select(value)}>
          <Icon className="size-[18px]" aria-hidden />
        </Button>
      ))}
    </div>
  );
  return { grid: mode === 'grid', toggle };
}

// Ưu tiên hai cột trên điện thoại, cho nhãn dài xuống dòng trong thẻ hẹp.
export const stayGrid = [
  'grid grid-cols-1 gap-2 bg-muted/30 p-2 min-[360px]:grid-cols-2',
  'sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] sm:gap-3 sm:p-4',
  '[&>li]:min-w-0 [&>li]:rounded-xl [&>li]:border [&>li]:bg-card [&>li]:transition-colors [&>li:hover]:border-primary/50',
  'max-sm:[&>li>button]:p-2.5 max-sm:[&_span]:whitespace-normal',
].join(' ');
