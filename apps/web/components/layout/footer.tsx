"use client";

import { Icon } from "lucide-react";

import { MenuDestination } from "@/features/menus/menu-destination";
import { useMenus } from "@/features/menus/menu-provider";

export function Footer() {
  return (
    <footer className="flex flex-col gap-4 p-2 text-xs text-muted">
      <FooterLinks className="flex flex-wrap items-center gap-4" />
      <p>Croebet · 2026</p>
    </footer>
  );
}

export function FooterLinks({ onNavigate, className = "flex flex-wrap gap-4" }: { onNavigate?: () => void; className?: string }) {
  const menus = useMenus();
  return (
      <nav className={className} aria-label="Navegação do rodapé">
        {(menus?.footer ?? []).map(item => item.disabled
          ? <span key={item.id} className="inline-flex items-center gap-2" aria-disabled="true">{item.iconNode && <Icon iconNode={item.iconNode} className="size-4 shrink-0" aria-hidden="true" data-icon={item.icon} />}{item.label} · Em breve</span>
          : <MenuDestination key={item.id} item={item} className="inline-flex items-center gap-2" onNavigate={onNavigate}>{item.iconNode && <Icon iconNode={item.iconNode} className="size-4 shrink-0" aria-hidden="true" data-icon={item.icon} />}{item.label}</MenuDestination>)}
      </nav>
  );
}
