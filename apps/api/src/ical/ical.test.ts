import { describe, expect, it } from 'vitest';
import { classifyEvent } from './classify';
import { buildIcs } from './ical.generator';
import { icsValueToDate, parseIcs } from './ical.parser';

const AIRBNB_SAMPLE = [
  'BEGIN:VCALENDAR',
  'PRODID;X-RICAL-TZSOURCE=TZINFO:-//Airbnb Inc//Hosting Calendar 1.0//EN',
  'CALSCALE:GREGORIAN',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'DTEND;VALUE=DATE:20261224',
  'DTSTART;VALUE=DATE:20261220',
  'UID:1418fb94e984-abc@airbnb.com',
  'DESCRIPTION:Reservation URL: https://www.airbnb.com/hosting/reservations/details/HM',
  ' ABC123\\nPhone Number (Last 4 Digits): 1234',
  'SUMMARY:Reserved',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTEND;VALUE=DATE:20270105',
  'DTSTART;VALUE=DATE:20270101',
  'UID:7f3d-blocked@airbnb.com',
  'SUMMARY:Airbnb (Not available)',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseIcs', () => {
  it('đọc được lịch Airbnb, kể cả dòng bị gập', () => {
    const events = parseIcs(AIRBNB_SAMPLE);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      uid: '1418fb94e984-abc@airbnb.com',
      start: '2026-12-20',
      end: '2026-12-24',
      summary: 'Reserved',
    });
    expect(events[0]!.description).toContain('HMABC123');
    expect(events[1]!.summary).toBe('Airbnb (Not available)');
  });

  it('bỏ qua sự kiện đã hủy và tự thêm DTEND khi thiếu', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:a',
      'DTSTART;VALUE=DATE:20261201',
      'STATUS:CANCELLED',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:b',
      'DTSTART;VALUE=DATE:20261205',
      'SUMMARY:CLOSED - Not available',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');
    const events = parseIcs(text);
    expect(events).toEqual([
      { uid: 'b', start: '2026-12-05', end: '2026-12-06', summary: 'CLOSED - Not available', description: null },
    ]);
  });

  it('báo lỗi khi nội dung không phải iCal', () => {
    expect(() => parseIcs('<html>Login</html>')).toThrow(/iCal/);
  });

  it('đổi giờ UTC sang ngày Việt Nam', () => {
    expect(icsValueToDate('20261231T180000Z')).toBe('2027-01-01');
    expect(icsValueToDate('20261231T180000', { TZID: 'Asia/Ho_Chi_Minh' })).toBe('2026-12-31');
    expect(icsValueToDate('20261231')).toBe('2026-12-31');
  });
});

describe('buildIcs', () => {
  it('xuất lịch đọc lại được', () => {
    const ics = buildIcs({
      name: 'NM Home - Phòng 101',
      events: [{ uid: 'x@mestay', start: '2026-12-20', end: '2026-12-22', summary: 'Not available' }],
      now: new Date('2026-12-17T00:00:00Z'),
    });
    expect(ics).toContain('DTSTART;VALUE=DATE:20261220');
    expect(ics).toContain('DTSTAMP:20261217T000000Z');
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(parseIcs(ics)).toEqual([
      { uid: 'x@mestay', start: '2026-12-20', end: '2026-12-22', summary: 'Not available', description: null },
    ]);
  });

  it('gập dòng dài không quá 75 byte', () => {
    const ics = buildIcs({
      name: 'Tòa nhà rất dài '.repeat(10),
      events: [],
    });
    for (const line of ics.split('\r\n')) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
  });
});

describe('classifyEvent', () => {
  it('phân biệt khách đặt và ngày chặn trên Airbnb', () => {
    expect(classifyEvent('airbnb', 'Reserved')).toBe('reservation');
    expect(classifyEvent('airbnb', 'Airbnb (Not available)')).toBe('block');
  });

  it('Booking.com luôn coi là đặt phòng để không bỏ sót trùng lịch', () => {
    expect(classifyEvent('booking', 'CLOSED - Not available')).toBe('reservation');
  });
});
