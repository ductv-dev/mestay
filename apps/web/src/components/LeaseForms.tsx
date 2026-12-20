import {
  addDays, addLeaseMonths, diffDays, isValidIsoDate, leaseBill, leaseChangeSchema, leaseInputSchema, nextLeaseBill,
  leaseDue, periodPrices, todayIso,
  type LeaseChange, type LeaseContact, type LeaseDetail, type LeaseInput, type LeasePeriod, type LeasePrices,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { useFormChanged } from '@/lib/form-changes';
import { formatBillingPeriod, formatNumber, formatVND } from '@/lib/format';
import { useRoomOptions, useSaveLease } from '@/lib/queries';
import { ResidentFields } from './ResidentFields';

const emptyPrices: LeasePrices = {
  rent: 0, waterRate: 0, waterPerPerson: false, electricityRate: 0, serviceFee: 0, discount: 0,
};
const emptyContact: LeaseContact = { guestName: '', guestPhone: '', whatsapp: '', people: 1, occupants: [], notes: '' };

function LeaseForm({ title, description, submit, id, body, onClose, onSaved, disabled, children }: {
  title: string;
  description?: string;
  submit: string;
  id?: string;
  body: LeaseInput | LeaseChange;
  onClose: () => void;
  onSaved?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const save = useSaveLease();
  const [validation, setValidation] = useState('');
  const changed = useFormChanged('action' in body ? leaseChangeSchema : leaseInputSchema, body);
  const blocked = disabled || save.isPending || ('action' in body && ['edit', 'prices'].includes(body.action) && !changed);

  function submitForm() {
    if (blocked) return;
    const parsed = 'action' in body ? leaseChangeSchema.safeParse(body) : leaseInputSchema.safeParse(body);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? 'Kiểm tra lại thông tin');
      return;
    }
    setValidation('');
    const data = parsed.data;
    save.mutate('action' in data ? { id: id!, body: data } : { body: data }, {
      onSuccess: () => {
        if (onSaved) onSaved();
        else {
          toast.success('Đã lưu thông tin thuê tháng');
          onClose();
        }
      },
    });
  }

  return (
    <AppDialog open size="lg" title={title} description={description} busy={save.isPending} onClose={onClose}
      footer={<>
        <FormError message={validation || (save.error && errorMessage(save.error))} />
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" loading={save.isPending} disabled={blocked} form="lease-form">{submit}</ActionButton>
      </>}>
      <form id="lease-form" className="space-y-5" onSubmit={(event) => { event.preventDefault(); submitForm(); }}>
        {children}
      </form>
    </AppDialog>
  );
}

function PriceFields({ prices, onChange, monthly = false }: {
  prices: LeasePrices;
  onChange: (prices: LeasePrices) => void;
  monthly?: boolean;
}) {
  function field(key: Exclude<keyof LeasePrices, 'waterPerPerson'>, label: string) {
    return (
      <FormField label={label}>
        <MoneyInput value={moneyText(prices[key])} onChange={(value) => onChange({ ...prices, [key]: moneyValue(value) ?? 0 })} />
      </FormField>
    );
  }
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3">
      {field('rent', monthly ? 'Giá phòng / tháng' : 'Tiền phòng kỳ này')}
      {field('electricityRate', 'Giá điện / kWh')}
      {field('waterRate', prices.waterPerPerson ? 'Nước / người' : 'Nước / phòng')}
      <FormField label="Cách tính nước">
        <NativeSelect className="w-full" value={prices.waterPerPerson ? 'person' : 'room'}
          onChange={(event) => onChange({ ...prices, waterPerPerson: event.target.value === 'person' })}>
          <NativeSelectOption value="room">Theo phòng</NativeSelectOption>
          <NativeSelectOption value="person">Theo người</NativeSelectOption>
        </NativeSelect>
      </FormField>
      {field('serviceFee', 'Phí dịch vụ')}
      {field('discount', 'Giảm giá (đ)')}
    </div>
  );
}

