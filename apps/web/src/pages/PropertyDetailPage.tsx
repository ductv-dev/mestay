import { useTableSort } from '@/components/common/table-sort';
import { propertyUpdateSchema, type Room } from '@mestay/shared';
import type { ExtraInfoItem, PropertyDetail, PropertyUpdate, RoomInput } from '@mestay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Ellipsis, Eye, Layers, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { BulkRoomsDialog } from '@/components/BulkRoomsDialog';
import { DeleteRoomDialog } from '@/components/DeleteRoom';
import { RoomEditDialog } from '@/components/RoomEditDialog';
import { cleanExtraInfo, ExtraInfoEditor } from '@/components/ExtraInfoEditor';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AppDialog } from '@/components/common/app-dialog';
import { DataTable, EmptyState, ErrorBlock, InfoList, LoadingBlock, PageHeader, Panel, PanelHeader, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { useConfirm } from '@/components/common/confirm';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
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
  const sort = useTableSort(data?.rooms ?? [], {
    'Phòng': (r) => r.name,
    'Tầng': (r) => r.floor,
    'Sức chứa': (r) => r.capacity,
    'Giá gốc': (r) => r.basePrice,
    'Wifi': (r) => r.wifiName,
    'Trạng thái': (r) => r.isActive,
  });
  const canEditRooms = (user.role === 'owner' || user.role === 'manager') && !data?.readOnly;
  const [editing, setEditing] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [selected, setSelected] = useState<{ room: Room; action: 'edit' | 'delete' } | null>(null);
  const { confirm, element } = useConfirm();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.property(id) }),
      qc.invalidateQueries({ queryKey: keys.properties, exact: true }),
      qc.invalidateQueries({ queryKey: keys.rooms }),
      qc.invalidateQueries({ queryKey: keys.roomOptions }),
      qc.invalidateQueries({ queryKey: keys.calendar }),
      qc.invalidateQueries({ queryKey: keys.reports }),
      qc.invalidateQueries({ queryKey: keys.leases }),
      qc.invalidateQueries({ queryKey: keys.users }),
    ]);

  const changeProperty = useActionMutation({
    mutationFn: (action: 'pause' | 'resume' | 'delete') => action === 'delete'
      ? api(`/properties/${id}`, { method: 'DELETE' })
      : api(`/properties/${id}`, { method: 'PATCH', body: { isActive: action === 'resume' } }),
    onSuccess: async (_, action) => {
      if (action === 'delete') {
        navigate('/properties', { replace: true });
        await Promise.all([
          qc.invalidateQueries({ queryKey: keys.properties, exact: true }),
          qc.invalidateQueries({ queryKey: keys.property(id), refetchType: 'none' }),
          ...[keys.rooms, keys.roomOptions, keys.users, keys.calendar, keys.reports, keys.leases, keys.bookings, keys.conflicts]
            .map((queryKey) => qc.invalidateQueries({ queryKey })),
        ]);
        qc.removeQueries({ queryKey: keys.property(id), type: 'inactive' });
        toast.success('Đã xóa tòa và giữ lịch sử.');
      } else {
        await refresh();
        toast.success(action === 'resume' ? 'Đã mở lại tòa.' : 'Đã tạm dừng tòa.');
      }
    },
  });
  const [roomForm, setRoomForm] = useState({ name: '', floor: '' });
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

  const roomBusy = addRoom.isPending || toggleRoom.isPending || changeProperty.isPending;
  const toggleLabel = data.isActive ? 'Tạm dừng tòa' : 'Mở lại tòa';

  function submitRoom(e: FormEvent) {
    e.preventDefault();
    if (roomBusy) return;
    const maxSort = Math.max(0, ...data!.rooms.map((r) => r.sortOrder));
    const floor = roomForm.floor.trim() ? Number(roomForm.floor) : null;
    addRoom.mutate({ propertyId: id, name: roomForm.name, floor, sortOrder: maxSort + 1 });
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
          user.role === 'owner' && <>
            <Button variant="outline" disabled={roomBusy} onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Sửa thông tin tòa
            </Button>
            <Button variant="outline" disabled={roomBusy} onClick={async () => {
              const accepted = await confirm({
                title: toggleLabel + ' ' + data.name + '?', confirmText: toggleLabel,
                description: data.isActive
                  ? 'Tòa sẽ ẩn khỏi lịch đặt phòng và ngừng nhận khách mới. Booking cũ, hợp đồng và các kỳ thu tiền vẫn được giữ.'
                  : 'Các phòng đang hoạt động sẽ nhận khách trở lại. Phòng tạm dừng riêng vẫn giữ nguyên.',
              });
              if (accepted !== null) changeProperty.mutate(data.isActive ? 'pause' : 'resume');
            }}>{data.isActive ? <Pause /> : <Play />}{toggleLabel}</Button>
            <Button variant="ghost" className="text-destructive" disabled={roomBusy} onClick={async () => {
              const accepted = await confirm({
                title: 'Xóa tòa ' + data.name + '?', confirmText: 'Xóa tòa', destructive: true,
                description: 'Tòa và các phòng sẽ bị gỡ khỏi danh sách, thu hồi quyền nhân viên và giữ lại lịch sử. Chỉ có thể xóa khi không còn lịch hiện tại, lịch sắp tới hay kỳ thuê chưa thu.',
              });
              if (accepted !== null) changeProperty.mutate('delete');
            }}><Trash2 /> Xóa tòa</Button>
          </>
        }
      />

      <div className="space-y-6">
        {changeProperty.error && <ErrorBlock error={changeProperty.error} />}
        {!data.isActive && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Tòa đang tạm dừng. Các phòng chưa thể nhận khách mới hoặc gia hạn.</p>}
        <Panel>
          <PanelHeader title="Thông tin tòa" description="Dùng để điền tin nhắn hướng dẫn nhận phòng cho khách." />
          <InfoList
            items={[
              ['Tên biển hiệu', data.signName],
              ['Mô tả', data.purpose],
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
          <PanelHeader title={`Phòng (${data.rooms.length})`} description="Chọn thuê ngày hoặc thuê tháng khi đặt phòng. Mỗi phòng dùng chung một lịch." />
          {canEditRooms && (
            <form onSubmit={submitRoom} className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
              <FormField label="Số phòng" className="w-32">
                <Input disabled={roomBusy} value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} placeholder="101" required />
              </FormField>
              <FormField label="Tầng" className="w-24">
                <Input disabled={roomBusy} type="number" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} />
              </FormField>
              <ActionButton loading={addRoom.isPending} type="submit" disabled={roomBusy}>
                <Plus className="size-4" /> Thêm phòng
              </ActionButton>
              <Button type="button" variant="outline" disabled={roomBusy} onClick={() => setBulk(true)}>
                <Layers /> Tạo hàng loạt
              </Button>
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
                  {sort.header('Phòng')}
                  {sort.header('Tầng', 'max-sm:hidden')}
                  {sort.header('Sức chứa', 'max-sm:hidden')}
                  {sort.header('Giá gốc', 'text-right')}
                  {sort.header('Wifi', 'max-sm:hidden')}
                  {sort.header('Trạng thái')}
                  <th />
                </tr>
              </thead>
              <tbody>
                {sort.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/rooms/${r.id}`} className="font-medium text-primary hover:underline">
                        {r.name}
                      </Link>
                    </td>
                    <td className="text-muted-foreground max-sm:hidden">{r.floor ?? '—'}</td>
                    <td className="text-muted-foreground max-sm:hidden">{r.capacity ? `${r.capacity} khách` : '—'}</td>
                    <td className="text-right text-muted-foreground tabular-nums">{r.basePrice ? formatVND(r.basePrice) : '—'}</td>
                    <td className="text-muted-foreground max-sm:hidden">{r.wifiName ?? '—'}</td>
                    <td>{!r.isActive ? <Pill tone="gray">Tạm dừng</Pill> : data.isActive
                      ? <Pill tone="green">Hoạt động</Pill> : <Pill tone="gray">Tòa tạm dừng</Pill>}</td>
                    <td className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-lg" disabled={roomBusy} aria-label={`Thao tác phòng ${r.name}`}><Ellipsis /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48 [&_[role=menuitem]]:min-h-11">
                          <DropdownMenuItem asChild><Link to={`/rooms/${r.id}`}><Eye /> Xem chi tiết</Link></DropdownMenuItem>
                          {canEditRooms && <>
                            <DropdownMenuItem onSelect={() => setSelected({ room: r, action: 'edit' })}><Pencil /> Sửa phòng</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => toggleRoom.mutate({ id: r.id, isActive: !r.isActive })}>
                              {r.isActive ? <><Pause /> Tạm dừng phòng</> : <><Play /> Mở lại phòng</>}
                            </DropdownMenuItem>
                          </>}
                          {user.role === 'owner' && <DropdownMenuItem variant="destructive"
                            onSelect={() => setSelected({ room: r, action: 'delete' })}><Trash2 /> Xóa phòng</DropdownMenuItem>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>
      </div>
      {editing && <PropertyEditDialog property={data} onClose={() => setEditing(false)} onSaved={refresh} />}
      {bulk && <BulkRoomsDialog property={data} onClose={() => setBulk(false)} onSaved={refresh} />}
      {selected?.action === 'edit' && <RoomEditDialog room={selected.room} onClose={() => setSelected(null)} onSaved={refresh} />}
      {selected?.action === 'delete' && <DeleteRoomDialog room={{ ...selected.room, propertyName: data.name }} onClose={() => setSelected(null)} />}
      {element}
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
    purpose: property.purpose ?? '',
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
          <FormField label="Mô tả" className="sm:col-span-2">
            <Input {...field('purpose')} maxLength={160} placeholder="Căn hộ gần biển, có thang máy…" />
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
