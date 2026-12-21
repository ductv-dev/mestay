import { useTableSort } from '@/components/common/table-sort';
import {
  CHANNEL_ICON_KEYS,
  type ChannelIconKey,
  type SalesChannel,
  type SalesChannelInput,
  type TenantChannel,
} from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { ChannelIcon } from '@/components/common/channel-icon';
import { useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { DataTable, ErrorBlock, LoadingBlock, PageHeader, Panel, PanelHeader, Pill, Spinner } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { Checkbox } from '@/components/ui/checkbox';
import { api, errorMessage } from '@/lib/api';
import { keys, useChannels } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

/** Chủ đầu tư chọn kênh bán đang dùng (hiện trong ô chọn kênh khi tạo booking). */
export function ChannelsPage() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useChannels();
  const [draft, setDraft] = useState<Set<string> | null>(null);
  const enabled = draft ?? new Set(data.filter((c) => c.enabled).map((c) => c.id));
  const save = useActionMutation({
    mutationFn: (ids: string[]) =>
      api<TenantChannel[]>('/channels/enabled', { method: 'PUT', body: { enabledChannelIds: ids } }),
    onSuccess: (rows) => {
      qc.setQueryData(keys.channels, rows);
      setDraft(null);
    },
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
        <Panel>
          <FormError message={save.error ? errorMessage(save.error) : null} />
          <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((c) => (
              <label key={c.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted">
                <Checkbox
                  checked={enabled.has(c.id)}
                  disabled={save.isPending}
                  onCheckedChange={() =>
                    setDraft((previous) => {
                      const next = new Set(previous ?? enabled);
                      if (next.has(c.id)) next.delete(c.id);
                      else next.add(c.id);
                      return next;
                    })
                  }
                />
                <ChannelIcon channel={c} size={22} />
                <span className="min-w-0 font-medium wrap-anywhere">{c.name}</span>
                {c.isOta && <Pill className="ml-auto">OTA</Pill>}
              </label>
            ))}
          </div>
          <div className="flex justify-end border-t border-border px-4 py-3">
            <ActionButton loading={save.isPending} data-unsaved={dirty} disabled={!dirty} onClick={() => save.mutate([...enabled])}>
              Lưu
            </ActionButton>
          </div>
        </Panel>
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
  const sort = useTableSort(data, {
    'Kênh': (r) => r.name,
    'Mã': (r) => r.code,
    'Biểu tượng': (r) => r.iconKey,
    'Màu': (r) => r.color,
    'OTA': (r) => r.isOta,
    'Thứ tự': (r) => r.sortOrder,
  });
  const empty: SalesChannelInput = { code: '', name: '', iconKey: 'other', color: '#6B7280', isOta: false, sortOrder: 200 };
  const [form, setForm] = useState<SalesChannelInput>(empty);
  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: keys.adminChannels }), qc.invalidateQueries({ queryKey: keys.channels })]);
  const create = useActionMutation({
    mutationFn: (body: SalesChannelInput) => api('/admin/channels', { method: 'POST', body }),
    onSuccess: async () => {
      setForm(empty);
      await refresh();
    },
  });
  const update = useActionMutation({
    mutationFn: (args: { id: string; body: Partial<SalesChannel> }) =>
      api(`/admin/channels/${args.id}`, { method: 'PATCH', body: args.body }),
    onSuccess: refresh,
  });

  const busy = update.isPending || create.isPending;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!busy) create.mutate(form);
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
          <Panel>
            {update.error && <ErrorBlock error={update.error} />}
            <DataTable>
              <thead>
                <tr>
                  {sort.header('Kênh')}
                  {sort.header('Mã')}
                  {sort.header('Biểu tượng', 'max-sm:hidden')}
                  {sort.header('Màu')}
                  {sort.header('OTA')}
                  {sort.header('Thứ tự', 'max-sm:hidden')}
                  <th />
                </tr>
              </thead>
              <tbody>
                {sort.rows.map((c) => (
                  <tr key={c.id} className={c.isActive ? '' : 'opacity-50'}>
                    <td className="font-medium">
                      <span className="flex items-center gap-2"><ChannelIcon channel={c} /> {c.name}</span>
                    </td>
                    <td className="font-mono text-xs">{c.code}</td>
                    <td className="max-sm:hidden">{ICON_LABELS[c.iconKey] ?? c.iconKey}</td>
                    <td>
                      <input
                        disabled={busy}
                        type="color"
                        value={c.color}
                        onChange={(e) => {
                          const color = e.target.value.toUpperCase();
                          if (!busy && color !== c.color.toUpperCase()) update.mutate({ id: c.id, body: { color } });
                        }}
                        className="h-6 w-10 cursor-pointer"
                        aria-label={`Màu ${c.name}`}
                      />
                      {update.isPending && update.variables.id === c.id && update.variables.body.color && <Spinner className="ml-1 inline" />}
                    </td>
                    <td>{c.isOta ? 'Có' : '—'}</td>
                    <td className="max-sm:hidden">{c.sortOrder}</td>
                    <td className="text-right">
                      <ActionButton loading={update.isPending && update.variables.id === c.id && update.variables.body.isActive !== undefined} size="sm" disabled={busy} variant="ghost" onClick={() => update.mutate({ id: c.id, body: { isActive: !c.isActive } })}>
                        {c.isActive ? 'Ẩn' : 'Hiện'}
                      </ActionButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </Panel>

          <Panel>
            <PanelHeader title="Thêm kênh" />
            <form onSubmit={onSubmit}>
              <fieldset disabled={busy} className="grid gap-3 p-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <FormError message={create.error ? errorMessage(create.error) : null} />
                </div>
                <FormField label="Tên kênh">
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </FormField>
                <FormField label="Mã (a-z, 0-9)">
                  <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })} required />
                </FormField>
                <FormField label="Biểu tượng" htmlFor="channel-icon">
                  <div className="flex min-w-0 items-center gap-2">
                    <ChannelIcon channel={form} size={22} />
                    <NativeSelect id="channel-icon" className="min-w-0 flex-1" value={form.iconKey} onChange={(e) => setForm({ ...form, iconKey: e.target.value as ChannelIconKey })}>
                      {CHANNEL_ICON_KEYS.map((k) => (
                        <NativeSelectOption key={k} value={k}>
                          {ICON_LABELS[k]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                </FormField>
                <FormField label="Màu">
                  <Input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value.toUpperCase() })} />
                </FormField>
                <FormField label="Thứ tự">
                  <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
                </FormField>
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <Checkbox checked={form.isOta} onCheckedChange={(v) => setForm({ ...form, isOta: v === true })} />
                  Kênh OTA (có mã đặt phòng)
                </label>
                <div className="sm:col-span-3">
                  <ActionButton loading={create.isPending} type="submit" disabled={busy}>
                    <Plus className="size-4" /> Thêm kênh
                  </ActionButton>
                </div>
              </fieldset>
            </form>
          </Panel>
        </div>
      )}
    </>
  );
}
