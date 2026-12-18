import {
  CHANNEL_ICON_KEYS,
  type ChannelIconKey,
  type SalesChannel,
  type SalesChannelInput,
  type TenantChannel,
} from '@mestay/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { keys, useChannels } from '@/lib/queries';

/** Chủ đầu tư chọn kênh bán đang dùng (hiện trong ô chọn kênh khi tạo booking). */
export function ChannelsPage() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useChannels();
  const [enabled, setEnabled] = useState<Set<string>>(new Set());
  useEffect(() => setEnabled(new Set(data.filter((c) => c.enabled).map((c) => c.id))), [data]);
  const save = useMutation({
    mutationFn: (ids: string[]) =>
      api<TenantChannel[]>('/channels/enabled', { method: 'PUT', body: { enabledChannelIds: ids } }),
    onSuccess: (rows) => qc.setQueryData(keys.channels, rows),
  });
  const dirty = data.some((c) => c.enabled !== enabled.has(c.id));

  return (
    <>
      <PageHeader title="Kênh bán" description="Chọn các kênh bạn đang bán phòng. Danh mục kênh do MeStay quản lý." />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Card>
          <FormError message={save.error ? errorMessage(save.error) : null} />
          <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((c) => (
              <label key={c.id} className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-700"
                  checked={enabled.has(c.id)}
                  onChange={() =>
                    setEnabled((s) => {
                      const next = new Set(s);
                      if (next.has(c.id)) next.delete(c.id);
                      else next.add(c.id);
                      return next;
                    })
                  }
                />
                <span className="size-3 rounded-full" style={{ backgroundColor: c.color }} />
                <span className="font-medium">{c.name}</span>
                {c.isOta && <Badge className="ml-auto">OTA</Badge>}
              </label>
            ))}
          </div>
          <div className="flex justify-end border-t border-slate-100 px-4 py-3">
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate([...enabled])}>
              Lưu
            </Button>
          </div>
        </Card>
      )}
    </>
  );
}

const ICON_LABELS: Record<ChannelIconKey, string> = {
  airbnb: 'Airbnb',
  booking: 'Booking.com',
  agoda: 'Agoda',
  traveloka: 'Traveloka',
  tripcom: 'Trip.com',
  expedia: 'Expedia',
  direct: 'Trực tiếp',
  phone: 'Điện thoại',
  facebook: 'Facebook',
  zalo: 'Zalo',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  google: 'Google',
  agent: 'Cộng tác viên',
  other: 'Khác',
};

/** Quản trị hệ thống: danh mục kênh bán dùng chung cho mọi khách hàng. */
export function AdminChannelsPage() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({
    queryKey: keys.adminChannels,
    queryFn: () => api<SalesChannel[]>('/admin/channels'),
  });
  const empty: SalesChannelInput = { code: '', name: '', iconKey: 'other', color: '#6B7280', isOta: false, sortOrder: 200 };
  const [form, setForm] = useState<SalesChannelInput>(empty);
  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: keys.adminChannels }), qc.invalidateQueries({ queryKey: keys.channels })]);
  const create = useMutation({
    mutationFn: (body: SalesChannelInput) => api('/admin/channels', { method: 'POST', body }),
    onSuccess: async () => {
      setForm(empty);
      await refresh();
    },
  });
  const update = useMutation({
    mutationFn: (args: { id: string; body: Partial<SalesChannel> }) =>
      api(`/admin/channels/${args.id}`, { method: 'PATCH', body: args.body }),
    onSuccess: refresh,
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    create.mutate(form);
  }

  return (
    <>
      <PageHeader title="Kênh bán" description="Danh mục kênh dùng chung. Mã kênh không đổi được sau khi tạo." />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          <Card>
            <Table>
              <thead>
                <tr>
                  <th>Kênh</th>
                  <th>Mã</th>
                  <th>Icon</th>
                  <th>Màu</th>
                  <th>OTA</th>
                  <th>Thứ tự</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className={c.isActive ? '' : 'opacity-50'}>
                    <td className="font-medium">{c.name}</td>
                    <td className="font-mono text-xs">{c.code}</td>
                    <td>{ICON_LABELS[c.iconKey] ?? c.iconKey}</td>
                    <td>
                      <input
                        type="color"
                        value={c.color}
                        onChange={(e) => update.mutate({ id: c.id, body: { color: e.target.value.toUpperCase() } })}
                        className="h-6 w-10 cursor-pointer"
                        aria-label={`Màu ${c.name}`}
                      />
                    </td>
                    <td>{c.isOta ? 'Có' : '—'}</td>
                    <td>{c.sortOrder}</td>
                    <td className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: c.id, body: { isActive: !c.isActive } })}>
                        {c.isActive ? 'Ẩn' : 'Hiện'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>

          <Card>
            <CardHeader title="Thêm kênh" />
            <form onSubmit={onSubmit} className="grid gap-3 p-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <FormError message={create.error ? errorMessage(create.error) : null} />
              </div>
              <Field label="Tên kênh">
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </Field>
              <Field label="Mã (a-z, 0-9)">
                <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })} required />
              </Field>
              <Field label="Icon">
                <Select value={form.iconKey} onChange={(e) => setForm({ ...form, iconKey: e.target.value as ChannelIconKey })}>
                  {CHANNEL_ICON_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {ICON_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Màu">
                <Input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Thứ tự">
                <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
              </Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" className="size-4 accent-brand-700" checked={form.isOta} onChange={(e) => setForm({ ...form, isOta: e.target.checked })} />
                Kênh OTA (có mã đặt phòng)
              </label>
              <div className="sm:col-span-3">
                <Button type="submit" disabled={create.isPending}>
                  <Plus className="size-4" /> Thêm kênh
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
