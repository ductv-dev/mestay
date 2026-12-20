import type { BulkRoomsInput } from './schemas';

export function roomSequence({ prefix, firstFloor, floors, roomsPerFloor }: BulkRoomsInput) {
  return Array.from({ length: floors * roomsPerFloor }, (_, index) => {
    const floor = firstFloor + Math.floor(index / roomsPerFloor);
    const suffix = String(index % roomsPerFloor + 1).padStart(2, '0');
    return { name: `${prefix}${floor}${suffix}`, floor };
  });
}
