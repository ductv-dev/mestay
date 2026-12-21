import { IMAGE_MAX_SIDE, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS } from '@mestay/shared';

export interface Point { x: number; y: number }
export interface Box extends Point { w: number; h: number }
export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export type Shape = 'free' | 'square' | 'card';

// Các tọa độ tính theo tỉ lệ ảnh sau khi xoay, độc lập với độ rộng màn hình.
export interface Crop {
  turns: number;
  view: Box;
  frame: Box;
  shape: Shape;
}

const full = { x: 0, y: 0, w: 1, h: 1 };
export const originalCrop: Crop = { turns: 0, view: full, frame: full, shape: 'free' };
export const maxZoom = 5;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function centerFrame(shape: Shape, imageRatio: number): Box {
  if (shape === 'free') return full;
  const ratio = shape === 'square' ? 1 : imageRatio < 1 ? 1 / 1.586 : 1.586;
  const w = Math.min(1, ratio / imageRatio);
  const h = Math.min(1, imageRatio / ratio);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

function turn(box: Box, direction: 1 | -1): Box {
  const { x, y, w, h } = box;
  return direction === 1 ? { x: 1 - y - h, y: x, w: h, h: w } : { x: y, y: 1 - x - w, w: h, h: w };
}

export function rotateCrop(crop: Crop, direction: 1 | -1): Crop {
  return {
    ...crop, turns: (crop.turns + direction + 4) % 4,
    frame: turn(crop.frame, direction), view: turn(crop.view, direction),
  };
}

export function moveBox(box: Box, dx: number, dy: number): Box {
  return { ...box, x: clamp(box.x + dx, 0, 1 - box.w), y: clamp(box.y + dy, 0, 1 - box.h) };
}

export function resizeFrame(crop: Crop, corner: Corner, dx: number, dy: number, width: number, height: number): Box {
  const { x, y, w, h } = crop.frame;
  const west = corner.endsWith('w');
  const north = corner.startsWith('n');
  const maxW = west ? x + w : 1 - x;
  const maxH = north ? y + h : 1 - y;
  const minW = Math.min(0.5, 48 / width, maxW);
  const minH = Math.min(0.5, 48 / height, maxH);
  let newW = w + (west ? -dx : dx);
  let newH = h + (north ? -dy : dy);
  if (crop.shape === 'free') {
    newW = clamp(newW, minW, maxW);
    newH = clamp(newH, minH, maxH);
  } else {
    // Chiếu chuyển động ngón tay lên đường chéo, cố định góc đối diện.
    const scale = (newW * w * width ** 2 + newH * h * height ** 2) / ((w * width) ** 2 + (h * height) ** 2);
    const k = clamp(scale, Math.max(minW / w, minH / h), Math.min(maxW / w, maxH / h));
    newW = w * k;
    newH = h * k;
  }
  return { x: west ? x + w - newW : x, y: north ? y + h - newH : y, w: newW, h: newH };
}

export function zoomView(crop: Crop, zoom: number, anchor?: Point, destination?: Point): Box {
  const { view, frame } = crop;
  const focus = anchor ?? { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
  const end = destination ?? focus;
  const size = 1 / clamp(zoom, 1, maxZoom);
  return moveBox({ ...view, w: size, h: size }, focus.x * view.w - end.x * size, focus.y * view.h - end.y * size);
}

export function selectedArea({ frame, view }: Crop): Box {
  return {
    x: view.x + frame.x * view.w, y: view.y + frame.y * view.h,
    w: frame.w * view.w, h: frame.h * view.h,
  };
}

export function cropPixels(crop: Crop, width: number, height: number, logo: boolean) {
  // Đưa vùng cắt về hệ tọa độ ảnh nguồn trước khi lấy mẫu đúng một lần.
  let box = selectedArea(crop);
  for (let i = 0; i < crop.turns; i++) box = turn(box, -1);
  const x = clamp(Math.round(box.x * width), 0, width - 1);
  const y = clamp(Math.round(box.y * height), 0, height - 1);
  const w = clamp(Math.round((box.x + box.w) * width) - x, 1, width - x);
  const h = clamp(Math.round((box.y + box.h) * height) - y, 1, height - y);
  const maxSide = logo ? IMAGE_MAX_SIDE.logo : IMAGE_MAX_SIDE.document;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const outW = Math.max(1, Math.round((crop.turns % 2 ? h : w) * scale));
  const outH = Math.max(1, Math.round((crop.turns % 2 ? w : h) * scale));
  return { x, y, w, h, outW, outH };
}

export function imageFileError(file: Pick<File, 'size' | 'type'>) {
  if (file.size > MAX_IMAGE_BYTES) return 'Ảnh vượt quá 8 MB. Vui lòng chọn ảnh nhỏ hơn.';
  if (!file.size || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return 'Vui lòng chọn ảnh JPG, PNG hoặc WebP.';
  }
  return null;
}

// Ảnh động khi xem và khi vẽ lên canvas có thể khác khung hình.
export async function isStillImage(file: File) {
  if (file.type === 'image/jpeg') return true;
  if (file.type === 'image/webp') {
    const header = new Uint8Array(await file.slice(0, 21).arrayBuffer());
    return String.fromCharCode(...header.slice(12, 16)) !== 'VP8X' || !(header[20]! & 0x02);
  }
  // PNG động có khối acTL trước khối dữ liệu ảnh IDAT đầu tiên.
  const data = new DataView(await file.arrayBuffer());
  for (let offset = 8; offset + 12 <= data.byteLength; offset += 12 + data.getUint32(offset)) {
    const type = data.getUint32(offset + 4);
    if (type === 0x6163544c) return false; // acTL
    if (type === 0x49444154) return true; // IDAT
  }
  return false;
}

export function imageSizeError(width: number, height: number) {
  if (!width || !height) return 'Không đọc được ảnh. Vui lòng chọn ảnh khác.';
  if (width * height > MAX_IMAGE_PIXELS) return 'Ảnh vượt quá 36 megapixel. Vui lòng chọn ảnh nhỏ hơn.';
  return null;
}

export async function exportCrop(image: HTMLImageElement, crop: Crop, logo: boolean): Promise<Blob> {
  const { x, y, w, h, outW, outH } = cropPixels(crop, image.naturalWidth, image.naturalHeight, logo);
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  const failure = 'Không xử lý được ảnh. Vui lòng thử lại với ảnh nhỏ hơn.';
  if (!ctx) throw new Error(failure);
  const drawW = crop.turns % 2 ? outH : outW;
  const drawH = crop.turns % 2 ? outW : outH;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(crop.turns * Math.PI / 2);
  ctx.drawImage(image, x, y, w, h, -drawW / 2, -drawH / 2, drawW, drawH);
  const encode = (type: string) => new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => blob?.size ? resolve(blob) : reject(new Error(failure)), type, 0.96));
  try {
    // PNG giữ nền trong suốt của logo. Một số trình duyệt xuất PNG khi không hỗ trợ ghi WebP.
    const blob = await encode(logo ? 'image/png' : 'image/webp');
    if (blob.size <= MAX_IMAGE_BYTES) return blob;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
    return await encode('image/jpeg');
  } finally {
    canvas.width = canvas.height = 0;
  }
}
