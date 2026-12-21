import { addDays, STAY_NOTICE_DAYS, type GuestQuery, type GuestStay } from '@mestay/shared';
import { ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';
import { BookingDialog } from '@/components/BookingDialog';
import { DataTable, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { useTableSort } from '@/components/common/table-sort';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatDate } from '@/lib/format';
import { useGuests } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

const normalize = (term: string) => term.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').replace(/\s+/g, '');
const pageSize = 50;

export function GuestsPage() {
  const today = useTodayIso();
  const limit = addDays(today, STAY_NOTICE_DAYS);
  const [status, setStatus] = useState<GuestQuery['status']>('current');
  const [property, setProperty] = useState('');
  const [room, setRoom] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [visible, setVisible] = useState(pageSize);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useGuests(status, today);
  const guests = query.data ?? [];
  const buildings = new Map(guests.map((g) => [g.propertyId, g.propertyName]));
  const scoped = guests.filter((g) => !property || g.propertyId === property);
  const rooms = new Map(scoped.map((g) => [g.roomId, property ? g.roomName : g.propertyName + ' · ' + g.roomName]));
  const term = normalize(search);
  const matches = scoped.filter((g) => (!room || g.roomId === room) &&
    (!term || [g.name, g.phone, g.roomName, g.propertyName].some((value) => normalize(value ?? '').includes(term))));
  const expires = (date: string | null) => !!date && date <= limit;
  const expired = (g: GuestStay) => [g.visaExpiry, g.registeredUntil].some((d) => d && d < today);
  const missing = (g: GuestStay) => !g.readOnly && (!g.registeredUntil || !g.registeredOn || (g.type === 'foreign' && !g.visaExpiry));
  const filtered = matches.filter((g) => filter === 'visa' ? expires(g.visaExpiry)
    : filter === 'registration' ? expires(g.registeredUntil) : filter === 'expired' ? expired(g)
    : filter === 'missing' ? missing(g) : true);
  const state = (g: GuestStay) => g.checkIn > today ? 'Sắp đến' : g.checkOut <= today ? 'Đã trả' : 'Đang ở';
  const sort = useTableSort(filtered, {
    'Khách': (g) => g.name, 'Tòa': (g) => g.propertyName, 'Phòng': (g) => g.roomName,
    'Nhận': (g) => g.checkIn, 'Trả': (g) => g.checkOut, 'Hạn visa': (g) => g.visaExpiry,
    'Đăng ký': (g) => g.registeredOn, 'Hạn đăng ký': (g) => g.registeredUntil, 'Trạng thái': state,
  });
  const rows = sort.rows.slice(0, visible);
  function expiry(date: string | null) {
    if (!date) return <span className="text-muted-foreground">Chưa nhập</span>;
    if (!expires(date)) return formatDate(date);
    return <Pill tone={date < today ? 'red' : 'amber'}>{date < today ? 'Hết hạn' : 'Đến hạn'} {formatDate(date)}</Pill>;
  }
  const visa = (g: GuestStay) => g.type === 'foreign' ? expiry(g.visaExpiry) : '—';
  const registration = (g: GuestStay) => g.readOnly ? '—' : expiry(g.registeredUntil);
  const category = (g: GuestStay) => g.type === 'foreign' ? 'Lưu trú' : g.type === 'vietnamese' ? 'Tạm trú' : 'Đăng ký';
  const badge = (g: GuestStay) => <Pill tone={g.checkIn > today ? 'blue' : g.checkOut <= today ? 'gray' : 'green'}>{state(g)}</Pill>;
  return <>
    <PageHeader title="Khách lưu trú" description="Mỗi dòng là một người trong một lượt ở. Chọn tên để mở booking hoặc hợp đồng." />
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          { key: '', label: 'Lượt lưu trú', count: matches.length },
          { key: 'visa', label: 'Visa đến hạn', count: matches.filter((g) => expires(g.visaExpiry)).length },
          { key: 'registration', label: 'Đăng ký đến hạn', count: matches.filter((g) => expires(g.registeredUntil)).length },
          { key: 'expired', label: 'Đã hết hạn', count: matches.filter(expired).length },
        ].map(({ key, label, count }) => (
          <Button key={key} variant={key === filter ? 'default' : 'outline'} aria-pressed={key === filter}
            className="h-auto min-h-12 min-w-0 justify-between gap-1 px-2 text-left text-xs whitespace-normal md:px-4 md:py-4 md:text-sm"
            onClick={() => { setFilter(key); setVisible(pageSize); }}>
            {label}
            <span className={key === 'expired' && count && key !== filter ? 'text-lg text-destructive' : 'text-lg'}>{count}</span>
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap" onChange={() => setVisible(pageSize)}>
        <div className="relative col-span-2 md:w-64">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" type="search" aria-label="Tìm khách" placeholder="Tên, điện thoại, phòng…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <NativeSelect className="w-full min-w-0 md:w-auto md:max-w-56" aria-label="Tòa" value={property}
          onChange={(e) => { setProperty(e.target.value); setRoom(''); }}>
          <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
          {[...buildings].map(([id, name]) => <NativeSelectOption key={id} value={id}>{name}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect className="w-full min-w-0 md:w-auto md:max-w-60" aria-label="Phòng" value={room} onChange={(e) => setRoom(e.target.value)}>
          <NativeSelectOption value="">Tất cả phòng</NativeSelectOption>
          {[...rooms].map(([id, name]) => <NativeSelectOption key={id} value={id}>{name}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect className="w-full min-w-0 md:w-auto" aria-label="Trạng thái" value={status}
          onChange={(e) => { setStatus(e.target.value as GuestQuery['status']); setProperty(''); setRoom(''); }}>
          <NativeSelectOption value="current">Đang ở</NativeSelectOption>
          <NativeSelectOption value="upcoming">Sắp đến</NativeSelectOption>
          <NativeSelectOption value="past">Đã trả phòng</NativeSelectOption>
          <NativeSelectOption value="all">Mọi lượt ở</NativeSelectOption>
        </NativeSelect>
        <NativeSelect className="w-full min-w-0 md:w-auto" aria-label="Hạn giấy tờ" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <NativeSelectOption value="">Mọi giấy tờ</NativeSelectOption>
          <NativeSelectOption value="visa">Visa đến hạn</NativeSelectOption>
          <NativeSelectOption value="registration">Đăng ký đến hạn</NativeSelectOption>
          <NativeSelectOption value="expired">Đã hết hạn</NativeSelectOption>
          <NativeSelectOption value="missing">Thiếu thông tin</NativeSelectOption>
        </NativeSelect>
        {sort.picker('col-span-2 w-full md:hidden')}
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{filtered.length} kết quả · Đến hạn gồm giấy tờ đã hết hạn hoặc còn tối đa {STAY_NOTICE_DAYS} ngày.</span>
        <SyncStatus query={query} compact />
      </div>
      {query.error ? <ErrorBlock error={query.error} /> : query.isLoading ? <LoadingBlock /> : !rows.length ?
        <EmptyState title="Không có khách phù hợp" /> : <Panel>
        <div className="hidden md:block">
          <DataTable>
            <thead><tr>
              {sort.header('Khách')}{sort.header('Tòa')}{sort.header('Phòng')}{sort.header('Nhận')}{sort.header('Trả')}
              {sort.header('Hạn visa')}{sort.header('Đăng ký')}{sort.header('Hạn đăng ký')}{sort.header('Trạng thái')}
            </tr></thead>
            <tbody>{rows.map((g, index) => <tr key={index} className="cursor-pointer" onClick={() => setOpenId(g.bookingId)}>
              <td className="min-w-36"><button className="text-left font-semibold wrap-anywhere text-primary hover:underline">{g.name}</button>
                <p className="text-xs text-muted-foreground">{g.phone}</p></td>
              <td>{g.propertyName}</td><td>{g.roomName}<p className="text-xs text-muted-foreground">{g.kind === 'monthly' ? 'Tháng' : 'Ngày'}</p></td>
              <td>{formatDate(g.checkIn)}</td><td>{formatDate(g.checkOut)}</td>
              <td>{visa(g)}</td><td>{g.registeredOn ? formatDate(g.registeredOn) : '—'}{g.type && <p className="text-xs text-muted-foreground">{category(g)}</p>}</td>
              <td>{registration(g)}</td><td>{badge(g)}</td>
            </tr>)}</tbody>
          </DataTable>
        </div>
        <ul className="divide-y md:hidden">{rows.map((g, index) => <li key={index}>
          <button className="w-full space-y-1.5 p-4 text-left text-sm" onClick={() => setOpenId(g.bookingId)}>
            <div className="flex items-center gap-2"><strong className="min-w-0 flex-1 wrap-anywhere">{g.name}</strong>{badge(g)}<ChevronRight className="size-4" /></div>
            <p className="wrap-anywhere">{g.propertyName} · {g.roomName} · {g.kind === 'monthly' ? 'Tháng' : 'Ngày'} {g.phone && '· ' + g.phone}</p>
            <p className="text-muted-foreground">{formatDate(g.checkIn)} → {formatDate(g.checkOut)}</p>
            {g.type === 'foreign' && <p>Visa · {visa(g)}</p>}
            {!g.readOnly && <p>{category(g)} · {g.registeredOn && formatDate(g.registeredOn) + ' → '}{registration(g)}</p>}
          </button>
        </li>)}</ul>
        {rows.length < filtered.length && <Button variant="ghost" onClick={() => setVisible(visible + pageSize)}>Xem thêm</Button>}
      </Panel>}
    </div>
    <BookingDialog open={!!openId} bookingId={openId} onClose={() => setOpenId(null)} />
  </>;
}
