import { useEffect, useRef, useState, type RefObject } from 'react';

/** 移动端下拉刷新：仅在滚动容器顶端触发，带阻尼 */
export function usePullToRefresh(ref: RefObject<HTMLElement | null>, onRefresh: () => Promise<void>, threshold = 70) {
  const [pull, setPull] = useState(0);
  const [active, setActive] = useState(false);
  const startY = useRef<number | null>(null);
  const cb = useRef(onRefresh);
  cb.current = onRefresh;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let current = 0;
    const onStart = (e: TouchEvent) => {
      if (el.scrollTop <= 0 && !active) startY.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy <= 0) {
        current = 0;
        setPull(0);
        return;
      }
      current = Math.min(120, dy * 0.45);
      setPull(current);
      if (dy > 8 && e.cancelable) e.preventDefault();
    };
    const onEnd = async () => {
      if (startY.current === null) return;
      startY.current = null;
      if (current >= threshold * 0.6) {
        setActive(true);
        setPull(48);
        try {
          await cb.current();
        } finally {
          setActive(false);
          setPull(0);
        }
      } else {
        setPull(0);
      }
      current = 0;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ref, threshold, active]);

  return { pull, active, progress: Math.min(1, pull / (threshold * 0.6)) };
}
