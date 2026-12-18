import type { ExtraInfoItem, PropertyDetail, PropertyUpdate, RoomInput } from '@mestay/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { cleanExtraInfo, ExtraInfoEditor, InfoList } from '@/components/ExtraInfoEditor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Textarea } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatVND } from '@/lib/format';
import { keys, useProperty } from '@/lib/queries';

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
      qc.invalidateQueries({ queryKey: keys.properties }),
      qc.invalidateQueries({ queryKey: keys.roomOptions }),
      qc.invalidateQueries({ queryKey: keys.calendar }),
    ]);

  const [roomForm, setRoomForm] = useState({ name: '', floor: '' });
  const addRoom = useMutation({
    mutationFn: (body: RoomInput) => api('/rooms', { method: 'POST', body }),
    onSuccess: async () => {
      setRoomForm((f) => ({ ...f, name: '' }));
      await refresh();
    },
  });

  const toggleRoom = useMutation({
    mutationFn: (args: { id: string; isActive: boolean }) => api(`/rooms/${args.id}`, { method: 'PATCH', body: { isActive: args.isActive } }),
    onSuccess: refresh,
  });

  if (error) return <ErrorBlock error={error} />;
  if (isLoading || !data) return <LoadingBlock />;

  function submitRoom(e: FormEvent) {
    e.preventDefault();
    const maxSort = Math.max(0, ...data!.rooms.map((r) => r.sortOrder));
    const floor = roomForm.floor.trim() ? Number(roomForm.floor) : null;
    addRoom.mutate({ propertyId: id, name: roomForm.name, floor, sortOrder: maxSort + 1 });
  }

  return (
    <>
      <Link to="/properties" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" /> Tòa & phòng
      </Link>
      <PageHeader
        title={data.name}
        description={[data.address, data.city].filter(Boolean).join(', ')}
        actions={
          user.role === 'owner' && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Sửa thông tin tòa
            </Button>
          )
        }
      />

      <div className="space-y-6">
        <Card>
          <CardHeader title="Thông tin tòa" description="Dùng để điền tin nhắn hướng dẫn nhận phòng cho khách." />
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
        </Card>

        <Card>
          <CardHeader title={`Phòng (${data.roomCount})`} description="Bấm vào phòng để xem và sửa wifi, mã cửa, kênh đang bán." />
          {canEditRooms && (
            <form onSubmit={submitRoom} className="flex flex-wrap items-end gap-2 border-b border-slate-100 px-4 py-3">
              <Field label="Số phòng" className="w-32">
                <Input value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} placeholder="101" required />
              </Field>
              <Field label="Tầng" className="w-24">
                <Input type="number" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} />
              </Field>
              <Button type="submit" disabled={addRoom.isPending}>
                <Plus className="size-4" /> Thêm phòng
              </Button>
              {addRoom.error && <FormError message={errorMessage(addRoom.error)} />}
            </form>
          )}
          {data.rooms.length === 0 ? (
            <EmptyState title="Chưa có phòng" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Phòng</th>
                  <th>Tầng</th>
                  <th>Sức chứa</th>
                  <th className="text-right">Giá gốc</th>
                  <th>Wifi</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.rooms.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/rooms/${r.id}`} className="font-medium text-brand-700 hover:underline">
                        {r.name}
                      </Link>
                    </td>
                    <td className="text-slate-600">{r.floor ?? '—'}</td>
                    <td className="text-slate-600">{r.capacity ? `${r.capacity} khách` : '—'}</td>
                    <td className="text-right text-slate-600 tabular-nums">{r.basePrice ? formatVND(r.basePrice) : '—'}</td>
                    <td className="text-slate-600">{r.wifiName ?? '—'}</td>
                    <td>{r.isActive ? <Badge tone="green">Hoạt động</Badge> : <Badge tone="gray">Ngừng</Badge>}</td>
                    <td className="text-right">
                      {canEditRooms && (
                        <Button size="sm" variant="ghost" onClick={() => toggleRoom.mutate({ id: r.id, isActive: !r.isActive })}>
                          {r.isActive ? 'Ngừng' : 'Mở lại'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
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
  const save = useMutation({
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
    <Dialog
      open
      onClose={onClose}
      title="Sửa thông tin tòa"
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" form="property-form" disabled={save.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      <form
        id="property-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ ...form, extraInfo: cleanExtraInfo(extraInfo) });
        }}
      >
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên tòa">
            <Input {...field('name')} required />
          </Field>
          <Field label="Tên biển hiệu">
            <Input {...field('signName')} />
          </Field>
          <Field label="Địa chỉ" className="sm:col-span-2">
            <Input {...field('address')} />
          </Field>
          <Field label="Thành phố">
            <Input {...field('city')} />
          </Field>
          <Field label="Điện thoại">
            <Input {...field('phone')} inputMode="tel" />
          </Field>
          <Field label="Link bản đồ" className="sm:col-span-2">
            <Input type="url" {...field('mapUrl')} placeholder="https://maps.app.goo.gl/…" />
          </Field>
          <Field label="Giờ nhận phòng">
            <Input type="time" {...field('checkInTime')} required />
          </Field>
          <Field label="Giờ trả phòng">
            <Input type="time" {...field('checkOutTime')} required />
          </Field>
          <Field label="Mã cổng">
            <Input {...field('gateCode')} />
          </Field>
          <Field label="Gửi xe">
            <Input {...field('parkingNote')} />
          </Field>
          <Field label="Wifi sảnh">
            <Input {...field('lobbyWifiName')} />
          </Field>
          <Field label="Mật khẩu wifi sảnh">
            <Input {...field('lobbyWifiPassword')} />
          </Field>
          <Field label="Ghi chú" className="sm:col-span-2">
            <Textarea rows={2} {...field('notes')} />
          </Field>
        </div>
        <ExtraInfoEditor value={extraInfo} onChange={setExtraInfo} />
      </form>
    </Dialog>
  );
}
