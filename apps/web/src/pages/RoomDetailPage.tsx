import { CHANNELS, SOURCE_LABELS, type Channel, type IcalFeedInput } from '@mestay/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { keys, useRoom } from '@/lib/queries';

interface SyncResult {
  feedId: string;
  ok: boolean;
  error?: string;
  events: number;
  created: number;
  updated: number;
  cancelled: number;
  conflicts: number;
}

const WHERE_TO_FIND: Record<Channel, string> = {
  airbnb: 'Airbnb: Lịch → Cài đặt → Kết nối lịch → Xuất lịch / Nhập lịch',
  booking: 'Booking.com extranet: Giá & Tình trạng phòng trống → Đồng bộ lịch',
  agoda: 'Agoda YCS: Lịch → Đồng bộ lịch (iCal)',
  other: 'Mục đồng bộ lịch / iCal của kênh',
};

export function RoomDetailPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const canEdit = user.role === 'owner' || user.role === 'manager';
  const { data, isLoading, error } = useRoom(id);
  const qc = useQueryClient();
  const [form, setForm] = useState<IcalFeedInput>({ channel: 'airbnb', url: '' });
  const [results, setResults] = useState<SyncResult[] | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: keys.room(id) });
  const addFeed = useMutation({
    mutationFn: (body: IcalFeedInput) => api(`/rooms/${id}/ical-feeds`, { method: 'POST', body }),
    onSuccess: async () => {
      setForm((f) => ({ ...f, url: '' }));
      await refresh();
    },
  });
  const removeFeed = useMutation({
    mutationFn: (feedId: string) => api(`/ical-feeds/${feedId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  const sync = useMutation({
    mutationFn: () => api<SyncResult[]>(`/rooms/${id}/sync`, { method: 'POST' }),
    onSuccess: async (r) => {
      setResults(r);
      await Promise.all([
        refresh(),
        qc.invalidateQueries({ queryKey: keys.calendar }),
        qc.invalidateQueries({ queryKey: keys.bookings }),
        qc.invalidateQueries({ queryKey: keys.conflicts }),
      ]);
    },
  });

  if (error) return <ErrorBlock error={error} />;
  if (isLoading || !data) return <LoadingBlock />;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    addFeed.mutate(form);
  }

  return (
    <>
      <Link to={`/properties/${data.propertyId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" /> {data.propertyName}
      </Link>
      <PageHeader
        title={`Phòng ${data.name}`}
        description={data.roomTypeName ?? undefined}
        actions={
          <Button variant="secondary" onClick={() => sync.mutate()} disabled={sync.isPending || data.feeds.length === 0}>
            <RefreshCw className={`size-4 ${sync.isPending ? 'animate-spin' : ''}`} /> Đồng bộ ngay
          </Button>
        }
      />

      {results && (
        <div className="mb-4 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm">
          {results.map((r) => {
            const feed = data.feeds.find((f) => f.id === r.feedId);
            return (
              <div key={r.feedId}>
                <b>{feed ? SOURCE_LABELS[feed.channel] : 'Feed'}:</b>{' '}
                {r.ok
                  ? `${r.events} sự kiện · ${r.created} mới · ${r.updated} cập nhật · ${r.cancelled} hủy${r.conflicts ? ` · ⚠️ ${r.conflicts} trùng lịch` : ''}`
                  : `Lỗi: ${r.error}`}
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-6">
        <Card>
          <CardHeader
            title="1. Xuất lịch MeStay sang các kênh"
            description="Dán link tương ứng vào mục Nhập lịch (Import calendar) của từng kênh. Kênh sẽ tự chặn những ngày phòng đã có khách."
          />
          <div className="divide-y divide-slate-100">
            {(['airbnb', 'booking', 'agoda'] as const).map((c) => (
              <ExportRow key={c} label={SOURCE_LABELS[c]} url={`${data.exportUrl}?channel=${c}`} hint={WHERE_TO_FIND[c]} />
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="2. Nhập lịch từ các kênh vào MeStay"
            description="Dán link Xuất lịch (Export calendar) của từng kênh. Hệ thống tự kéo về vài phút một lần và báo động nếu trùng phòng."
          />
          {canEdit && (
            <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2 border-b border-slate-100 px-4 py-3">
              <Field label="Kênh" className="w-40">
                <Select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value as Channel })}>
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {SOURCE_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Link iCal (.ics)" className="min-w-64 flex-1">
                <Input type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" required />
              </Field>
              <Button type="submit" disabled={addFeed.isPending}>
                Thêm
              </Button>
              <div className="w-full">
                <FormError message={addFeed.error ? errorMessage(addFeed.error) : null} />
              </div>
            </form>
          )}
          {data.feeds.length === 0 ? (
            <EmptyState title="Chưa kết nối kênh nào" description={WHERE_TO_FIND[form.channel]} />
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Kênh</th>
                  <th>Link</th>
                  <th>Lần đồng bộ cuối</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.feeds.map((f) => (
                  <tr key={f.id}>
                    <td className="font-medium">{SOURCE_LABELS[f.channel]}</td>
                    <td className="max-w-xs truncate text-slate-500" title={f.url}>
                      {f.url}
                    </td>
                    <td className="whitespace-nowrap text-slate-600">{formatDateTime(f.lastSyncedAt)}</td>
                    <td>
                      {f.lastStatus === 'ok' && <Badge tone="green">Ổn định</Badge>}
                      {f.lastStatus === 'never' && <Badge>Chưa đồng bộ</Badge>}
                      {f.lastStatus === 'error' && (
                        <span title={f.lastError ?? ''}>
                          <Badge tone="red">Lỗi</Badge>
                          <div className="mt-1 max-w-xs truncate text-xs text-red-600">{f.lastError}</div>
                        </span>
                      )}
                    </td>
                    <td className="text-right">
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => window.confirm('Gỡ kết nối kênh này? Booking đã kéo về vẫn được giữ.') && removeFeed.mutate(f.id)}
                          aria-label="Gỡ kết nối"
                        >
                          <Trash2 className="size-4" />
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
    </>
  );
}

function ExportRow({ label, url, hint }: { label: string; url: string; hint: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="w-28 shrink-0 text-sm font-medium">{label}</div>
      <div className="min-w-0 flex-1">
        <code className="block truncate rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">{url}</code>
        <div className="mt-1 text-xs text-slate-500">{hint}</div>
      </div>
      <Button size="sm" variant="secondary" onClick={copy}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? 'Đã chép' : 'Chép link'}
      </Button>
    </div>
  );
}
