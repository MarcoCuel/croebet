import { useEffect, useEffectEvent, useRef } from "react";

type Point = { x: number; y: number };
type Gesture = {
  id: number;
  touch: boolean;
  allowTouchDrag: boolean;
  firstId: string;
  origin: Point;
  point: Point;
  active: boolean;
  visited: Set<string>;
};

function imageId(grid: HTMLElement, target: Element | null) {
  const image = target?.closest<HTMLElement>("[data-media-id]:not(:disabled)");
  return image && grid.contains(image) ? image.dataset.mediaId : undefined;
}

export function useMediaDragSelection(enabled: boolean, scrollWithin: boolean, touchArmed: boolean, onVisit: (ids: string[]) => void, onActiveChange: (active: boolean) => void) {
  const ref = useRef<HTMLElement>(null);
  const visit = useEffectEvent(onVisit);
  const setActive = useEffectEvent(onActiveChange);
  const isTouchArmed = useEffectEvent(() => touchArmed);

  useEffect(() => {
    if (!enabled || !ref.current) return;
    const grid = ref.current;
    let gesture: Gesture | undefined;
    let hold: number | undefined;
    let frame: number | undefined;
    let suppressClick = false;

    function reset() {
      window.clearTimeout(hold);
      if (frame !== undefined) cancelAnimationFrame(frame);
      hold = undefined;
      frame = undefined;
      if (gesture?.active) setActive(false);
      gesture = undefined;
    }

    function add(ids: (string | undefined)[]) {
      if (!gesture) return;
      const selected: string[] = [];
      for (const id of ids) {
        if (!id || gesture.visited.has(id)) continue;
        gesture.visited.add(id);
        selected.push(id);
      }
      if (selected.length) visit(selected);
    }

    function sweep(from: Point, to: Point) {
      const count = Math.min(100, Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 24)));
      const ids: (string | undefined)[] = [];
      for (let step = 1; step <= count; step++) {
        const x = from.x + (to.x - from.x) * step / count;
        const y = from.y + (to.y - from.y) * step / count;
        ids.push(imageId(grid, document.elementFromPoint(x, y)));
      }
      add(ids);
    }

    function scrollAtEdge() {
      if (!gesture?.active) return;
      const { x, y } = gesture.point;
      const bounds = grid.getBoundingClientRect();
      const top = Math.max(0, bounds.top);
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      const edge = 52;
      if (x >= bounds.left && x <= bounds.right && y >= top - 12 && y <= bottom + 12) {
        const delta = y > bottom - edge ? Math.min(18, (y - bottom + edge) / 3)
          : y < top + edge ? -Math.min(18, (top + edge - y) / 3) : 0;
        const canScroll = scrollWithin || (delta > 0 ? bounds.bottom > window.innerHeight : bounds.top < 0);
        if (delta && canScroll) {
          if (scrollWithin) grid.scrollBy(0, delta);
          else window.scrollBy({ top: delta, behavior: "instant" });
          sweep(gesture.point, gesture.point);
        }
      }
      frame = requestAnimationFrame(scrollAtEdge);
    }

    function activate() {
      if (!gesture) return;
      gesture.active = true;
      suppressClick = true;
      setActive(true);
      add([gesture.firstId]);
      frame = requestAnimationFrame(scrollAtEdge);
    }

    function start(id: number, target: EventTarget | null, point: Point, touch: boolean) {
      reset();
      suppressClick = false;
      const firstId = imageId(grid, target instanceof Element ? target : null);
      if (!firstId) return;
      gesture = { id, touch, allowTouchDrag: touch && isTouchArmed(), firstId, origin: point, point, active: false, visited: new Set() };
      if (touch) hold = window.setTimeout(activate, 350);
    }

    function move(point: Point) {
      if (!gesture) return;
      if (!gesture.active && Math.hypot(point.x - gesture.origin.x, point.y - gesture.origin.y) >= 7) {
        if (gesture.touch && !gesture.allowTouchDrag) { reset(); return; }
        window.clearTimeout(hold);
        activate();
      }
      if (gesture.active) sweep(gesture.point, point);
      gesture.point = point;
    }

    function pointerDown(event: PointerEvent) {
      if (event.pointerType !== "touch" && event.isPrimary && event.button === 0) {
        start(event.pointerId, event.target, { x: event.clientX, y: event.clientY }, false);
      }
    }
    function pointerMove(event: PointerEvent) {
      if (!gesture || gesture.touch || gesture.id !== event.pointerId) return;
      if (event.buttons & 1) move({ x: event.clientX, y: event.clientY });
      else reset();
    }
    function pointerEnd(event: PointerEvent) {
      if (gesture && !gesture.touch && gesture.id === event.pointerId) reset();
    }
    function touchStart(event: TouchEvent) {
      if (event.touches.length !== 1) { reset(); return; }
      const touch = event.changedTouches[0];
      start(touch.identifier, event.target, { x: touch.clientX, y: touch.clientY }, true);
    }
    function touchMove(event: TouchEvent) {
      if (!gesture?.touch) return;
      const touch = Array.from(event.changedTouches).find(touch => touch.identifier === gesture?.id);
      if (!touch) return;
      move({ x: touch.clientX, y: touch.clientY });
      if (gesture?.active && event.cancelable) event.preventDefault();
    }
    function touchEnd(event: TouchEvent) {
      if (!gesture?.touch || !Array.from(event.changedTouches).some(touch => touch.identifier === gesture?.id)) return;
      if (gesture.active && event.cancelable) event.preventDefault();
      reset();
    }
    function click(event: MouseEvent) {
      if (!suppressClick || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    }
    function contextMenu(event: MouseEvent) {
      if (gesture?.touch || suppressClick) event.preventDefault();
    }

    grid.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerEnd);
    window.addEventListener("pointercancel", pointerEnd);
    window.addEventListener("blur", reset);
    grid.addEventListener("touchstart", touchStart, { passive: true });
    grid.addEventListener("touchmove", touchMove, { passive: false });
    grid.addEventListener("touchend", touchEnd, { passive: false });
    grid.addEventListener("touchcancel", reset);
    grid.addEventListener("contextmenu", contextMenu);
    grid.addEventListener("click", click, true);
    return () => {
      reset();
      grid.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerEnd);
      window.removeEventListener("pointercancel", pointerEnd);
      window.removeEventListener("blur", reset);
      grid.removeEventListener("touchstart", touchStart);
      grid.removeEventListener("touchmove", touchMove);
      grid.removeEventListener("touchend", touchEnd);
      grid.removeEventListener("touchcancel", reset);
      grid.removeEventListener("contextmenu", contextMenu);
      grid.removeEventListener("click", click, true);
    };
  }, [enabled, scrollWithin]);

  return ref;
}
