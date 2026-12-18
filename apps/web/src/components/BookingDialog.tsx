import {
  addDays,
  AUDIT_ACTION_LABELS,
  bookingUpdateSchema,
  diffDays,
  KIND_LABELS,
  todayIso,
  type AuditLogEntry,
  type BookingDetail,
  type BookingInput,
  type BookingKind,
  type BookingUpdate,
  type RateMode,
} from '@mestay/shared';
import { Check, History, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ChannelIcon } from '@/components/common/channel-icon';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ActionButton } from '@/components/common/action-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ApiError, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatDate, formatDateTime, formatVND } from '@/lib/format';
import {
  useBooking,
  useBookingHistory,
  useBookingReceipt,
  useChannels,
  useDeleteBooking,
  useInvalidateBookingViews,
  useRestoreBooking,
  useRoomOptions,
  useSaveBooking,
  useSetClosure,
} from '@/lib/queries';
import { formSnapshot } from '@/lib/form-changes';
import { cn } from '@/lib/utils';
import { AppDialog } from './common/app-dialog';
import { useConfirm } from './common/confirm';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from './common/form';
import { LoadingBlock } from './common/page';

export interface BookingDefaults {
  roomId?: string;
  checkIn?: string;
}

interface FormState {
  roomId: string;
  kind: BookingKind;
  channelId: string;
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
  notes: string;
  externalRef: string;
}

function emptyForm(defaults?: BookingDefaults): FormState {
  const checkIn = defaults?.checkIn ?? todayIso();
  return {
    roomId: defaults?.roomId ?? '',
    kind: 'reservation',
    channelId: '',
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
    notes: '',
    externalRef: '',
  };
}

function formFromBooking(b: BookingDetail): FormState {
  return {
    roomId: b.roomId,
    kind: b.kind,
    channelId: b.channel?.id ?? '',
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
    notes: b.notes ?? '',
    externalRef: b.externalRef ?? '',
  };
}

const toInt = (s: string, fallback: number) => (s.trim() === '' ? fallback : Math.max(0, Math.trunc(Number(s)) || 0));

function bookingRates(form: FormState) {
  const nights = form.checkIn && form.checkOut && form.checkOut > form.checkIn ? diffDays(form.checkIn, form.checkOut) : 0;
  const nightly = moneyValue(form.nightlyRate);
  const totalInput = moneyValue(form.totalAmount);
  const total = form.rateMode === 'per_night' ? (nightly ?? 0) * nights : (totalInput ?? 0);
  return { nights, nightly, totalInput, total };
}

function bookingValues(form: FormState) {
  const isBlock = form.kind === 'block';
  const { nightly, total } = bookingRates(form);
  return {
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
    totalAmount: isBlock ? 0 : total,
    notes: form.notes,
  };
}

// So sánh đúng dữ liệu gửi đi, bỏ qua ô giá đang ẩn và mã của từng lần lưu.
function bookingSnapshot(form: FormState, version: number) {
  return formSnapshot(bookingUpdateSchema, {
    ...bookingValues(form),
    version,
    roomId: form.roomId,
    checkIn: form.checkIn,
    checkOut: form.checkOut,
  });
}

interface BookingDialogProps {
  open: boolean;
  onClose: () => void;
  bookingId?: string | null;
  defaults?: BookingDefaults;
}

export function BookingDialog(props: BookingDialogProps) {
  return props.open ? <BookingEditor key={props.bookingId ?? 'new'} {...props} /> : null;
}

