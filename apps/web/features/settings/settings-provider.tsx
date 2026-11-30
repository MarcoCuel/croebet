"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useSession } from "@/features/auth/session-context";
import { SettingsDialog } from "./settings-dialog";

const SettingsContext = createContext<(trigger: HTMLElement) => void>(() => {});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const trigger = useRef<HTMLElement | null>(null);
  const [openFor, setOpenFor] = useState<string | null>(null);

  if (openFor && openFor !== userId) setOpenFor(null);

  return (
    <SettingsContext.Provider value={element => {
      trigger.current = element;
      setOpenFor(userId);
    }}>
      {children}
      <SettingsDialog
        open={openFor !== null && openFor === userId}
        onOpenChange={open => setOpenFor(open ? userId : null)}
        onCloseAutoFocus={event => {
          event.preventDefault();
          trigger.current?.focus();
          trigger.current = null;
        }}
      />
    </SettingsContext.Provider>
  );
}

export function useOpenSettings() {
  return useContext(SettingsContext);
}
