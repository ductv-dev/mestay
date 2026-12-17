import {
  addDays,
  BOOKING_SOURCES,
  BOOKING_STATUSES,
  diffDays,
  KIND_LABELS,
  SOURCE_LABELS,
  STATUS_LABELS,
  todayIso,
  type BookingInput,
  type BookingKind,
  type BookingSource,
  type BookingStatus,
  type BookingUpdate,
} from '@mestay/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, errorMessage } from '@/lib/api';
import { formatNumber, formatVND, parseMoney } from '@/lib/format';
import { useBooking, useCancelBooking, useRoomOptions, useSaveBooking } from '@/lib/queries';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Field, FormError, Input, Select, Textarea } from './ui/form';
import { LoadingBlock } from './ui/misc';

export interface BookingDefaults {
  roomId?: string;
  checkIn?: string;
}

interface FormState {
  roomId: string;
  kind: BookingKind;
  source: BookingSource;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  guestsCount: string;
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
    source: 'direct',
    status: 'confirmed',
    checkIn,
    checkOut: addDays(checkIn, 1),
    guestName: '',
    guestPhone: '',
    guestEmail: '',
    guestsCount: '',
    totalAmount: '',
    paidAmount: '',
    notes: '',
    externalRef: '',
  };
}

const REF_PLACEHOLDER: Record<BookingSource, string> = {
  direct: '',
  airbnb: 'VD: HMABC12345',
  booking: 'VD: 4123456789',
  agoda: 'VD: 1234567890',
  other: '',
};

