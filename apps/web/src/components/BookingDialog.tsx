import {
  addDays,
  AUDIT_ACTION_LABELS,
  BOOKING_STATUSES,
  diffDays,
  KIND_LABELS,
  STATUS_LABELS,
  todayIso,
  type AuditLogEntry,
  type BookingDetail,
  type BookingInput,
  type BookingKind,
  type BookingStatus,
  type BookingUpdate,
  type RateMode,
} from '@mestay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, History, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, formatVND } from '@/lib/format';
import {
  keys,
  useBooking,
  useBookingHistory,
  useCancelBooking,
  useChannels,
  useDeleteBooking,
  useRestoreBooking,
  useRoomOptions,
  useSaveBooking,
  useSetClosure,
} from '@/lib/queries';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Field, FormError, Input, Select, Textarea } from './ui/form';
import { LoadingBlock } from './ui/misc';
import { MoneyInput, moneyText, moneyValue } from './ui/money-input';

export interface BookingDefaults {
  roomId?: string;
  checkIn?: string;
}

interface FormState {
  roomId: string;
  kind: BookingKind;
  channelId: string;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  arrivalTime: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  adults: string;
  children: string;
  rateMode: RateMode;
  nightlyRate: string;
  totalAmount: string;
  paidAmount: string;
  notes: string;
  externalRef: string;
}

function emptyForm(defaults?: BookingDefaults): FormState {
  const checkIn = defaults?.checkIn ?? todayIso();
  return {
    roomId: defaults?.roomId ?? '',
    kind: 'reservation',
    channelId: '',
    status: 'confirmed',
    checkIn,
    checkOut: addDays(checkIn, 1),
    arrivalTime: '',
    guestName: '',
    guestPhone: '',
    guestEmail: '',
    adults: '2',
    children: '0',
    rateMode: 'total',
    nightlyRate: '',
    totalAmount: '',
    paidAmount: '',
    notes: '',
    externalRef: '',
  };
}

function formFromBooking(b: BookingDetail): FormState {
  return {
    roomId: b.roomId,
    kind: b.kind,
    channelId: b.channel?.id ?? '',
    status: b.status,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    arrivalTime: b.arrivalTime ?? '',
    guestName: b.guestName ?? '',
    guestPhone: b.guestPhone ?? '',
    guestEmail: b.guestEmail ?? '',
    adults: String(b.adults),
    children: String(b.children),
    rateMode: b.rateMode,
    nightlyRate: moneyText(b.nightlyRate),
    totalAmount: moneyText(b.totalAmount),
    paidAmount: moneyText(b.paidAmount),
    notes: b.notes ?? '',
    externalRef: b.externalRef ?? '',
  };
}

const toInt = (s: string, fallback: number) => (s.trim() === '' ? fallback : Math.max(0, Math.trunc(Number(s)) || 0));

