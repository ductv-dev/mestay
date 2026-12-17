import type { RoomInput, RoomTypeInput } from '@mestay/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatNumber, formatVND, parseMoney } from '@/lib/format';
import { ICAL_SYNC_ENABLED } from '@/lib/features';
import { keys, useProperty } from '@/lib/queries';

export function PropertyDetailPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const canEdit = user.role === 'owner' || user.role === 'manager';
  const { data, isLoading, error } = useProperty(id);
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.property(id) }),
      qc.invalidateQueries({ queryKey: keys.properties }),
      qc.invalidateQueries({ queryKey: keys.roomOptions }),
      qc.invalidateQueries({ queryKey: keys.calendar }),
    ]);

  const [typeForm, setTypeForm] = useState({ name: '', capacity: '2', baseRate: '' });
  const addType = useMutation({
    mutationFn: (body: RoomTypeInput) => api(`/properties/${id}/room-types`, { method: 'POST', body }),
    onSuccess: async () => {
      setTypeForm({ name: '', capacity: '2', baseRate: '' });
      await refresh();
    },
  });

  const [roomForm, setRoomForm] = useState({ name: '', roomTypeId: '' });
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

  function submitType(e: FormEvent) {
    e.preventDefault();
    addType.mutate({ name: typeForm.name, capacity: Number(typeForm.capacity) || 1, baseRate: parseMoney(typeForm.baseRate) });
  }

  function submitRoom(e: FormEvent) {
    e.preventDefault();
    const maxSort = Math.max(0, ...data!.rooms.map((r) => r.sortOrder));
    addRoom.mutate({ propertyId: id, name: roomForm.name, roomTypeId: roomForm.roomTypeId || null, sortOrder: maxSort + 1 });
  }

  return (
    <>
      <Link to="/properties" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" /> Tòa & phòng
      </Link>
      <PageHeader title={data.name} description={[data.address, data.city].filter(Boolean).join(', ')} />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader
            title={`Phòng (${data.roomCount})`}
            description={ICAL_SYNC_ENABLED ? 'Bấm vào phòng để gắn link iCal của Airbnb, Booking, Agoda.' : undefined}
          />
          {canEdit && (
            <form onSubmit={submitRoom} className="flex flex-wrap items-end gap-2 border-b border-slate-100 px-4 py-3">
              <Field label="Tên / số phòng" className="w-36">
                <Input value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} placeholder="101" required />
              </Field>
              <Field label="Loại phòng" className="w-48">
                <Select value={roomForm.roomTypeId} onChange={(e) => setRoomForm({ ...roomForm, roomTypeId: e.target.value })}>
                  <option value="">— Không chọn —</option>
                  {data.roomTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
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
                  <th>Loại</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.rooms.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {ICAL_SYNC_ENABLED ? (
                        <Link to={`/rooms/${r.id}`} className="font-medium text-brand-700 hover:underline">
                          {r.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.name}</span>
                      )}
                    </td>
                    <td className="text-slate-600">{r.roomTypeName ?? '—'}</td>
                    <td>{r.isActive ? <Badge tone="green">Hoạt động</Badge> : <Badge tone="gray">Ngừng</Badge>}</td>
                    <td className="text-right">
                      {ICAL_SYNC_ENABLED && (
                        <Link to={`/rooms/${r.id}`} className="mr-2 text-sm text-slate-600 hover:text-slate-900">
                          Kết nối kênh
                        </Link>
                      )}
                      {canEdit && (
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

        <Card className="self-start">
          <CardHeader title="Loại phòng" />
          {data.roomTypes.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>Sức chứa</th>
                  <th className="text-right">Giá gốc</th>
                </tr>
              </thead>
              <tbody>
                {data.roomTypes.map((t) => (
                  <tr key={t.id}>
                    <td className="font-medium">{t.name}</td>
                    <td>{t.capacity} khách</td>
                    <td className="text-right tabular-nums">{t.baseRate ? formatVND(t.baseRate) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {canEdit && (
            <form onSubmit={submitType} className="space-y-3 border-t border-slate-100 px-4 py-4">
              <FormError message={addType.error ? errorMessage(addType.error) : null} />
              <Field label="Tên loại phòng">
                <Input value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} placeholder="Studio, Deluxe…" required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sức chứa">
                  <Input type="number" min={1} value={typeForm.capacity} onChange={(e) => setTypeForm({ ...typeForm, capacity: e.target.value })} />
                </Field>
                <Field label="Giá gốc / đêm">
                  <Input
                    inputMode="numeric"
                    value={typeForm.baseRate}
                    onChange={(e) => {
                      const n = parseMoney(e.target.value);
                      setTypeForm({ ...typeForm, baseRate: n ? formatNumber(n) : '' });
                    }}
                  />
                </Field>
              </div>
              <Button type="submit" variant="secondary" disabled={addType.isPending}>
                <Plus className="size-4" /> Thêm loại phòng
              </Button>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
