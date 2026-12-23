import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

type Point = Pick<Touch, 'clientX' | 'clientY'>;
type Sample = { y: number; time: number };
/** Chiều cao bảng có thể dừng lại: mức thường và mức mở rộng. Không mở rộng được thì hai mức bằng nhau. */
export type SheetStops = { rest: number; max: number };
export type SheetTarget = 'close' | 'rest' | 'max';
type Drag = {
  x: number;
  y: number;
  fromBody: boolean;
  locked: boolean;
  /** Chiều cao nhìn thấy ứng với vị trí ngón tay lúc bắt đầu kéo. */
  start: number;
  dy: number;
  stops: SheetStops;
  samples: Sample[];
};

// Độ dài tính theo px, thời gian theo ms, vận tốc theo px/ms (dương là đi xuống).
const SLOP = 6;
const RUBBER_LIMIT = 80;
// Khi thả tay, coi như bảng trượt tiếp chừng này thời gian rồi mới chọn mức dừng gần nhất.
const PROJECTION = 150;
// Vuốt ngắn hơn quãng này thì bỏ qua vận tốc: lướt nhẹ ở đầu biểu mẫu không làm mất dữ liệu đang nhập.
const FLICK_DISTANCE = 40;
// Vuốt đóng: thời gian trượt khỏi màn trong khoảng này, đủ chậm để thấy bảng đi xuống hết.
const EXIT_MIN = 300;
const EXIT_MAX = 480;
const EXIT_MARGIN = 16;
// Độ dốc đầu của --sheet-ease, cubic-bezier(0.32, 0.72, 0, 1), so với tốc độ trung bình.
const EASE_SLOPE = 0.72 / 0.32;

/** Kéo quá giới hạn: càng kéo càng nặng, không vượt quá RUBBER_LIMIT. */
export function rubberBand(overshoot: number) {
  if (overshoot <= 0) return 0;
  return RUBBER_LIMIT * (1 - 1 / ((overshoot * 0.55) / RUBBER_LIMIT + 1));
}

function unRubberBand(stretch: number) {
  const limited = Math.min(stretch, RUBBER_LIMIT - 1);
  return limited <= 0 ? 0 : (RUBBER_LIMIT / 0.55) * (limited / (RUBBER_LIMIT - limited));
}

/**
 * Mép trên bám theo ngón tay. `top` là chiều cao nhìn thấy mà ngón tay đang chỉ.
 * Giữa hai mức thì đổi chiều cao, thấp hơn mức thường thì trượt xuống, cao hơn mức mở rộng thì có lực cản.
 */
export function sheetFrame(top: number, { rest, max }: SheetStops) {
  if (top > max) return { height: max, offset: -rubberBand(top - max) };
  if (top < rest) return { height: rest, offset: rest - top };
  return { height: top, offset: 0 };
}

/** Vận tốc lúc thả tay, chỉ lấy 100 ms cuối. Ngón tay dừng lại trước khi thả thì vận tốc bằng 0. */
export function releaseVelocity(samples: readonly Sample[], time: number) {
  const last = samples.at(-1);
  if (!last || time - last.time > 80) return 0;
  const first = samples.find((sample) => last.time - sample.time <= 100) ?? last;
  const elapsed = last.time - first.time;
  return elapsed > 0 ? (last.y - first.y) / elapsed : 0;
}

/**
 * Chọn mức dừng theo vị trí dự đoán từ vận tốc lúc thả tay. Đang mở rộng thì vuốt xuống thu gọn trước,
 * chỉ vuốt rất mạnh mới đóng thẳng. Quãng kéo quá ngắn thì bỏ qua vận tốc để chạm nhầm không đóng bảng.
 */
export function settleSheet(
  { top, velocity, distance }: { top: number; velocity: number; distance: number },
  { rest, max }: SheetStops,
): SheetTarget {
  const projected = top - (distance >= FLICK_DISTANCE ? velocity : 0) * PROJECTION;
  if (rest - projected >= Math.min(112, Math.max(64, rest * 0.2))) return 'close';
  if (max > rest && projected >= (rest + max) / 2) return 'max';
  return 'rest';
}

