"use client";

import { Fragment, type ReactNode } from "react";
import { adminRoutes, type AdminSection } from "@/features/admin/routes";
import dynamic from "next/dynamic";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Award,
  ImageIcon,
  FileText,
  Settings,
  Ticket,
  LayoutDashboard,
  PlayingCards,
  Tickets,
  Users,
  ListTree,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session-context";
const AdminMedia = dynamic(() => import("./admin-media").then(module => module.AdminMedia));

const sections = [
  { id: "overview", label: "Visão geral", Icon: LayoutDashboard },
  { id: "games", label: "Jogos", Icon: PlayingCards },
  { id: "markets", label: "Apostas", Icon: Tickets },
  { id: "coupons", label: "Cupons", Icon: Ticket },
  { id: "achievements", label: "Conquistas", Icon: Award },
  { id: "users", label: "Usuários", Icon: Users },
  { id: "pages", label: "Páginas", Icon: FileText },
  { id: "menus", label: "Menus", Icon: ListTree },
  { id: "media", label: "Mídia", Icon: ImageIcon },
  { id: "extras", label: "Extras", Icon: Sparkles },
  { id: "seo", label: "Configurações", Icon: Settings },
] as const;

export function AdminPanel({
  section = "overview",
  content,
}: {
  content?: ReactNode;
  section?: AdminSection;
  marketId?: string;
  pageSlug?: string;
  userId?: string;
  couponId?: string;
}) {
  const { sessionReady, permissions } = useSession();
  if (!sessionReady) return null;
  if (!permissions.canManageSite) notFound();

  function renderLayout(page: ReactNode, folders?: ReactNode) {
    return (
      <div className="min-w-0">
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav
            className="flex flex-wrap gap-1 lg:sticky lg:top-(--header-height) lg:grid lg:max-h-[calc(100dvh-var(--header-height)-2rem)] lg:overflow-y-auto"
            data-lenis-prevent
            aria-label="Seções do admin"
          >
            {sections.map(({ id, label, Icon }) => (
              <Fragment key={id}>
                <Button
                  variant={section === id ? "secondary" : "ghost"}
                  className="justify-start"
                  aria-current={section === id ? "page" : undefined}
                  asChild
                >
                  <Link href={adminRoutes[id]}>
                    <Icon className="size-4" aria-hidden="true" />
                    {label}
                  </Link>
                </Button>
                {id === "media" && folders && <div className="hidden border-l border-contrast/10 pt-2 pl-2 lg:ml-3 lg:block">{folders}</div>}
              </Fragment>
            ))}
          </nav>
          <section
            className="min-w-0"
            aria-label={sections.find((s) => s.id === section)?.label}
          >
            {page}
          </section>
        </div>
      </div>
    );
  }

  return section === "media" ? <AdminMedia renderLayout={renderLayout} /> : renderLayout(content);
}
