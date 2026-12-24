import { useListView } from '@/components/common/list-view';
import { useTableSort } from '@/components/common/table-sort';
import { endOfMonth, PROPERTY_TYPE_LABELS, startOfMonth, type PropertyInput, type PropertySummary } from '@mestay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Input } from '@/components/ui/input';
import { AppDialog } from '@/components/common/app-dialog';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { PropertyModelFields, type PropertyModel } from '@/components/PropertyModelFields';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { formatVND } from '@/lib/format';
import { keys, useProperties, useRevenue, useToday } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { useActionMutation } from '@/lib/use-action-mutation';

export function PropertiesPage() {
  const view = useListView('properties');
  const user = useUser();
  const { data = [], isLoading, error } = useProperties();
  const [open, setOpen] = useState(false);
  const today = useTodayIso();
  const { data: summary } = useToday(today);
  const { data: month } = useRevenue(startOfMonth(today), endOfMonth(today));
  const todayBy = new Map(summary?.byProperty.map((r) => [r.propertyId, r]));
  const revenueBy = new Map(month?.byProperty.map((r) => [r.key, r]));
  const sort = useTableSort(data, {
    'Tên tòa': (p) => p.name, 'Số phòng': (p) => p.roomCount, 'Trạng thái': (p) => p.isActive,
    'Có khách': (p) => todayBy.get(p.id)?.inHouseCount, 'Doanh thu tháng': (p) => revenueBy.get(p.id)?.revenue,
  });
  // Số liệu nhanh: phòng có khách hôm nay (tòa đang hoạt động) và doanh thu tháng này.
  function stats(p: PropertySummary) {
    const now = todayBy.get(p.id);
    const revenue = revenueBy.get(p.id)?.revenue;
    if (view.grid) {
      return (
        <dl className="grid gap-x-3 gap-y-1 border-t pt-2 text-xs text-muted-foreground sm:grid-cols-2">
          <div>
            <dt>Có khách</dt>
            <dd className="text-sm font-semibold text-foreground tabular-nums">{now ? `${now.inHouseCount} / ${now.activeRoomCount}` : `— / ${p.roomCount}`}</dd>
          </div>
          <div>
            <dt>Doanh thu tháng</dt>
            <dd className="text-sm font-semibold text-foreground tabular-nums">{revenue === undefined ? '—' : formatVND(revenue)}</dd>
          </div>
        </dl>
      );
    }
    return (
      <div className="shrink-0 text-right text-sm tabular-nums">
        <p className="text-primary">{now ? <><b>{now.inHouseCount}</b> / {now.activeRoomCount} có khách</> : <><b>{p.roomCount}</b> phòng</>}</p>
        {revenue !== undefined && <p className="text-xs text-muted-foreground">{formatVND(revenue)}</p>}
      </div>
    );
  }
  const totalRooms = data.reduce((sum, property) => sum + (property.isActive ? property.roomCount : 0), 0);

  return (
    <>
      <PageHeader
        title="Tòa & phòng"
        description={`${data.length} tòa · ${totalRooms} phòng đang hoạt động`}
        actions={<>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            {sort.picker('min-w-0 flex-1 sm:flex-none')}
            {view.toggle}
          </div>
          {user.role === 'owner' && (
            <Button disabled={isLoading} onClick={() => setOpen(true)}>
              <Plus className="size-4" /> Thêm tòa
            </Button>
          )}
        </>}
      />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : data.length === 0 ? (
        <Panel>
          <EmptyState title="Chưa có tòa nào" description="Thêm tòa đầu tiên để bắt đầu quản lý phòng." />
        </Panel>
      ) : (
        <ul className={view.grid
          ? 'grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] sm:gap-4'
          : 'divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10'}>
          {sort.rows.map((p) => (
            <li key={p.id} className="min-w-0">
              <Link to={`/properties/${p.id}`} className={view.grid
                ? 'flex h-full flex-col gap-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10 transition-shadow hover:shadow-md sm:p-5'
                : 'flex items-center gap-3 px-4 py-3 hover:bg-muted/50'}>
                <div className="w-fit rounded-md bg-primary/10 p-2 text-primary">
                  <Building2 className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-semibold wrap-anywhere">{p.name}</h3>
                    {!p.isActive && <Pill>Tạm dừng</Pill>}
                  </div>
                  {p.businessType && <p className="mt-0.5 text-xs font-medium text-primary">{PROPERTY_TYPE_LABELS[p.businessType]}</p>}
                  {p.purpose && <p className="mt-1 text-sm wrap-anywhere">{p.purpose}</p>}
                  <p className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">{[p.address, p.city].filter(Boolean).join(', ')}</p>
                </div>
                {stats(p)}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CreatePropertyDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const emptyProperty = (): PropertyInput & PropertyModel => ({
  name: '', address: '', city: 'Đà Nẵng', businessType: 'apartment', features: ['daily', 'monthly'],
});

function CreatePropertyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(emptyProperty);
  const create = useActionMutation({
    mutationFn: (body: PropertyInput) => api('/properties', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.properties, exact: true });
      await qc.invalidateQueries({ queryKey: keys.roomOptions });
      setForm(emptyProperty());
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!create.isPending) create.mutate(form);
  }

  return (
    <AppDialog
      open={open}
      busy={create.isPending}
      onClose={onClose}
      title="Thêm tòa"
      footer={
        <>
          <Button variant="outline" disabled={create.isPending} onClick={onClose}>
            Đóng
          </Button>
          <ActionButton loading={create.isPending} type="submit" form="property-form">
            Lưu
          </ActionButton>
        </>
      }
    >
      <form id="property-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={create.error ? errorMessage(create.error) : null} />
        <FormField label="Tên tòa">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
        </FormField>
        <FormField label="Mô tả">
          <Input value={form.purpose ?? ''} maxLength={160} placeholder="Căn hộ gần biển, có thang máy…"
            onChange={(e) => setForm({ ...form, purpose: e.target.value })} />
        </FormField>
        <FormField label="Địa chỉ">
          <Input value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </FormField>
        <FormField label="Thành phố">
          <Input value={form.city ?? ''} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </FormField>
        <PropertyModelFields value={form} onChange={(model) => setForm({ ...form, ...model })} />
      </form>
    </AppDialog>
  );
}
