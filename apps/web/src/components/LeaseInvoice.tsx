import {
  availableCredit, INVOICE_LANGUAGES, type InvoiceLanguage, type LeaseDetail, type LeasePeriod,
} from '@mestay/shared';
import { useQuery } from '@tanstack/react-query';
import { Copy, Download, Printer, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormField } from '@/components/common/form';
import { ErrorBlock, Spinner } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatBillingPeriod } from '@/lib/format';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dataUrlFile, invoiceContent, invoiceImage, isInAppBrowser, languageNames, loadInvoiceLogo } from '@/lib/lease-invoice';
import { usePaymentOptions, useSaveLease } from '@/lib/queries';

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
  const [optionId, setOptionId] = useState('');
  const options = usePaymentOptions(!lease.readOnly && !base.period.paidAt && base.period.total! > availableCredit(base.period)
    ? lease.propertyId : '');
  const accounts = options.data?.filter((option) => option.account) ?? [];
  const account = accounts.find((option) => option.id === optionId)?.account;
  const canSend = !lease.readOnly && !base.period.confirmedAt && !base.period.paidAt;
  // Logo Home in ở đầu hóa đơn. Chờ tải xong (hoặc lỗi) rồi mới tạo ảnh để bản chia sẻ, tải về và in đều có logo.
  const logoId = useAuth().user?.logoId ?? null;
  const logo = useQuery({
    queryKey: ['invoice-logo', logoId], enabled: !!logoId, retry: false, staleTime: Infinity,
    queryFn: async ({ signal }) => loadInvoiceLogo(await api<Blob>('/images/' + logoId, { image: true, signal })),
  });
  const logoReady = !logoId || logo.status !== 'pending';
  const { content, url } = useMemo(() => {
    const content = invoiceContent(base.period, language, account);
    return { content, url: logoReady ? invoiceImage(content, logo.data) : undefined };
  }, [base, language, account, logoReady, logo.data]);
  const filename = `${content.invoice.number}-${language}.png`;

  async function share() {
    if (!url) return;
    try {
      const files = [dataUrlFile(url, filename)];
      if (navigator.canShare?.({ files })) await navigator.share({ files });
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
    save.mutate({ id: lease.id, body: {
      action: 'sent', start: base.period.start, opening: base.period.opening, version: base.version, language,
    } }, {
      onSuccess: () => { toast.success('Đã ghi nhận gửi hóa đơn'); onClose(); },
    });
  }

  return (
    <AppDialog open title="Xuất hóa đơn" busy={save.isPending} onClose={onClose}
      description={`${base.period.opening ? 'Nhận phòng · ' : base.period.rentPeriod === null ? 'Trả phòng · ' : ''}${formatBillingPeriod(base.period.start, base.period.end)}`}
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
          {accounts.length > 0 && (
            <FormField label="Tài khoản nhận trên hóa đơn">
              <NativeSelect className="w-full" value={account ? optionId : ''} onChange={(event) => setOptionId(event.target.value)}>
                <NativeSelectOption value="">Không hiển thị</NativeSelectOption>
                {accounts.map((option) => <NativeSelectOption key={option.id} value={option.id}>
                  {option.label} · {option.account!.number}
                </NativeSelectOption>)}
              </NativeSelect>
            </FormField>
          )}
          {url ? <div className="flex flex-wrap gap-2">
            {typeof navigator.share === 'function' && <Button onClick={share}><Share2 /> Chia sẻ</Button>}
            <Button asChild variant="outline"><a href={url} download={filename}><Download /> Tải ảnh</a></Button>
            <Button variant="outline" onClick={() => window.print()}><Printer /> In / Lưu PDF</Button>
            <Button variant="outline" onClick={copy}><Copy /> Sao chép</Button>
          </div> : <Spinner />}
          {isInAppBrowser() && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
              Trình duyệt trong ứng dụng nhắn tin thường không tải ảnh hoặc in được. Hãy nhấn giữ ảnh để lưu,
              hoặc mở trang bằng Chrome hay Safari.
            </p>
          )}
          {canSend && <p className="text-xs text-muted-foreground">Gửi bản này qua ứng dụng nhắn tin của bạn, sau đó ghi nhận đã gửi. MeStay không tự gửi tin nhắn.</p>}
          <p className="hidden text-xs text-muted-foreground pointer-coarse:block">Nhấn giữ ảnh hóa đơn để lưu vào thư viện ảnh.</p>
          {url && <img className="w-full rounded-lg border" lang={language} src={url} alt={content.text} />}
          {url && createPortal(<img className="invoice-print hidden" src={url} alt="" />, document.body)}
        </div>
      )}
    </AppDialog>
  );
}
