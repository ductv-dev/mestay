import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';

type Point = Pick<Touch, 'clientX' | 'clientY'>;
type Drag = {
  x: number;
  y: number;
  time: number;
  height: number;
  canExpand: boolean;
  distance: number;
};

// Độ dịch chuyển tính theo px, thời gian theo ms. Vuốt nhanh cần ít quãng đường hơn kéo chậm.
export function sheetAction({ distance, height, canExpand }: Pick<Drag, 'distance' | 'height' | 'canExpand'>, elapsed: number) {
  if (canExpand && distance <= -32) return 'expand';
  const flick = distance >= 44 && distance / Math.max(1, elapsed) >= 0.6;
  if (flick || distance >= Math.min(112, Math.max(64, height * 0.2))) return 'close';
  return 'reset';
}

function hasRoomToExpand(panel: HTMLElement, body: HTMLElement) {
  const available = window.visualViewport?.height ?? window.innerHeight;
  return body.scrollHeight > body.clientHeight + 1 && available - panel.offsetHeight > 16;
}

export function useBottomSheet(active: boolean, busy: boolean, onClose: () => void) {
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  const header = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const close = useEffectEvent(onClose);

  useLayoutEffect(() => {
    const body = scroller.current;
    if (!active || !sheet || !body) {
      setExpanded(false);
      return;
    }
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
    const observer = new ResizeObserver(() => setOverflow(hasRoomToExpand(sheet, body)));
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
    return listenForDrag(sheet, head, body, expanded, () => setExpanded(true), close);
  }, [active, sheet, expanded, busy]);

  return { setSheet, header, scroller, expanded, canToggle: !busy && (overflow || expanded), toggle: () => setExpanded(!expanded) };
}

function listenForDrag(panel: HTMLElement, head: HTMLElement, body: HTMLElement, expanded: boolean,
  expand: () => void, close: () => void) {
  let drag: Drag | null = null;

  function reset() {
    drag = null;
    panel.removeAttribute('data-dragging');
    panel.style.removeProperty('--sheet-drag-height');
    panel.style.removeProperty('translate');
  }

  function begin(point: Point, time: number) {
    if (window.visualViewport && window.visualViewport.scale !== 1) return;
    drag = {
      x: point.clientX, y: point.clientY, time, height: panel.offsetHeight, distance: 0,
      canExpand: !expanded && hasRoomToExpand(panel, body),
    };
  }

  function move(point: Point, event: Event) {
    if (!drag) return;
    const dy = point.clientY - drag.y;
    const dx = point.clientX - drag.x;
    if (!drag.distance) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
      if (Math.abs(dx) >= Math.abs(dy) || (dy < 0 && !drag.canExpand)) return reset();
    }
    if (event.cancelable) event.preventDefault();
    drag.distance = dy;
    panel.dataset.dragging = '';
    panel.style.translate = '0 ' + Math.max(0, dy) + 'px';
    if (drag.canExpand) panel.style.setProperty('--sheet-drag-height', drag.height + Math.max(0, -dy) + 'px');
  }

  function end(event: Event) {
    if (!drag) return;
    const action = sheetAction(drag, event.timeStamp - drag.time);
    reset();
    if (action === 'expand') expand();
    if (action === 'close') close();
  }

  // Tiêu đề luôn kéo được, kể cả khi phần nội dung đã cuộn xuống.
  function startHeader(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return reset();
    begin(event, event.timeStamp);
  }
  function moveHeader(event: PointerEvent) {
    if (!drag || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && !event.buttons) return reset();
    move(event, event);
    if (drag?.distance) head.setPointerCapture(event.pointerId);
  }

  // Chỉ giữ thao tác từ đầu nội dung. Để trình duyệt xử lý cuộn, nhập liệu và chỉnh ảnh.
  function startBody(event: TouchEvent) {
    reset();
    const target = event.target;
    if (event.touches.length !== 1 || body.scrollTop > 0 || !(target instanceof Element)) return;
    if (target.closest('input, textarea, select, [contenteditable], .touch-none, [data-no-pull]')) return;
    for (let node = target; node !== body && node.parentElement; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return;
    }
    begin(event.touches[0]!, event.timeStamp);
  }
  function moveBody(event: TouchEvent) {
    if (!drag) return;
    if (event.touches.length !== 1 || !event.cancelable || body.scrollTop > 0) return reset();
    move(event.touches[0]!, event);
  }

  const controller = new AbortController();
  const { signal } = controller;
  head.addEventListener('pointerdown', startHeader, { signal });
  head.addEventListener('pointermove', moveHeader, { signal });
  head.addEventListener('pointerup', end, { signal });
  head.addEventListener('pointercancel', reset, { signal });
  head.addEventListener('lostpointercapture', (event) => {
    if (event.target === head) reset();
  }, { signal });
  body.addEventListener('touchstart', startBody, { signal, passive: true });
  body.addEventListener('touchmove', moveBody, { signal, passive: false });
  body.addEventListener('touchend', end, { signal });
  body.addEventListener('touchcancel', reset, { signal });
  return () => {
    controller.abort();
    reset();
  };
}
