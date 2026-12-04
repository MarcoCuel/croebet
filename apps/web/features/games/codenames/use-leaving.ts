import { useEffect, useState } from "react";

export function useLeaving<Key>(keys: Key[]) {
  const [motion, setMotion] = useState<{ keys: Key[]; leaving: Key[] }>({ keys, leaving: [] });
  const changed = keys.length !== motion.keys.length || keys.some((key, index) => key !== motion.keys[index]);
  if (changed) setMotion({ keys, leaving: motion.keys.filter(key => !keys.includes(key)) });
  useEffect(() => {
    if (!motion.leaving.length) return;
    const timer = window.setTimeout(() => setMotion(current => ({ ...current, leaving: [] })), 150);
    return () => window.clearTimeout(timer);
  }, [motion.leaving]);
  return [...keys.map(key => ({ key, leaving: false })), ...motion.leaving.map(key => ({ key, leaving: true }))];
}
