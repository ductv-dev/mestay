import { homeInputSchema, type HomeInput, type HomeSubscription } from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LogOut } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { FormError, FormField } from '@/components/common/form';
import { ImageField, useUploadingImage } from '@/components/common/image-field';
import { ErrorBlock, LoadingBlock, PageHeader, Panel, PanelHeader } from '@/components/common/page';
import { SubscriptionPill, UsageMeter, expiryText } from '@/components/common/subscription';
import { SupportBanner } from '@/components/common/support-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatVND } from '@/lib/format';
import { keys } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

const key = ['home'];

export function HomePage({ setup = false }: { setup?: boolean }) {
  const { user, logout } = useAuth();
  const owner = user?.role === 'owner';
  const home = useQuery({ queryKey: key, queryFn: () => api<HomeInput>('/home'), enabled: owner });

  return (
    <div className={setup ? 'min-h-dvh bg-muted/40 px-4 py-6 sm:py-12' : ''}>
      <div className={setup ? 'mx-auto max-w-2xl space-y-5' : 'max-w-2xl space-y-5'}>
        {setup && <div className="-mx-4 -mt-6 sm:-mt-12"><SupportBanner /></div>}
        {setup && <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold"><img className="size-7" src="/favicon.svg" alt="" />MeStay</div>
          <Button variant="ghost" onClick={logout}><LogOut /> Đăng xuất</Button>
        </div>}
        <PageHeader title={setup ? 'Thiết lập Home' : 'Hồ sơ Home'} description={!owner
          ? 'Vui lòng chờ chủ Home hoàn tất hồ sơ. Trang sẽ tự cập nhật khi hồ sơ đã sẵn sàng.'
          : setup ? 'Điền thông tin chung của Home. Bước tiếp theo, bạn có thể tạo từng tòa với tên và mô tả riêng.'
            : 'Thông tin liên hệ chung cho tất cả các tòa của bạn.'} />
        {owner && (home.data ? <HomeForm initial={home.data} setup={setup} />
          : home.error ? <ErrorBlock error={home.error} /> : <LoadingBlock />)}
        {owner && !setup && <SubscriptionCard />}
      </div>
    </div>
  );
}

/** Gói đang dùng và mức dùng so với giới hạn, để chủ đầu tư biết khi nào cần nâng gói hoặc gia hạn. */
function SubscriptionCard() {
  const { data, error } = useQuery({
    queryKey: keys.homeSubscription,
    queryFn: ({ signal }) => api<HomeSubscription>('/home/subscription', { signal }),
  });
  if (error) return <ErrorBlock error={error} />;
  if (!data) return null;
  return (
    <Panel>
      <PanelHeader title="Gói dịch vụ" actions={<SubscriptionPill subscription={data} />} />
      <div className="space-y-4 px-4 py-3 sm:px-6 sm:py-4">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-semibold">{data.planName}</span>
            <span className="text-sm text-muted-foreground">{formatVND(data.priceMonthly)}/tháng</span>
          </div>
          <div className="text-sm">
            {data.expiresOn ? (data.isTrial ? 'Dùng thử đến hết ngày ' : 'Dùng đến hết ngày ') : ''}
            <span className="font-medium">{expiryText(data.expiresOn)}</span>
          </div>
        </div>
        <div className="space-y-3">
          <UsageMeter label="Tòa" used={data.usage.properties} max={data.maxProperties} />
          <UsageMeter label="Phòng đang bán" used={data.usage.rooms} max={data.maxRooms} />
          <UsageMeter label="Tài khoản đang hoạt động" used={data.usage.users} max={data.maxUsers} />
        </div>
        <p className="text-sm text-muted-foreground">Cần thêm tòa, phòng hoặc tài khoản, hay muốn gia hạn? Liên hệ MeStay.</p>
      </div>
    </Panel>
  );
}

function HomeForm({ initial, setup }: { initial: HomeInput; setup: boolean }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const uploading = useUploadingImage();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const save = useActionMutation({
    mutationFn: (body: HomeInput) => api<HomeInput>('/home', { method: 'PUT', body }),
    onSuccess: async (data) => {
      qc.setQueryData(key, data);
      setForm(data);
      await qc.invalidateQueries({ queryKey: ['session'] });
      toast.success('Đã lưu hồ sơ Home');
      if (setup) navigate('/properties', { replace: true });
    },
  });

  return (
    <Panel className="p-4 sm:p-6">
      <form onSubmit={(event) => {
        event.preventDefault();
        if (uploading || save.isPending) return;
        const result = homeInputSchema.safeParse(form);
        if (!result.success) return setError(result.error.issues[0]!.message);
        setError('');
        save.mutate(result.data);
      }}>
        <fieldset className="grid min-w-0 gap-5 sm:grid-cols-2" disabled={uploading || save.isPending}>
          <FormField label="Tên Home *">
            <Input required maxLength={120} placeholder="NM Home" autoComplete="organization" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Điện thoại liên hệ *">
            <Input type="tel" autoComplete="tel" required maxLength={30} value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </FormField>
          <FormField label="Email liên hệ">
            <Input type="email" value={form.email} autoComplete="email" onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </FormField>
          <FormField label="Địa chỉ">
            <Input maxLength={255} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </FormField>
          <div className="col-span-full space-y-2">
            <ImageField label="Logo Home" target={{ kind: 'logo' }} value={form.logoId}
              onChange={(logoId) => setForm((value) => ({ ...value, logoId }))} />
            <p className="text-xs text-muted-foreground">JPG, PNG hoặc WebP tĩnh, tối đa 8 MB. Chọn ảnh để cắt hoặc xoay. Khi thay hoặc gỡ logo, ảnh cũ sẽ bị xóa sau khi lưu.</p>
          </div>
          <div className="col-span-full space-y-3 border-t pt-4">
            <FormError message={error || (save.error && errorMessage(save.error))} />
            <ActionButton type="submit" size="lg" loading={save.isPending} disabled={uploading} className="max-sm:w-full">
              {setup ? <>Lưu và tiếp tục <ArrowRight /></> : 'Lưu hồ sơ'}
            </ActionButton>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}
