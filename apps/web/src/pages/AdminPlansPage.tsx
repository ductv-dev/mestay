import { onLanding, type Plan, type PlanInput } from '@mestay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { DataTable, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { useTableSort } from '@/components/common/table-sort';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, errorMessage } from '@/lib/api';
import { formatNumber, formatVND } from '@/lib/format';
import { keys, useLandingStatus, usePlans } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

/** "Không giới hạn" khi giới hạn là null. */
export const limitText = (max: number | null) => (max === null ? 'Không giới hạn' : formatNumber(max));

/** Quản trị hệ thống: gói dịch vụ, mỗi gói chỉ khác nhau ở giá và giới hạn tòa, phòng, tài khoản. */
export function AdminPlansPage() {
  const { data = [], isLoading, error } = usePlans();
  const [edit, setEdit] = useState<Plan | 'create' | null>(null);
  const sort = useTableSort(data, {
    'Gói': (p) => p.name,
    'Giá / tháng': (p) => p.priceMonthly,
    'Tòa': (p) => p.maxProperties ?? Number.MAX_SAFE_INTEGER,
    'Phòng': (p) => p.maxRooms ?? Number.MAX_SAFE_INTEGER,
    'Tài khoản': (p) => p.maxUsers ?? Number.MAX_SAFE_INTEGER,
    'Khách hàng': (p) => p.tenantCount,
    'Trạng thái': (p) => p.isActive,
  });

  return (
    <>
      <PageHeader
        title="Gói dịch vụ"
        description="Mỗi gói giới hạn số tòa, phòng đang bán và tài khoản đang hoạt động. Sửa gói thì áp dụng ngay cho mọi khách hàng đang dùng."
        actions={<Button disabled={isLoading} onClick={() => setEdit('create')}><Plus /> Thêm gói</Button>}
      />
      {error ? <ErrorBlock error={error} /> : isLoading ? <LoadingBlock /> : !data.length ? (
        <EmptyState title="Chưa có gói nào" description="Tạo gói trước khi thêm khách hàng." />
      ) : (
        <Panel>
          <DataTable>
            <thead>
              <tr>
                {sort.header('Gói')}
                {sort.header('Giá / tháng', 'text-right')}
                {sort.header('Tòa', 'text-right max-sm:hidden')}
                {sort.header('Phòng', 'text-right max-sm:hidden')}
                {sort.header('Tài khoản', 'text-right max-sm:hidden')}
                {sort.header('Khách hàng', 'text-right max-sm:hidden')}
                {sort.header('Trạng thái', 'max-sm:hidden')}
                <th><span className="sr-only">Sửa</span></th>
              </tr>
            </thead>
            <tbody>
              {sort.rows.map((plan) => (
                <tr key={plan.id}>
                  <td className="min-w-40">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="wrap-anywhere">{plan.name}</span>
                      {!plan.isActive && <Pill className="sm:hidden">Ngừng bán</Pill>}
                      {onLanding(plan) && <Pill tone="blue">Trên landing</Pill>}
                      {plan.isFeatured && <Pill tone="amber">Đề xuất</Pill>}
                    </div>
                    {plan.description && <div className="mt-0.5 text-xs text-muted-foreground wrap-anywhere">{plan.description}</div>}
                    <div className="mt-1 text-xs text-muted-foreground sm:hidden">
                      {limitText(plan.maxProperties)} tòa · {limitText(plan.maxRooms)} phòng · {limitText(plan.maxUsers)} tài khoản
                      · {plan.tenantCount} khách hàng
                    </div>
                  </td>
                  <td className="text-right tabular-nums">
                    {formatVND(plan.priceMonthly)}
                    {plan.priceYearlyMonthly !== null && (
                      <div className="text-xs whitespace-nowrap text-muted-foreground">Trả theo năm {formatVND(plan.priceYearlyMonthly)}</div>
                    )}
                  </td>
                  <td className="text-right tabular-nums max-sm:hidden">{limitText(plan.maxProperties)}</td>
                  <td className="text-right tabular-nums max-sm:hidden">{limitText(plan.maxRooms)}</td>
                  <td className="text-right tabular-nums max-sm:hidden">{limitText(plan.maxUsers)}</td>
                  <td className="text-right tabular-nums max-sm:hidden">{plan.tenantCount}</td>
                  <td className="max-sm:hidden">{plan.isActive ? <Pill tone="green">Đang bán</Pill> : <Pill>Ngừng bán</Pill>}</td>
                  <td className="w-12 text-right">
                    <Button variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={`Sửa gói ${plan.name}`} onClick={() => setEdit(plan)}>
                      <Pencil />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Panel>
      )}
      <PlanDialog key={edit === 'create' ? 'create' : edit?.id ?? 'closed'} plan={edit} onClose={() => setEdit(null)} />
    </>
  );
}

interface PlanForm {
  name: string;
  description: string;
  price: string;
  yearlyPrice: string;
  maxProperties: string;
  maxRooms: string;
  maxUsers: string;
  isActive: boolean;
  showOnLanding: boolean;
  isFeatured: boolean;
}

const limitInput = (max: number | null | undefined) => (max == null ? '' : String(max));
const limitValue = (text: string) => (text.trim() ? Number(text) : null);

function PlanDialog({ plan, onClose }: { plan: Plan | 'create' | null; onClose: () => void }) {
  const qc = useQueryClient();
  const current = plan === 'create' ? null : plan;
  const landing = useLandingStatus();
  const { data: allPlans = [] } = usePlans();
  const [form, setForm] = useState<PlanForm>(() => ({
    name: current?.name ?? '',
    description: current?.description ?? '',
    price: moneyText(current?.priceMonthly),
    yearlyPrice: moneyText(current?.priceYearlyMonthly),
    maxProperties: limitInput(current?.maxProperties),
    maxRooms: limitInput(current?.maxRooms),
    maxUsers: limitInput(current?.maxUsers),
    isActive: current?.isActive ?? true,
    showOnLanding: current?.showOnLanding ?? false,
    isFeatured: current?.isFeatured ?? false,
  }));
  const shown = form.isActive && form.showOnLanding;
  const monthly = moneyValue(form.price) ?? 0;
  const yearly = moneyValue(form.yearlyPrice);
  const saving = yearly !== null && monthly > 0 && yearly < monthly ? Math.floor((1 - yearly / monthly) * 100) : 0;
  const featuredOther = allPlans.find((p) => p.isFeatured && p.id !== current?.id);
  const save = useActionMutation({
    mutationFn: (body: PlanInput) => current
      ? api<Plan>(`/admin/plans/${current.id}`, { method: 'PATCH', body })
      : api<Plan>('/admin/plans', { method: 'POST', body }),
    onSuccess: async () => {
      // Danh sách khách hàng hiện tên gói nên cũng phải tải lại.
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.plans }),
        qc.invalidateQueries({ queryKey: keys.tenants }),
        qc.invalidateQueries({ queryKey: keys.adminOverview }),
      ]);
      toast.success(current ? 'Đã lưu gói' : 'Đã tạo gói');
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    save.mutate({
      name: form.name,
      description: form.description,
      priceMonthly: monthly,
      priceYearlyMonthly: yearly,
      maxProperties: limitValue(form.maxProperties),
      maxRooms: limitValue(form.maxRooms),
      maxUsers: limitValue(form.maxUsers),
      isActive: form.isActive,
      showOnLanding: shown,
      isFeatured: shown && form.isFeatured,
    });
  }

  const limitField = (key: 'maxProperties' | 'maxRooms' | 'maxUsers', label: string) => (
    <FormField label={label} hint="Để trống là không giới hạn">
      <Input type="number" inputMode="numeric" min={1} max={100000} step={1} placeholder="Không giới hạn"
        value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </FormField>
  );

  return (
    <AppDialog
      open={plan !== null}
      busy={save.isPending}
      onClose={onClose}
      title={current ? `Sửa gói ${current.name}` : 'Thêm gói'}
      description={current?.tenantCount
        ? `${current.tenantCount} khách hàng đang dùng gói này. Giới hạn mới áp dụng ngay; khách đang vượt vẫn xem và sửa được nhưng không thêm mới được.`
        : 'Gói chỉ khác nhau ở giá và giới hạn, mọi tính năng đều dùng được.'}
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
          <ActionButton loading={save.isPending} type="submit" form="plan-form">{current ? 'Lưu' : 'Tạo gói'}</ActionButton>
        </>
      }
    >
      <form id="plan-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <FormField label="Tên gói">
          <Input value={form.name} maxLength={60} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Giá mỗi tháng">
            <MoneyInput value={form.price} onChange={(price) => setForm({ ...form, price })} />
          </FormField>
          <FormField
            label="Giá mỗi tháng khi trả theo năm"
            hint={yearly === null ? 'Để trống nếu chỉ bán theo tháng'
              : `Cả năm ${formatVND(yearly * 12)}${saving > 0 ? ` · rẻ hơn ${saving}%` : ''}`}
          >
            <MoneyInput value={form.yearlyPrice} onChange={(yearlyPrice) => setForm({ ...form, yearlyPrice })} />
          </FormField>
        </div>
        <FormField label="Mô tả">
          <Textarea rows={2} maxLength={500} placeholder="Không bắt buộc" value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-3">
          {limitField('maxProperties', 'Số tòa')}
          {limitField('maxRooms', 'Số phòng đang bán')}
          {limitField('maxUsers', 'Số tài khoản')}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={form.isActive}
            onCheckedChange={(v) => setForm({ ...form, isActive: v === true, showOnLanding: v === true && form.showOnLanding, isFeatured: v === true && form.isFeatured })} />
          Đang bán (ngừng bán thì không chọn được cho khách mới, khách đang dùng vẫn giữ)
        </label>
        <div>
          <label className="flex min-h-11 items-center gap-2 text-sm has-disabled:text-muted-foreground">
            <Checkbox checked={shown} disabled={!form.isActive}
              onCheckedChange={(v) => setForm({ ...form, showOnLanding: v === true, isFeatured: v === true && form.isFeatured })} />
            Hiện trên trang Báo giá của mestay.io.vn
          </label>
          <p className="text-xs text-muted-foreground">
            {!form.isActive ? 'Gói ngừng bán không hiện trên landing.'
              : landing.data?.autoRebuild ? 'Trang Báo giá tự cập nhật vài phút sau khi lưu.'
                : 'Trang Báo giá cập nhật ở lần deploy landing tiếp theo.'}
          </p>
        </div>
        <div>
          <label className="flex min-h-11 items-center gap-2 text-sm has-disabled:text-muted-foreground">
            <Checkbox checked={shown && form.isFeatured} disabled={!shown}
              onCheckedChange={(v) => setForm({ ...form, isFeatured: v === true })} />
            Gói đề xuất (làm nổi bật trên trang Báo giá)
          </label>
          <p className="text-xs text-muted-foreground">
            {!shown ? 'Chỉ gói hiện trên landing mới làm gói đề xuất được.'
              : featuredOther ? `Đang đề xuất gói ${featuredOther.name}. Chọn gói này thì gói ${featuredOther.name} thôi đề xuất.`
                : 'Mỗi lúc chỉ một gói đề xuất.'}
          </p>
        </div>
      </form>
    </AppDialog>
  );
}