/** Thời gian trượt hết `distance` sao cho tốc độ đầu bằng tốc độ lúc thả tay, giữ trong khoảng [min, max]. */
export function settleDuration(distance: number, speed: number, min: number, max: number) {
  const ms = speed > 0 ? (EASE_SLOPE * distance) / speed : max;
  return Math.round(Math.min(max, Math.max(min, ms)));
}

/**
 * Đường cong nối tiếp vận tốc lúc thả tay: độ dốc đầu của cubic-bezier bằng tốc độ ngón tay, rồi dừng mềm.
 * Thả chậm thì bảng bắt đầu từ từ, vuốt nhanh thì bảng giữ đà, không bị giật tốc khi rời tay.
 */
export function releaseEase(distance: number, speed: number, duration: number) {
  const slope = distance > 0 ? (Math.max(0, speed) * duration) / distance : 0;
  const x1 = slope * 0.32 > 1 ? 1 / slope : 0.32;
  const y1 = Math.min(1, slope * x1);
  return `cubic-bezier(${+x1.toFixed(3)}, ${+y1.toFixed(3)}, 0, 1)`;
}

/**
 * Đường cong khi vuốt đóng: bắt đầu đúng tốc độ ngón tay rồi chậm dần đều tới mép màn hình, không tăng tốc
 * giữa chừng. Ngón tay gần như đứng yên lúc thả thì bảng tăng tốc nhẹ rồi chậm lại.
 */
export function exitEase(distance: number, speed: number, duration: number) {
  const slope = distance > 0 ? (Math.max(0, speed) * duration) / distance : 0;
  // x1 = 1/3, x2 = 2/3 làm thời gian chạy đều, độ dốc đầu bằng 3·y1. Quá 3 thì thu x1 lại để y1 không vượt 1.
  const [x1, y1] = slope > 3 ? [1 / slope, 1] : [1 / 3, slope / 3];
  return `cubic-bezier(${+x1.toFixed(3)}, ${+y1.toFixed(3)}, 0.667, 1)`;
}

/** Thời gian vuốt đóng: đủ để đường cong exitEase bắt đầu ở tốc độ gấp đôi trung bình, giữ trong khoảng cho phép. */
export function exitDuration(distance: number, speed: number) {
  const ms = speed > 0 ? (2 * distance) / speed : EXIT_MAX;
  return Math.round(Math.min(EXIT_MAX, Math.max(EXIT_MIN, ms)));
}