function useTerm(initialStart: string, anchorDay?: number) {
  const [start, setStart] = useState(initialStart);
  const [months, setMonths] = useState('1');
  const [days, setDays] = useState('0');
  const [customEnd, setCustomEnd] = useState<string>();
  const valid = isValidIsoDate(start) && start >= '1000-01-01' && start < '9999-01-01'
    && Number.isInteger(+months) && +months >= 0 && +months <= 120
    && Number.isInteger(+days) && +days >= 0 && +days <= 3660;
  const end = customEnd ?? (valid ? addDays(addLeaseMonths(start, +months, anchorDay), +days) : '');
  const fields = (
    <div className="grid grid-cols-2 gap-3">
      <FormField label={anchorDay ? 'Gia hạn từ' : 'Ngày bắt đầu'}>
        <Input type="date" required readOnly={!!anchorDay} value={start} onChange={(event) => setStart(event.target.value)} />
      </FormField>
      <FormField label="Ngày trả phòng">
        <Input type="date" required value={end} onChange={(event) => {
          setCustomEnd(event.target.value);
          setMonths('');
          setDays('');
        }} />
      </FormField>
      <FormField label="Số tháng">
        <Input type="number" inputMode="numeric" min={0} max={120} placeholder="0" value={months}
          onChange={(event) => { setMonths(event.target.value); setCustomEnd(undefined); }} />
      </FormField>
      <FormField label="Thêm ngày lẻ">
        <Input type="number" inputMode="numeric" min={0} max={3660} placeholder="0" value={days}
          onChange={(event) => { setDays(event.target.value); setCustomEnd(undefined); }} />
      </FormField>
      <p className="col-span-2 text-xs text-muted-foreground">
        {valid && isValidIsoDate(end) && end > start && (
          <span className="mb-1 block font-medium text-foreground">Tính tiền từ {formatBillingPeriod(start, end)}</span>
        )}
        Ngày trả phòng không tính tiền. Để thuê thêm vài ngày, nhập 0 tháng.
      </p>
    </div>
  );
  return { start, end, fields };
}

function ContactFields({ contact, update }: { contact: LeaseContact; update: (value: LeaseContact) => void }) {
  const { occupants } = contact;
  const field = (key: 'guestName' | 'guestPhone' | 'whatsapp' | 'notes') => ({
    value: contact[key],
    onChange: (event: { target: { value: string } }) => update({ ...contact, [key]: event.target.value }),
  });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Họ tên người thuê" className="col-span-2"><Input required maxLength={120} {...field('guestName')} /></FormField>
        <FormField label="Số điện thoại"><Input required type="tel" maxLength={30} {...field('guestPhone')} /></FormField>
        <FormField label="WhatsApp"><Input type="tel" maxLength={60} {...field('whatsapp')} /></FormField>
        <FormField label="Tổng số người ở">
          <Input type="number" required min={1} max={50} inputMode="numeric" value={contact.people || ''}
            onChange={(event) => update({ ...contact, people: Number(event.target.value) })} />
        </FormField>
        <Button className="self-end" type="button" variant="outline" disabled={occupants.length >= contact.people}
          onClick={() => update({ ...contact, occupants: [...occupants, { name: '', phone: '', notes: '' }] })}>
          <Plus /> Người ở
        </Button>
      </div>
      {occupants.map((person, index) => {
        const personField = (key: keyof typeof person) => ({
          value: person[key],
          onChange: (event: { target: { value: string } }) => update({
            ...contact, occupants: occupants.map((row, position) => position === index ? { ...row, [key]: event.target.value } : row),
          }),
        });
        return (
          <div key={index} className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3">
            <FormField label={`Người ở ${index + 1}`}><Input required maxLength={120} {...personField('name')} /></FormField>
            <FormField label="Điện thoại"><Input type="tel" maxLength={30} {...personField('phone')} /></FormField>
            <FormField label="Thông tin thêm" className="col-span-2">
              <Input maxLength={500} {...personField('notes')} />
            </FormField>
            <Button type="button" variant="ghost" className="w-fit text-destructive"
              onClick={() => update({ ...contact, occupants: occupants.filter((_, position) => position !== index) })}>
              <Trash2 /> Bỏ người ở
            </Button>
          </div>
        );
      })}
      <FormField label="Ghi chú hợp đồng"><Textarea rows={2} maxLength={2000} {...field('notes')} /></FormField>
    </div>
  );
}

