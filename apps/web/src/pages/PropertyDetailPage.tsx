import { propertyUpdateSchema, RENTAL_LABELS, type RentalMode } from '@mestay/shared';
import type { ExtraInfoItem, PropertyDetail, PropertyUpdate, RoomInput } from '@mestay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { cleanExtraInfo, ExtraInfoEditor } from '@/components/ExtraInfoEditor';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AppDialog } from '@/components/common/app-dialog';
import { DataTable, EmptyState, ErrorBlock, InfoList, LoadingBlock, PageHeader, Panel, PanelHeader, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { RentalModeField } from '@/components/common/rental-mode';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { useFormChanged } from '@/lib/form-changes';
import { formatVND } from '@/lib/format';
import { keys, useProperty } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

export function PropertyDetailPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const { data, isLoading, error } = useProperty(id);
  const canEditRooms = (user.role === 'owner' || user.role === 'manager') && !data?.readOnly;
  const [editing, setEditing] = useState(false);
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.property(id) }),
      qc.invalidateQueries({ queryKey: keys.properties, exact: true }),
      qc.invalidateQueries({ queryKey: keys.rooms }),
      qc.invalidateQueries({ queryKey: keys.roomOptions }),
      qc.invalidateQueries({ queryKey: keys.calendar }),
    ]);

  const [roomForm, setRoomForm] = useState({ name: '', floor: '', rentalMode: 'daily' as RentalMode });
  const addRoom = useActionMutation({
    mutationFn: (body: RoomInput) => api('/rooms', { method: 'POST', body }),
    onSuccess: async () => {
      setRoomForm((f) => ({ ...f, name: '' }));
      await refresh();
    },
  });

  const toggleRoom = useActionMutation({
    mutationFn: (args: { id: string; isActive: boolean }) => api(`/rooms/${args.id}`, { method: 'PATCH', body: { isActive: args.isActive } }),
    onSuccess: refresh,
  });

  if (error) return <ErrorBlock error={error} />;
  if (isLoading || !data) return <LoadingBlock />;

  const roomBusy = addRoom.isPending || toggleRoom.isPending;

  function submitRoom(e: FormEvent) {
    e.preventDefault();
    if (roomBusy) return;
    const maxSort = Math.max(0, ...data!.rooms.map((r) => r.sortOrder));
    const floor = roomForm.floor.trim() ? Number(roomForm.floor) : null;
    addRoom.mutate({ propertyId: id, name: roomForm.name, floor, rentalMode: roomForm.rentalMode, sortOrder: maxSort + 1 });
  }

  return (
    <>
      <Link to="/properties" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-slate-800">
        <ChevronLeft className="size-4" /> Tòa & phòng
      </Link>
      <PageHeader
        title={data.name}
        description={[data.address, data.city].filter(Boolean).join(', ')}
        actions={
          user.role === 'owner' && (
            <Button variant="outline" disabled={roomBusy} onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Sửa thông tin tòa
            </Button>
          )
        }
      />

      <div className="space-y-6">
        <Panel>
          <PanelHeader title="Thông tin tòa" description="Dùng để điền tin nhắn hướng dẫn nhận phòng cho khách." />
          <InfoList
            items={[
              ['Tên biển hiệu', data.signName],
              ['Nhận / trả phòng', `${data.checkInTime} / ${data.checkOutTime}`],
              ['Điện thoại', data.phone],
              ['Mã cổng', data.gateCode],
              ['Wifi sảnh', data.lobbyWifiName],
              ['Mật khẩu wifi sảnh', data.lobbyWifiPassword],
              ['Gửi xe', data.parkingNote],
              ['Bản đồ', data.mapUrl],
              ['Ghi chú', data.notes],
              ...data.extraInfo.map((i): [string, string] => [i.label, i.value]),
            ]}
          />
        </Panel>

        <Panel>
          <PanelHeader title={`Phòng (${data.roomCount})`} description="Bấm vào phòng để xem và sửa wifi, mã cửa, kênh đang bán." />
          {canEditRooms && (
            <form onSubmit={submitRoom} className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
              <FormField label="Số phòng" className="w-32">
                <Input disabled={roomBusy} value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} placeholder="101" required />
              </FormField>
              <FormField label="Tầng" className="w-24">
                <Input disabled={roomBusy} type="number" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} />
              </FormField>
              <RentalModeField value={roomForm.rentalMode} disabled={roomBusy}
                onChange={(rentalMode) => setRoomForm({ ...roomForm, rentalMode })} />
              <ActionButton loading={addRoom.isPending} type="submit" disabled={roomBusy}>
                <Plus className="size-4" /> Thêm phòng
              </ActionButton>
              {addRoom.error && <FormError message={errorMessage(addRoom.error)} />}
            </form>
          )}
          {toggleRoom.error && <ErrorBlock error={toggleRoom.error} />}
          {data.rooms.length === 0 ? (
            <EmptyState title="Chưa có phòng" />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Phòng</th>
                  <th className="max-sm:hidden">Tầng</th>
                  <th className="max-sm:hidden">Sức chứa</th>
                  <th className="text-right">Giá gốc</th>
                  <th className="max-sm:hidden">Wifi</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.rooms.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/rooms/${r.id}`} className="font-medium text-primary hover:underline">
                        {r.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{RENTAL_LABELS[r.rentalMode]}</div>
                    </td>
                    <td className="text-muted-foreground max-sm:hidden">{r.floor ?? '—'}</td>
                    <td className="text-muted-foreground max-sm:hidden">{r.capacity ? `${r.capacity} khách` : '—'}</td>
                    <td className="text-right text-muted-foreground tabular-nums">{r.basePrice ? formatVND(r.basePrice) : '—'}</td>
                    <td className="text-muted-foreground max-sm:hidden">{r.wifiName ?? '—'}</td>
                    <td>{r.isActive ? <Pill tone="green">Hoạt động</Pill> : <Pill tone="gray">Ngừng</Pill>}</td>
                    <td className="text-right">
                      {canEditRooms && (
                        <ActionButton loading={toggleRoom.isPending && toggleRoom.variables.id === r.id} size="sm" disabled={roomBusy} variant="ghost" onClick={() => toggleRoom.mutate({ id: r.id, isActive: !r.isActive })}>
                          {r.isActive ? 'Ngừng' : 'Mở lại'}
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>
      </div>
      {editing && <PropertyEditDialog property={data} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

function PropertyEditDialog({
  property,
  onClose,
  onSaved,
}: {
  property: PropertyDetail;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [form, setForm] = useState({
    name: property.name,
    signName: property.signName ?? '',
    address: property.address ?? '',
    city: property.city,
    phone: property.phone ?? '',
    mapUrl: property.mapUrl ?? '',
    checkInTime: property.checkInTime,
    checkOutTime: property.checkOutTime,
    gateCode: property.gateCode ?? '',
    lobbyWifiName: property.lobbyWifiName ?? '',
    lobbyWifiPassword: property.lobbyWifiPassword ?? '',
    parkingNote: property.parkingNote ?? '',
    notes: property.notes ?? '',
  });
  const [extraInfo, setExtraInfo] = useState<ExtraInfoItem[]>(property.extraInfo);
  const payload = { ...form, extraInfo: cleanExtraInfo(extraInfo) };
  const changed = useFormChanged(propertyUpdateSchema, payload);
  const save = useActionMutation({
    mutationFn: (body: PropertyUpdate) => api(`/properties/${property.id}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
  });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  return (
    <AppDialog
      open
      busy={save.isPending}
      onClose={onClose}
      title="Sửa thông tin tòa"
      size="lg"
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Đóng
          </Button>
          <ActionButton loading={save.isPending} type="submit" form="property-form" disabled={!changed}>
            Lưu
          </ActionButton>
        </>
      }
    >
      <form
        id="property-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed && !save.isPending) save.mutate(payload);
        }}
      >
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tên tòa">
            <Input {...field('name')} required />
          </FormField>
          <FormField label="Tên biển hiệu">
            <Input {...field('signName')} />
          </FormField>
          <FormField label="Địa chỉ" className="sm:col-span-2">
            <Input {...field('address')} />
          </FormField>
          <FormField label="Thành phố">
            <Input {...field('city')} />
          </FormField>
          <FormField label="Điện thoại">
            <Input {...field('phone')} inputMode="tel" />
          </FormField>
          <FormField label="Link bản đồ" className="sm:col-span-2">
            <Input type="url" {...field('mapUrl')} placeholder="https://maps.app.goo.gl/…" />
          </FormField>
          <FormField label="Giờ nhận phòng">
            <Input type="time" {...field('checkInTime')} required />
          </FormField>
          <FormField label="Giờ trả phòng">
            <Input type="time" {...field('checkOutTime')} required />
          </FormField>
          <FormField label="Mã cổng">
            <Input {...field('gateCode')} />
          </FormField>
          <FormField label="Gửi xe">
            <Input {...field('parkingNote')} />
          </FormField>
          <FormField label="Wifi sảnh">
            <Input {...field('lobbyWifiName')} />
          </FormField>
          <FormField label="Mật khẩu wifi sảnh">
            <Input {...field('lobbyWifiPassword')} />
          </FormField>
          <FormField label="Ghi chú" className="sm:col-span-2">
            <Textarea rows={2} {...field('notes')} />
          </FormField>
        </div>
        <ExtraInfoEditor value={extraInfo} onChange={setExtraInfo} />
      </form>
    </AppDialog>
  );
}
