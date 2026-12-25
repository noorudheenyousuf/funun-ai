import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

const HOLD_MS = 320;
const SLOP = 8;

type Slot = { x: number; y: number };
type Drag = { id: string; order: string[]; dx: number; dy: number };

/**
 * Press and hold a card, then drag it anywhere in the list (touch and mouse).
 * The DOM order stays put while dragging; cards are only moved with transforms.
 * Each item needs `data-hold-id`. A swipe before the hold completes scrolls the page as usual.
 */
export function useHoldToReorder(ids: string[], enabled: boolean, onReorder: (ids: string[]) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const slots = useRef<Slot[]>([]);
  const active = useRef(false);
  const justDragged = useRef(false);
  const stop = useRef<() => void>(() => {});

  // Once a card is held the finger moves the card, not the page. This has to be a non-passive
  // listener that already exists when the touch starts.
  useEffect(() => {
    const block = (e: TouchEvent) => {
      if (active.current && e.cancelable) e.preventDefault();
    };
    document.addEventListener('touchmove', block, { passive: false });
    return () => {
      document.removeEventListener('touchmove', block);
      stop.current();
    };
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    justDragged.current = false;
    if (!enabled || !e.isPrimary || e.button !== 0 || !e.currentTarget.parentElement) return;
    stop.current();

    const nodes = Array.from(e.currentTarget.parentElement.querySelectorAll<HTMLElement>('[data-hold-id]'));
    const start = { x: e.clientX, y: e.clientY, sx: window.scrollX, sy: window.scrollY };
    const point = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    let order = ids;
    let frame = 0;

    const update = () => {
      const from = ids.indexOf(id);
      const dx = point.x - start.x + window.scrollX - start.sx;
      const dy = point.y - start.y + window.scrollY - start.sy;
      const at = { x: slots.current[from].x + dx, y: slots.current[from].y + dy };
      let to = 0;
      let best = Infinity;
      slots.current.forEach((s, i) => {
        const d = Math.hypot(s.x - at.x, s.y - at.y);
        if (d < best) {
          best = d;
          to = i;
        }
      });
      order = ids.filter((x) => x !== id);
      order.splice(to, 0, id);
      setDrag({ id, order, dx, dy });
    };

    const autoScroll = () => {
      const up = 90 - point.y;
      const down = point.y - (window.innerHeight - 120);
      const step = up > 0 ? -Math.min(14, up / 6) : down > 0 ? Math.min(14, down / 6) : 0;
      if (step) {
        window.scrollBy({ top: step, behavior: 'instant' });
        update();
      }
      frame = requestAnimationFrame(autoScroll);
    };

    const lift = () => {
      slots.current = nodes.map((n) => {
        const r = n.getBoundingClientRect();
        return { x: r.left + window.scrollX, y: r.top + window.scrollY };
      });
      active.current = true;
      justDragged.current = true;
      navigator.vibrate?.(15);
      update();
      frame = requestAnimationFrame(autoScroll);
    };

    const timer = window.setTimeout(lift, HOLD_MS);

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      point.x = ev.clientX;
      point.y = ev.clientY;
      if (active.current) {
        update();
      } else if (Math.hypot(point.x - start.x, point.y - start.y) > SLOP) {
        // A mouse can drag straight away; a finger that moves this early is scrolling.
        window.clearTimeout(timer);
        if (ev.pointerType === 'mouse') lift();
        else finish();
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const changed = active.current && ev.type === 'pointerup' && order.join() !== ids.join();
      finish();
      if (changed) onReorder(order);
    };
    const noMenu = (ev: Event) => ev.preventDefault();

    function finish() {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('contextmenu', noMenu);
      active.current = false;
      setDrag(null);
    }

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('contextmenu', noMenu);
    stop.current = finish;
  };

  const styleFor = (id: string): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (id === drag.id) {
      return { transform: `translate(${drag.dx}px, ${drag.dy}px) scale(1.03)`, position: 'relative', zIndex: 20 };
    }
    const from = slots.current[ids.indexOf(id)];
    const to = slots.current[drag.order.indexOf(id)];
    if (!from || !to) return undefined;
    return { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px)`, transition: 'transform 180ms ease' };
  };

  /** True once after a drag, so letting go of a card does not also open it. */
  const wasDragged = () => {
    const v = justDragged.current;
    justDragged.current = false;
    return v;
  };

  return { draggingId: drag?.id ?? null, onPointerDown, styleFor, wasDragged };
}
