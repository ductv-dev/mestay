import type { LeaseDetail, LeasePeriod } from '@mestay/shared';
import { Copy } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ownerMessage } from '@/lib/owner-message';

export function OwnerMessageDialog({ lease, period, onClose }: {
  lease: LeaseDetail; period: LeasePeriod; onClose: () => void;
}) {
  const [version] = useState(lease.version);
  const [message, setMessage] = useState(() => ownerMessage(lease, period));
  const input = useRef<HTMLTextAreaElement>(null);
  const stale = version !== lease.version;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success('Đã sao chép tin nhắn gửi chủ');
    } catch {
      input.current?.focus();
      input.current?.select();
      toast.error('Hãy chọn Sao chép trên thiết bị để sao chép phần đã bôi đen.');
    }
  }

  return (
    <AppDialog open title="Tin nhắn gửi chủ" onClose={onClose}
      description="Bạn có thể sửa nội dung hoặc thêm khoản còn thiếu của kỳ trước. Thay đổi chỉ áp dụng cho tin nhắn."
      footer={<>
        <Button variant="outline" onClick={onClose}>Đóng</Button>
        <Button onClick={copy} disabled={stale || !message.trim()}><Copy /> Sao chép tin nhắn</Button>
      </>}>
      {stale && <FormError message="Hợp đồng vừa thay đổi. Hãy đóng và mở lại tin nhắn để xem số liệu mới." />}
      <Textarea ref={input} aria-label="Nội dung tin nhắn" className="min-h-64 leading-relaxed"
        value={message} onChange={(event) => setMessage(event.target.value)} />
    </AppDialog>
  );
}