export function BookingDialog({
  open,
  onClose,
  bookingId,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  bookingId?: string | null;
  defaults?: BookingDefaults;
}) {
  const user = useUser();
  const qc = useQueryClient();
  const isEdit = !!bookingId;
  const { data: booking, isLoading } = useBooking(open && bookingId ? bookingId : null);
  const { data: roomOptions = [] } = useRoomOptions();
  const { data: channels = [] } = useChannels();
  const save = useSaveBooking();
  const cancel = useCancelBooking();
  const remove = useDeleteBooking();
  const restore = useRestoreBooking();
  const [form, setForm] = useState<FormState>(() => emptyForm(defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setShowHistory(false);
    if (!isEdit) setForm(emptyForm(defaults));
  }, [open, isEdit, defaults]);

  useEffect(() => {
    if (booking) setForm(formFromBooking(booking));
  }, [booking]);

  // Kênh mặc định cho booking mới: kênh đầu tiên được bật.
  const enabledChannels = channels.filter((c) => c.enabled || c.id === booking?.channel?.id);
  useEffect(() => {
    if (!isEdit && open && !form.channelId && enabledChannels[0]) {
      setForm((f) => ({ ...f, channelId: enabledChannels[0]!.id }));
    }
  }, [isEdit, open, form.channelId, enabledChannels]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const imported = !!booking?.imported;
  const deleted = !!booking?.deletedAt;
  const isBlock = form.kind === 'block';
  const roomProperty = roomOptions.find((p) => p.rooms.some((r) => r.id === form.roomId));
  const readOnly = deleted || !!roomProperty?.readOnly;
  const nights = form.checkIn && form.checkOut && form.checkOut > form.checkIn ? diffDays(form.checkIn, form.checkOut) : 0;
  const channel = channels.find((c) => c.id === form.channelId);

  const nightly = moneyValue(form.nightlyRate);
  const totalInput = moneyValue(form.totalAmount);
  const total = form.rateMode === 'per_night' ? (nightly ?? 0) * nights : (totalInput ?? 0);
  const paid = moneyValue(form.paidAmount) ?? 0;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    if (!isBlock && form.rateMode === 'per_night' && nightly === null) {
      setErrors({ nightlyRate: 'Nhập giá mỗi đêm (VD: 850k)' });
      return;
    }
    if ([form.totalAmount, form.paidAmount, form.nightlyRate].some((t) => t.trim() && moneyValue(t) === null)) {
      setFormError('Có ô số tiền chưa đúng. Gõ dạng 2tr5, 850k hoặc 1.500.000');
      return;
    }
    const common = {
      channelId: isBlock ? null : form.channelId || null,
      externalRef: isBlock ? null : form.externalRef,
      guestName: form.guestName,
      guestPhone: form.guestPhone,
      guestEmail: form.guestEmail,
      arrivalTime: form.arrivalTime || null,
      adults: toInt(form.adults, 1),
      children: toInt(form.children, 0),
      rateMode: isBlock ? ('total' as const) : form.rateMode,
      nightlyRate: !isBlock && form.rateMode === 'per_night' ? nightly : null,
      totalAmount: isBlock ? 0 : form.rateMode === 'per_night' ? total : (totalInput ?? 0),
      paidAmount: isBlock ? 0 : paid,
      notes: form.notes,
      status: form.status,
    };
    try {
      if (isEdit) {
        const data: BookingUpdate = {
          ...common,
          version: booking!.version,
          ...(imported ? {} : { roomId: form.roomId, checkIn: form.checkIn, checkOut: form.checkOut }),
        };
        await save.mutateAsync({ id: bookingId!, data });
      } else {
        const data: BookingInput = {
          ...common,
          roomId: form.roomId,
          kind: form.kind,
          checkIn: form.checkIn,
          checkOut: form.checkOut,
        };
        await save.mutateAsync({ data });
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.issues?.length) {
        setErrors(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
      }
      // Người khác vừa sửa: tải lại bản mới nhất.
      if (err instanceof ApiError && err.status === 409 && err.message.includes('người khác sửa')) {
        await qc.invalidateQueries({ queryKey: [...keys.bookings, 'detail', bookingId] });
      }
      setFormError(errorMessage(err));
    }
  }

  async function onCancelBooking() {
    if (!bookingId) return;
    const reason = window.prompt('Hủy booking này? Phòng sẽ được mở lại.\nLý do hủy (không bắt buộc):', '');
    if (reason === null) return;
    try {
      await cancel.mutateAsync({ id: bookingId, reason: reason.trim() || undefined });
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  async function onDelete() {
    if (!bookingId) return;
    const reason = window.prompt(
      'Xóa booking này? Booking sẽ ẩn khỏi lịch và báo cáo; chủ đầu tư vẫn xem lại và khôi phục được.\nLý do xóa (không bắt buộc):',
      '',
    );
    if (reason === null) return;
    try {
      await remove.mutateAsync({ id: bookingId, reason: reason.trim() || undefined });
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  async function onRestore() {
    if (!bookingId) return;
    try {
      await restore.mutateAsync(bookingId);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  const title = isEdit ? (isBlock ? 'Khóa phòng' : 'Chi tiết booking') : 'Tạo booking';
  const canAct = isEdit && !readOnly && booking;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      className="max-w-3xl"
      footer={
        <>
          {canAct && booking.status !== 'cancelled' && (
            <Button variant="secondary" onClick={onCancelBooking} disabled={cancel.isPending}>
              Hủy booking
            </Button>
          )}
          {canAct && (
            <Button variant="ghost" onClick={onDelete} disabled={remove.isPending} className="mr-auto text-red-600">
              <Trash2 className="size-4" /> Xóa
            </Button>
          )}
          {deleted && user.role === 'owner' && (
            <Button variant="secondary" onClick={onRestore} disabled={restore.isPending} className="mr-auto">
              <RotateCcw className="size-4" /> Khôi phục
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {!readOnly && (
            <Button type="submit" form="booking-form" disabled={save.isPending}>
              {save.isPending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          )}
        </>
      }
    >
      {isEdit && (isLoading || !booking) ? (
        <LoadingBlock />
      ) : (
        <form id="booking-form" onSubmit={onSubmit} className="space-y-4">
          <FormError message={formError} />
          {deleted && booking && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              Booking đã bị xóa lúc {formatDateTime(booking.deletedAt)}
              {booking.deleteReason ? `. Lý do: ${booking.deleteReason}` : ''}.
            </div>
          )}
          {!deleted && roomProperty?.readOnly && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Bạn chỉ có quyền xem tòa này.
            </div>
          )}
          {imported && (
            <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
              Booking đồng bộ từ {booking?.channel?.name}. Ngày và phòng do kênh quyết định; hãy bổ sung tên khách và số tiền để thống kê doanh thu.
            </div>
          )}
          {booking && booking.sameRefRooms.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Cùng mã đặt phòng với: {booking.sameRefRooms.join(', ')}
            </div>
          )}

          {!isEdit && (
            <div className="flex gap-2">
              {(['reservation', 'block'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => set('kind', k)}
                  className={cn(
                    'rounded-md border px-3 py-1.5 text-sm',
                    form.kind === k
                      ? 'border-brand-600 bg-brand-50 font-medium text-brand-800'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50',
                  )}
                >
                  {KIND_LABELS[k]}
                </button>
              ))}
            </div>
          )}

          <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
            <Field label="Phòng" error={errors.roomId} className="sm:col-span-2">
              <Select value={form.roomId} onChange={(e) => set('roomId', e.target.value)} disabled={imported} required>
                <option value="">— Chọn phòng —</option>
                {roomOptions.map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {p.rooms.map((r) => (
                      <option key={r.id} value={r.id} disabled={p.readOnly}>
                        {r.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Ngày đến" error={errors.checkIn}>
              <Input
                type="date"
                value={form.checkIn}
                disabled={imported}
                onChange={(e) => {
                  const checkIn = e.target.value;
                  setForm((f) => ({ ...f, checkIn, checkOut: f.checkOut <= checkIn ? addDays(checkIn, 1) : f.checkOut }));
                }}
                required
              />
            </Field>
            <Field label="Ngày đi" error={errors.checkOut} hint={nights > 0 ? `${nights} đêm` : undefined}>
              <Input
                type="date"
                value={form.checkOut}
                min={addDays(form.checkIn, 1)}
                disabled={imported}
                onChange={(e) => set('checkOut', e.target.value)}
                required
              />
            </Field>

            {!isBlock && (
              <>
                <Field label="Kênh bán" error={errors.channelId}>
                  <Select value={form.channelId} onChange={(e) => set('channelId', e.target.value)} required>
                    <option value="">— Chọn kênh —</option>
                    {enabledChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Mã đặt phòng trên kênh"
                  error={errors.externalRef}
                  hint={channel?.isOta ? 'Dùng để đối soát và tránh nhập trùng' : 'Không bắt buộc'}
                >
                  <Input value={form.externalRef} onChange={(e) => set('externalRef', e.target.value.toUpperCase())} />
                </Field>
                <Field label="Tên khách" error={errors.guestName}>
                  <Input value={form.guestName} onChange={(e) => set('guestName', e.target.value)} placeholder="Nguyễn Văn A" />
                </Field>
                <Field label="Số điện thoại" error={errors.guestPhone}>
                  <Input value={form.guestPhone} onChange={(e) => set('guestPhone', e.target.value)} inputMode="tel" />
                </Field>
                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                  <Field label="Người lớn" error={errors.adults}>
                    <Input type="number" min={0} max={50} value={form.adults} onChange={(e) => set('adults', e.target.value)} />
                  </Field>
                  <Field label="Trẻ em" error={errors.children}>
                    <Input type="number" min={0} max={50} value={form.children} onChange={(e) => set('children', e.target.value)} />
                  </Field>
                  <Field label="Giờ đến dự kiến" error={errors.arrivalTime}>
                    <Input type="time" value={form.arrivalTime} onChange={(e) => set('arrivalTime', e.target.value)} />
                  </Field>
                </div>

                {/* Tiền: nhập tổng hoặc giá mỗi đêm, bên còn lại tự tính. */}
                <div className="space-y-3 rounded-lg border border-slate-200 p-3 sm:col-span-2">
                  <div className="flex gap-1 rounded-md bg-slate-100 p-1 text-sm">
                    {(
                      [
                        ['total', 'Nhập tổng tiền'],
                        ['per_night', 'Nhập giá mỗi đêm'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => set('rateMode', mode)}
                        className={cn(
                          'flex-1 rounded px-3 py-1',
                          form.rateMode === mode ? 'bg-white font-medium shadow-sm' : 'text-slate-600',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {form.rateMode === 'per_night' ? (
                      <Field
                        label="Giá mỗi đêm"
                        error={errors.nightlyRate}
                        hint={nights > 0 && nightly ? `Tổng ${nights} đêm: ${formatVND(total)}` : 'Gõ tắt: 850k, 1tr2'}
                      >
                        <MoneyInput value={form.nightlyRate} onChange={(v) => set('nightlyRate', v)} />
                      </Field>
                    ) : (
                      <Field
                        label="Tổng tiền chủ nhận"
                        error={errors.totalAmount}
                        hint={
                          nights > 0 && totalInput
                            ? `≈ ${formatVND(Math.round(totalInput / nights))} / đêm`
                            : 'Số tiền thực nhận sau phí kênh. Gõ tắt: 2tr5'
                        }
                      >
                        <MoneyInput value={form.totalAmount} onChange={(v) => set('totalAmount', v)} />
                      </Field>
                    )}
                    <Field
                      label="Đã thanh toán"
                      error={errors.paidAmount}
                      hint={total > paid ? `Còn thu: ${formatVND(total - paid)}` : undefined}
                    >
                      <MoneyInput value={form.paidAmount} onChange={(v) => set('paidAmount', v)} placeholder="0" />
                    </Field>
                  </div>
                </div>

                <Field label="Trạng thái" error={errors.status}>
                  <Select value={form.status} onChange={(e) => set('status', e.target.value as BookingStatus)}>
                    {BOOKING_STATUSES.filter((s) => isEdit || s !== 'cancelled').map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Email" error={errors.guestEmail}>
                  <Input type="email" value={form.guestEmail} onChange={(e) => set('guestEmail', e.target.value)} />
                </Field>
              </>
            )}
            <Field label="Ghi chú" error={errors.notes} className="sm:col-span-2">
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder={isBlock ? 'Lý do khóa phòng (bảo trì, chủ nhà dùng…)' : ''}
              />
            </Field>
          </fieldset>

          {booking && booking.closures.length > 0 && !deleted && (
            <ClosureChecklist booking={booking} disabled={readOnly} />
          )}

          {booking && (
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
              Tạo bởi {booking.createdByName ?? 'hệ thống'} lúc {formatDateTime(booking.createdAt)}
              {booking.updatedByName && booking.updatedAt !== booking.createdAt
                ? ` · Sửa gần nhất: ${booking.updatedByName} lúc ${formatDateTime(booking.updatedAt)}`
                : ''}
              {booking.cancelReason ? ` · Lý do hủy: ${booking.cancelReason}` : ''}
              <button
                type="button"
                className="ml-2 inline-flex items-center gap-1 text-brand-700 hover:underline"
                onClick={() => setShowHistory((v) => !v)}
              >
                <History className="size-3" /> {showHistory ? 'Ẩn lịch sử' : 'Xem lịch sử thay đổi'}
              </button>
              {showHistory && <BookingHistory bookingId={booking.id} />}
            </div>
          )}
        </form>
      )}
    </Dialog>
  );
}

/** Nhắc khóa lịch trên các kênh khác mà phòng đang đăng bán. */
function ClosureChecklist({ booking, disabled }: { booking: BookingDetail; disabled: boolean }) {
  const setClosure = useSetClosure();
  const pending = booking.closures.filter((c) => !c.closedAt).length;
  return (
    <div className={cn('rounded-lg border p-3', pending ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50')}>
      <div className="mb-2 text-sm font-medium text-slate-800">
        {pending ? `Cần khóa lịch trên ${pending} kênh khác` : 'Đã khóa lịch trên mọi kênh khác'}
      </div>
      <div className="flex flex-wrap gap-2">
        {booking.closures.map((c) => (
          <button
            key={c.channel.id}
            type="button"
            disabled={disabled || setClosure.isPending}
            onClick={() => setClosure.mutate({ id: booking.id, channelId: c.channel.id, closed: !c.closedAt })}
            title={c.closedAt ? `Đã khóa bởi ${c.closedByName ?? '—'} lúc ${formatDateTime(c.closedAt)}. Bấm để bỏ đánh dấu.` : 'Bấm khi đã khóa ngày trên kênh này'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
              c.closedAt ? 'border-emerald-300 bg-white text-emerald-700' : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-100',
            )}
          >
            {c.closedAt ? <Check className="size-3.5" /> : <span className="size-2 rounded-full" style={{ backgroundColor: c.channel.color }} />}
            {c.channel.name}
          </button>
        ))}
      </div>
    </div>
  );
}

const FIELD_LABELS: Record<string, string> = {
  roomId: 'Phòng',
  checkIn: 'Ngày đến',
  checkOut: 'Ngày đi',
  channelId: 'Kênh',
  status: 'Trạng thái',
  guestName: 'Tên khách',
  guestPhone: 'SĐT',
  guestEmail: 'Email',
  adults: 'Người lớn',
  children: 'Trẻ em',
  rateMode: 'Cách nhập tiền',
  nightlyRate: 'Giá mỗi đêm',
  totalAmount: 'Tổng tiền',
  paidAmount: 'Đã thanh toán',
  notes: 'Ghi chú',
  externalRef: 'Mã đặt phòng',
  arrivalTime: 'Giờ đến',
  cancelReason: 'Lý do hủy',
  deleteReason: 'Lý do xóa',
  deletedAt: 'Đã xóa',
  propertyId: 'Tòa',
};

function formatValue(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (field === 'status') return STATUS_LABELS[v as BookingStatus] ?? String(v);
  if (typeof v === 'number' && /Amount|Rate/.test(field)) return formatVND(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return formatDateTime(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  return String(v);
}

function BookingHistory({ bookingId }: { bookingId: string }) {
  const { data = [], isLoading } = useBookingHistory(bookingId);
  const { data: channels = [] } = useChannels();
  const channelName = (id: unknown) => channels.find((c) => c.id === id)?.name ?? String(id ?? '—');
  if (isLoading) return <div className="mt-2">Đang tải…</div>;
  return (
    <ol className="mt-2 space-y-1.5 text-slate-600">
      {data.map((h: AuditLogEntry) => (
        <li key={h.id}>
          <span className="text-slate-400">{formatDateTime(h.createdAt)}</span> · <b className="text-slate-700">{h.actorName}</b>{' '}
          {AUDIT_ACTION_LABELS[h.action as keyof typeof AUDIT_ACTION_LABELS]?.toLowerCase() ??
            (h.action === 'close_channel' ? 'đã khóa lịch trên' : h.action === 'reopen_channel' ? 'bỏ đánh dấu khóa lịch trên' : h.action)}
          {(h.action === 'close_channel' || h.action === 'reopen_channel') && h.changes?.channelId
            ? ` ${channelName(h.changes.channelId[1])}`
            : ''}
          {h.action !== 'close_channel' && h.action !== 'reopen_channel' && h.changes && (
            <span>
              :{' '}
              {Object.entries(h.changes)
                .map(([field, [a, b]]) =>
                  field === 'channelId'
                    ? `Kênh ${channelName(a)} → ${channelName(b)}`
                    : `${FIELD_LABELS[field] ?? field} ${formatValue(field, a)} → ${formatValue(field, b)}`,
                )
                .join('; ')}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

