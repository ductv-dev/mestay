import { addDays } from './dates';
import { lastBillingDay } from './leases';
import type { Resident } from './schemas';
import type { StayReminder } from './types';

export const STAY_NOTICE_DAYS = 7;
export const PAYMENT_NOTICE_DAYS = 3;

export function stayReminders(today: string, stay: {
  id: string;
  propertyName: string;
  roomName: string;
  guestName: string | null;
  kind: string;
  checkIn: string;
  checkOut: string;
}, residents: Resident[]): StayReminder[] {
  const reminders: StayReminder[] = [];
  const limit = addDays(today, STAY_NOTICE_DAYS);
  if (stay.checkOut <= today) return reminders;
  const add = (kind: StayReminder['kind'], name: string, date: string | null) => {
    if (date && date <= limit && date < stay.checkOut) {
      reminders.push({ bookingId: stay.id, propertyName: stay.propertyName, roomName: stay.roomName, kind, name, date });
    }
  };
  if (stay.kind === 'monthly') add('lease', stay.guestName ?? '', lastBillingDay(stay.checkOut));
  if (stay.checkIn <= today) {
    for (const person of residents) {
      if (person.type === 'foreign') add('visa', person.name, person.visaExpiry);
      add(person.type === 'foreign' ? 'registration' : 'temporaryResidence', person.name, person.registeredUntil);
    }
  }
  return reminders;
}