// index.css đăng ký --sheet-full-px và --sheet-rest-px kiểu <length> để đọc được giá trị đã tính ra px.
function lengthVar(panel: HTMLElement, name: string, fallback: number) {
  const value = parseFloat(getComputedStyle(panel).getPropertyValue(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function measureStops(panel: HTMLElement, body: HTMLElement): SheetStops {
  const viewport = window.visualViewport?.height ?? window.innerHeight;
  const full = lengthVar(panel, '--sheet-full-px', viewport - 12);
  const cap = lengthVar(panel, '--sheet-rest-px', Math.min(full, Math.max(viewport * 0.78, 480)));
  const natural = panel.offsetHeight + Math.max(0, body.scrollHeight - body.clientHeight);
  const rest = Math.min(natural, cap);
  const max = Math.min(natural, full);
  return { rest, max: max - rest > 16 ? max : rest };
}

function overlayOf(panel: HTMLElement) {
  const overlay = panel.previousElementSibling;
  return overlay instanceof HTMLElement && overlay.dataset.slot === 'sheet-overlay' ? overlay : null;
}

/**
 * Nhiều nơi gỡ hẳn biểu mẫu khi đóng (`{open && <Dialog />}`), nên bảng thật mất ngay, không kịp trượt xuống.
 * Khi bảng bị gỡ lúc còn đang mở, để lại một bản sao tĩnh trượt tiếp từ đúng vị trí đó (kể cả vị trí và
 * vận tốc lúc vuốt) rồi tự xóa. Gọi trong lúc dọn hiệu ứng, trước khi React gỡ phần tử thật.
 */
export function slideOutAfterUnmount(panel: HTMLElement) {
  if (!panel.isConnected || panel.dataset.state !== 'open') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const overlay = overlayOf(panel);
  const ghost = panel.cloneNode(true) as HTMLElement;
  const backdrop = overlay?.cloneNode(true) as HTMLElement | undefined;
  // Bản sao không giữ giá trị đang nhập và vị trí cuộn: chép lại để nội dung không đổi khi trượt xuống.
  const source = [panel, ...panel.querySelectorAll<HTMLElement>('*')];
  const copies = [ghost, ...ghost.querySelectorAll<HTMLElement>('*')];
  const scrolled: [HTMLElement, number][] = [];
  source.forEach((node, index) => {
    const copy = copies[index];
    if (!copy) return;
    // Bỏ id để mở lại biểu mẫu ngay thì nhãn và focus không trỏ nhầm vào bản sao.
    copy.removeAttribute('id');
    if (node.scrollTop > 0) scrolled.push([copy, node.scrollTop]);
    if (node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) {
      (copy as HTMLTextAreaElement | HTMLSelectElement).value = node.value;
    } else if (node instanceof HTMLInputElement && node.type !== 'file') {
      (copy as HTMLInputElement).value = node.value;
      (copy as HTMLInputElement).checked = node.checked;
    }
  });
  queueMicrotask(() => {
    // StrictMode gỡ thử rồi gắn lại ngay: bảng thật vẫn còn thì bỏ bản sao.
    if (panel.isConnected) return;
    for (const node of [backdrop, ghost]) {
      if (!node) continue;
      node.dataset.state = 'closed';
      node.setAttribute('aria-hidden', 'true');
      node.inert = true;
      node.style.pointerEvents = 'none';
      document.body.append(node);
    }
    for (const [node, top] of scrolled) node.scrollTop = top;
    const remove = () => {
      ghost.remove();
      backdrop?.remove();
    };
    ghost.addEventListener('animationend', (event) => {
      if (event.target === ghost) remove();
    });
    window.setTimeout(remove, 1000);
  });
}

/** Bỏ vị trí đang kéo. Hết data-dragging thì transition trong index.css đưa bảng về mức dừng. */
function release(panel: HTMLElement) {
  panel.removeAttribute('data-dragging');
  panel.style.removeProperty('--sheet-drag-height');
  panel.style.removeProperty('translate');
  overlayOf(panel)?.style.removeProperty('opacity');
}

export function useBottomSheet(active: boolean, busy: boolean, onClose: () => void) {
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  const header = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const close = useEffectEvent(onClose);
  const lastSheet = useRef<HTMLDivElement | null>(null);
  // Đổi data-expanded ngay trong lúc thả tay để bảng trượt thẳng từ vị trí đang kéo tới mức mới.
  const snap = useEffectEvent((target: 'rest' | 'max') => flushSync(() => setExpanded(target === 'max')));

  useLayoutEffect(() => {
    if (sheet) lastSheet.current = sheet;
  }, [sheet]);

  // Biểu mẫu bị gỡ hẳn khi đóng: bảng vẫn trượt xuống hết rồi mới biến mất.
  useLayoutEffect(() => () => {
    if (lastSheet.current) slideOutAfterUnmount(lastSheet.current);
  }, []);

  useLayoutEffect(() => {
    const body = scroller.current;
    if (!active || !sheet || !body) return;
    // Mở lại khi bảng còn đang trượt đóng thì bỏ vị trí của lần vuốt trước.
    release(sheet);
    for (const node of [sheet, overlayOf(sheet)]) {
      for (const name of ['--sheet-exit', '--sheet-exit-ease', '--sheet-exit-distance', '--sheet-duration', '--sheet-settle-ease']) {
        node?.style.removeProperty(name);
      }
    }
    // Về mức thường lúc mở chứ không phải lúc đóng, để bảng không co lại trong hiệu ứng đóng.
    setExpanded(false);
    const viewport = window.visualViewport;
    // Bàn phím iOS có thể thu nhỏ vùng nhìn thấy mà không thay đổi 100dvh.
    function resize() {
      if (!sheet || !viewport || viewport.scale !== 1) return;
      sheet.style.setProperty('--sheet-viewport', viewport.height + 'px');
      sheet.style.bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px';
      if (body?.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: 'nearest' });
    }
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    const observer = new ResizeObserver(() => {
      const { rest, max } = measureStops(sheet, body);
      setOverflow(max > rest);
    });
    observer.observe(body);
    if (body.firstElementChild) observer.observe(body.firstElementChild);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
    };
  }, [active, sheet]);

  useLayoutEffect(() => {
    const head = header.current;
    const body = scroller.current;
    if (!active || busy || !sheet || !head || !body) return;
    return listenForDrag(sheet, head, body, snap, close);
  }, [active, sheet, busy]);

  return { setSheet, header, scroller, expanded, canToggle: !busy && (overflow || expanded), toggle: () => setExpanded(!expanded) };
}

function listenForDrag(panel: HTMLElement, head: HTMLElement, body: HTMLElement,
  snap: (target: 'rest' | 'max') => void, close: () => void) {
  let drag: Drag | null = null;

  function begin(point: Point, time: number, fromBody: boolean) {
    drag = null;
    if (window.visualViewport && window.visualViewport.scale !== 1) return;
    // Chưa cho kéo khi bảng còn đang trượt lên lúc mở.
    if (panel.getAnimations().some((animation) => 'animationName' in animation)) return;
    drag = {
      x: point.clientX, y: point.clientY, fromBody, locked: false, start: 0, dy: 0,
      stops: { rest: 0, max: 0 }, samples: [{ y: point.clientY, time }],
    };
  }

  // Bảng có thể đang trượt dở: lấy vị trí hiện tại làm mốc để bảng không giật khi bắt đầu kéo.
  // Đọc kích thước trước, rồi mới tắt transition bằng data-dragging.
  function lock(current: Drag, dy: number) {
    const stops = measureStops(panel, body);
    const offset = parseFloat(getComputedStyle(panel).translate.split(' ')[1] ?? '') || 0;
    const top = offset < 0 ? stops.max + unRubberBand(-offset) : panel.offsetHeight - offset;
    Object.assign(current, { locked: true, stops, start: top + dy });
    panel.style.removeProperty('--sheet-duration');
    panel.style.removeProperty('--sheet-settle-ease');
    panel.dataset.dragging = '';
  }

  function paint(current: Drag) {
    const { height, offset } = sheetFrame(current.start - current.dy, current.stops);
    panel.style.setProperty('--sheet-drag-height', height + 'px');
    panel.style.translate = '0 ' + offset + 'px';
    const overlay = overlayOf(panel);
    if (overlay) overlay.style.opacity = String(1 - Math.min(1, Math.max(0, offset) / current.stops.rest));
  }

  function canPullUp() {
    return measureStops(panel, body).max > panel.offsetHeight + 1 || body.scrollHeight <= body.clientHeight + 1;
  }

  function move(point: Point, time: number, event: Event) {
    const current = drag;
    if (!current) return;
    const dy = point.clientY - current.y;
    const dx = point.clientX - current.x;
    if (!current.locked) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) {
        // Chặn hiệu ứng nảy của iOS ở đầu nội dung, nếu không trình duyệt sẽ giành lấy thao tác kéo xuống.
        if (current.fromBody && dy > 0 && dy >= Math.abs(dx) && event.cancelable) event.preventDefault();
        return;
      }
      if (Math.abs(dx) >= Math.abs(dy) || (dy < 0 && current.fromBody && !canPullUp())) return cancel();
      lock(current, dy);
    }
    if (event.cancelable) event.preventDefault();
    current.dy = dy;
    current.samples.push({ y: point.clientY, time });
    while (time - current.samples[0]!.time > 100) current.samples.shift();
    paint(current);
  }

  function end(time: number) {
    const current = drag;
    drag = null;
    if (!current?.locked) return;
    const top = current.start - current.dy;
    const velocity = releaseVelocity(current.samples, time);
    const target = settleSheet({ top, velocity, distance: Math.abs(current.dy) }, current.stops);
    const { height, offset } = sheetFrame(top, current.stops);
    const visible = height - offset;
    if (target === 'close') {
      // Giữ nguyên vị trí đang kéo để hiệu ứng đóng trượt tiếp từ đó với vận tốc lúc thả tay. Chỉ trượt
      // phần còn nhìn thấy (thêm chút cho bóng đổ), để cả quãng giảm tốc diễn ra trên màn hình chứ không
      // trôi mất bên dưới mép màn.
      const distance = visible + EXIT_MARGIN;
      const exit = exitDuration(distance, velocity);
      panel.style.setProperty('--sheet-exit', exit + 'ms');
      panel.style.setProperty('--sheet-exit-distance', distance + 'px');
      panel.style.setProperty('--sheet-exit-ease', exitEase(distance, velocity, exit));
      overlayOf(panel)?.style.setProperty('--sheet-exit', exit + 'ms');
      close();
      // Phòng khi nơi gọi không đóng bảng.
      window.setTimeout(() => {
        if (panel.isConnected && panel.dataset.state === 'open') release(panel);
      }, 150);
      return;
    }
    const goal = target === 'max' ? current.stops.max : current.stops.rest;
    const distance = Math.abs(goal - visible);
    // Vận tốc hướng về mức dừng; đang đi ngược hướng thì bắt đầu từ đứng yên.
    const speed = goal > visible ? -velocity : velocity;
    const duration = settleDuration(distance, speed, 240, 450);
    panel.style.setProperty('--sheet-duration', duration + 'ms');
    panel.style.setProperty('--sheet-settle-ease', releaseEase(distance, speed, duration));
    snap(target);
    release(panel);
  }

  function cancel() {
    const current = drag;
    drag = null;
    if (current?.locked) release(panel);
  }

  // Tiêu đề luôn kéo được, kể cả khi phần nội dung đã cuộn xuống.
  function startHeader(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return cancel();
    begin(event, event.timeStamp, false);
  }
  function moveHeader(event: PointerEvent) {
    if (!drag || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && !event.buttons) return cancel();
    move(event, event.timeStamp, event);
    if (drag?.locked && !head.hasPointerCapture(event.pointerId)) head.setPointerCapture(event.pointerId);
  }

  // Chỉ giữ thao tác từ đầu nội dung. Để trình duyệt xử lý cuộn, nhập liệu và chỉnh ảnh.
  function startBody(event: TouchEvent) {
    cancel();
    const target = event.target;
    if (event.touches.length !== 1 || body.scrollTop > 0 || !(target instanceof Element)) return;
    if (target.closest('input, textarea, select, [contenteditable], .touch-none, [data-no-pull]')) return;
    for (let node = target; node !== body && node.parentElement; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return;
    }
    begin(event.touches[0]!, event.timeStamp, true);
  }
  function moveBody(event: TouchEvent) {
    if (!drag) return;
    if (event.touches.length !== 1 || !event.cancelable || (!drag.locked && body.scrollTop > 0)) return cancel();
    move(event.touches[0]!, event.timeStamp, event);
  }

  const controller = new AbortController();
  const { signal } = controller;
  head.addEventListener('pointerdown', startHeader, { signal });
  head.addEventListener('pointermove', moveHeader, { signal });
  head.addEventListener('pointerup', (event) => end(event.timeStamp), { signal });
  head.addEventListener('pointercancel', cancel, { signal });
  head.addEventListener('lostpointercapture', (event) => {
    if (event.target === head) cancel();
  }, { signal });
  body.addEventListener('touchstart', startBody, { signal, passive: true });
  body.addEventListener('touchmove', moveBody, { signal, passive: false });
  body.addEventListener('touchend', (event) => end(event.timeStamp), { signal });
  body.addEventListener('touchcancel', cancel, { signal });
  panel.addEventListener('transitionend', (event) => {
    if (event.target !== panel) return;
    panel.style.removeProperty('--sheet-duration');
    panel.style.removeProperty('--sheet-settle-ease');
  }, { signal });
  return () => {
    controller.abort();
    cancel();
  };
}
