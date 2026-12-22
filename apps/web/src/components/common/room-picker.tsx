import type { Booking, CalendarProperty } from '@mestay/shared';
import { useState } from 'react';
import { FormField } from '@/components/common/form';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

type CurrentRoom = Pick<Booking, 'propertyId' | 'propertyName' | 'roomId' | 'roomName'>;

export function roomPickerOptions(
  properties: CalendarProperty[], roomId: string, preferredId?: string, current?: CurrentRoom,
) {
  const available = properties.filter((p) => !p.readOnly && p.rooms.length > 0);
  // Phòng trên lịch hoặc booking luôn ưu tiên hơn bộ lọc tòa của trang.
  const roomProperty = roomId ? properties.find((p) => p.rooms.some((r) => r.id === roomId)) : undefined;
  const inactive = !roomProperty && current?.roomId === roomId ? current : undefined;
  const preferred = available.find((p) => p.id === preferredId);
  const property = roomProperty ?? (inactive
    ? properties.find((p) => p.id === inactive.propertyId)
    : preferred ?? (available.length === 1 ? available[0] : undefined));
  return { available, property, roomProperty, inactive };
}

export function useRoomPicker(
  properties: CalendarProperty[], roomId: string, defaultPropertyId?: string, current?: CurrentRoom,
) {
  const [preferredId, setPreferredId] = useState(defaultPropertyId);
  return { ...roomPickerOptions(properties, roomId, preferredId, current), roomId, setPreferredId };
}

export function RoomPicker({ picker, disabled, error, onChange }: {
  picker: ReturnType<typeof useRoomPicker>;
  disabled?: boolean;
  error?: string;
  onChange: (roomId: string) => void;
}) {
  const { available, property, inactive, roomId, setPreferredId } = picker;
  const propertyId = property?.id ?? inactive?.propertyId ?? '';
  const showCurrent = propertyId && !available.some((p) => p.id === propertyId);

  return (
    <div className="col-span-full grid min-w-0 grid-cols-1 gap-x-3 gap-y-4 min-[360px]:grid-cols-2">
      <FormField label="Tòa">
        <NativeSelect className="w-full min-w-0" required value={propertyId} disabled={disabled || !available.length}
          onChange={(event) => {
            setPreferredId(event.target.value);
            onChange('');
          }}>
          <NativeSelectOption value="" disabled>Chọn tòa</NativeSelectOption>
          {showCurrent && <NativeSelectOption value={propertyId} disabled>{property?.name ?? inactive?.propertyName}</NativeSelectOption>}
          {available.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.name}</NativeSelectOption>)}
        </NativeSelect>
      </FormField>
      <FormField label="Phòng" error={error}>
        <NativeSelect className="w-full min-w-0" required value={roomId}
          disabled={disabled || !property?.rooms.length || property.readOnly}
          onChange={(event) => {
            setPreferredId(propertyId);
            onChange(event.target.value);
          }}>
          <NativeSelectOption value="">Chọn phòng</NativeSelectOption>
          {inactive && <NativeSelectOption value={inactive.roomId} disabled>{inactive.roomName} (đã ngừng hoặc xóa)</NativeSelectOption>}
          {property?.rooms.map((room) => <NativeSelectOption key={room.id} value={room.id}>{room.name}</NativeSelectOption>)}
        </NativeSelect>
      </FormField>
    </div>
  );
}