export function LeaseEditor({ lease, defaults, onClose }: {
  lease?: LeaseDetail;
  defaults?: { roomId?: string; checkIn?: string };
  onClose: () => void;
}) {
  const [base] = useState(lease);
  const [roomId, setRoomId] = useState(defaults?.roomId ?? '');
  const [contact, setContact] = useState(base?.contact ?? emptyContact);
  const [residents, setResidents] = useState(base?.residents ?? []);
  const [prices, setPrices] = useState(base?.prices ?? emptyPrices);
  const [meter, setMeter] = useState(base?.initialMeter.toString() ?? '');
  const term = useTerm(defaults?.checkIn ?? todayIso());
  const rooms = useRoomOptions();
  const options = (rooms.data ?? []).filter((property) => !property.readOnly).flatMap((property) =>
    property.rooms.map((room) => ({
      id: room.id, label: `${property.name} · ${room.name}`,
    })));
  const fields = { contact, residents, prices, initialMeter: Number(meter) };
  return (
    <LeaseForm title={base ? `Sửa hợp đồng · ${base.roomName}` : 'Tạo hợp đồng thuê tháng'}
      submit={base ? 'Lưu thay đổi' : 'Tạo hợp đồng'} id={base?.id} onClose={onClose}
      disabled={!base && !options.some((room) => room.id === roomId)}
      body={base ? { ...fields, action: 'edit', version: base.version }
        : { ...fields, roomId, checkIn: term.start, checkOut: term.end }}>
      {!base && <>
        <FormField label="Tòa và phòng">
          <NativeSelect className="w-full" required value={roomId} onChange={(event) => setRoomId(event.target.value)}>
            <NativeSelectOption value="">Chọn phòng</NativeSelectOption>
            {options.map((room) => <NativeSelectOption key={room.id} value={room.id}>{room.label}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <FormError message={rooms.error ? errorMessage(rooms.error) : !rooms.isLoading && !options.length
          ? 'Chưa có phòng đang hoạt động trong các tòa bạn được vận hành.' : null} />
        {term.fields}
      </>}
      <ContactFields contact={contact} update={setContact} />
      <ResidentFields residents={residents} onChange={setResidents}
        names={[contact.guestName, ...contact.occupants.map((person) => person.name)]} />
      <div className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold">Chỉ số đầu và đơn giá mặc định mỗi tháng</h3>
        <FormField label="Chỉ số điện ban đầu (kWh)">
          <Input type="number" required value={meter} inputMode="numeric" min={0} max={999999999}
            readOnly={base?.periods.some((period) => period.total !== null)} onChange={(event) => setMeter(event.target.value)} />
        </FormField>
        <PriceFields prices={prices} onChange={setPrices} monthly />
        {base && <p className="text-xs text-muted-foreground">Đổi đơn giá hoặc số người tại đây sẽ cập nhật các mục vừa đổi cho tất cả kỳ chưa lập hóa đơn, kể cả kỳ đã đặt giá riêng.</p>}
      </div>
    </LeaseForm>
  );
}

export function TermEditor({ lease, shorten, onClose }: { lease: LeaseDetail; shorten: boolean; onClose: () => void }) {
  const [base] = useState(lease);
  const [prices, setPrices] = useState(base.prices);
  const [earlyEnd, setEarlyEnd] = useState(todayIso());
  const term = useTerm(base.checkOut, base.anchorDay);
  const title = shorten ? 'Trả phòng sớm' : 'Gia hạn';
  return (
    <LeaseForm title={`${title} · ${base.roomName}`} description={`Hợp đồng hiện tại · ${formatBillingPeriod(base.checkIn, base.checkOut)}`}
      submit={title} id={base.id} onClose={onClose}
      body={shorten ? { action: 'shorten', version: base.version, checkOut: earlyEnd }
        : { action: 'extend', version: base.version, checkOut: term.end, prices }}>
      {shorten ? (
        <FormField label="Ngày trả mới" hint="Các kỳ sau ngày này sẽ bị hủy. Kỳ đang thuê được tính theo ngày thực tế.">
          <Input type="date" required min={addDays(base.checkIn, 1)} max={addDays(base.checkOut, -1)}
            value={earlyEnd} onChange={(event) => setEarlyEnd(event.target.value)} />
        </FormField>
      ) : <>
        {term.fields}
        <h3 className="text-sm font-semibold">Đơn giá mỗi tháng cho thời gian gia hạn</h3>
        <PriceFields prices={prices} onChange={setPrices} monthly />
      </>}
    </LeaseForm>
  );
}

export function ChargeLines({ prices, people, startMeter, endMeter, credit = 0 }: {
  prices: LeasePrices;
  people: number;
  startMeter: number;
  endMeter: number;
  credit?: number;
}) {
  const { usage, electricity, water, total, error } = leaseBill(prices, people, startMeter, endMeter);
  if (error) return <FormError message={error} />;
  const line = (label: string, value: number) => (
    <div className="flex justify-between gap-2"><dt>{label}</dt><dd>{formatVND(value)}</dd></div>
  );
  return (
    <dl className="space-y-1 rounded-xl bg-muted/60 p-3 text-sm tabular-nums">
      {line('Phòng', prices.rent)}
      {line(`Điện · ${formatNumber(usage)} kWh × ${formatNumber(prices.electricityRate)}`, electricity)}
      {line(prices.waterPerPerson ? `Nước · ${people} người × ${formatNumber(prices.waterRate)}` : 'Nước', water)}
      {line('Dịch vụ', prices.serviceFee)}
      {line('Giảm giá', prices.discount ? -prices.discount : 0)}
      {credit > 0 && line('Trừ dư kỳ trước', -Math.min(total, credit))}
      <div className="mt-2 border-t pt-2 font-semibold text-primary">{line('Tổng cộng', leaseDue(total, credit))}</div>
      {credit > total && line('Còn dư', credit - total)}
    </dl>
  );
}

interface PeriodEditorProps {
  lease: LeaseDetail;
  period: LeasePeriod;
  onClose: () => void;
}

export function PeriodEditor({ lease, period, onClose }: PeriodEditorProps) {
  const [version] = useState(lease.version);
  const [prices, setPrices] = useState(period.monthlyPrices!);
  const [people, setPeople] = useState(period.people);
  return (
    <LeaseForm title={`Đơn giá riêng · ${lease.roomName}`}
      description={`Chỉ áp dụng cho kỳ ${formatBillingPeriod(period.start, period.end)}`}
      submit="Lưu đơn giá" id={lease.id} onClose={onClose}
      body={{ action: 'prices', version, start: period.start, prices, people }}>
      <PriceFields prices={prices} onChange={setPrices} monthly />
      <FormField label="Số người kỳ này">
        <Input type="number" required min={1} max={50} inputMode="numeric" value={people || ''}
          onChange={(event) => setPeople(Number(event.target.value))} />
      </FormField>
      <p className="text-sm text-muted-foreground">
        Tạm tính khi chưa có chỉ số điện. {period.end !== period.fullEnd && 'Kỳ lẻ được chia theo ngày.'}
      </p>
      <ChargeLines prices={periodPrices(prices, period)} people={people} startMeter={0} endMeter={0} credit={period.credit} />
    </LeaseForm>
  );
}

export function BillEditor({ lease, period, onClose, onSaved }: PeriodEditorProps & { onSaved: () => void }) {
  const [version] = useState(lease.version);
  const [meter, setMeter] = useState(period.endMeter?.toString() ?? '');
  const [prices, setPrices] = useState(period.prices);
  const [people, setPeople] = useState(period.people);
  const endMeter = Number(meter);
  const startMeter = period.startMeter!;
  const bill = leaseBill(prices, people, startMeter, endMeter);
  const next = lease.periods.find((item) => item.start === period.end && item.endMeter !== null);
  const revised = next && meter !== '' && !bill.error ? nextLeaseBill(next, endMeter) : null;
  const submit = revised ? 'Cập nhật 2 hóa đơn' : period.invoice ? 'Lập lại hóa đơn' : 'Lập hóa đơn';
  const stale = version !== lease.version;
  return (
    <LeaseForm title={`${period.invoice ? 'Sửa' : 'Lập'} hóa đơn · ${lease.roomName}`}
      description={`${lease.contact.guestName} · ${formatBillingPeriod(period.start, period.end)}`}
      submit={submit} id={lease.id} onClose={onClose} onSaved={() => {
        if (revised) toast.success('Đã cập nhật 2 hóa đơn. Hãy gửi lại cả hai cho khách xác nhận.');
        onSaved();
      }}
      disabled={stale || meter === '' || !!bill.error || !!revised?.error}
      body={{ action: 'bill', version, start: period.start, prices, people, endMeter }}>
      {stale && <FormError message="Hợp đồng vừa thay đổi. Hãy đóng và mở lại hóa đơn." />}
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Điện đầu kỳ (kWh)"><Input readOnly value={formatNumber(startMeter)} /></FormField>
        <FormField label="Điện cuối kỳ (kWh)">
          <Input type="number" required readOnly={!!next?.paidAt} min={startMeter} max={next?.endMeter ?? 999999999} inputMode="numeric"
            value={meter} onChange={(event) => setMeter(event.target.value)} />
        </FormField>
      </div>
      {next?.paidAt && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Để sửa số điện, chọn <b>Hoàn tác đã thu</b> ở kỳ {formatBillingPeriod(next.start, next.end)}.
          Bạn vẫn có thể sửa giá riêng kỳ này.
        </p>
      )}
      {revised?.error ? <FormError message={revised.error} /> : next && revised ? (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm tabular-nums text-amber-950" aria-live="polite">
          <p className="font-semibold">Số điện mới làm thay đổi 2 hóa đơn</p>
          <p>Kỳ này · {formatVND(leaseDue(period.total!, period.credit))} → <b>{formatVND(leaseDue(bill.total, period.credit))}</b></p>
          <div>
            <p>Kỳ {formatBillingPeriod(next.start, next.end)}</p>
            <p>Điện {formatNumber(endMeter)} → {formatNumber(next.endMeter!)} kWh
              {' '}({formatNumber(revised.usage)} kWh × {formatVND(next.prices.electricityRate)})</p>
            <p>{formatVND(leaseDue(next.total!, next.credit))} → <b>{formatVND(leaseDue(revised.total, next.credit))}</b></p>
          </div>
          <p>Cả hai hóa đơn sẽ có mã mới. Hãy gửi lại cả hai cho khách xác nhận trước khi thu.</p>
        </div>
      ) : period.invoice && (
        <p className="text-sm text-muted-foreground">
          Hóa đơn mới thay thế bản {period.invoice.number}. Bạn cần gửi lại cho khách xác nhận trước khi thu.
        </p>
      )}
      {period.fullEnd !== period.end && (
        <p className="text-sm text-muted-foreground">Kỳ lẻ {diffDays(period.start, period.end)}/{diffDays(period.start, period.fullEnd)} ngày. Tiền phòng, nước, dịch vụ và giảm giá đã chia theo ngày.</p>
      )}
      {meter !== '' && <ChargeLines prices={prices} people={people} startMeter={startMeter} endMeter={endMeter} credit={period.credit} />}
      <details>
        <summary className="cursor-pointer py-2 text-sm font-medium text-primary">Điều chỉnh giá riêng kỳ này</summary>
        <div className="mt-2 space-y-3">
          <PriceFields prices={prices} onChange={setPrices} />
          <FormField label="Số người kỳ này">
            <Input type="number" required min={1} max={50} inputMode="numeric" value={people || ''}
              onChange={(event) => setPeople(Number(event.target.value))} />
          </FormField>
        </div>
      </details>
    </LeaseForm>
  );
}
