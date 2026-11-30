"use client";

import type { InitialSession } from "@/features/auth/initial-session";
import type { ReactNode } from "react";
import { SessionProvider } from "@/features/auth/session-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider, useTheme } from "@/features/theme/theme-provider";
import type { PageLink, NavigationData } from "@croebet/shared";
import { PageLinksProvider } from "@/features/pages/page-links";
import { MenuProvider } from "@/features/menus/menu-provider";
import { OnlineUsersProvider } from "@/features/profile/online-users-provider";
import { SettingsProvider } from "@/features/settings/settings-provider";
import { DeploymentUpdate } from "./deployment-update";

type ProvidersProps = { children: ReactNode; initialSession: InitialSession; initialPages: PageLink[] | null; initialNavigation: NavigationData | null };

export function Providers({ children, initialSession, initialPages, initialNavigation }: ProvidersProps) {
  return (
    <ThemeProvider>
      <AppProviders initialSession={initialSession} initialPages={initialPages} initialNavigation={initialNavigation}>{children}</AppProviders>
    </ThemeProvider>
  );
}

function AppProviders({ children, initialSession, initialPages, initialNavigation }: ProvidersProps) {
  const { resolvedTheme } = useTheme();
  return (
    <TooltipProvider delayDuration={300}>
      <SessionProvider initialSession={initialSession}>
        <OnlineUsersProvider>
          <SettingsProvider>
            <MenuProvider initial={initialNavigation}><PageLinksProvider initial={initialPages}>{children}</PageLinksProvider></MenuProvider>
          </SettingsProvider>
          <Toaster theme={resolvedTheme} />
        </OnlineUsersProvider>
        <DeploymentUpdate />
      </SessionProvider>
    </TooltipProvider>
  );
}
