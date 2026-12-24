import {
  addDays, addLeaseMonths, diffDays, isValidIsoDate, leaseBill, leaseChangeSchema, leaseFeeAmount, leaseInputSchema, nextLeaseBill,
  availableCredit, installmentTotal, leaseDue, leaseDueDate, periodPrices, todayIso,
  type CheckoutExtras, type CheckoutFees,
  type LeaseChange, type LeaseContact, type LeaseDetail, type LeaseInput, type LeasePeriod, type LeasePrices, type Resident,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { useConfirm } from '@/components/common/confirm';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { RoomPicker, useRoomPicker } from '@/components/common/room-picker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AppSelect } from '@/components/common/app-select';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { useFormChanged } from '@/lib/form-changes';
import { formatBillingPeriod, formatDate, formatNumber, formatVND } from '@/lib/format';
import { useProperties, useRoomOptions, useSaveLease } from '@/lib/queries';
import { checkedOutEarly, checkoutChoices, checkoutPlan } from '@/lib/lease-checkout';
import { roomsFor } from '@/lib/rental';
import { feeLineLabel, UtilityFields } from './LeasePriceFields';
import { ResidentFields } from './ResidentFields';
import { useUploadingImage } from '@/components/common/image-field';

const emptyPrices: LeasePrices = {
  rent: 0, waterRate: 0, waterPerPerson: false, waterMetered: false, electricityRate: 0, serviceFee: 0, otherFees: [], discount: 0,
};
const emptyContact: LeaseContact = { guestName: '', guestPhone: '', whatsapp: '', people: 1, occupants: [], notes: '' };

function LeaseForm({ title, description, submit, id, body, onClose, onSaved, beforeSubmit, disabled, children }: {
  title: string;
  description?: string;
  submit: string;
  id?: string;
  body: LeaseInput | LeaseChange;
  onClose: () => void;
  onSaved?: () => void;
  /** Hỏi xác nhận trước khi gửi, trả false để dừng. */
  beforeSubmit?: () => Promise<boolean>;
  disabled?: boolean;
  children: ReactNode;
}) {
  const save = useSaveLease();
  const [validation, setValidation] = useState('');
  const changed = useFormChanged('action' in body ? leaseChangeSchema : leaseInputSchema, body);
  const uploading = useUploadingImage();
  const blocked = disabled || uploading || save.isPending || ('action' in body && ['edit', 'residents', 'prices'].includes(body.action) && !changed);

  async function submitForm() {
    if (blocked) return;
    const parsed = 'action' in body ? leaseChangeSchema.safeParse(body) : leaseInputSchema.safeParse(body);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? 'Kiểm tra lại thông tin');
      return;
    }
    setValidation('');
    if (beforeSubmit && !(await beforeSubmit())) return;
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
    <AppDialog open size="lg" title={title} description={description} busy={save.isPending || uploading} onClose={onClose}
      footer={<>
        <FormError message={validation || (save.error && errorMessage(save.error))} />
        <Button variant="outline" disabled={save.isPending || uploading} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" loading={save.isPending} disabled={blocked} form="lease-form">{submit}</ActionButton>
      </>}>
      <form id="lease-form" className="space-y-5" onSubmit={(event) => { event.preventDefault(); void submitForm(); }}>
        {children}
      </form>
    </AppDialog>
  );
}

function PriceFields({ prices, onChange, monthly = false, period }: {
  period?: LeasePeriod;
  prices: LeasePrices;
  onChange: (prices: LeasePrices) => void;
  monthly?: boolean;
}) {
  function field(key: 'rent' | 'discount', label: string) {
    return (
      <FormField label={label}>
        <MoneyInput value={moneyText(prices[key])} onChange={(value) => onChange({ ...prices, [key]: moneyValue(value) ?? 0 })} />
      </FormField>
    );
  }
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3">
      {period?.rentPeriod !== null && field('rent', monthly ? 'Giá phòng / tháng' : 'Tiền phòng')}
      {period?.rentPeriod !== null && field('discount', 'Giảm giá phòng (đ)')}
      {/* Gồm cả khoản phí khác. API cũ không trả otherFees: hiện danh sách rỗng. */}
      {!period?.opening && <UtilityFields prices={prices} onChange={onChange} />}
    </div>
  );
}

/** Tổng khoản phí khác của kỳ, dùng cho lựa chọn chia theo ngày khi trả phòng sớm. */
function feesTotal(prices: LeasePrices, people: number) {
  return (prices.otherFees ?? []).reduce((sum, fee) => sum + leaseFeeAmount(fee, people), 0);
}

