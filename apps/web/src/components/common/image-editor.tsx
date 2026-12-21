import { Check, CropIcon, Eye, Minus, Plus, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  centerFrame, cropPixels, imageSizeError, isStillImage, maxZoom, moveBox, originalCrop, resizeFrame, rotateCrop,
  selectedArea, zoomView, type Box, type Corner, type Crop, type Point, type Shape,
} from '@/lib/image-crop';
import { cn } from '@/lib/utils';
import { ActionButton } from './action-button';
import { AppDialog } from './app-dialog';
import { FormError } from './form';
import { Spinner } from './page';

const corners = [
  ['nw', 'trên trái', 'top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize', 'border-t-4 border-l-4'],
  ['ne', 'trên phải', 'top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize', 'border-t-4 border-r-4'],
  ['sw', 'dưới trái', 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize', 'border-b-4 border-l-4'],
  ['se', 'dưới phải', 'bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize', 'border-b-4 border-r-4'],
] as const;

function boxStyle({ x, y, w, h }: Box) {
  return { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' };
}

type Drag = Corner | 'move' | 'pan';

function dragCrop(crop: Crop, drag: Drag, dx: number, dy: number, bounds: DOMRect): Crop {
  if (drag === 'move') return { ...crop, frame: moveBox(crop.frame, dx, dy) };
  if (drag === 'pan') return { ...crop, view: moveBox(crop.view, -dx * crop.view.w, -dy * crop.view.h) };
  return { ...crop, frame: resizeFrame(crop, drag, dx, dy, bounds.width, bounds.height) };
}

function gesture(points: Map<number, Point>, bounds: DOMRect) {
  const [a, b = a] = [...points.values()] as [Point, Point?];
  return {
    center: { x: ((a.x + b.x) / 2 - bounds.left) / bounds.width, y: ((a.y + b.y) / 2 - bounds.top) / bounds.height },
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

function useCropControls(crop: Crop, update: (next: Crop) => void) {
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<{ crop: Crop; drag: Drag; bounds: DOMRect; initial: ReturnType<typeof gesture> } | null>(null);

  function begin(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    if (event.button !== 0 || points.size >= 2) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const corner = (event.target as HTMLElement).closest<HTMLElement>('[data-corner]')?.dataset.corner as Corner | undefined;
    const bounds = event.currentTarget.getBoundingClientRect();
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const drag = corner ?? (crop.view.w < 1 ? 'pan' : 'move');
    start.current = { crop, drag, bounds, initial: gesture(points, bounds) };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    const base = start.current;
    if (!base || !points.has(event.pointerId)) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { center, distance } = gesture(points, base.bounds);
    const from = base.initial.center;
    if (points.size === 2) {
      const zoom = distance / Math.max(1, base.initial.distance) / base.crop.view.w;
      update({ ...base.crop, view: zoomView(base.crop, zoom, from, center) });
    } else {
      update(dragCrop(base.crop, base.drag, center.x - from.x, center.y - from.y, base.bounds));
    }
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    if (!points.delete(event.pointerId)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    start.current = points.size ? { crop, bounds, drag: 'pan', initial: gesture(points, bounds) } : null;
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (!dx && !dy) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const corner = (event.target as HTMLElement).dataset.corner as Corner | undefined;
    const step = event.shiftKey ? 10 : 1;
    const drag = corner ?? (crop.view.w < 1 ? 'pan' : 'move');
    update(dragCrop(crop, drag, step * dx / bounds.width, step * dy / bounds.height, bounds));
  }

  return { onPointerDown: begin, onPointerMove: move, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end, onKeyDown: keyDown };
}

export function ImageEditor({ file, label, logo, busy, error, onClose, onApply }: {
  file: File;
  label: string;
  logo: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onApply: (image: HTMLImageElement, crop: Crop) => void;
}) {
  const [url, setUrl] = useState<string>();
  const [image, setImage] = useState<HTMLImageElement>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [crop, setCrop] = useState(originalCrop);
  const [preview, setPreview] = useState(false);
  const controls = useCropControls(crop, setCrop);
  useEffect(() => {
    let active = true;
    let src: string | undefined;
    void isStillImage(file).then((valid) => {
      if (!active) return;
      if (!valid) return setLoadError('Vui lòng chọn ảnh JPG, PNG hoặc WebP tĩnh hợp lệ.');
      src = URL.createObjectURL(file);
      setUrl(src);
    }).catch(() => {
      if (active) setLoadError('Không đọc được ảnh. Vui lòng chọn lại tệp.');
    });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [file]);

  const ratio = image ? image.naturalWidth / image.naturalHeight : 1;
  const oriented = crop.turns % 2 ? 1 / ratio : ratio;
  const view = preview ? selectedArea(crop) : crop.view;
  const displayRatio = oriented * view.w / view.h;
  const output = image && cropPixels(crop, image.naturalWidth, image.naturalHeight, logo);
  const zoom = 1 / crop.view.w;
  const changeZoom = (value: number) => setCrop({ ...crop, view: zoomView(crop, value) });
  const shapeButton = (shape: Shape, name: string) => (
    <Button type="button" variant={crop.shape === shape ? 'default' : 'outline'} aria-pressed={crop.shape === shape}
      className="min-w-0 flex-1 px-2" onClick={() => setCrop({ ...crop, shape, frame: centerFrame(shape, oriented) })}>
      {name}
    </Button>
  );

  return (
    <AppDialog open size="lg" title={`${preview ? 'Xem trước' : 'Chỉnh ảnh'} · ${label}`} busy={busy} onClose={onClose}
      footer={<>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Hủy</Button>
        <ActionButton type="button" disabled={!image || !!loadError} loading={busy} onClick={() => image && onApply(image, crop)}>
          <Check /> {busy ? 'Đang tải…' : 'Dùng ảnh này'}
        </ActionButton>
      </>}>
      {loadError ? <FormError message={loadError} /> : <div className="space-y-2">
        <div className="flex min-h-28 items-center justify-center overflow-hidden rounded-lg bg-slate-900 p-5">
          {!image && <Spinner className="text-white" />}
          <div role="group" aria-label="Vùng cắt ảnh" tabIndex={preview || !image ? -1 : 0}
            className={cn('relative shrink-0 select-none focus-visible:outline-2 focus-visible:outline-sky-400',
              !preview && 'touch-none cursor-move', !image && 'absolute invisible')}
            style={{
              width: `min(100%, calc(${preview ? '62dvh' : 'clamp(12rem, 90dvh - 24rem, 52dvh)'} * ${displayRatio}))`,
              aspectRatio: displayRatio,
            }}
            {...(!preview && !busy ? controls : {})}>
            <div className="pointer-events-none absolute inset-0 overflow-hidden bg-slate-600">
              <div className="absolute" style={boxStyle({ x: -view.x / view.w, y: -view.y / view.h, w: 1 / view.w, h: 1 / view.h })}>
                {url && <img src={url} alt={label} draggable={false} className="absolute top-1/2 left-1/2 max-w-none"
                  onError={() => setLoadError('Không đọc được ảnh. Vui lòng chọn ảnh JPG, PNG hoặc WebP khác.')}
                  onLoad={({ currentTarget }) => {
                    const problem = imageSizeError(currentTarget.naturalWidth, currentTarget.naturalHeight);
                    if (problem) setLoadError(problem);
                    else setImage(currentTarget);
                  }}
                  style={{
                    width: crop.turns % 2 ? ratio * 100 + '%' : '100%',
                    height: crop.turns % 2 ? 100 / ratio + '%' : '100%',
                    transform: `translate(-50%, -50%) rotate(${90 * crop.turns}deg)`,
                  }} />}
              </div>
              {!preview && <div className="absolute shadow-[0_0_0_9999px_rgb(2_6_23/0.66)]" style={boxStyle(crop.frame)} />}
            </div>
            {!preview && <div className="absolute outline-2 outline-white ring-1 ring-slate-900/50 ring-inset" style={boxStyle(crop.frame)}>
              <div className="pointer-events-none absolute inset-x-1/3 inset-y-0 border-x border-white/50" />
              <div className="pointer-events-none absolute inset-x-0 inset-y-1/3 border-y border-white/50" />
              {corners.map(([corner, name, placement, border]) => (
                <button key={corner} type="button" aria-label={'Chỉnh góc ' + name} data-corner={corner}
                  className={cn('absolute grid size-10 touch-none place-items-center rounded-md focus-visible:outline-2 focus-visible:outline-sky-300', placement)}>
                  <span className={cn('pointer-events-none size-5 border-sky-300 drop-shadow-md', border)} />
                </button>
              ))}
            </div>}
          </div>
        </div>
        {output && <>
          <div className="flex flex-wrap items-center gap-2">
            {!preview && <>
              <Button type="button" variant="outline" size="icon" aria-label="Xoay trái 90 độ" title="Xoay trái 90°"
                onClick={() => setCrop(rotateCrop(crop, -1))}><RotateCcw /></Button>
              <Button type="button" variant="outline" size="icon" aria-label="Xoay phải 90 độ" title="Xoay phải 90°"
                onClick={() => setCrop(rotateCrop(crop, 1))}><RotateCw /></Button>
              <Button type="button" variant="ghost" className="px-2" onClick={() => setCrop(originalCrop)}>
                <Undo2 className="max-[370px]:hidden" /> Đặt lại
              </Button>
            </>}
            <span className={cn('text-xs text-muted-foreground tabular-nums', !preview && 'ml-auto max-sm:sr-only')}>
              {output.outW} × {output.outH} px
            </span>
            <Button type="button" variant="outline" className="ml-auto px-2" onClick={() => setPreview(!preview)}>
              {preview ? <><CropIcon /> Chỉnh tiếp</> : <><Eye /> Xem trước</>}
            </Button>
          </div>
          {!preview && <>
            <div className="flex gap-2" role="group" aria-label="Tỉ lệ cắt">
              {shapeButton('free', 'Tự do')}
              {shapeButton('square', 'Vuông')}
              {!logo && shapeButton('card', 'Khung thẻ')}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" aria-label="Thu nhỏ" variant="ghost" size="icon" disabled={zoom <= 1}
                onClick={() => changeZoom(zoom - 0.25)}><Minus /></Button>
              <input type="range" aria-label="Phóng ảnh" min="1" max={maxZoom} step="0.01" value={zoom}
                className="h-10 min-w-0 flex-1 cursor-pointer accent-primary" onChange={(e) => changeZoom(e.target.valueAsNumber)} />
              <Button type="button" aria-label="Phóng to" variant="ghost" size="icon" disabled={zoom >= maxZoom}
                onClick={() => changeZoom(zoom + 0.25)}><Plus /></Button>
              <span className="w-11 text-right text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
            </div>
            <p className="text-xs leading-4 text-muted-foreground">
              Kéo góc để cắt, kéo ở giữa để di chuyển {zoom > 1 ? 'ảnh' : 'khung'}. Dùng hai ngón tay hoặc thanh trượt để phóng ảnh.
            </p>
          </>}
        </>}
        <FormError message={error} />
      </div>}
    </AppDialog>
  );
}
