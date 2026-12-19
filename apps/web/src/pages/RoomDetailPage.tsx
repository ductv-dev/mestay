import { RENTAL_LABELS, roomUpdateSchema } from '@mestay/shared';
import type { ExtraInfoItem, IcalFeedInput, RoomDetail, RoomListingsInput, RoomUpdate } from '@mestay/shared';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, Copy, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { DeleteRoom } from '@/components/DeleteRoom';
import { cleanExtraInfo, ExtraInfoEditor } from '@/components/ExtraInfoEditor';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { ChannelBadge } from '@/components/common/channel-badge';
import { ChannelIcon } from '@/components/common/channel-icon';
import { AppDialog } from '@/components/common/app-dialog';
import { DataTable, EmptyState, ErrorBlock, InfoList, LoadingBlock, PageHeader, Panel, PanelHeader, Pill } from '@/components/common/page';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { RentalModeField } from '@/components/common/rental-mode';
import { LeaseEditor } from '@/components/LeaseForms';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { ICAL_SYNC_ENABLED } from '@/lib/features';
import { useFormChanged } from '@/lib/form-changes';
import { formatDateTime, formatVND } from '@/lib/format';
import { keys, useChannels, useRoom } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

interface SyncResult {
  feedId: string;
  ok: boolean;
  error?: string;
  events: number;
  created: number;
  updated: number;
  cancelled: number;
  conflicts: number;
}

const WHERE_TO_FIND: Record<string, string> = {
  airbnb: 'Airbnb: Lịch → Cài đặt → Kết nối lịch → Xuất lịch / Nhập lịch',
  booking: 'Booking.com extranet: Giá & Tình trạng phòng trống → Đồng bộ lịch',
  agoda: 'Agoda YCS: Lịch → Đồng bộ lịch (iCal)',
  other: 'Mục đồng bộ lịch / iCal của kênh',
};