function useTerm(initialStart: string, anchorDay?: number, initialEnd?: string) {
  const [start, setStart] = useState(initialStart);
  const [months, setMonths] = useState(initialEnd ? '' : '1');
  const [days, setDays] = useState(initialEnd ? '' : '0');
  const [customEnd, setCustomEnd] = useState(initialEnd);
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

export function LeaseResidentsEditor({ lease, section, onClose }: {
  lease: LeaseDetail;
  section: 'profile' | 'registration';
  onClose: () => void;
}) {
  const [base] = useState(lease);
  const [residents, setResidents] = useState(base.residents ?? []);
  const { contact } = base;
  const profile = section === 'profile';
  return (
    <LeaseForm title={profile ? 'Thông tin khách' : 'Đăng ký lưu trú'}
      description={`${base.propertyName} · Phòng ${base.roomName}`}
      submit={profile ? 'Lưu hồ sơ' : 'Lưu đăng ký'} id={base.id} onClose={onClose}
      body={{ action: 'residents', version: base.version, residents }}>
      {profile && <div className="space-y-1 rounded-xl bg-muted p-3 text-sm wrap-anywhere">
        <p className="font-semibold">{contact.guestName} · {contact.people} người</p>
        <p>{contact.guestPhone}{contact.whatsapp && ` · WhatsApp ${contact.whatsapp}`}</p>
        {contact.occupants.map((person, index) => (
          <p key={index}>{[person.name, person.phone, person.notes].filter(Boolean).join(' · ')}</p>
        ))}
      </div>}
      <ResidentFields section={section} residents={residents} onChange={setResidents}
        checkOut={base.checkOut} propertyId={base.propertyId}
        names={[contact.guestName, ...contact.occupants.map((person) => person.name)]} />
    </LeaseForm>
  );
}

export function LeaseEditor({ lease, defaults, onClose }: {
  lease?: LeaseDetail;
  defaults?: { propertyId?: string; roomId?: string; checkIn?: string; checkOut?: string };
  onClose: () => void;
}) {
  const [base] = useState(lease);
  const [roomId, setRoomId] = useState(defaults?.roomId ?? '');
  const [contact, setContact] = useState(base?.contact ?? emptyContact);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [prices, setPrices] = useState(base?.prices ?? emptyPrices);
  // Người dùng đã tự sửa đơn giá: không điền đè đơn giá mặc định của tòa nữa.
  const [pricesTouched, setPricesTouched] = useState(!!base);
  const [deposit, setDeposit] = useState<number>();
  const [meter, setMeter] = useState(base?.initialMeter.toString() ?? '');
  const [water, setWater] = useState(base?.initialWater?.toString() ?? '');
  const term = useTerm(base?.checkIn ?? defaults?.checkIn ?? todayIso(), undefined, base?.checkOut ?? defaults?.checkOut);
  const { confirm, element } = useConfirm();
  const rooms = useRoomOptions();
  // Hợp đồng mới chỉ chọn phòng nhận thuê tháng.
  const monthlyRooms = useMemo(() => roomsFor(rooms.data ?? [], 'monthly'), [rooms.data]);
  const picker = useRoomPicker(monthlyRooms, roomId, defaults?.propertyId);
  const dailyOnly = !!roomId && !picker.roomProperty && !!rooms.data?.some((p) => p.rooms.some((r) => r.id === roomId));
  const roomProperty = picker.roomProperty?.readOnly ? undefined : picker.roomProperty;
  const properties = useProperties(!base);
  const propertyDefaults = roomProperty && properties.data?.find((property) => property.id === roomProperty.id)?.leaseDefaults;
  useEffect(() => {
    if (pricesTouched || !roomProperty) return;
    // Đổi sang tòa khác chưa đặt đơn giá mặc định thì xóa đơn giá của tòa trước, giữ tiền phòng.
    setPrices((current) => ({ ...emptyPrices, rent: current.rent, discount: current.discount, ...propertyDefaults }));
  }, [pricesTouched, roomProperty, propertyDefaults]);
  const metered = !!prices.waterMetered;
  // Chỉ số nước ban đầu chỉ gửi khi tính nước theo đồng hồ, API cũ không nhận trường này.
  const fields = { contact, prices, initialMeter: Number(meter), ...(metered ? { initialWater: Number(water) } : {}) };
  // Đổi ngày bắt đầu là sửa ngày nhập nhầm: máy chủ bỏ mọi kỳ cũ (kể cả đã lập hóa đơn, đã thu) và lập lại từ ngày mới.
  const moved = !!base && term.start !== base.checkIn;
  // Chỉ đổi ngày kết thúc: giữ các kỳ trước ngày mới, chỉ gửi checkOut để API cũ từ chối thay vì lập lại toàn bộ.
  const endMoved = !!base && !moved && term.end !== base.checkOut;
  const plan = base && endMoved && isValidIsoDate(term.end) ? checkoutPlan(base, term.end, true) : null;
  const lastPeriod = base?.periods.at(-1);
  const extended = plan?.error === null && plan.extended && !!base?.advanceFrom && !!lastPeriod;
  // Thu trước, kỳ cuối đủ tháng: hóa đơn trả phòng chưa thu được thay, đã quyết toán thì thu cọc mới.
  const replaced = extended && lastPeriod.end === lastPeriod.fullEnd && lastPeriod.total !== null && !lastPeriod.paidAt;
  const newDeposit = extended && !!lastPeriod.paidAt;
  const billed = base?.periods.filter((period) => period.total !== null) ?? [];
  const hasInstallments = base?.periods.some((period) => period.installments?.length);
  const paid = billed.filter((period) => period.paidAt);
  const opening = base?.advanceFrom === base?.checkIn ? base?.periods.find((period) => period.opening) : undefined;
  const external = !!base?.advanceFrom && base.advanceFrom !== base.checkIn;
  const waterBilled = base?.periods.some((period) => period.total !== null && period.endWater != null);

  async function confirmDates() {
    if (base && plan?.error === null && plan.voided > 0) {
      const result = await confirm({
        title: 'Hủy hóa đơn chưa thu?',
        description: `${plan.voided} hóa đơn đã lập chưa thu sẽ bị hủy vì đổi ngày trả sang ${formatDate(term.end)}. Sau khi lưu, chốt điện và lập lại hóa đơn.`,
        confirmText: 'Đổi ngày trả', destructive: true,
      });
      return result !== null;
    }
    if (!moved || !base) return true;
    const invoices = billed.length
      ? ` ${billed.length} hóa đơn đã lập${paid.length ? `, gồm ${paid.length} hóa đơn đã thu,` : ''} sẽ hết hiệu lực và phải lập, thu lại theo ngày mới.`
      : ' Các kỳ thu sẽ được tính lại theo ngày mới.';
    const result = await confirm({
      title: 'Đổi ngày hợp đồng?',
      description: `${formatBillingPeriod(base.checkIn, base.checkOut)} → ${formatBillingPeriod(term.start, term.end)}.${invoices}`,
      confirmText: 'Đổi ngày', destructive: billed.length > 0,
    });
    return result !== null;
  }

  return (
    <LeaseForm title={base ? `Sửa hợp đồng · ${base.roomName}` : 'Tạo hợp đồng thuê tháng'}
      submit={base ? 'Lưu thay đổi' : 'Tạo hợp đồng'} id={base?.id} onClose={onClose} beforeSubmit={confirmDates}
      disabled={(moved && hasInstallments) || (endMoved && plan?.error !== null) || (!base && !roomProperty)}
      body={base ? {
        ...fields, action: 'edit', version: base.version,
        ...(moved ? { checkIn: term.start, checkOut: term.end } : endMoved ? { checkOut: term.end } : {}),
      }
        : { ...fields, residents, deposit: deposit ?? prices.rent, roomId, checkIn: term.start, checkOut: term.end }}>
      {element}
      {base && <div className="space-y-3">
        <h3 className="text-sm font-semibold">Ngày hợp đồng</h3>
        {term.fields}
        {moved && hasInstallments && <FormError message="Hãy hoàn tác các lần thu trước hoặc thu từng phần trước khi đổi ngày hợp đồng." />}
        {moved && !hasInstallments && <div className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-950" aria-live="polite">
          <p className="font-semibold">Đổi ngày sẽ lập lại toàn bộ kỳ thu từ {isValidIsoDate(term.start) ? formatDate(term.start) : 'ngày mới'}.</p>
          {billed.length > 0 && <p>
            {billed.length} hóa đơn đã lập{paid.length > 0 && `, gồm ${paid.length} hóa đơn đã thu,`} sẽ hết hiệu lực.
            Khoản đã thu bị gỡ khỏi đối soát. Hãy lập lại hóa đơn, gửi khách và ghi nhận thu lại.
          </p>}
          <p>Giá riêng từng kỳ và chỉ số điện, nước đã chốt sẽ bị bỏ. Các kỳ mới dùng đơn giá mặc định bên dưới.</p>
          {opening && <p>Hóa đơn nhận phòng giữ tiền cọc {formatVND(opening.depositCharge ?? 0)}.</p>}
          {external && <p>Ghi nhận cọc và tiền phòng đã thu bên ngoài sẽ bị bỏ. Hãy ghi nhận lại sau khi lưu.</p>}
          <p>Nhật ký vẫn lưu các hóa đơn cũ.</p>
        </div>}
        {plan?.error && <FormError message={plan.error} />}
        {plan?.error === null && <div className="space-y-1 rounded-lg bg-muted p-3 text-sm" aria-live="polite">
          <p className="font-semibold">Giữ nguyên các hóa đơn trước ngày {formatDate(term.end)}, kể cả hóa đơn đã thu.</p>
          <p>{term.end < base.checkOut ? 'Bỏ các kỳ từ ngày trả mới và mở lại lịch phòng.'
            : plan.extended ? 'Thêm kỳ thu đến ngày trả mới theo đơn giá mặc định bên dưới.'
            : 'Kéo dài kỳ cuối đến ngày trả mới.'}</p>
          {plan.voided > 0 && <p className="text-amber-900">
            {plan.voided} hóa đơn đã lập chưa thu sẽ bị hủy. Hãy chốt lại điện và lập hóa đơn mới.
          </p>}
          {replaced && <p>Hóa đơn trả phòng chưa thu được thay bằng hóa đơn mới có tiền phòng kỳ tiếp theo. Gửi lại cho khách xác nhận.</p>}
          {newDeposit && <p>Đã quyết toán. Kỳ thêm có hóa đơn nhận phòng mới gồm tiền phòng và cọc mới.</p>}
        </div>}
      </div>}
      {!base && <>
        <RoomPicker picker={picker} onChange={setRoomId} />
        <FormError message={rooms.error ? errorMessage(rooms.error) : !rooms.isLoading && !picker.available.length
          ? 'Chưa có phòng nhận thuê tháng trong các tòa bạn được vận hành.'
          : dailyOnly ? 'Phòng này chỉ nhận thuê ngày. Chọn phòng khác.' : null} />
        {term.fields}
      </>}
      <ContactFields contact={contact} update={setContact} />
      {!base && <ResidentFields residents={residents} onChange={setResidents} checkOut={term.end}
        propertyId={roomProperty?.id}
        names={[contact.guestName, ...contact.occupants.map((person) => person.name)]} />}
      <div className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold">Chỉ số đầu và đơn giá mặc định mỗi tháng</h3>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Chỉ số điện ban đầu (kWh)" className={metered ? undefined : 'col-span-2'}>
            <Input type="number" required value={meter} inputMode="numeric" min={0} max={999999999}
              readOnly={!moved && billed.length > 0} onChange={(event) => setMeter(event.target.value)} />
          </FormField>
          {metered && <FormField label="Chỉ số nước ban đầu (m³)"
            hint={base && !waterBilled && billed.length > 0 ? 'Đổi sang đồng hồ giữa hợp đồng: nhập số đồng hồ hiện tại.' : undefined}>
            <Input type="number" required value={water} inputMode="numeric" min={0} max={999999999}
              readOnly={!moved && waterBilled} onChange={(event) => setWater(event.target.value)} />
          </FormField>}
        </div>
        {propertyDefaults && !pricesTouched && <p className="text-xs text-muted-foreground">Đã điền đơn giá mặc định của tòa {roomProperty?.name}.</p>}
        <PriceFields prices={prices} onChange={(next) => { setPricesTouched(true); setPrices(next); }} monthly />
        {!base && <>
          <FormField label="Tiền cọc khi nhận phòng" hint="Mặc định bằng một tháng tiền phòng. Cọc được giữ riêng đến khi trả phòng.">
            <MoneyInput value={moneyText(deposit ?? prices.rent)} onChange={(value) => setDeposit(moneyValue(value) ?? 0)} />
          </FormField>
          <p className="rounded-lg bg-muted p-3 text-sm">Khi nhận phòng, lập hóa đơn tiền phòng kỳ đầu và tiền cọc.
            Từ cuối kỳ đầu, thu điện, nước, dịch vụ và phí khác đã dùng cùng tiền phòng kỳ tiếp theo.</p>
        </>}
        {base && <p className="text-xs text-muted-foreground">Đổi đơn giá hoặc số người tại đây sẽ cập nhật các mục vừa đổi cho tất cả kỳ chưa lập hóa đơn, kể cả kỳ đã đặt giá riêng.</p>}
      </div>
    </LeaseForm>
  );
}

export function TermEditor({ lease, onClose, onInvoice }: {
  lease: LeaseDetail; onClose: () => void; onInvoice: (start: string, afterVersion: number) => void;
}) {
  const [base] = useState(lease);
  const [prices, setPrices] = useState(base.prices);
  const term = useTerm(base.checkOut, base.anchorDay);
  const title = 'Gia hạn';
  const last = base.periods.at(-1)!;
  const replaceInvoice = !!base.advanceFrom && !last.paidAt && last.total !== null;
  const partial = replaceInvoice && !!last.installments?.length;
  return (
    <LeaseForm title={`${title} · ${base.roomName}`} description={`Hợp đồng hiện tại · ${formatBillingPeriod(base.checkIn, base.checkOut)}`}
      submit={replaceInvoice ? 'Gia hạn và thay hóa đơn' : title} id={base.id} onClose={onClose} disabled={partial}
      onSaved={replaceInvoice ? () => onInvoice(last.start, base.version) : undefined}
      body={{ action: 'extend', version: base.version, checkOut: term.end, prices }}>
      {term.fields}
      {partial && <FormError message="Hóa đơn trả phòng đã thu một phần. Hãy chọn “Hoàn tác lần cuối” cho từng khoản thu trước khi gia hạn." />}
      {replaceInvoice && !partial && <div className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        <p className="font-medium">Thay hóa đơn trả phòng, giữ nguyên cọc {formatVND(base.depositHeld)}.</p>
        <p>Hóa đơn mới giữ tiền điện, nước và dịch vụ đã chốt, cộng tiền phòng kỳ gia hạn đầu tiên và bỏ phụ phí trả phòng.
          Hãy gửi hóa đơn mới cho khách xác nhận.</p>
      </div>}
      {base.advanceFrom && !replaceInvoice && <p className="rounded-lg bg-muted p-3 text-sm">
        {last.paidAt
          ? `Đã quyết toán. Kỳ gia hạn sẽ thu tiền phòng và cọc mới ${formatVND(prices.rent)}.`
          : 'Tiền phòng gia hạn sẽ được cộng vào hóa đơn chốt điện nước cuối kỳ hiện tại.'}
      </p>}
      <h3 className="text-sm font-semibold">Đơn giá mỗi tháng cho thời gian gia hạn</h3>
      <PriceFields prices={prices} onChange={setPrices} monthly />
    </LeaseForm>
  );
}

export function BillingRanges({ period }: { period: LeasePeriod }) {
  const rent = period.rentPeriod;
  const days = diffDays(period.start, period.end);
  const feeMode = (mode: 'daily' | 'full') => mode === 'full' ? 'đủ tháng' : `${days}/30 ngày`;
  return (
    <div className="space-y-1 text-sm text-muted-foreground">
      {rent && <p>Tiền phòng · {formatBillingPeriod(rent.start, rent.end)}</p>}
      {!period.opening && <p>Điện, nước và dịch vụ · {formatBillingPeriod(period.start, period.end)}</p>}
      {period.fees && <p>
        {!period.prices.waterMetered && `Nước ${feeMode(period.fees.water)} · `}
        {period.prices.otherFees?.length ? 'Dịch vụ và phí khác' : 'Dịch vụ'} {feeMode(period.fees.service)}
      </p>}
      {rent === null && <p>Quyết toán trả phòng · Không thu thêm tiền phòng.</p>}
    </div>
  );
}

export function AdvanceEditor({ lease, onClose }: { lease: LeaseDetail; onClose: () => void }) {
  const [base] = useState(lease);
  const eligible = base.periods.filter((period) => period.total === null);
  const [from, setFrom] = useState('');
  const [deposit, setDeposit] = useState('');
  return (
    <LeaseForm title="Ghi nhận cọc và tiền phòng đã thu" id={base.id} onClose={onClose} submit="Chuyển sang thu trước"
      disabled={!from || !deposit} body={{ action: 'advance', version: base.version, from, deposit: moneyValue(deposit) ?? 0 }}>
      <p className="text-sm">Dùng cho hợp đồng cũ đã nhận tiền bên ngoài MeStay. Các hóa đơn đã lập được giữ nguyên.</p>
      <FormField label="Kỳ đã thu tiền phòng bên ngoài">
        <AppSelect className="w-full" required value={from} onValueChange={setFrom} placeholder="Chọn kỳ" searchPlaceholder="Tìm kỳ…"
          options={eligible.map((period) => ({ value: period.start, label: formatBillingPeriod(period.start, period.end) }))} />
      </FormField>
      <FormField label="Tiền cọc đang giữ">
        <MoneyInput required value={deposit} onChange={setDeposit} />
      </FormField>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        Kỳ đã chọn sẽ chỉ tính điện, nước, dịch vụ và tiền phòng của kỳ tiếp theo nếu có.
        Kiểm tra kỹ trước khi lưu. Khoản đã nhận bên ngoài sẽ không được cộng vào đối soát thu tiền.
      </p>
    </LeaseForm>
  );
}

const DAILY_FEES: CheckoutFees = { water: 'daily', service: 'daily' };

export function EarlyCheckoutEditor({ lease, onClose, onBill }: {
  lease: LeaseDetail; onClose: () => void; onBill: (start: string) => void;
}) {
  const [base] = useState(lease);
  const choices = useMemo(() => checkoutChoices(base), [base]);
  const last = base.periods.at(-1);
  // Đã trả sớm: dời lại ngày trả (sớm hơn hoặc muộn hơn trong kỳ cuối) khi hóa đơn trả phòng chưa thu.
  const early = checkedOutEarly(base);
  const title = early ? 'Đổi ngày trả' : 'Trả phòng sớm';
  const today = todayIso();
  const initial = choices.find(({ period }) => period.start < today && period.end >= today) ?? (early ? choices.at(-1) : choices[0]);
  const initialDays = (choice: typeof initial) => {
    if (!choice) return '';
    const { period, latest } = choice;
    if (early && period === last) return String(diffDays(period.start, base.checkOut));
    return String(Math.max(1, Math.min(diffDays(period.start, today), diffDays(period.start, latest) - Number(latest === base.checkOut))));
  };
  const [start, setStart] = useState(initial?.period.start);
  const [days, setDays] = useState(() => initialDays(initial));
  const [fees, setFees] = useState<CheckoutFees>(initial?.period.fees ?? DAILY_FEES);
  const choice = choices.find((item) => item.period.start === start);
  if (!choice) return <AppDialog open title={title} onClose={onClose}>Không còn kỳ có thể đổi ngày trả. Kỳ trả phòng đã thu tiền thì hoàn tác đã thu trước.</AppDialog>;
  const { period, latest } = choice;
  const max = diffDays(period.start, latest);
  const picked = Number.isInteger(+days) && +days > 0 && +days <= max ? addDays(period.start, +days) : '';
  const plan = picked && picked !== base.checkOut ? checkoutPlan(base, picked, false) : null;
  const valid = plan?.error === null;
  const end = valid ? picked : '';
  const partial = valid && end < (period === last ? period.fullEnd : period.end);
  const voided = plan?.error === null ? plan.voided : 0;
  const prices = valid ? periodPrices(period.monthlyPrices ?? base.prices, {
    ...period, end, rentPeriod: base.advanceFrom ? null : period.rentPeriod, fees: partial ? fees : period.fees,
  }) : null;
  const canBill = valid && leaseDueDate({ start: period.start, end }) <= today && period.startMeter !== null;
  const option = (field: keyof CheckoutFees, label: string, amount: number) => (
    <FormField label={label} hint={formatVND(amount)}>
      <AppSelect className="w-full" value={fees[field]}
        onValueChange={(value) => setFees({ ...fees, [field]: value as CheckoutFees[typeof field] })}
        options={[{ value: 'daily', label: `Theo ngày (${days}/30)` }, { value: 'full', label: 'Đủ tháng' }]} />
    </FormField>
  );
  return (
    <LeaseForm title={`${title} · ${base.roomName}`} id={base.id} onClose={onClose}
      description={early ? `Ngày trả hiện tại ${formatDate(base.checkOut)}` : undefined}
      submit={canBill ? 'Lưu và chốt điện' : 'Lưu ngày trả'} disabled={!valid}
      onSaved={canBill ? () => onBill(period.start) : undefined}
      body={{ action: 'shorten', version: base.version, checkOut: end, fees: partial ? fees : undefined }}>
      <FormField label="Kỳ trả phòng">
        <AppSelect className="w-full" value={start ?? ''} searchPlaceholder="Tìm kỳ…"
          onValueChange={(value) => {
            setStart(value);
            setDays('');
            setFees(choices.find((item) => item.period.start === value)?.period.fees ?? DAILY_FEES);
          }}
          options={choices.map((item) => ({ value: item.period.start, label: formatBillingPeriod(item.period.start, item.period.end) }))} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Số ngày ở trong kỳ" hint={`Từ 1 đến ${max} ngày, không tính ngày trả phòng.`}>
          <Input type="number" inputMode="numeric" min={1} max={max} required value={days} onChange={(event) => setDays(event.target.value)} />
        </FormField>
        <FormField label="Ngày trả mới">
          <Input type="date" min={addDays(period.start, 1)} max={latest} required value={picked}
            onChange={(event) => setDays(event.target.value ? String(diffDays(period.start, event.target.value)) : '')} />
        </FormField>
        {partial && prices && <>
          {/* Nước theo đồng hồ tính theo số m³ đã dùng, không cần chọn. */}
          {!prices.waterMetered && option('water', 'Tiền nước', prices.waterRate * (prices.waterPerPerson ? period.people : 1))}
          {option('service', prices.otherFees?.length ? 'Dịch vụ và phí khác' : 'Phí dịch vụ',
            prices.serviceFee + feesTotal(prices, period.people))}
        </>}
      </div>
      {plan?.error && <FormError message={plan.error} />}
      {voided > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" aria-live="polite">
        {voided > 1 ? `${voided} hóa đơn đã lập chưa thu` : 'Hóa đơn đã lập chưa thu của kỳ này'} sẽ bị hủy.
        Sau khi lưu, chốt lại điện{period.prices.waterMetered ? ', nước' : ''} và lập hóa đơn mới cho khách.
      </p>}
      <p className="rounded-lg bg-muted p-3 text-sm">Giữ nguyên các hóa đơn trước ngày trả và tiền phòng đã thu.
        {end && end > base.checkOut
          ? ' Phòng được giữ thêm đến ngày trả mới, báo lỗi nếu đã có lịch khác.'
          : ' Lưu ngày trả sẽ bỏ các kỳ sau và mở lại lịch phòng từ ngày trả mới.'}
        {base.advanceFrom && ` Cọc đang giữ ${formatVND(base.depositHeld)}. Chốt điện và phụ phí trên hóa đơn cuối.`}</p>
    </LeaseForm>
  );
}

export function ChargeLines({
  prices, people, startMeter, endMeter, period, extras = period.extras,
  startWater = period.startWater, endWater = period.endWater,
}: {
  period: LeasePeriod;
  extras?: CheckoutExtras | null;
  prices: LeasePrices;
  people: number;
  startMeter: number;
  endMeter: number;
  startWater?: number | null;
  endWater?: number | null;
}) {
  const { credit, depositCharge, depositUsed } = period;
  const { usage, electricity, waterUsage, water, fees, total, error } = leaseBill(prices, people, startMeter, endMeter, {
    depositCharge, extras, startWater, endWater,
  });
  const balance = total - (availableCredit(period) + installmentTotal(period));
  if (error) return <FormError message={error} />;
  const line = (label: string, value: number) => (
    <div className="flex justify-between gap-2"><dt>{label}</dt><dd>{formatVND(value)}</dd></div>
  );
  return (
    <dl className="space-y-1 rounded-xl bg-muted/60 p-3 text-sm tabular-nums">
      {period.rentPeriod !== null && line('Phòng', prices.rent)}
      {!!depositCharge && line('Tiền cọc', depositCharge)}
      {!period.opening && <>
      {line(`Điện · ${formatNumber(usage)} kWh × ${formatNumber(prices.electricityRate)}`, electricity)}
      {line(prices.waterMetered ? `Nước · ${formatNumber(waterUsage)} m³ × ${formatNumber(prices.waterRate)}`
        : prices.waterPerPerson ? `Nước · ${people} người × ${formatNumber(prices.waterRate)}` : 'Nước', water)}
      {line('Dịch vụ', prices.serviceFee)}
      {fees.map((fee, index) => <Fragment key={index}>{line(feeLineLabel(fee, people), fee.total)}</Fragment>)}
      </>}
      {!!prices.discount && line('Giảm giá', -prices.discount)}
      {!!extras?.damage && line('Hư hỏng', extras.damage)}
      {!!extras?.cleaning && line('Vệ sinh thêm', extras.cleaning)}
      {extras?.note && <p className="wrap-anywhere text-muted-foreground">{extras.note}</p>}
      {!!depositUsed && line('Trừ tiền cọc', -depositUsed)}
      {!period.paidAt && !!installmentTotal(period) && line('Đã nhận', -installmentTotal(period))}
      {credit > 0 && line('Trừ dư kỳ trước', -credit)}
      {!!period.collection?.waived && line('Bỏ qua tiền lẻ', -period.collection.waived)}
      <div className="mt-2 border-t pt-2 font-semibold text-primary">
        {period.paidAt
          ? line('Thực thu', period.collection?.received ?? period.total!)
          : line(balance < 0 ? period.rentPeriod === null ? 'Hoàn cho khách' : 'Còn dư' : 'Cần thu', Math.abs(balance))}
      </div>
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
      body={{ action: 'prices', version, start: period.start, opening: period.opening, prices, people }}>
      <BillingRanges period={period} />
      <PriceFields period={period} prices={prices} onChange={setPrices} monthly />
      {!period.opening && <FormField label="Số người kỳ này">
        <Input type="number" required min={1} max={50} inputMode="numeric" value={people || ''}
          onChange={(event) => setPeople(Number(event.target.value))} />
      </FormField>}
      {!period.opening && <p className="text-sm text-muted-foreground">
        Tạm tính khi chưa có chỉ số điện{prices.waterMetered ? ' và nước' : ''}.
      </p>}
      <ChargeLines prices={periodPrices(prices, period)} people={people} startMeter={0} endMeter={0} period={period} />
    </LeaseForm>
  );
}

export function BillEditor({ lease, period, onClose, onSaved }: PeriodEditorProps & { onSaved: () => void }) {
  const [version] = useState(lease.version);
  const [meter, setMeter] = useState((period.opening ? period.startMeter : period.endMeter)?.toString() ?? '');
  const [water, setWater] = useState(period.endWater?.toString() ?? '');
  const [prices, setPrices] = useState(period.prices);
  const [people, setPeople] = useState(period.people);
  const endMeter = Number(meter);
  const startMeter = period.startMeter!;
  const metered = !!prices.waterMetered && !period.opening;
  const startWater = period.startWater ?? 0;
  const endWater = metered ? Number(water) : null;
  const readings = meter !== '' && (!metered || water !== '');
  const final = period.rentPeriod === null && period.end === lease.checkOut;
  const [extras, setExtras] = useState<CheckoutExtras>(period.extras ?? { damage: 0, cleaning: 0, note: '' });
  const bill = leaseBill(prices, people, startMeter, endMeter, {
    depositCharge: period.depositCharge, extras, startWater: metered ? startWater : null, endWater,
  });
  const next = period.opening ? undefined : lease.periods.find((item) => !item.opening && item.start === period.end && item.endMeter !== null);
  // Số nước đầu kỳ sau: số cuối kỳ này, hoặc số đầu kỳ này nếu kỳ này không tính theo đồng hồ.
  const nextWater = endWater ?? startWater;
  const revised = next && readings && !bill.error ? nextLeaseBill(next, endMeter, nextWater) : null;
  const submit = revised ? 'Cập nhật 2 hóa đơn' : period.invoice ? 'Lập lại hóa đơn' : 'Lập hóa đơn';
  const stale = version !== lease.version;
  const nextLocked = !!next?.paidAt || (!!next?.installments?.length && next.total !== null);
  return (
    <LeaseForm title={`${period.invoice ? 'Sửa' : 'Lập'} hóa đơn · ${lease.roomName}`}
      description={`${lease.contact.guestName} · ${formatBillingPeriod(period.start, period.end)}`}
      submit={submit} id={lease.id} onClose={onClose} onSaved={() => {
        if (revised) toast.success('Đã cập nhật 2 hóa đơn. Hãy gửi lại cả hai cho khách xác nhận.');
        onSaved();
      }}
      disabled={stale || !readings || !!bill.error || !!revised?.error}
      body={{ action: 'bill', version, start: period.start, opening: period.opening, prices, people, endMeter,
        endWater: endWater ?? undefined, extras: final ? extras : undefined }}>
      {stale && <FormError message="Hợp đồng vừa thay đổi. Hãy đóng và mở lại hóa đơn." />}
      <BillingRanges period={period} />
      {!period.opening && <div className="grid grid-cols-2 gap-3">
        <FormField label="Điện đầu kỳ (kWh)"><Input readOnly value={formatNumber(startMeter)} /></FormField>
        <FormField label="Điện cuối kỳ (kWh)">
          <Input type="number" required readOnly={nextLocked} min={startMeter} max={next?.endMeter ?? 999999999} inputMode="numeric"
            value={meter} onChange={(event) => setMeter(event.target.value)} />
        </FormField>
        {metered && <>
          <FormField label="Nước đầu kỳ (m³)"><Input readOnly value={formatNumber(startWater)} /></FormField>
          <FormField label="Nước cuối kỳ (m³)">
            <Input type="number" required readOnly={nextLocked} min={startWater} max={next?.endWater ?? 999999999} inputMode="numeric"
              value={water} onChange={(event) => setWater(event.target.value)} />
          </FormField>
        </>}
      </div>}
      {final && <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Phụ phí hư hỏng">
          <MoneyInput value={moneyText(extras.damage)} onChange={(value) => setExtras({ ...extras, damage: moneyValue(value) ?? 0 })} />
        </FormField>
        <FormField label="Phụ phí vệ sinh">
          <MoneyInput value={moneyText(extras.cleaning)} onChange={(value) => setExtras({ ...extras, cleaning: moneyValue(value) ?? 0 })} />
        </FormField>
        <FormField label="Diễn giải phụ phí trên hóa đơn" className="sm:col-span-2">
          <Textarea maxLength={500} rows={2} value={extras.note} onChange={(event) => setExtras({ ...extras, note: event.target.value })} />
        </FormField>
      </div>}
      {next && nextLocked && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Để sửa chỉ số, chọn <b>Hoàn tác lần cuối</b> ở kỳ {formatBillingPeriod(next.start, next.end)}.
          Bạn vẫn có thể sửa giá riêng kỳ này.
        </p>
      )}
      {revised?.error ? <FormError message={revised.error} /> : next && revised ? (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm tabular-nums text-amber-950" aria-live="polite">
          <p className="font-semibold">Chỉ số mới làm thay đổi 2 hóa đơn</p>
          <p>Kỳ này · {formatVND(leaseDue(period.total!, (availableCredit(period) + installmentTotal(period))))} → <b>{formatVND(leaseDue(bill.total, (availableCredit(period) + installmentTotal(period))))}</b></p>
          <div>
            <p>Kỳ {formatBillingPeriod(next.start, next.end)}</p>
            <p>Điện {formatNumber(endMeter)} → {formatNumber(next.endMeter!)} kWh
              {' '}({formatNumber(revised.usage)} kWh × {formatVND(next.prices.electricityRate)})</p>
            {next.prices.waterMetered && next.endWater != null && <p>Nước {formatNumber(revised.startWater ?? nextWater)} → {formatNumber(next.endWater)} m³
              {' '}({formatNumber(revised.waterUsage)} m³ × {formatVND(next.prices.waterRate)})</p>}
            <p>Cần thu (+) hoặc hoàn (−) · {formatVND(next.total! - (availableCredit(next) + installmentTotal(next)))} → <b>{formatVND(revised.total - (availableCredit(next) + installmentTotal(next)))}</b></p>
          </div>
          <p>Cả hai hóa đơn sẽ có mã mới. Hãy gửi lại cả hai cho khách xác nhận trước khi thu.</p>
        </div>
      ) : period.invoice && (
        <p className="text-sm text-muted-foreground">
          Hóa đơn mới thay thế bản {period.invoice.number}. Bạn cần gửi lại cho khách xác nhận trước khi thu.
        </p>
      )}
      {readings && <ChargeLines prices={prices} people={people} startMeter={startMeter} endMeter={endMeter} period={period} extras={extras}
        startWater={metered ? startWater : null} endWater={endWater} />}
      <details>
        <summary className="cursor-pointer py-2 text-sm font-medium text-primary">Điều chỉnh giá riêng kỳ này</summary>
        <div className="mt-2 space-y-3">
          <PriceFields prices={prices} onChange={setPrices} period={period} />
          {!period.opening && <FormField label="Số người kỳ này">
            <Input type="number" required min={1} max={50} inputMode="numeric" value={people || ''}
              onChange={(event) => setPeople(Number(event.target.value))} />
          </FormField>}
        </div>
      </details>
    </LeaseForm>
  );
}
