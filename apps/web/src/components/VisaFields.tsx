import type { VisaRecord } from '@mestay/shared';
import { CalendarPlus, History, Pencil } from 'lucide-react';
import { useState } from 'react';
import { AppDialog } from '@/components/common/app-dialog';
import { FormField } from '@/components/common/form';
import { ImageField, ImageViewer, useUploadingImage } from '@/components/common/image-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import { currentVisa, hasVisa, setVisa, type ForeignResident } from '@/lib/residents';

function VisaInputs({ visa, onChange, propertyId, renewal }: {
  visa: VisaRecord;
  onChange: (value: VisaRecord) => void;
  propertyId?: string;
  renewal?: boolean;
}) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2">
    <FormField label={renewal ? 'Số visa mới' : 'Số visa'}>
      <Input maxLength={80} autoComplete="off" value={visa.visaNumber}
        onChange={(event) => onChange({ ...visa, visaNumber: event.target.value })} />
    </FormField>
    <FormField label={renewal ? 'Ngày hết hạn visa mới' : 'Ngày hết hạn visa'}>
      <Input type="date" value={visa.visaExpiry ?? ''}
        onChange={(event) => onChange({ ...visa, visaExpiry: event.target.value || null })} />
    </FormField>
    {propertyId && <div className="col-span-full">
      <ImageField label={renewal ? 'Visa mới' : 'Visa'} target={{ kind: 'visa', propertyId }}
        value={visa.imageId} onChange={(id) => onChange({ ...visa, imageId: id ?? undefined })} />
    </div>}
  </div>;
}

export function VisaFields({ person, onChange, propertyId }: {
  person: ForeignResident;
  onChange: (person: ForeignResident) => void;
  propertyId?: string;
}) {
  const [draft, setDraft] = useState<VisaRecord>();
  const uploading = useUploadingImage();
  const current = currentVisa(person);
  const [editing, setEditing] = useState(() => !hasVisa(current));
  const history = person.visaHistory ?? [];
  const close = () => setDraft(undefined);

  return <div className="col-span-full min-w-0 space-y-3 border-t pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-sm font-semibold">Visa hiện tại</h4>
      {hasVisa(current) && <Button type="button" variant="outline"
        onClick={() => setDraft({ visaNumber: '', visaExpiry: null })}>
        <CalendarPlus /> Gia hạn visa
      </Button>}
    </div>
    {editing ? <VisaInputs visa={current} propertyId={propertyId} onChange={(visa) => onChange(setVisa(person, visa))} />
      : <>
        <p className="text-sm wrap-anywhere">
          {current.visaNumber || 'Chưa nhập số visa'} · {current.visaExpiry ? `Hết hạn ${formatDate(current.visaExpiry)}` : 'Chưa nhập hạn'}
        </p>
        <div className="flex flex-wrap gap-2">
          {propertyId && current.imageId && <ImageViewer id={current.imageId} label="Visa" />}
          <Button type="button" variant="ghost" onClick={() => setEditing(true)}><Pencil /> Sửa visa</Button>
        </div>
      </>}
    {hasVisa(current) && <p className="text-xs text-muted-foreground">
      Khi khách được cấp lại visa, chọn Gia hạn visa để giữ bản cũ.
    </p>}
    {!!history.length && <details className="rounded-lg bg-muted/60 px-3 text-sm">
      <summary className="cursor-pointer py-3 font-medium"><History className="mr-1 inline size-4" /> Lịch sử visa ({history.length})</summary>
      {history.map((visa, index) => <div key={index} className="flex flex-wrap items-center justify-between gap-2 border-t py-3">
        <div className="min-w-0 wrap-anywhere">
          <p className="font-medium">{visa.visaNumber || 'Chưa nhập số visa'}</p>
          <p className="text-muted-foreground">{visa.visaExpiry ? `Hết hạn ${formatDate(visa.visaExpiry)}` : 'Chưa nhập hạn'}</p>
        </div>
        {propertyId && visa.imageId && <ImageViewer id={visa.imageId} label={`Visa cũ ${history.length - index}`} />}
      </div>)}
    </details>}
    {draft && <AppDialog open title="Gia hạn visa" description={person.name} busy={uploading} onClose={close}
      footer={<>
        <Button type="button" variant="outline" disabled={uploading} onClick={close}>Hủy</Button>
        <Button type="button" disabled={uploading || !hasVisa(draft)} onClick={() => {
          onChange(setVisa(person, draft, true));
          setEditing(false);
          close();
        }}>Áp dụng</Button>
      </>}>
      <div className="space-y-4">
        <VisaInputs renewal visa={draft} propertyId={propertyId} onChange={setDraft} />
        <p className="text-sm text-muted-foreground">
          Sau khi áp dụng, hãy lưu biểu mẫu để chuyển visa hiện tại vào lịch sử. Ngày đăng ký lưu trú giữ nguyên.
        </p>
      </div>
    </AppDialog>}
  </div>;
}
