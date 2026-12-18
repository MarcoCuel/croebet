"use client";

import { usePathname } from "next/navigation";
import { adminRoutes } from "@/features/admin/routes";
import { useSession } from "@/features/auth/session-context";
import { useGameLinks } from "@/features/games/game-links";
import { usePageLinks } from "@/features/pages/page-links";

export default function DefaultTopbarTitle() {
  const pathname = usePathname();
  const { permissions } = useSession();
  const games = useGameLinks();
  const pages = usePageLinks() ?? [];

  const game = games.find((item) => pathname === `/jogos/${item.slug}`);

  const pageTitle =
    (pathname.startsWith("/admin/") && permissions.canManageSite
      ? pathname.startsWith("/admin/conquistas/")
        ? pathname.endsWith("/nova") ? "Criar conquista" : "Editar conquista"
        : pathname.startsWith("/admin/cupons/")
        ? pathname.endsWith("/novo") ? "Novo cupom" : "Gerenciar cupom"
        : pathname.startsWith("/admin/usuarios/")
        ? "Usuário"
        : pathname.startsWith("/admin/apostas/")
        ? pathname.endsWith("/nova")
          ? "Nova aposta"
          : "Gerenciar aposta"
        : pathname.startsWith("/admin/paginas/")
          ? pathname.endsWith("/nova") ? "Nova página" : "Editar página"
        : pathname === "/admin/jogos/laboratorio"
          ? "Laboratório de jogos"
        : pathname === "/admin/jogos/laboratorio-2d"
          ? "Laboratório 2D"
        : pathname === "/admin/jogos/laboratorio/love-letter"
          ? "Cartas do Love Letter"
        : pathname.startsWith("/admin/jogos/")
          ? pathname.endsWith("/novo") ? "Criar jogo" : "Editar jogo"
          : (
              {
                [adminRoutes.seo]: "Configurações",
                [adminRoutes.extras]: "Extras",
                [adminRoutes.shop]: "Loja",
                "/admin/cupons": "Cupons",
                [adminRoutes.achievements]: "Conquistas",
                "/admin/jogos": "Jogos",
                "/admin/apostas": "Apostas",
                "/admin/paginas": "Páginas",
                "/admin/menus": "Menus",
                [adminRoutes.media]: "Biblioteca de mídia",
                "/admin/usuarios": "Usuários",
              } as Record<string, string>
            )[pathname]
      : undefined) ??
    pages.find((page) => pathname === `/${page.slug}`)?.title ??
    game?.name ??
    (
      {
        "/admin": permissions.canManageSite ? "Admin" : "Página não encontrada",
        "/chat": "Chat geral",
        "/jogos": "Jogos",
        "/apostas": "Apostas",
        "/rankings": "Rankings",
        "/conquistas": "Conquistas",
        "/carteira": "Carteira",
      } as Record<string, string>
    )[pathname] ??
    (pathname === "/perfil" || pathname.startsWith("/perfil/")
      ? "Perfil"
      : "Página não encontrada");

  return <span className="truncate text-sm font-medium md:text-base">{pageTitle}</span>;
}