function BookingEditor({ onClose, bookingId, defaults }: BookingDialogProps) {
  const user = useUser();
  const isEdit = !!bookingId;
  const detail = useBooking(bookingId ?? null);
  const booking = detail.data;
  const rooms = useRoomOptions();
  const roomOptions = rooms.data ?? [];
  const invalidate = useInvalidateBookingViews();
  const { data: channels = [], isLoading: loadingChannels, error: channelError } = useChannels();
  const save = useSaveBooking();
  const remove = useDeleteBooking();
  const restore = useRestoreBooking();
  const setClosure = useSetClosure();
  const [reloading, setReloading] = useState(false);
  const { confirm, element: confirmElement } = useConfirm();
  const [form, setForm] = useState<FormState>(() => emptyForm(defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const history = useBookingHistory(bookingId ?? null, showHistory);

  const [base, setBase] = useState<BookingDetail>();
  const submitting = useRef(false);
  const [uncertain, setUncertain] = useState<string | null>(null);
  const receipt = useBookingReceipt(uncertain);
  const verifiedId = receipt.data?.bookingId;
  useEffect(() => {
    if (!verifiedId) return;
    toast.success('Máy chủ đã xác nhận lưu booking.');
    void invalidate({ kind: 'receipt', id: verifiedId });
    onClose();
  }, [verifiedId, invalidate, onClose]);

  // Giữ cả giá trị lẫn phiên bản gốc khi có bản nháp. Không ghép bản nháp với version mới.
  const original = useMemo(() => base && bookingSnapshot(formFromBooking(base), base.version), [base]);
  const dirty = !!base && bookingSnapshot(form, base.version) !== original;
  const conflict = !!base && !!booking && base.version !== booking.version;
  const denied = detail.error instanceof ApiError && [403, 404].includes(detail.error.status);
  const unavailable = denied || (isEdit && !base && !!detail.error);
  const busy = save.isPending || remove.isPending || restore.isPending || setClosure.isPending || reloading;
  const checking = !!uncertain && (!receipt.isSuccess || receipt.isFetching || !!verifiedId);

  function loadBooking(next: BookingDetail) {
    setBase(next);
    setForm(formFromBooking(next));
    setFormError(null);
    setErrors({});
    setUncertain(null);
  }

  useEffect(() => {
    if (denied && base) {
      setBase(undefined);
      setForm(emptyForm());
      setShowHistory(false);
    } else if (booking && detail.isSuccess && !dirty && !busy && !uncertain && (!base || conflict)) {
      loadBooking(booking);
    }
  }, [booking, dirty, busy, uncertain, denied, base, conflict, detail.isSuccess]);

  async function reloadBooking() {
    const result = await confirm({
      title: 'Nạp phiên bản mới?',
      description: 'Các thay đổi chưa lưu của bạn sẽ bị bỏ.',
      confirmText: 'Nạp bản mới',
      destructive: true,
    });
    if (result === null) return;
    setReloading(true);
    try {
      const latest = await detail.refetch();
      if (latest.isSuccess) loadBooking(latest.data);
      else setFormError(errorMessage(latest.error));
    } finally {
      setReloading(false);
    }
  }

  // Kênh mặc định cho booking mới: kênh đầu tiên được bật.
  const enabledChannels = channels.filter((c) => c.enabled || c.id === booking?.channel?.id);
  // Vẫn hiển thị nguồn gốc của booking cũ khi quản trị viên đã ẩn kênh.
  const sources = booking?.channel && !enabledChannels.some((c) => c.id === booking.channel?.id)
    ? [...enabledChannels, booking.channel]
    : enabledChannels;
  useEffect(() => {
    if (!isEdit && !form.channelId && enabledChannels[0]) {
      setForm((f) => ({ ...f, channelId: enabledChannels[0]!.id }));
    }
  }, [isEdit, form.channelId, enabledChannels]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const imported = !!booking?.imported;
  const deleted = !!booking?.deletedAt;
  const isBlock = form.kind === 'block';
  const roomProperty = roomOptions.find((p) => p.rooms.some((r) => r.id === form.roomId));
  const sourceProperty = roomOptions.find((p) => p.id === booking?.propertyId);
  const readOnly = deleted || !!roomProperty?.readOnly || !!sourceProperty?.readOnly;
  const missingRoom = !!form.roomId && !!rooms.data && !roomProperty;
  const blocked = busy || checking || conflict || unavailable || missingRoom ||
    !!rooms.error || !rooms.data || (isEdit && (!base || !!detail.error));
  const { nights, nightly, totalInput, total } = bookingRates(form);
  const channel = channels.find((c) => c.id === form.channelId);
  const cannotSave = readOnly || blocked || (isEdit && !dirty) || (!isBlock && (loadingChannels || !sources.length));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current || cannotSave) return;
    setErrors({});
    setFormError(null);
    if (!isBlock && !sources.some((c) => c.id === form.channelId)) {
      setFormError('Vui lòng chọn nguồn đặt phòng.');
      return;
    }
    if (!isBlock && form.rateMode === 'per_night' && nightly === null) {
      setErrors({ nightlyRate: 'Nhập giá mỗi đêm' });
      setFormError('Vui lòng nhập giá mỗi đêm.');
      return;
    }
    const requestId = uncertain ?? crypto.randomUUID();
    const common = { ...bookingValues(form), requestId };
    submitting.current = true;
    try {
      if (isEdit) {
        const data: BookingUpdate = {
          ...common,
          version: base!.version,
          ...(imported ? {} : { roomId: form.roomId, checkIn: form.checkIn, checkOut: form.checkOut }),
        };
        await save.mutateAsync({ id: bookingId!, data });
        toast.success('Đã lưu booking');
      } else {
        const data: BookingInput = {
          ...common,
          roomId: form.roomId,
          kind: form.kind,
          checkIn: form.checkIn,
          checkOut: form.checkOut,
        };
        await save.mutateAsync({ data });
        toast.success(isBlock ? 'Đã khóa phòng' : 'Đã tạo booking');
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.outcomeUnknown) {
        setUncertain(requestId);
        if (uncertain) void receipt.refetch();
        return;
      }
      if (uncertain && err instanceof ApiError && err.status === 409) {
        // Lần gửi đầu có thể vừa hoàn tất trong lúc người dùng nhấn lưu lại.
        const result = await receipt.refetch();
        if (!result.isSuccess || result.data.bookingId) return;
      }
      setUncertain(null);
      if (err instanceof ApiError && [403, 404].includes(err.status)) {
        void rooms.refetch();
        if (isEdit) void detail.refetch();
      }
      if (err instanceof ApiError && err.issues?.length) {
        setErrors(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
      }
      if (isEdit && err instanceof ApiError && err.status === 409) void detail.refetch();
      setFormError(errorMessage(err));
    } finally {
      submitting.current = false;
    }
  }

  async function onDelete() {
    if (!bookingId || busy) return;
    const reason = await confirm({
      title: isBlock ? 'Mở khóa phòng?' : 'Xóa booking này?',
      description: 'Phòng sẽ được mở lại. Booking ẩn khỏi lịch và báo cáo; chủ đầu tư vẫn xem lại và khôi phục được.',
      confirmText: 'Xóa',
      destructive: true,
      reason: true,
    });
    if (reason === null) return;
    try {
      await remove.mutateAsync({ id: bookingId, reason: reason || undefined });
      toast.success('Đã xóa booking');
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  async function onRestore() {
    if (!bookingId || busy) return;
    try {
      await restore.mutateAsync(bookingId);
      toast.success('Đã khôi phục booking');
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  const title = isBlock ? 'Khóa phòng' : isEdit ? 'Chi tiết booking' : 'Tạo booking';
  const canAct = isEdit && !readOnly && booking && !unavailable;
  const close = () => {
    if (!busy && !submitting.current) onClose();
  };
  async function editAfterCheck() {
    const result = await confirm({
      title: 'Tiếp tục sửa bản nháp?',
      description: 'Nếu yêu cầu cũ vẫn đang xử lý, booking có thể đã được lưu. Hãy kiểm tra lịch trước khi tạo yêu cầu mới.',
      confirmText: 'Tiếp tục sửa',
    });
    if (result === null) return;
    const latest = await receipt.refetch();
    if (latest.isSuccess && !latest.data.bookingId) {
      setUncertain(null);
      setFormError(null);
    }
  }

  const warning = unavailable ? null
    : uncertain ? (checking
      ? receipt.isError ? 'Chưa xác minh được kết quả lưu. Kiểm tra lại trước khi gửi.' : 'Đang kiểm tra kết quả lưu…'
      : 'Chưa tìm thấy lần lưu trên máy chủ. Bạn có thể thử lưu lại.')
    : conflict ? 'Booking đã thay đổi. Bản nháp của bạn vẫn được giữ.'
    : rooms.error || detail.error ? 'Không đồng bộ được dữ liệu. Hãy thử lại trước khi lưu.'
    : missingRoom ? 'Phòng không còn trong danh sách. Vui lòng kiểm tra lại.'
    : formError;

  return (
    <AppDialog
      open
      busy={busy}
      onClose={close}
      title={title}
      size="xl"
      footer={
        <>
          {warning && (
            <div className="max-h-[25dvh] w-full overflow-y-auto">
              <FormError message={warning} />
              {uncertain ? (
                <>
                  <ActionButton loading={receipt.isFetching} variant="link" disabled={busy} onClick={() => void receipt.refetch()}>Kiểm tra lại</ActionButton>
                  {!checking && <Button variant="link" disabled={busy} onClick={editAfterCheck}>Sửa bản nháp</Button>}
                </>
              ) : conflict ? (
                <ActionButton loading={reloading} disabled={busy} variant="link" onClick={reloadBooking}>Nạp bản mới</ActionButton>
              ) : (rooms.error || detail.error) && (
                <ActionButton loading={rooms.isFetching || detail.isFetching} disabled={busy} variant="link" onClick={() => { void rooms.refetch(); if (isEdit) void detail.refetch(); }}>Thử lại</ActionButton>
              )}
            </div>
          )}
          {canAct && (
            <ActionButton loading={remove.isPending} variant="destructive" size="lg" onClick={onDelete} disabled={blocked || !!uncertain} className="mr-auto">
              <Trash2 /> Xóa
            </ActionButton>
          )}
          {deleted && !unavailable && user.role === 'owner' && (
            <ActionButton loading={restore.isPending} variant="outline" size="lg" onClick={onRestore} disabled={busy || conflict || !!detail.error} className="mr-auto">
              <RotateCcw /> Khôi phục
            </ActionButton>
          )}
          <Button variant="outline" size="lg" onClick={close} disabled={busy}>
            Đóng
          </Button>
          {!readOnly && !unavailable && (
            <ActionButton loading={save.isPending} type="submit" size="lg" form="booking-form" disabled={cannotSave}>
              Lưu
            </ActionButton>
          )}
        </>
      }
    >
      {confirmElement}
      {unavailable ? (
        <div className="space-y-3">
          <FormError message={denied ? 'Booking không còn tồn tại hoặc bạn không có quyền xem.' : errorMessage(detail.error)} />
          <ActionButton loading={detail.isFetching} variant="outline" onClick={() => void detail.refetch()}>Thử lại</ActionButton>
        </div>
      ) : (isEdit && !base) || rooms.isLoading ? (
        <LoadingBlock />
      ) : (
        <form id="booking-form" onSubmit={onSubmit} className="min-w-0 space-y-5">
          {deleted && booking && (
            <Alert variant="destructive">
              <AlertDescription>
                Booking đã bị xóa lúc {formatDateTime(booking.deletedAt)}
                {booking.deleteReason ? `. Lý do: ${booking.deleteReason}` : ''}.
              </AlertDescription>
            </Alert>
          )}
          {!deleted && readOnly && (
            <Alert>
              <AlertDescription>Bạn chỉ có quyền xem tòa này.</AlertDescription>
            </Alert>
          )}
          {imported && (
            <Alert>
              <AlertDescription>
                Booking đồng bộ từ {booking?.channel?.name}. Ngày và phòng do kênh quyết định; hãy bổ sung tên khách và số tiền để
                thống kê doanh thu.
              </AlertDescription>
            </Alert>
          )}
          {booking && booking.sameRefRooms.length > 0 && (
            <Alert>
              <AlertDescription>Cùng mã đặt phòng với: {booking.sameRefRooms.join(', ')}</AlertDescription>
            </Alert>
          )}

          {!isEdit && (
            <ToggleGroup
              type="single"
              variant="outline"
              disabled={busy || !!uncertain}
              value={form.kind}
              onValueChange={(v) => v && set('kind', v as BookingKind)}
              aria-label="Loại đặt phòng"
              className="w-full rounded-xl bg-muted p-1 md:w-auto"
            >
              {(['reservation', 'block'] as const).map((k) => (
                <ToggleGroupItem key={k} value={k} className="flex-1 border-transparent px-2 md:flex-none md:px-4 data-[state=on]:bg-card data-[state=on]:text-primary data-[state=on]:shadow-sm">
                  {KIND_LABELS[k]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}

          <fieldset disabled={readOnly || busy || !!uncertain} className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-4">
            <FormField label="Phòng" htmlFor="b-room" error={errors.roomId} className="col-span-2">
              <NativeSelect
                id="b-room"
                className="w-full"
                value={form.roomId}
                onChange={(e) => set('roomId', e.target.value)}
                disabled={imported}
                required
              >
                <NativeSelectOption value="">— Chọn phòng —</NativeSelectOption>
                {missingRoom && booking?.roomId === form.roomId && (
                  <NativeSelectOption value={booking.roomId} disabled>
                    {booking.propertyName} · {booking.roomName} (đã ngừng hoặc xóa)
                  </NativeSelectOption>
                )}
                {roomOptions.map((p) => (
                  <NativeSelectOptGroup key={p.id} label={p.name}>
                    {p.rooms.map((r) => (
                      <NativeSelectOption key={r.id} value={r.id} disabled={p.readOnly}>
                        {r.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelectOptGroup>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Ngày đến" htmlFor="b-in" error={errors.checkIn} className="max-[360px]:col-span-2">
              <Input
                id="b-in"
                type="date"
                value={form.checkIn}
                disabled={imported}
                onChange={(e) => {
                  const checkIn = e.target.value;
                  setForm((f) => ({ ...f, checkIn, checkOut: checkIn && f.checkOut <= checkIn ? addDays(checkIn, 1) : f.checkOut }));
                }}
                required
              />
            </FormField>
            <FormField label="Ngày đi" htmlFor="b-out" className="max-[360px]:col-span-2" error={errors.checkOut} hint={nights > 0 ? `${nights} đêm` : undefined}>
              <Input
                id="b-out"
                type="date"
                value={form.checkOut}
                min={form.checkIn ? addDays(form.checkIn, 1) : undefined}
                disabled={imported}
                onChange={(e) => set('checkOut', e.target.value)}
                required
              />
            </FormField>

            {!isBlock && (
              <>
                <fieldset className="col-span-2 border-t pt-4">
                  <legend className="pr-3 text-sm font-semibold">Nguồn đặt phòng</legend>
                  <div className="grid grid-cols-2 gap-2 max-[350px]:grid-cols-1 min-[540px]:grid-cols-3 md:grid-cols-4">
                    {sources.map((c) => (
                      <label
                        key={c.id}
                        className={cn(
                          'flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default',
                          form.channelId === c.id
                            ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary'
                            : 'border-input bg-card hover:bg-muted',
                        )}
                      >
                        <input
                          type="radio"
                          name="channelId"
                          value={c.id}
                          checked={form.channelId === c.id}
                          onChange={() => set('channelId', c.id)}
                          className="sr-only"
                          required
                        />
                        <ChannelIcon channel={c} size={21} />
                        <span className="min-w-0 wrap-anywhere">{c.name}</span>
                      </label>
                    ))}
                  </div>
                  {!sources.length && (
                    <p className="text-sm text-muted-foreground">
                      {loadingChannels ? 'Đang tải kênh bán…' : channelError ? errorMessage(channelError) : 'Chưa có kênh bán nào được bật.'}
                    </p>
                  )}
                  <FormError message={errors.channelId} />
                </fieldset>
                <FormField
                  label="Mã đặt phòng trên kênh"
                  htmlFor="b-ref"
                  error={errors.externalRef}
                  hint={channel?.isOta ? 'Dùng để đối soát và tránh nhập trùng' : 'Không bắt buộc'}
                  className="col-span-2"
                >
                  <Input id="b-ref" value={form.externalRef} onChange={(e) => set('externalRef', e.target.value.toUpperCase())} />
                </FormField>

                {/* Tiền: nhập tổng hoặc giá mỗi đêm, bên còn lại tự tính. */}
                <div className="col-span-2 min-w-0 space-y-3 rounded-xl border bg-muted/30 p-3">
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    aria-label="Cách nhập tiền"
                    value={form.rateMode}
                    onValueChange={(v) => v && set('rateMode', v as RateMode)}
                    className="w-full"
                  >
                    <ToggleGroupItem value="total" className="flex-1 data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary">
                      Tổng tiền
                    </ToggleGroupItem>
                    <ToggleGroupItem value="per_night" className="flex-1 data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary">
                      Giá mỗi đêm
                    </ToggleGroupItem>
                  </ToggleGroup>
                  {form.rateMode === 'per_night' ? (
                    <FormField
                      label="Giá mỗi đêm"
                      htmlFor="b-nightly"
                      error={errors.nightlyRate}
                      hint={nights > 0 && nightly ? `Tổng ${nights} đêm: ${formatVND(total)}` : undefined}
                    >
                      <MoneyInput id="b-nightly" value={form.nightlyRate} onChange={(v) => set('nightlyRate', v)} />
                    </FormField>
                  ) : (
                    <FormField
                      label="Tổng tiền"
                      htmlFor="b-total"
                      error={errors.totalAmount}
                      hint={
                        nights > 0 && totalInput
                          ? `≈ ${formatVND(Math.round(totalInput / nights))} / đêm`
                          : 'Số tiền thực nhận (sau phí kênh)'
                      }
                    >
                      <MoneyInput id="b-total" value={form.totalAmount} onChange={(v) => set('totalAmount', v)} />
                    </FormField>
                  )}
                </div>

                <h3 className="col-span-2 border-t pt-4 font-semibold">Thông tin khách</h3>
                <FormField label="Tên khách" htmlFor="b-guest" error={errors.guestName} className="col-span-2 sm:col-span-1">
                  <Input
                    id="b-guest"
                    value={form.guestName}
                    onChange={(e) => set('guestName', e.target.value)}
                    placeholder="Nguyễn Văn A"
                    autoComplete="off"
                  />
                </FormField>
                <FormField label="Số điện thoại" htmlFor="b-phone" error={errors.guestPhone} className="col-span-2 sm:col-span-1">
                  <Input
                    id="b-phone"
                    type="tel"
                    value={form.guestPhone}
                    onChange={(e) => set('guestPhone', e.target.value)}
                    inputMode="tel"
                    autoComplete="off"
                  />
                </FormField>
                <div className="col-span-2 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                  <FormField label="Người lớn" htmlFor="b-adults" error={errors.adults}>
                    <Input
                      id="b-adults"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={50}
                      value={form.adults}
                      onChange={(e) => set('adults', e.target.value)}
                    />
                  </FormField>
                  <FormField label="Trẻ em" htmlFor="b-children" error={errors.children}>
                    <Input
                      id="b-children"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={50}
                      value={form.children}
                      onChange={(e) => set('children', e.target.value)}
                    />
                  </FormField>
                  <FormField label="Giờ đến" htmlFor="b-arrival" className="max-sm:col-span-2" error={errors.arrivalTime}>
                    <Input id="b-arrival" type="time" value={form.arrivalTime} onChange={(e) => set('arrivalTime', e.target.value)} />
                  </FormField>
                </div>
                <FormField label="Email" htmlFor="b-email" error={errors.guestEmail} className="col-span-2">
                  <Input id="b-email" type="email" value={form.guestEmail} onChange={(e) => set('guestEmail', e.target.value)} />
                </FormField>
              </>
            )}
            <FormField label="Ghi chú" htmlFor="b-notes" error={errors.notes} className="col-span-2">
              <Textarea
                id="b-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder={isBlock ? 'Lý do khóa phòng (bảo trì, chủ nhà dùng…)' : ''}
              />
            </FormField>
          </fieldset>

          {booking && booking.closures.length > 0 && !deleted && (
            <ClosureChecklist setClosure={setClosure} booking={booking} disabled={readOnly || blocked || !!uncertain} />
          )}

          {booking && (
            <div className="border-t pt-3 text-xs text-muted-foreground">
              Tạo bởi {booking.createdByName ?? 'hệ thống'} lúc {formatDateTime(booking.createdAt)}
              {booking.updatedByName && booking.updatedAt !== booking.createdAt
                ? ` · Sửa gần nhất: ${booking.updatedByName} lúc ${formatDateTime(booking.updatedAt)}`
                : ''}
              <ActionButton
                loading={showHistory && history.isLoading}
                type="button"
                variant="link"
                size="xs"
                className="ml-1 h-auto px-1"
                onClick={() => setShowHistory((v) => !v)}
              >
                <History /> {showHistory ? 'Ẩn lịch sử' : 'Xem lịch sử thay đổi'}
              </ActionButton>
              {showHistory && <BookingHistory history={history} />}
            </div>
          )}
        </form>
      )}
    </AppDialog>
  );
}

/** Nhắc khóa lịch trên các kênh khác mà phòng đang đăng bán. */
function ClosureChecklist({ booking, disabled, setClosure }: {
  booking: BookingDetail;
  disabled: boolean;
  setClosure: ReturnType<typeof useSetClosure>;
}) {
  const pending = booking.closures.filter((c) => !c.closedAt).length;
  return (
    <div
      className={cn(
        'rounded-lg border p-3',
        pending ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50',
      )}
    >
      <div className="mb-2 text-sm font-medium">
        {pending ? `Cần khóa lịch trên ${pending} kênh khác` : 'Đã khóa lịch trên mọi kênh khác'}
      </div>
      <div className="flex flex-wrap gap-2">
        {setClosure.error && <FormError message={errorMessage(setClosure.error)} />}
        {booking.closures.map((c) => (
          <ActionButton
            loading={setClosure.isPending && setClosure.variables.channelId === c.channel.id}
            key={c.channel.id}
            type="button"
            variant="outline"
            disabled={disabled || setClosure.isPending}
            onClick={() => setClosure.mutate({ id: booking.id, channelId: c.channel.id, closed: !c.closedAt })}
            title={
              c.closedAt
                ? `Đã khóa bởi ${c.closedByName ?? '—'} lúc ${formatDateTime(c.closedAt)}. Bấm để bỏ đánh dấu.`
                : 'Bấm khi đã khóa ngày trên kênh này'
            }
            className={cn(
              'h-auto min-h-9 max-w-full rounded-full bg-background max-md:min-h-11',
              c.closedAt ? 'border-emerald-300 text-emerald-700' : 'border-amber-300 text-amber-800',
            )}
          >
            <ChannelIcon channel={c.channel} />
            <span className="truncate">{c.channel.name}</span>
            {c.closedAt && <Check />}
          </ActionButton>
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
  guestName: 'Tên khách',
  guestPhone: 'SĐT',
  guestEmail: 'Email',
  adults: 'Người lớn',
  children: 'Trẻ em',
  rateMode: 'Cách nhập tiền',
  nightlyRate: 'Giá mỗi đêm',
  totalAmount: 'Tổng tiền',
  notes: 'Ghi chú',
  externalRef: 'Mã đặt phòng',
  arrivalTime: 'Giờ đến',
  deleteReason: 'Lý do xóa',
  deletedAt: 'Đã xóa',
  propertyId: 'Tòa',
};

function formatValue(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (field === 'rateMode') return v === 'per_night' ? 'theo đêm' : 'tổng tiền';
  if (typeof v === 'number' && /Amount|Rate/.test(field)) return formatVND(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return formatDateTime(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  return String(v);
}

function BookingHistory({ history }: { history: ReturnType<typeof useBookingHistory> }) {
  const { data = [], isLoading, error } = history;
  const { data: channels = [] } = useChannels();
  const channelName = (id: unknown) => channels.find((c) => c.id === id)?.name ?? String(id ?? '—');
  if (error) return <FormError message={errorMessage(error)} />;
  if (isLoading) return <div className="mt-2">Đang tải…</div>;
  return (
    <ol className="mt-2 space-y-1.5">
      {data.map((h: AuditLogEntry) => (
        <li key={h.id}>
          <span className="opacity-70">{formatDateTime(h.createdAt)}</span> · <b className="text-foreground">{h.actorName}</b>{' '}
          {AUDIT_ACTION_LABELS[h.action as keyof typeof AUDIT_ACTION_LABELS]?.toLowerCase() ??
            (h.action === 'close_channel'
              ? 'đã khóa lịch trên'
              : h.action === 'reopen_channel'
                ? 'bỏ đánh dấu khóa lịch trên'
                : h.action)}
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
