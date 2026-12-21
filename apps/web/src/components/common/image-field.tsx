import { MAX_IMAGE_BYTES, type ImageUpload } from '@mestay/shared';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { Eye, ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { exportCrop, imageFileError, type Crop } from '@/lib/image-crop';
import { useActionMutation } from '@/lib/use-action-mutation';
import { AppDialog } from './app-dialog';
import { FormError } from './form';
import { ImageEditor } from './image-editor';
import { Spinner } from './page';

const mutationKey = ['upload-image'];

export function useUploadingImage() {
  return useIsMutating({ mutationKey }) > 0;
}

function usePrivateImage(id?: string | null) {
  const image = useQuery({
    queryKey: ['private-image', id], enabled: !!id, retry: false,
    gcTime: 0, staleTime: Infinity,
    queryFn: ({ signal }) => api<Blob>('/images/' + id, { image: true, signal }),
  });
  const [preview, setPreview] = useState<{ id: string; url: string }>();
  useEffect(() => {
    if (!image.data || !id) return;
    const url = URL.createObjectURL(image.data);
    setPreview({ id, url });
    return () => URL.revokeObjectURL(url);
  }, [id, image.data]);
  return { url: preview?.id === id ? preview?.url : undefined, error: image.error };
}

export function HomeLogo({ id }: { id: string | null }) {
  const { url } = usePrivateImage(id);
  return <img src={url ?? '/favicon.svg'} alt="" className="size-8 shrink-0 rounded-md object-contain" />;
}

export function ImageViewer({ id, label, logo = false, showLabel = false }: {
  id: string; label: string; logo?: boolean; showLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Chỉ yêu cầu giấy tờ khi người dùng chủ động mở ảnh.
  const preview = usePrivateImage(logo || open ? id : null);
  return <>
    <Button type="button" variant="outline" aria-label={'Xem ' + label}
      className={logo ? 'size-16 p-1' : ''} onClick={() => setOpen(true)}>
      {logo && preview.url ? <img src={preview.url} className="size-full object-contain" alt={label} />
        : <><Eye /> {showLabel ? label : 'Xem'}</>}
    </Button>
    {open && <AppDialog open size="xl" title={label} onClose={() => setOpen(false)}>
      {preview.error ? <FormError message={errorMessage(preview.error)} />
        : preview.url ? <img src={preview.url} alt={label} className="mx-auto max-h-[75dvh] object-contain" /> : <Spinner />}
    </AppDialog>}
  </>;
}

export function ImageField({ label, value, target, onChange }: {
  label: string;
  value?: string | null;
  target: ImageUpload;
  onChange: (id: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState<string | null>(null);
  const logo = target.kind === 'logo';
  const upload = useActionMutation({
    mutationKey, gcTime: 0, retry: false,
    mutationFn: async ({ image, crop }: { image: HTMLImageElement; crop: Crop }) => {
      const blob = await exportCrop(image, crop, logo);
      if (blob.size > MAX_IMAGE_BYTES) throw new Error('Ảnh sau khi cắt vẫn vượt quá 8 MB. Vui lòng chọn vùng nhỏ hơn.');
      const body = new FormData();
      body.append('file', blob, 'image.' + blob.type.split('/')[1]);
      return api<{ id: string }>('/images', { method: 'POST', body, query: target });
    },
  });

  function closeEditor() {
    upload.reset();
    setFile(undefined);
  }

  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" hidden ref={input} aria-label={label} accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = '';
            if (!selected) return;
            const error = imageFileError(selected);
            setProblem(error);
            if (!error) setFile(selected);
          }} />
        {value && <ImageViewer id={value} label={label} logo={logo} />}
        <Button type="button" variant="outline" disabled={upload.isPending} onClick={() => input.current?.click()}>
          {upload.isPending ? <><Spinner /> Đang tải…</> : <><ImagePlus /> {value ? 'Thay ảnh' : 'Tải ảnh lên'}</>}
        </Button>
        {value && <Button type="button" variant="ghost" size="icon-lg" aria-label={'Xóa ' + label}
          className="text-destructive" onClick={() => { setProblem(null); onChange(null); }}><Trash2 /></Button>}
      </div>
      <FormError message={problem} />
      {file && <ImageEditor file={file} label={label} logo={logo} busy={upload.isPending}
        error={upload.error ? errorMessage(upload.error) : null} onClose={closeEditor}
        onApply={(image, crop) => upload.mutate({ image, crop }, { onSuccess: ({ id }) => {
          closeEditor();
          onChange(id);
        } })} />}
    </div>
  );
}