export function RoomDetailPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const { data, isLoading, error } = useRoom(id);
  const { data: channels = [] } = useChannels();
  const canEdit = (user.role === 'owner' || user.role === 'manager') && !data?.readOnly;
  const qc = useQueryClient();
  const savingListings = useIsMutating({ mutationKey: keys.roomListings(id) }) > 0;
  const [editing, setEditing] = useState(false);
  const [leasing, setLeasing] = useState(false);
  const [form, setForm] = useState<IcalFeedInput>({ channelId: '', url: '' });
  const [results, setResults] = useState<SyncResult[] | null>(null);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.room(id) }),
      qc.invalidateQueries({ queryKey: keys.properties }),
      qc.invalidateQueries({ queryKey: keys.roomOptions }),
      qc.invalidateQueries({ queryKey: keys.calendar }),
    ]);
  const addFeed = useActionMutation({
    mutationFn: (body: IcalFeedInput) => api(`/rooms/${id}/ical-feeds`, { method: 'POST', body }),
    onSuccess: async () => {
      setForm((f) => ({ ...f, url: '' }));
      await refresh();
    },
  });
  const removeFeed = useActionMutation({
    mutationFn: (feedId: string) => api(`/ical-feeds/${feedId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  const sync = useActionMutation({
    mutationFn: () => api<SyncResult[]>(`/rooms/${id}/sync`, { method: 'POST' }),
    onSuccess: async (r) => {
      setResults(r);
      await Promise.all([
        refresh(),
        qc.invalidateQueries({ queryKey: keys.bookings }),
        qc.invalidateQueries({ queryKey: keys.conflicts }),
      ]);
    },
  });

  if (error) return <ErrorBlock error={error} />;
  if (isLoading || !data) return <LoadingBlock />;

  const roomBusy = savingListings || sync.isPending || addFeed.isPending || removeFeed.isPending;
  const otaChannels = channels.filter((c) => c.enabled && c.isOta);
  const feedChannelId = form.channelId || otaChannels[0]?.id || '';

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (roomBusy || !feedChannelId) return;
    addFeed.mutate({ ...form, channelId: feedChannelId });
  }

  return (
    <>
      <Link to={`/properties/${data.propertyId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-slate-800">
        <ChevronLeft className="size-4" /> {data.propertyName}
      </Link>
      <PageHeader
        title={`Phòng ${data.name}`}
        description={data.isActive ? undefined : 'Phòng đang ngừng hoạt động'}
        actions={
          <>
            {data.rentalMode !== 'daily' && data.isActive && !data.readOnly && (
              <Button onClick={() => setLeasing(true)}>Tạo hợp đồng tháng</Button>
            )}
            {canEdit && (
              <Button variant="outline" disabled={roomBusy} onClick={() => setEditing(true)}>
                <Pencil className="size-4" /> Sửa thông tin phòng
              </Button>
            )}
            {ICAL_SYNC_ENABLED && (
              <Button variant="outline" onClick={() => sync.mutate()} aria-busy={sync.isPending} disabled={roomBusy || data.feeds.length === 0}>
                <RefreshCw className={`size-4 ${sync.isPending ? 'animate-spin' : ''}`} /> Đồng bộ ngay
              </Button>
            )}
          </>
        }
      />

      {leasing && <LeaseEditor defaults={{ roomId: id }} onClose={() => setLeasing(false)} />}
      {(sync.error || removeFeed.error) && <ErrorBlock error={sync.error ?? removeFeed.error} />}
      {results && (
        <div className="mb-4 rounded-md border border-border bg-white px-4 py-3 text-sm">
          {results.map((r) => {
            const feed = data.feeds.find((f) => f.id === r.feedId);
            return (
              <div key={r.feedId}>
                <b>{feed?.channel.name ?? 'Feed'}:</b>{' '}
                {r.ok
                  ? `${r.events} sự kiện · ${r.created} mới · ${r.updated} cập nhật · ${r.cancelled} hủy${r.conflicts ? ` · ⚠️ ${r.conflicts} trùng lịch` : ''}`
                  : `Lỗi: ${r.error}`}
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-6">
        <Panel>
          <PanelHeader title="Thông tin phòng" />
          <InfoList
            items={[
              ['Tầng', data.floor],
              ['Cho thuê', RENTAL_LABELS[data.rentalMode]],
              ['Sức chứa', data.capacity ? `${data.capacity} khách` : null],
              ['Giá gốc / đêm', data.basePrice ? formatVND(data.basePrice) : null],
              ['Tên wifi', data.wifiName],
              ['Mật khẩu wifi', data.wifiPassword],
              ['Mã cửa', data.doorCode],
              ['Máy giặt', data.washerFloor !== null ? `Tầng ${data.washerFloor}` : null],
              ['Máy sấy', data.dryerFloor !== null ? `Tầng ${data.dryerFloor}` : null],
              ['Ghi chú', data.notes],
              ...data.extraInfo.map((i): [string, string] => [i.label, i.value]),
            ]}
          />
        </Panel>

        <ListingsCard key={data.id} busy={roomBusy} room={data} canEdit={canEdit} onSaved={refresh} />

        {ICAL_SYNC_ENABLED && (
          <>
            <Panel>
              <PanelHeader
                title="Xuất lịch MeStay sang các kênh"
                description="Dán link tương ứng vào mục Nhập lịch (Import calendar) của từng kênh. Kênh sẽ tự chặn những ngày phòng đã có khách."
              />
              <div className="divide-y divide-slate-100">
                {otaChannels.map((c) => (
                  <ExportRow
                    key={c.id}
                    label={c.name}
                    url={`${data.exportUrl}?channel=${c.code}`}
                    hint={WHERE_TO_FIND[c.code] ?? WHERE_TO_FIND.other!}
                  />
                ))}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="Nhập lịch từ các kênh vào MeStay"
                description="Dán link Xuất lịch (Export calendar) của từng kênh. Hệ thống tự kéo về vài phút một lần và báo động nếu trùng phòng."
              />
              {canEdit && (
                <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
                  <FormField label="Kênh" className="w-40">
                    <NativeSelect disabled={roomBusy} value={feedChannelId} onChange={(e) => setForm({ ...form, channelId: e.target.value })}>
                      {otaChannels.map((c) => (
                        <NativeSelectOption key={c.id} value={c.id}>
                          {c.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </FormField>
                  <FormField label="Link iCal (.ics)" className="min-w-64 flex-1">
                    <Input disabled={roomBusy} type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" required />
                  </FormField>
                  <ActionButton loading={addFeed.isPending} type="submit" disabled={roomBusy || !feedChannelId}>
                    Thêm
                  </ActionButton>
                  <div className="w-full">
                    <FormError message={addFeed.error ? errorMessage(addFeed.error) : null} />
                  </div>
                </form>
              )}
              {data.feeds.length === 0 ? (
                <EmptyState title="Chưa kết nối kênh nào" />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>Kênh</th>
                      <th>Link</th>
                      <th>Lần đồng bộ cuối</th>
                      <th>Trạng thái</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.feeds.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <ChannelBadge channel={f.channel} />
                        </td>
                        <td className="max-w-xs truncate text-muted-foreground" title={f.url}>
                          {f.url}
                        </td>
                        <td className="whitespace-nowrap text-muted-foreground">{formatDateTime(f.lastSyncedAt)}</td>
                        <td>
                          {f.lastStatus === 'ok' && <Pill tone="green">Ổn định</Pill>}
                          {f.lastStatus === 'never' && <Pill>Chưa đồng bộ</Pill>}
                          {f.lastStatus === 'error' && (
                            <span title={f.lastError ?? ''}>
                              <Pill tone="red">Lỗi</Pill>
                              <div className="mt-1 max-w-xs truncate text-xs text-red-600">{f.lastError}</div>
                            </span>
                          )}
                        </td>
                        <td className="text-right">
                          {canEdit && (
                            <ActionButton
                              loading={removeFeed.isPending && removeFeed.variables === f.id}
                              disabled={roomBusy}
                              size="sm"
                              variant="ghost"
                              onClick={() => window.confirm('Gỡ kết nối kênh này? Booking đã kéo về vẫn được giữ.') && removeFeed.mutate(f.id)}
                              aria-label="Gỡ kết nối"
                            >
                              <Trash2 className="size-4" />
                            </ActionButton>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>
          </>
        )}
        {user.role === 'owner' && <DeleteRoom key={data.id} room={data} disabled={roomBusy} />}
      </div>
      {editing && <RoomEditDialog room={data} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

/** Kênh phòng đang đăng bán: khi có booking, hệ thống nhắc khóa lịch trên các kênh còn lại. */
function ListingsCard({ room, canEdit, onSaved, busy }: { busy: boolean; room: RoomDetail; canEdit: boolean; onSaved: () => Promise<unknown> }) {
  const { data: channels = [], isLoading, error } = useChannels();
  const [editing, setEditing] = useState(false);
  const [initial, setInitial] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, string>>({});
  const save = useActionMutation({
    mutationKey: keys.roomListings(room.id),
    mutationFn: (body: RoomListingsInput) => api(`/rooms/${room.id}/listings`, { method: 'PUT', body }),
    onSuccess: async () => {
      await onSaved();
      setEditing(false);
    },
  });

  const changed = Object.keys(initial).length !== Object.keys(selected).length ||
    Object.entries(selected).some(([id, ref]) => initial[id]?.trim() !== ref.trim());

  function startEdit() {
    const listings = Object.fromEntries(room.listings.map((l) => [l.channel.id, l.listingRef ?? '']));
    setInitial(listings);
    setSelected(listings);
    setEditing(true);
  }

  return (
    <Panel>
      <PanelHeader
        title="Kênh đang đăng bán"
        description="Khi phòng có booking từ một kênh, MeStay nhắc lễ tân khóa ngày trên các kênh còn lại trong danh sách này."
        actions={
          canEdit &&
          !editing && (
            <Button size="sm" variant="outline" disabled={busy || isLoading || !!error} onClick={startEdit}>
              <Pencil className="size-3.5" /> Sửa
            </Button>
          )
        }
      />
      {isLoading && <LoadingBlock />}
      {error && <ErrorBlock error={error} />}
      {!editing ? (
        room.listings.length === 0 ? (
          <EmptyState title="Chưa chọn kênh nào" />
        ) : (
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {room.listings.map((l) =>
              l.listingRef?.startsWith('http') ? (
                <a key={l.channel.id} href={l.listingRef} target="_blank" rel="noreferrer noopener">
                  <ChannelBadge channel={l.channel} className="hover:border-primary" />
                </a>
              ) : (
                <ChannelBadge key={l.channel.id} channel={l.channel} />
              ),
            )}
          </div>
        )
      ) : (
        <div className="space-y-2 px-4 py-3">
          <FormError message={save.error ? errorMessage(save.error) : null} />
          {channels
            .filter((c) => c.enabled)
            .map((c) => {
              const checked = c.id in selected;
              return (
                <div key={c.id} className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <label className="flex min-h-9 items-center gap-2 text-sm sm:w-44">
                    <Checkbox
                      disabled={save.isPending}
                      checked={checked}
                      onCheckedChange={() =>
                        setSelected((s) => {
                          const next = { ...s };
                          if (checked) delete next[c.id];
                          else next[c.id] = '';
                          return next;
                        })
                      }
                    />
                    <ChannelIcon channel={c} />
                    {c.name}
                  </label>
                  {checked && (
                    <Input
                      className="sm:flex-1"
                      aria-label={`Link hoặc mã listing ${c.name}`}
                      placeholder="Link hoặc mã listing (không bắt buộc)"
                      disabled={save.isPending}
                      value={selected[c.id]}
                      onChange={(e) => setSelected((s) => ({ ...s, [c.id]: e.target.value }))}
                    />
                  )}
                </div>
              );
            })}
          <div className="flex gap-2 pt-2">
            <ActionButton
              loading={save.isPending}
              size="sm"
              disabled={!changed || busy}
              onClick={() =>
                save.mutate({
                  listings: Object.entries(selected).map(([channelId, listingRef]) => ({ channelId, listingRef })),
                })
              }
            >
              Lưu
            </ActionButton>
            <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => setEditing(false)}>
              Hủy
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));

function RoomEditDialog({ room, onClose, onSaved }: { room: RoomDetail; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [form, setForm] = useState({
    name: room.name,
    rentalMode: room.rentalMode,
    floor: room.floor?.toString() ?? '',
    capacity: room.capacity?.toString() ?? '',
    basePrice: moneyText(room.basePrice),
    wifiName: room.wifiName ?? '',
    wifiPassword: room.wifiPassword ?? '',
    doorCode: room.doorCode ?? '',
    washerFloor: room.washerFloor?.toString() ?? '',
    dryerFloor: room.dryerFloor?.toString() ?? '',
    notes: room.notes ?? '',
  });
  const [extraInfo, setExtraInfo] = useState<ExtraInfoItem[]>(room.extraInfo);
  const save = useActionMutation({
    mutationFn: (body: RoomUpdate) => api(`/rooms/${room.id}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
  });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  const payload = {
    name: form.name,
    rentalMode: form.rentalMode,
    floor: numOrNull(form.floor),
    capacity: numOrNull(form.capacity),
    basePrice: moneyValue(form.basePrice),
    wifiName: form.wifiName,
    wifiPassword: form.wifiPassword,
    doorCode: form.doorCode,
    washerFloor: numOrNull(form.washerFloor),
    dryerFloor: numOrNull(form.dryerFloor),
    notes: form.notes,
    extraInfo: cleanExtraInfo(extraInfo),
  };
  const changed = useFormChanged(roomUpdateSchema, payload);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (changed && !save.isPending) save.mutate(payload);
  }

  return (
    <AppDialog
      open
      busy={save.isPending}
      onClose={onClose}
      title={`Sửa phòng ${room.name}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Đóng
          </Button>
          <ActionButton loading={save.isPending} type="submit" form="room-form" disabled={!changed}>
            Lưu
          </ActionButton>
        </>
      }
    >
      <form id="room-form" className="space-y-4" onSubmit={onSubmit}>
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Số phòng">
            <Input {...field('name')} required />
          </FormField>
          <FormField label="Tầng">
            <Input type="number" {...field('floor')} />
          </FormField>
          <FormField label="Sức chứa (khách)">
            <Input type="number" min={1} {...field('capacity')} />
          </FormField>
          <RentalModeField value={form.rentalMode} onChange={(rentalMode) => setForm({ ...form, rentalMode })} />
          <FormField label="Giá gốc / đêm">
            <MoneyInput value={form.basePrice} onChange={(v) => setForm((f) => ({ ...f, basePrice: v }))} />
          </FormField>
          <FormField label="Tên wifi">
            <Input {...field('wifiName')} />
          </FormField>
          <FormField label="Mật khẩu wifi">
            <Input {...field('wifiPassword')} />
          </FormField>
          <FormField label="Mã cửa / hộp khóa">
            <Input {...field('doorCode')} />
          </FormField>
          <FormField label="Máy giặt ở tầng">
            <Input type="number" {...field('washerFloor')} />
          </FormField>
          <FormField label="Máy sấy ở tầng">
            <Input type="number" {...field('dryerFloor')} />
          </FormField>
          <FormField label="Ghi chú" className="sm:col-span-3">
            <Textarea rows={2} {...field('notes')} />
          </FormField>
        </div>
        <ExtraInfoEditor value={extraInfo} onChange={setExtraInfo} />
      </form>
    </AppDialog>
  );
}

function ExportRow({ label, url, hint }: { label: string; url: string; hint: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="w-28 shrink-0 text-sm font-medium">{label}</div>
      <div className="min-w-0 flex-1">
        <code className="block truncate rounded bg-muted px-2 py-1 text-xs text-slate-700">{url}</code>
        <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
      </div>
      <Button size="sm" variant="outline" onClick={copy}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? 'Đã chép' : 'Chép link'}
      </Button>
    </div>
  );
}
