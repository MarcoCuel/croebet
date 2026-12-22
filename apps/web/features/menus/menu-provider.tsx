"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { NavigationData } from "@croebet/shared";
import { useSession } from "@/features/auth/session-context";
import { loadNavigation } from "@/features/menus/api";

const MenuContext = createContext<{ data: NavigationData | null; loading: boolean; retry: () => void }>({
  data: null,
  loading: false,
  retry: () => {},
});
export function MenuProvider({ initial, children }: { initial: NavigationData | null; children: ReactNode }) {
  const [update, setUpdate] = useState<{ source: NavigationData | null; data: NavigationData } | null>(null);
  const [pending, setPending] = useState<{ source: NavigationData | null } | null>(null);
  const retry = useRef<(() => Promise<void>) | null>(null);
  const data = update?.source === initial ? update.data : initial;
  useEffect(() => {
    let active = true;
    let running = false;
    const refresh = async () => {
      if (running) return;
      running = true;
      const request = { source: initial };
      setPending(request);
      const next = await loadNavigation("");
      running = false;
      if (active && next) setUpdate({ source: initial, data: next });
      setPending(current => current === request ? null : current);
    };
    retry.current = refresh;
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      retry.current = null;
      window.removeEventListener("focus", refresh);
    };
  }, [initial]);
  return <MenuContext.Provider value={{
    data,
    loading: pending?.source === initial,
    retry: () => void retry.current?.(),
  }}>{children}</MenuContext.Provider>;
}
export function useMenuNavigation() {
  const { data: menus, loading, retry } = useContext(MenuContext);
  const { userId, sessionReady } = useSession();
  if (!menus || (sessionReady && userId)) return { menus, loading, retry };
  const visible = (item: NavigationData["main"][number]) => item.fixed !== "settings" && item.fixed !== "achievements" && item.href?.split(/[?#]/)[0] !== "/conquistas";
  return { menus: { main: menus.main.filter(visible), footer: menus.footer.filter(visible) }, loading, retry };
}

export function useMenus() {
  return useMenuNavigation().menus;
}
