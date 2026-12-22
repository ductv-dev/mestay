import {
  documentExpiry, isValidIsoDate, STAY_NOTICE_DAYS, todayIso, type DocumentKind, type Resident,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useConfirm } from '@/components/common/confirm';
import { FormField } from '@/components/common/form';
import { ImageField } from '@/components/common/image-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatDate } from '@/lib/format';
import { currentVisa, hasVisa } from '@/lib/residents';
import { VisaFields } from './VisaFields';

const documentLabels: Record<DocumentKind, string> = {
  idFront: 'CCCD mặt trước', idBack: 'CCCD mặt sau', passport: 'Hộ chiếu', visa: 'Visa',
};

export function ResidentFields({ residents, names, onChange, propertyId, checkOut, section }: {
  section?: 'profile' | 'registration';
  checkOut: string;
  propertyId?: string;
  residents: Resident[];
  names: string[];
  onChange: (value: Resident[]) => void;
}) {
  const [showRegistration, setShowRegistration] = useState(false);
  const [initialCount] = useState(residents.length);
  const registration = section ? section === 'registration' : showRegistration;
  const { confirm, element } = useConfirm();
  const expiry = isValidIsoDate(checkOut) ? documentExpiry(checkOut) : null;
  const expired = expiry && expiry <= todayIso();
  const uploadProperty = expired ? undefined : propertyId;
  const nextName = names.find((name) => name.trim() && !residents.some((person) => person.name === name)) ?? '';
  return (
    <section className="col-span-full min-w-0 space-y-3">
      {element}
      {!section && <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
        <Button type="button" className="flex-1" variant={registration ? 'ghost' : 'outline'}
          aria-pressed={!registration} onClick={() => setShowRegistration(false)}>Thông tin khách</Button>
        <Button type="button" className="flex-1" variant={registration ? 'outline' : 'ghost'}
          aria-pressed={registration} onClick={() => setShowRegistration(true)}>Đăng ký lưu trú</Button>
      </div>}
      <p className="text-sm text-muted-foreground">
        {registration ? `Nhập ngày đăng ký và hạn của từng người để được nhắc trước ${STAY_NOTICE_DAYS} ngày.`
          : 'Thêm hồ sơ cho từng khách để lưu ảnh CCCD hoặc hộ chiếu.'}
      </p>
      {residents.map((person, index) => {
        const update = (next: Resident) => onChange(residents.map((item, position) => position === index ? next : item));
        const { name, registeredOn, registeredUntil } = person;
        const foreign = person.type === 'foreign';
        const kinds: DocumentKind[] = registration
          ? (!foreign && person.documents?.visa ? ['visa'] : [])
          : (['idFront', 'idBack', 'passport'] as const).filter((kind) => person.documents?.[kind] || foreign === (kind === 'passport'));

        async function changeType(type: string) {
          const documents = { ...person.documents };
          const common = { name, registeredOn, registeredUntil, documents };
          if (type === 'foreign') {
            update({ ...common, type, visaNumber: '', visaExpiry: null });
            return;
          }
          if (person.type === 'foreign' && (hasVisa(currentVisa(person)) || person.visaHistory?.length)) {
            if (await confirm({ title: 'Đổi sang khách Việt Nam?', destructive: true, confirmText: 'Đổi quốc tịch',
              description: 'Khi lưu, visa hiện tại, lịch sử visa và các ảnh visa của khách này sẽ bị xóa.' }) === null) return;
            delete documents.visa;
          }
          update({ ...common, type: 'vietnamese' });
        }

        return (
          <div key={index} className="grid min-w-0 gap-3 rounded-xl border p-3 sm:grid-cols-2">
            <FormField label={`Họ tên người lưu trú ${index + 1}`}>
              <Input required value={name} maxLength={120} onChange={(event) => update({ ...person, name: event.target.value })} />
            </FormField>
            <FormField label="Quốc tịch">
              <NativeSelect className="w-full" value={person.type} onChange={(event) => void changeType(event.target.value)}>
                <NativeSelectOption value="vietnamese">Việt Nam</NativeSelectOption>
                <NativeSelectOption value="foreign">Nước ngoài</NativeSelectOption>
              </NativeSelect>
            </FormField>
            {registration && <>
              <FormField label={foreign ? 'Ngày đăng ký lưu trú' : 'Ngày đăng ký tạm trú'}>
                <Input type="date" value={registeredOn ?? ''}
                  onChange={(event) => update({ ...person, registeredOn: event.target.value || null })} />
              </FormField>
              <FormField label={foreign ? 'Hạn đăng ký lưu trú' : 'Hạn tạm trú'}>
                <Input type="date" min={registeredOn ?? undefined} value={registeredUntil ?? ''}
                  onChange={(event) => update({ ...person, registeredUntil: event.target.value || null })} />
              </FormField>
              {foreign && <VisaFields person={person} onChange={update} propertyId={uploadProperty} />}
            </>}
            {uploadProperty && kinds.map((kind) => (
              <ImageField key={kind} label={documentLabels[kind]} target={{ kind, propertyId: uploadProperty }}
                value={person.documents?.[kind]} onChange={(id) => {
                  const documents = { ...person.documents };
                  if (id) documents[kind] = id;
                  else delete documents[kind];
                  update({ ...person, documents });
                }} />
            ))}
            {(!registration || index >= initialCount) && <Button type="button" variant="ghost" className="col-span-full w-fit text-destructive"
              onClick={async () => {
                if (await confirm({ title: 'Bỏ hồ sơ khách?', confirmText: 'Bỏ hồ sơ', destructive: true,
                  description: 'Khi lưu, thông tin đăng ký, lịch sử visa và toàn bộ ảnh giấy tờ của người này sẽ bị xóa.' }) !== null) {
                  onChange(residents.filter((_, position) => position !== index));
                }
              }}>
              <Trash2 /> Bỏ hồ sơ
            </Button>}
          </div>
        );
      })}
      {residents.some((person) => !registration || person.type === 'foreign' || person.documents?.visa) && (
        <p className="text-xs text-muted-foreground">
          {expired ? `Đã hết hạn lưu ảnh giấy tờ ngày ${formatDate(expiry)}.`
            : !propertyId ? 'Chọn phòng trước khi tải giấy tờ lên.'
            : <>JPG, PNG hoặc WebP tĩnh, tối đa 8 MB mỗi ảnh. Chọn ảnh để cắt hoặc xoay. Thay hoặc gỡ ảnh sẽ xóa ảnh cũ khi lưu.
              {expiry && <> Ảnh tự xóa ngày {formatDate(expiry)}, sau 6 tháng kể từ ngày trả phòng.</>}</>}
        </p>
      )}
      <Button type="button" variant="outline" disabled={residents.length >= 100}
        onClick={() => onChange([...residents, { name: nextName, type: 'vietnamese', registeredOn: null, registeredUntil: null }])}>
        <Plus /> Thêm hồ sơ khách
      </Button>
      {nextName && <p className="text-xs text-muted-foreground wrap-anywhere">Hồ sơ tiếp theo sẽ điền sẵn tên {nextName}. Bạn có thể sửa lại.</p>}
    </section>
  );
}
