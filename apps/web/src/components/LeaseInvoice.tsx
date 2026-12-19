import {
  INVOICE_LANGUAGES, PAYMENT_LABELS, PAYMENT_METHODS, type InvoiceLanguage, type LeaseDetail,
  type LeasePeriod, type PaymentMethod,
} from '@mestay/shared';
import { Copy, Download, Printer, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormField } from '@/components/common/form';
import { ErrorBlock } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatBillingPeriod, formatVND } from '@/lib/format';
import { invoiceContent, invoiceImage, languageNames } from '@/lib/lease-invoice';
import { useSaveLease } from '@/lib/queries';

interface InvoiceProps {
  lease: LeaseDetail;
  period: LeasePeriod;
  onClose: () => void;
}

export function InvoiceDialog({ lease, period, onClose }: InvoiceProps) {
  const [language, setLanguage] = useState<InvoiceLanguage>(period.invoiceLanguage ?? 'vi');
  const [base] = useState({ version: lease.version, period });
  const stale = lease.version !== base.version;
  const save = useSaveLease();
  const canSend = !lease.readOnly && !base.period.confirmedAt && !base.period.paidAt;
  const { content, url, canvas } = useMemo(() => {
    const content = invoiceContent(base.period, language);
    const canvas = invoiceImage(content);
    return { content, canvas, url: canvas.toDataURL('image/png') };
  }, [base, language]);
  const filename = `${content.invoice.number}-${language}.png`;

  async function share() {
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
      const files = blob ? [new File([blob], filename, { type: 'image/png' })] : [];
      if (files.length && navigator.canShare?.({ files })) await navigator.share({ files });
      else await navigator.share({ text: content.text });
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) toast.error('Chưa chia sẻ được. Hãy tải ảnh để gửi.');
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(content.text);
      toast.success('Đã sao chép nội dung hóa đơn');
    } catch {
      toast.error('Không thể sao chép. Hãy tải ảnh để gửi.');
    }
  }

  function markSent() {
    save.mutate({ id: lease.id, body: { action: 'sent', start: base.period.start, version: base.version, language } }, {
      onSuccess: () => { toast.success('Đã ghi nhận gửi hóa đơn'); onClose(); },
    });
  }

  return (
    <AppDialog open title="Xuất hóa đơn" busy={save.isPending} onClose={onClose}
      description={formatBillingPeriod(base.period.start, base.period.end)}
      footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        {canSend && (
          <ActionButton loading={save.isPending} disabled={stale} onClick={markSent}>
            {base.period.sentAt ? 'Đã gửi lại cho khách' : 'Đã gửi cho khách'}
          </ActionButton>
        )}
      </>}>
      {stale && !save.isPending ? (
        <p className="text-sm text-destructive">Hợp đồng vừa thay đổi. Hãy đóng và mở lại hóa đơn.</p>
      ) : (
        <div className="space-y-3">
          <FormField label="Ngôn ngữ hóa đơn">
            <NativeSelect className="w-full" value={language} onChange={(event) => setLanguage(event.target.value as InvoiceLanguage)}>
              {INVOICE_LANGUAGES.map((code) => (
                <NativeSelectOption key={code} value={code}>{languageNames[code]}</NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
          <div className="flex flex-wrap gap-2">
            {typeof navigator.share === 'function' && <Button onClick={share}><Share2 /> Chia sẻ</Button>}
            <Button asChild variant="outline"><a href={url} download={filename}><Download /> Tải ảnh</a></Button>
            <Button variant="outline" onClick={() => window.print()}><Printer /> In / Lưu PDF</Button>
            <Button variant="outline" onClick={copy}><Copy /> Sao chép</Button>
          </div>
          {canSend && <p className="text-xs text-muted-foreground">Gửi bản này qua ứng dụng nhắn tin của bạn, sau đó ghi nhận đã gửi. MeStay không tự gửi tin nhắn.</p>}
          <img className="w-full rounded-lg border" lang={language} src={url} alt={content.text} />
          {createPortal(<img className="invoice-print hidden" src={url} alt="" />, document.body)}
        </div>
      )}
    </AppDialog>
  );
}

export function PaymentDialog({ lease, period, onClose }: InvoiceProps) {
  const [base] = useState({ version: lease.version, period });
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [reference, setReference] = useState('');
  const save = useSaveLease();
  const stale = base.version !== lease.version;

  return (
    <AppDialog open title="Ghi nhận thanh toán" busy={save.isPending} onClose={onClose}
      description={`${base.period.invoice?.guestName} · ${formatBillingPeriod(base.period.start, base.period.end)}`}
      footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" form="lease-payment" loading={save.isPending} disabled={stale || !method}>
          Xác nhận đã thu đủ
        </ActionButton>
      </>}>
      <form className="space-y-4" id="lease-payment" onSubmit={(event) => {
        event.preventDefault();
        if (!method || stale || save.isPending) return;
        save.mutate({ id: lease.id, body: {
          action: 'payment', start: base.period.start, version: base.version, method, reference,
        } }, { onSuccess: () => { toast.success('Đã ghi nhận thanh toán'); onClose(); } });
      }}>
        <div className="rounded-xl bg-muted p-4">
          <p className="text-xs text-muted-foreground">{base.period.invoice?.number}</p>
          <p className="text-2xl font-semibold text-primary">{formatVND(base.period.total!)}</p>
        </div>
        <FormField label="Phương thức thanh toán">
          <NativeSelect required className="w-full" value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod | '')}>
            <NativeSelectOption value="">Chọn phương thức</NativeSelectOption>
            {PAYMENT_METHODS.map((key) => <NativeSelectOption key={key} value={key}>{PAYMENT_LABELS[key]}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <FormField label="Mã giao dịch hoặc ghi chú" hint="Dùng nội bộ để đối soát. Không nhập số thẻ hoặc mã bảo mật.">
          <Input maxLength={160} value={reference} onChange={(event) => setReference(event.target.value)} />
        </FormField>
        {stale && !save.isPending && <p className="text-sm text-destructive">Hợp đồng vừa thay đổi. Hãy đóng và kiểm tra lại.</p>}
      </form>
    </AppDialog>
  );
}
