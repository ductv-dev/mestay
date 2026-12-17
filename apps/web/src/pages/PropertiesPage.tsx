import type { PropertyInput } from '@mestay/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { keys, useProperties } from '@/lib/queries';

export function PropertiesPage() {
  const user = useUser();
  const { data = [], isLoading, error } = useProperties();
  const [open, setOpen] = useState(false);
  const totalRooms = data.reduce((s, p) => s + p.roomCount, 0);

  return (
    <>
      <PageHeader
        title="Tòa & phòng"
        description={`${data.length} tòa · ${totalRooms} phòng đang hoạt động`}
        actions={
          user.role === 'owner' && (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" /> Thêm tòa
            </Button>
          )
        }
      />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : data.length === 0 ? (
        <Card>
          <EmptyState title="Chưa có tòa nào" description="Thêm tòa đầu tiên để bắt đầu quản lý phòng." />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => (
            <Link key={p.id} to={`/properties/${p.id}`}>
              <Card className="h-full p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="rounded-md bg-brand-50 p-2 text-brand-700">
                    <Building2 className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-semibold">{p.name}</h3>
                      {!p.isActive && <Badge tone="red">Ngừng</Badge>}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-slate-500">{[p.address, p.city].filter(Boolean).join(', ')}</p>
                    <p className="mt-3 text-sm">
                      <b>{p.roomCount}</b> phòng
                    </p>
                  </div>
                </div>
              </Card>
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
  const create = useMutation({
    mutationFn: (body: PropertyInput) => api('/properties', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.properties });
      await qc.invalidateQueries({ queryKey: keys.roomOptions });
      setForm({ name: '', address: '', city: 'Đà Nẵng' });
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    create.mutate(form);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Thêm tòa"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" form="property-form" disabled={create.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      <form id="property-form" onSubmit={onSubmit} className="space-y-4">
        <FormError message={create.error ? errorMessage(create.error) : null} />
        <Field label="Tên tòa">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
        </Field>
        <Field label="Địa chỉ">
          <Input value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </Field>
        <Field label="Thành phố">
          <Input value={form.city ?? ''} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </Field>
      </form>
    </Dialog>
  );
}
