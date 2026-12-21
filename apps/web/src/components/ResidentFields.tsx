import {
  documentExpiry, documentKinds, isValidIsoDate, STAY_NOTICE_DAYS, todayIso, type DocumentKind, type Resident,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { FormField } from '@/components/common/form';
import { ImageField, ImageViewer } from '@/components/common/image-field';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

const documentLabels: Record<DocumentKind, string> = {
  idFront: 'CCCD mặt trước', idBack: 'CCCD mặt sau', passport: 'Hộ chiếu', visa: 'Visa',
};

export function ResidentDocuments({ person }: { person: Resident }) {
  if (!person.documents || !Object.keys(person.documents).length) return null;
  return <div className="mt-2 flex flex-wrap gap-2">
    {documentKinds.map((kind) => {
      const id = person.documents?.[kind];
      return id && <ImageViewer key={kind} id={id} label={documentLabels[kind]} showLabel />;
    })}
  </div>;
}

export function ResidentFields({ residents, names, onChange, propertyId, checkOut }: {
  checkOut: string;
  propertyId?: string;
  residents: Resident[];
  names: string[];
  onChange: (value: Resident[]) => void;
}) {
  const expiry = isValidIsoDate(checkOut) ? documentExpiry(checkOut) : null;
  const nextName = names.find((name) => name.trim() && !residents.some((person) => person.name === name)) ?? '';
  return (
    <section className="col-span-full min-w-0 space-y-3 border-t pt-4">
      <h3 className="text-sm font-semibold">Đăng ký lưu trú và visa</h3>
      <p className="text-xs text-muted-foreground">
        Nhập hạn của từng người để được nhắc trước {STAY_NOTICE_DAYS} ngày. Khi đăng ký lại hoặc gia hạn visa, cập nhật ngày mới tại đây.
      </p>
      {residents.map((person, index) => {
        const update = (next: Resident) => onChange(residents.map((item, position) => position === index ? next : item));
        const { name, registeredOn, registeredUntil } = person;
        const foreign = person.type === 'foreign';
        return (
          <div key={index} className="grid min-w-0 gap-3 rounded-xl border p-3 sm:grid-cols-2">
            <FormField label={`Họ tên người lưu trú ${index + 1}`}>
              <Input required value={name} maxLength={120} onChange={(event) => update({ ...person, name: event.target.value })} />
            </FormField>
            <FormField label="Quốc tịch">
              <NativeSelect className="w-full" value={person.type} onChange={(event) => {
                const common = { name, registeredOn, registeredUntil, documents: person.documents };
                update(event.target.value === 'foreign'
                  ? { ...common, type: 'foreign', visaNumber: '', visaExpiry: null }
                  : { ...common, type: 'vietnamese' });
              }}>
                <NativeSelectOption value="vietnamese">Việt Nam</NativeSelectOption>
                <NativeSelectOption value="foreign">Nước ngoài</NativeSelectOption>
              </NativeSelect>
            </FormField>
            {foreign && <>
              <FormField label="Số visa">
                <Input maxLength={80} autoComplete="off" value={person.visaNumber}
                  onChange={(event) => update({ ...person, visaNumber: event.target.value })} />
              </FormField>
              <FormField label="Ngày hết hạn visa">
                <Input type="date" value={person.visaExpiry ?? ''}
                  onChange={(event) => update({ ...person, visaExpiry: event.target.value || null })} />
              </FormField>
            </>}
            <FormField label={foreign ? 'Ngày đăng ký lưu trú' : 'Ngày đăng ký tạm trú'}>
              <Input type="date" value={registeredOn ?? ''}
                onChange={(event) => update({ ...person, registeredOn: event.target.value || null })} />
            </FormField>
            <FormField label={foreign ? 'Hạn đăng ký lưu trú' : 'Hạn tạm trú'}>
              <Input type="date" min={registeredOn ?? undefined} value={registeredUntil ?? ''}
                onChange={(event) => update({ ...person, registeredUntil: event.target.value || null })} />
            </FormField>
            {expiry && expiry <= todayIso() ? (
              <p className="col-span-full text-xs text-muted-foreground">Đã hết hạn lưu ảnh giấy tờ ngày {formatDate(expiry)}.</p>
            ) : propertyId ? <>
              {documentKinds.filter((kind) => person.documents?.[kind] || foreign === (kind === 'visa' || kind === 'passport'))
                .map((kind) => <ImageField key={kind} label={documentLabels[kind]} target={{ kind, propertyId }}
                  value={person.documents?.[kind]} onChange={(id) => {
                    const documents = { ...person.documents };
                    if (id) documents[kind] = id;
                    else delete documents[kind];
                    update({ ...person, documents });
                  }} />)}
              <p className="col-span-full text-xs text-muted-foreground">
                JPG, PNG hoặc WebP tĩnh, tối đa 8 MB mỗi ảnh. Chọn ảnh để cắt hoặc xoay. Ảnh cũ bị xóa khi lưu thay đổi.
                {expiry && <> Ảnh tự xóa ngày {formatDate(expiry)}, sau 6 tháng kể từ ngày trả phòng.</>}
              </p>
            </> : <p className="col-span-full text-xs text-muted-foreground">Chọn phòng trước khi tải giấy tờ lên.</p>}
            <Button type="button" variant="ghost" className="w-fit text-destructive"
              onClick={() => onChange(residents.filter((_, position) => position !== index))}>
              <Trash2 /> Bỏ hồ sơ
            </Button>
          </div>
        );
      })}
      <Button type="button" variant="outline" disabled={residents.length >= 100}
        onClick={() => onChange([...residents, { name: nextName, type: 'vietnamese', registeredOn: null, registeredUntil: null }])}>
        <Plus /> Thêm hồ sơ lưu trú
      </Button>
      {nextName && <p className="text-xs text-muted-foreground wrap-anywhere">Hồ sơ tiếp theo sẽ điền sẵn tên {nextName}. Bạn có thể sửa lại.</p>}
    </section>
  );
}
