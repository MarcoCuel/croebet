"use client";

import type { NavigationData } from "@croebet/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useOpenSettings } from "@/features/settings/settings-provider";
import { cn } from "@/lib/utils";

export function MenuDestination({
  item, className, pathname, onNavigate, children,
}: {
  item: NavigationData["main"][number];
  className: string;
  pathname?: string;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const openSettings = useOpenSettings();
  const { href, label, newTab } = item;

  if (href === null) {
    return (
      <Button variant="flat" size={null} className={cn("justify-start rounded-sm font-normal", className)}
        aria-label={label} title={label} aria-haspopup="dialog"
        onClick={event => openSettings(event.currentTarget)}>
        {children}
      </Button>
    );
  }

  return (
    <Link href={href} className={className} aria-label={label} title={label}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener noreferrer" : undefined}
      aria-current={pathname === href ? "page" : pathname?.startsWith(href + "/") ? "location" : undefined}
      onClick={onNavigate}>
      {children}
    </Link>
  );
}
