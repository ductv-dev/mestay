import type { ExtraInfoItem } from '@mestay/shared';
import { Plus, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';

/** Thông tin thêm dạng "tên trường: giá trị" (vd: Bếp: Có, Ban công: Hướng biển). */
export function ExtraInfoEditor({ value, onChange }: { value: ExtraInfoItem[]; onChange: (v: ExtraInfoItem[]) => void }) {
  const update = (i: number, patch: Partial<ExtraInfoItem>) =>
    onChange(value.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium">Thông tin thêm</div>
      {value.map((item, i) => (
        <div key={i} className="flex gap-2">
          <Input className="w-28 sm:w-40" placeholder="Tên (vd: Bếp)" value={item.label} onChange={(e) => update(i, { label: e.target.value })} />
          <Input className="min-w-0 flex-1" placeholder="Giá trị" value={item.value} onChange={(e) => update(i, { value: e.target.value })} />
          <Button type="button" size="icon" variant="ghost" onClick={() => onChange(value.filter((_, idx) => idx !== i))} aria-label="Xóa dòng">
            <X className="size-4" />
          </Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...value, { label: '', value: '' }])}>
        <Plus className="size-3.5" /> Thêm dòng
      </Button>
    </div>
  );
}

/** Bỏ dòng trống trước khi gửi lên API. */
export const cleanExtraInfo = (items: ExtraInfoItem[]) =>
  items.map((i) => ({ label: i.label.trim(), value: i.value.trim() })).filter((i) => i.label);
