import { useTableSort } from '@/components/common/table-sort';
import type { PropertyInput } from '@mestay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Input } from '@/components/ui/input';
import { AppDialog } from '@/components/common/app-dialog';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill } from '@/components/common/page';
import { FormError, FormField } from '@/components/common/form';
import { ActionButton } from '@/components/common/action-button';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { keys, useProperties } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

export function PropertiesPage() {
  const user = useUser();
  const { data = [], isLoading, error } = useProperties();
  const [open, setOpen] = useState(false);
  const sort = useTableSort(data, {
    'Tên tòa': (p) => p.name, 'Số phòng': (p) => p.roomCount, 'Trạng thái': (p) => p.isActive,
  });
  const totalRooms = data.reduce((sum, property) => sum + (property.isActive ? property.roomCount : 0), 0);

  return (
    <>
      <PageHeader
        title="Tòa & phòng"
        description={`${data.length} tòa · ${totalRooms} phòng đang hoạt động`}
        actions={<>
          {sort.picker()}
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
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sort.rows.map((p) => (
            <Link key={p.id} to={`/properties/${p.id}`}>
              <Panel className="h-full p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="rounded-md bg-primary/10 p-2 text-primary">
                    <Building2 className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-semibold">{p.name}</h3>
                      {!p.isActive && <Pill tone="gray">Tạm dừng</Pill>}
                    </div>
                    {p.purpose && <p className="mt-1 text-sm wrap-anywhere">{p.purpose}</p>}
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">{[p.address, p.city].filter(Boolean).join(', ')}</p>
                    <p className="mt-3 text-sm">
                      <b>{p.roomCount}</b> phòng
                    </p>
                  </div>
                </div>
              </Panel>
            </Link>
          ))}
        </div>
      )}
      <CreatePropertyDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function CreatePropertyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<PropertyInput>({ name: '', address: '', city: 'Đà Nẵng' });
  const create = useActionMutation({
    mutationFn: (body: PropertyInput) => api('/properties', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.properties, exact: true });
      await qc.invalidateQueries({ queryKey: keys.roomOptions });
      setForm({ name: '', address: '', city: 'Đà Nẵng' });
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
      </form>
    </AppDialog>
  );
}
