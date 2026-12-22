"use client";

import { Icon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useMenuNavigation } from "@/features/menus/menu-provider";
import { MenuDestination } from "@/features/menus/menu-destination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";

export function MenuLinks({
  onNavigate,
  sidebar = false,
}: {
  onNavigate?: () => void;
  sidebar?: boolean;
}) {
  const pathname = usePathname();
  const { menus, loading, retry } = useMenuNavigation();
  if (!menus) {
    if (loading) return (
      <div role="status" aria-label="Carregando menu" className="grid gap-2 motion-safe:animate-pulse">
        {[0, 1, 2].map(row => (
          <div key={row} aria-hidden="true" className="flex h-10 items-center gap-4 px-3">
            <span className="size-4 rounded bg-contrast/6" />
            <span className="h-3 w-24 rounded bg-contrast/6" />
          </div>
        ))}
      </div>
    );
    return (
      <EmptyState
        title={<span role="status">Não foi possível carregar o menu.</span>}
        icon={null}
        className="items-start gap-2 px-3 py-2 text-left"
        action={<Button size="sm" variant="secondary" onClick={retry} aria-label="Tentar novamente carregar o menu">Tentar novamente</Button>}
      />
    );
  }
  const menuLinks = menus.main;
  if (!menuLinks.length) return null;
  return (
    <nav className="grid gap-2" aria-label="Navegação principal">
      {menuLinks.map(item => item.disabled ? (
        <span
          key={item.id}
          aria-disabled="true"
          title={`${item.label} — Em breve`}
          className={cn(
            "flex min-h-10 items-center gap-4 rounded-panel px-3 text-sm text-muted hover:bg-contrast/10 hover:text-foreground",
            sidebar && "@max-[8rem]/sidebar:justify-center @max-[8rem]/sidebar:px-0",
          )}
        >
          {item.iconNode && <Icon iconNode={item.iconNode} className="size-4 shrink-0" aria-hidden="true" data-icon={item.icon} />}
          <span className={cn(sidebar && "@max-[8rem]/sidebar:hidden")}>{item.label}</span>
          <Badge variant="secondary" className={cn("ml-auto shrink-0 whitespace-nowrap px-2 py-0.5 text-muted", sidebar && "@max-[8rem]/sidebar:hidden")}>Em breve</Badge>
        </span>
      ) : (
        <MenuDestination
          key={item.id}
          item={item}
          pathname={pathname}
          onNavigate={onNavigate}
          className={cn(
            "flex min-h-10 items-center gap-4 rounded-panel border-(length:--border-width-hairline) border-transparent px-3 text-left text-sm text-muted outline-none hover:bg-contrast/10 focus-visible:border-foreground aria-[current]:bg-contrast/6 aria-[current]:text-foreground",
            sidebar &&
              "@max-[8rem]/sidebar:justify-center @max-[8rem]/sidebar:px-0",
          )}
        >
          {item.iconNode && <Icon iconNode={item.iconNode} className="size-4 shrink-0" aria-hidden="true" data-icon={item.icon} />}
          <span className={cn(sidebar && "@max-[8rem]/sidebar:hidden")}>
            {item.label}
          </span>
        </MenuDestination>
      ))}
    </nav>
  );
}
