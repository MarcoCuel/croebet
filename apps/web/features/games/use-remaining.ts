import { useEffect, useState } from "react";

/** The server owns the deadline; the browser only animates the time that is left. */
export function useRemaining({ deadline, serverNow }: { deadline: number | null; serverNow: number }, live: boolean) {
  const [sample, setSample] = useState({ serverNow, elapsed: 0 });
  useEffect(() => {
    if (!live || deadline === null || deadline <= serverNow) return;
    const start = performance.now();
    const tick = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setSample({ serverNow, elapsed });
      if (serverNow + elapsed >= deadline) window.clearInterval(tick);
    }, 200);
    return () => window.clearInterval(tick);
  }, [live, deadline, serverNow]);
  return deadline === null ? 0 : Math.max(0, deadline - serverNow - (sample.serverNow === serverNow ? sample.elapsed : 0));
}
