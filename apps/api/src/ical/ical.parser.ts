import { addDays, DEFAULT_TIMEZONE, todayIso } from '@mestay/shared';

export interface IcsEvent {
  uid: string;
  /** Ngày bắt đầu (YYYY-MM-DD), tương ứng ngày nhận phòng. */
  start: string;
  /** Ngày kết thúc (YYYY-MM-DD, không tính), tương ứng ngày trả phòng. */
  end: string;
  summary: string | null;
  description: string | null;
}

interface Prop {
  params: Record<string, string>;
  value: string;
}

/**
 * Parser iCal tối giản cho lịch OTA (Airbnb, Booking.com, Agoda).
 * Các lịch này chỉ có VEVENT với DTSTART/DTEND dạng ngày, không có lặp lại (RRULE).
 */
export function parseIcs(text: string): IcsEvent[] {
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error('Nội dung trả về không phải lịch iCal (thiếu BEGIN:VCALENDAR)');
  }
  // Gộp dòng bị gập (RFC 5545: dòng tiếp theo bắt đầu bằng khoảng trắng hoặc tab).
  const lines = text
    .replace(/\r\n|\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');

  const events: IcsEvent[] = [];
  let current: Map<string, Prop> | null = null;

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;
    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      current = new Map();
      continue;
    }
    if (upper === 'END:VEVENT') {
      if (current) {
        const event = buildEvent(current);
        if (event) events.push(event);
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const prop = parseLine(line);
    // Giữ giá trị đầu tiên nếu thuộc tính bị lặp.
    if (prop && !current.has(prop.name)) current.set(prop.name, prop);
  }
  return events;
}

function parseLine(line: string): (Prop & { name: string }) | null {
  // Tìm dấu ':' đầu tiên nằm ngoài cặp nháy kép (tham số có thể chứa ':').
  let inQuotes = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const [nameRaw, ...paramParts] = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const p of paramParts) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: (nameRaw ?? '').toUpperCase(), params, value: line.slice(colon + 1) };
}

/** Chuyển giá trị DATE hoặc DATE-TIME của iCal thành ngày YYYY-MM-DD. */
export function icsValueToDate(value: string, params: Record<string, string> = {}): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss, z] = m;
  const date = `${y}-${mo}-${d}`;
  if (!hh || params['VALUE'] === 'DATE') return date;
  if (z) {
    // Giờ UTC → đổi sang ngày theo giờ Việt Nam.
    const instant = new Date(`${date}T${hh}:${mi}:${ss ?? '00'}Z`);
    return todayIso(DEFAULT_TIMEZONE, instant);
  }
  // Giờ địa phương (có hoặc không có TZID): lấy phần ngày.
  return date;
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}

function parseDurationDays(value: string): number | null {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?/.exec(value.trim());
  if (!m) return null;
  return Number(m[1] ?? 0) * 7 + Number(m[2] ?? 0);
}

function buildEvent(props: Map<string, Prop>): IcsEvent | null {
  const status = props.get('STATUS')?.value.toUpperCase();
  if (status === 'CANCELLED') return null;

  const dtstart = props.get('DTSTART');
  if (!dtstart) return null;
  const start = icsValueToDate(dtstart.value, dtstart.params);
  if (!start) return null;

  let end: string | null = null;
  const dtend = props.get('DTEND');
  if (dtend) end = icsValueToDate(dtend.value, dtend.params);
  if (!end) {
    const duration = props.get('DURATION');
    const days = duration ? parseDurationDays(duration.value) : null;
    end = addDays(start, Math.max(days ?? 1, 1));
  }
  if (end <= start) end = addDays(start, 1);

  const summaryRaw = props.get('SUMMARY')?.value;
  const descriptionRaw = props.get('DESCRIPTION')?.value;
  const summary = summaryRaw ? unescapeText(summaryRaw) : null;
  const uid = props.get('UID')?.value.trim() || `nouid-${start}-${end}-${summary ?? ''}`;

  return {
    uid,
    start,
    end,
    summary,
    description: descriptionRaw ? unescapeText(descriptionRaw) : null,
  };
}
