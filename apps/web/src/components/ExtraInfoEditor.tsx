import type { ExtraInfoItem } from '@mestay/shared';
import { Plus, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/form';

/** Thông tin thêm dạng "tên trường: giá trị" (vd: Bếp: Có, Ban công: Hướng biển). */
export function ExtraInfoEditor({ value, onChange }: { value: ExtraInfoItem[]; onChange: (v: ExtraInfoItem[]) => void }) {
  const update = (i: number, patch: Partial<ExtraInfoItem>) =>
    onChange(value.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium text-slate-700">Thông tin thêm</div>
      {value.map((item, i) => (
        <div key={i} className="flex gap-2">
          <Input className="w-40" placeholder="Tên (vd: Bếp)" value={item.label} onChange={(e) => update(i, { label: e.target.value })} />
          <Input className="flex-1" placeholder="Giá trị" value={item.value} onChange={(e) => update(i, { value: e.target.value })} />
          <Button size="sm" variant="ghost" onClick={() => onChange(value.filter((_, idx) => idx !== i))} aria-label="Xóa dòng">
            <X className="size-4" />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => onChange([...value, { label: '', value: '' }])}>
        <Plus className="size-3.5" /> Thêm dòng
      </Button>
    </div>
  );
}

/** Bỏ dòng trống trước khi gửi lên API. */
export const cleanExtraInfo = (items: ExtraInfoItem[]) =>
  items.map((i) => ({ label: i.label.trim(), value: i.value.trim() })).filter((i) => i.label);

/** Hiển thị danh sách thông tin dạng nhãn: giá trị, bỏ qua giá trị trống. */
export function InfoList({ items }: { items: [string, string | number | null | undefined][] }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined && v !== '');
  if (!shown.length) return <div className="px-4 py-3 text-sm text-slate-500">Chưa có thông tin.</div>;
  return (
    <dl className="grid gap-x-6 gap-y-2 px-4 py-3 text-sm sm:grid-cols-2">
      {shown.map(([label, v]) => (
        <div key={label} className="flex gap-2">
          <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
          <dd className="min-w-0 font-medium break-words text-slate-800">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