const moneyText = (n: number) => (n ? formatNumber(n) : '');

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
  const isEdit = !!bookingId;
  const { data: booking, isLoading } = useBooking(open && bookingId ? bookingId : null);
  const { data: roomOptions = [] } = useRoomOptions();
  const save = useSaveBooking();
  const cancel = useCancelBooking();
  const [form, setForm] = useState<FormState>(() => emptyForm(defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    if (!isEdit) setForm(emptyForm(defaults));
  }, [open, isEdit, defaults]);

  useEffect(() => {
    if (!booking) return;
    setForm({
      roomId: booking.roomId,
      kind: booking.kind,
      source: booking.source,
      status: booking.status,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      guestName: booking.guestName ?? '',
      guestPhone: booking.guestPhone ?? '',
      guestEmail: booking.guestEmail ?? '',
      guestsCount: booking.guestsCount ? String(booking.guestsCount) : '',
      totalAmount: moneyText(booking.totalAmount),
      paidAmount: moneyText(booking.paidAmount),
      notes: booking.notes ?? '',
      externalRef: booking.externalRef ?? '',
    });
  }, [booking]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const imported = !!booking?.imported;
  const isBlock = form.kind === 'block';
  const nights = form.checkIn && form.checkOut ? diffDays(form.checkIn, form.checkOut) : 0;
  const total = parseMoney(form.totalAmount);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    const common = {
      guestName: form.guestName,
      guestPhone: form.guestPhone,
      guestEmail: form.guestEmail,
      totalAmount: isBlock ? 0 : parseMoney(form.totalAmount),
      paidAmount: isBlock ? 0 : parseMoney(form.paidAmount),
      notes: form.notes,
      externalRef: form.externalRef,
    };
    try {
      if (isEdit) {
        const data: BookingUpdate = {
          ...common,
          status: form.status,
          guestsCount: form.guestsCount ? Number(form.guestsCount) : null,
          ...(imported ? {} : { roomId: form.roomId, checkIn: form.checkIn, checkOut: form.checkOut }),
        };
        await save.mutateAsync({ id: bookingId!, data });
      } else {
        const data: BookingInput = {
          ...common,
          roomId: form.roomId,
          kind: form.kind,
          source: form.source,
          status: form.status,
          checkIn: form.checkIn,
          checkOut: form.checkOut,
          guestsCount: form.guestsCount ? Number(form.guestsCount) : undefined,
        };
        await save.mutateAsync({ data });
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.issues?.length) {
        setErrors(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
      }
      setFormError(errorMessage(err));
    }
  }

  async function onCancelBooking() {
    if (!bookingId || !window.confirm('Hủy booking này? Phòng sẽ được mở lại.')) return;
    try {
      await cancel.mutateAsync(bookingId);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? (isBlock ? 'Khóa phòng' : 'Chi tiết booking') : 'Tạo booking'}
      className="max-w-2xl"
      footer={
        <>
          {isEdit && booking?.status !== 'cancelled' && (
            <Button variant="danger" onClick={onCancelBooking} disabled={cancel.isPending} className="mr-auto">
              Hủy booking
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" form="booking-form" disabled={save.isPending}>
            {save.isPending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </>
      }
    >
      {isEdit && isLoading ? (
        <LoadingBlock />
      ) : (
        <form id="booking-form" onSubmit={onSubmit} className="space-y-4">
          <FormError message={formError} />
          {imported && (
            <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
              Booking kéo về từ {SOURCE_LABELS[form.source]}. Ngày và phòng do kênh quyết định; hãy bổ sung tên khách và số tiền để thống kê doanh thu.
            </div>
          )}

          {!isEdit && (
            <div className="flex gap-2">
              {(['reservation', 'block'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => set('kind', k)}
                  className={`rounded-md border px-3 py-1.5 text-sm ${form.kind === k ? 'border-brand-600 bg-brand-50 font-medium text-brand-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                >
                  {KIND_LABELS[k]}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phòng" error={errors.roomId} className="sm:col-span-2">
              <Select value={form.roomId} onChange={(e) => set('roomId', e.target.value)} disabled={imported} required>
                <option value="">— Chọn phòng —</option>
                {roomOptions.map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {p.rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.roomTypeName ? ` · ${r.roomTypeName}` : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Nhận phòng" error={errors.checkIn}>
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
            <Field label="Trả phòng" error={errors.checkOut} hint={nights > 0 ? `${nights} đêm` : undefined}>
              <Input type="date" value={form.checkOut} min={addDays(form.checkIn, 1)} disabled={imported} onChange={(e) => set('checkOut', e.target.value)} required />
            </Field>

            {!isBlock && (
              <>
                <Field label="Nguồn" error={errors.source}>
                  <Select value={form.source} onChange={(e) => set('source', e.target.value as BookingSource)} disabled={isEdit}>
                    {BOOKING_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {SOURCE_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Mã đặt phòng trên kênh"
                  error={errors.externalRef}
                  hint={form.source === 'direct' ? 'Không bắt buộc với khách trực tiếp' : 'Dùng để đối soát và tránh nhập trùng'}
                >
                  <Input
                    value={form.externalRef}
                    onChange={(e) => set('externalRef', e.target.value.toUpperCase())}
                    placeholder={REF_PLACEHOLDER[form.source]}
                  />
                </Field>
                <Field label="Tên khách" error={errors.guestName}>
                  <Input value={form.guestName} onChange={(e) => set('guestName', e.target.value)} placeholder="Nguyễn Văn A" />
                </Field>
                <Field label="Số điện thoại" error={errors.guestPhone}>
                  <Input value={form.guestPhone} onChange={(e) => set('guestPhone', e.target.value)} inputMode="tel" />
                </Field>
                <Field label="Email" error={errors.guestEmail}>
                  <Input type="email" value={form.guestEmail} onChange={(e) => set('guestEmail', e.target.value)} />
                </Field>
                <Field label="Số khách" error={errors.guestsCount}>
                  <Input type="number" min={1} max={50} value={form.guestsCount} onChange={(e) => set('guestsCount', e.target.value)} />
                </Field>

                <Field
                  label="Tổng tiền (VND)"
                  error={errors.totalAmount}
                  hint={
                    total && nights > 0
                      ? `${formatVND(Math.round(total / nights))} / đêm`
                      : form.source !== 'direct'
                        ? 'Số tiền khách trả trên kênh'
                        : undefined
                  }
                >
                  <Input inputMode="numeric" value={form.totalAmount} onChange={(e) => set('totalAmount', moneyText(parseMoney(e.target.value)))} placeholder="0" />
                </Field>
                <Field label="Đã thanh toán (VND)" error={errors.paidAmount}>
                  <Input inputMode="numeric" value={form.paidAmount} onChange={(e) => set('paidAmount', moneyText(parseMoney(e.target.value)))} placeholder="0" />
                </Field>
                <Field label="Trạng thái" error={errors.status}>
                  <Select value={form.status} onChange={(e) => set('status', e.target.value as BookingStatus)}>
                    {BOOKING_STATUSES.filter((s) => isEdit || s !== 'cancelled').map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            <Field label="Ghi chú" error={errors.notes} className="sm:col-span-2">
              <Textarea rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder={isBlock ? 'Lý do khóa phòng (bảo trì, chủ nhà dùng…)' : ''} />
            </Field>
          </div>
        </form>
      )}
    </Dialog>
  );
}
