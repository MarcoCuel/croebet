"use client";

import { ChevronLeft, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { onlineCountSchema } from "@croebet/shared";
import { useSession } from "@/features/auth/session-context";
import { AccountMenu } from "@/features/auth/account-menu";
import { Balance } from "@/features/wallet/balance";
import { RedeemButton } from "@/features/wallet/redeem-button";
import { DailyBonusButton } from "@/features/wallet/daily-bonus-button";
import { Button } from "@/components/ui/button";
import { OnlineUsersDialog } from "@/features/profile/online-users-dialog";
import { ActiveMatchesMenu } from "@/features/games/active-matches-menu";
import { GeneralChat } from "@/features/chat/general-chat";
import { brandLinkClass, Wordmark } from "./brand";
import { adminRoutes } from "@/features/admin/routes";
import { gameUrl } from "@/features/games/game-url";
import { useGameLinks } from "@/features/games/game-links";
import {
  MatchNavbarControls,
  MatchNavbarIdentity,
} from "./match-navbar";
import { usePageBack } from "./page-back";
import { cn } from "@/lib/utils";
import { realtimeSocket, retainRealtimeSocket } from "@/lib/realtime";

export function Topbar({
  title,
  mobileMenuOpen,
  onOpenMenu,
}: {
  title: ReactNode;
  mobileMenuOpen: boolean;
  onOpenMenu: () => void;
}) {
  const pathname = usePathname();
  const [onlineCount, setOnlineCount] = useState<number | null>(null);

  const {
    permissions,
    userId,
    username,
    sessionReady,
    sessionUnavailable,
    retrySession,
    balance,
    walletReady,
    openLogin,
    openRegister,
  } = useSession();

  useEffect(() => {
    if (!sessionReady) return;
    const desktop = window.matchMedia("(min-width: 48rem)");
    let stop: (() => void) | undefined;
    const update = () => {
      stop?.();
      const socket = realtimeSocket();
      const receive = (value: unknown) => {
        const result = onlineCountSchema.safeParse(value);
        if (result.success) setOnlineCount(result.data);
      };
      socket.on("online-count", receive);
      const release =
        pathname === "/" && desktop.matches
          ? retainRealtimeSocket(userId)
          : undefined;
      stop = () => {
        socket.off("online-count", receive);
        release?.();
      };
    };
    update();
    desktop.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      stop?.();
    };
  }, [pathname, sessionReady, userId]);

  const isInternalPage = pathname !== "/";
  const isAdminShopItem = permissions.canManageSite && pathname.startsWith(`${adminRoutes.shop}/`);

  const backLink =
    pathname.startsWith("/admin/") && permissions.canManageSite
      ? pathname.startsWith("/admin/conquistas/")
        ? { href: adminRoutes.achievements, label: "Voltar para Conquistas do admin" }
        : isAdminShopItem
        ? { href: adminRoutes.shop, label: "Voltar à loja" }
        : pathname.startsWith("/admin/cupons/")
        ? { href: adminRoutes.coupons, label: "Voltar para Cupons do admin" }
        : pathname.startsWith("/admin/usuarios/")
        ? { href: adminRoutes.users, label: "Voltar para Usuários do admin" }
        : pathname.startsWith("/admin/apostas/")
        ? { href: adminRoutes.markets, label: "Voltar para Apostas do admin" }
        : pathname.startsWith("/admin/paginas/")
        ? { href: adminRoutes.pages, label: "Voltar para Páginas do admin" }
        : pathname === "/admin/jogos/laboratorio/love-letter"
        ? { href: "/admin/jogos/laboratorio", label: "Voltar ao laboratório" }
        : pathname.startsWith("/admin/jogos/")
        ? { href: adminRoutes.games, label: "Voltar para Jogos do admin" }
        : { href: "/admin", label: "Voltar para Admin" }
      : pathname.startsWith("/jogos/")
        ? { href: "/jogos", label: "Voltar para Jogos" }
        : { href: "/", label: "Voltar para o início" };

  return (
    <header className="topbar fixed top-0 right-0 left-(--sidebar-width) z-20 flex h-(--header-height) items-center justify-between gap-2 bg-linear-to-b from-background to-transparent px-(--page-gap) transition-[left] duration-300 ease-in-out motion-reduce:transition-none md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 items-center gap-2 transition-[padding-left] duration-300 ease-in-out motion-reduce:transition-none md:group-data-[sidebar=collapsed]/navigation:pl-12">
        <Button
          variant="secondary"
          size="icon"
          className="size-10 md:hidden"
          aria-label="Abrir menu"
          aria-haspopup="dialog"
          aria-expanded={mobileMenuOpen}
          onClick={onOpenMenu}
        >
          <Menu className="size-4" aria-hidden="true" />
        </Button>

        <Link
          className={cn(
            brandLinkClass,
            isInternalPage ? "hidden" : "text-xl md:hidden",
          )}
          href="/"
          aria-label="Croebet, início"
        >
          <Wordmark />
        </Link>

        {!isInternalPage && (
          <div className="hidden items-center gap-2 whitespace-nowrap text-sm text-muted md:flex">
            <OnlineUsersDialog count={onlineCount} loading={onlineCount === null} />
          </div>
        )}

        {isInternalPage && (
          <Suspense fallback={<BackButton backLink={backLink} showOnMobile={isAdminShopItem} />}>
            <MatchBackButton
              pathname={pathname}
              backLink={backLink}
              showOnMobile={isAdminShopItem}
            />
          </Suspense>
        )}

        {isInternalPage && (
          <>
            {title}
            <MatchNavbarIdentity />
          </>
        )}
      </div>

      {sessionUnavailable ? (
        <div className="col-start-3 flex shrink-0 items-center justify-self-end gap-2">
          <span role="status" className="text-xs text-muted">Conta indisponível</span>
          <Button variant="secondary" size="sm" onClick={retrySession} aria-label="Tentar novamente carregar a conta">
            Tentar novamente
          </Button>
        </div>
      ) : !sessionReady ? (
        <div
          role="status"
          aria-label="Carregando conta"
          className="col-start-3 h-11 w-36 justify-self-end rounded-panel bg-contrast/6 motion-safe:animate-pulse"
        />
      ) : username ? (
        <>
          <div className="hidden items-center gap-1 rounded-panel bg-contrast/6 p-1.5 backdrop-blur-2xl md:col-start-2 md:row-start-1 md:flex">
            <Button
              asChild
              size="sm"
              variant="flat"
              className="min-h-0 min-w-0 shrink p-1 pr-4 font-normal text-foreground"
            >
              <Link href="/carteira" aria-label="Ver carteira">
                <Balance
                  key={username}
                  value={walletReady ? balance : null}
                  showCurrency
                />
              </Link>
            </Button>

            <RedeemButton />
          </div>

          <div className="topbar-actions flex shrink-0 items-center justify-self-end gap-2 md:col-start-3">
            <Suspense>
              <ActiveMatchesMenu />
            </Suspense>

            <div className="hidden md:contents">
              <DailyBonusButton />
            </div>

            <MatchNavbarControls />

            <div className="hidden lg:contents">
              <GeneralChat />
            </div>

            <AccountMenu name={username} />
          </div>
        </>
      ) : (
        <div className="topbar-actions col-start-3 flex shrink-0 justify-self-end gap-2">
          <MatchNavbarControls />

          <Button
            variant="secondary"
            aria-haspopup="dialog"
            onClick={openLogin}
          >
            Entrar
          </Button>

          <Button
            className="bg-tertiary"
            aria-haspopup="dialog"
            onClick={openRegister}
          >
            Criar conta
          </Button>
        </div>
      )}
    </header>
  );
}

type BackLink = {
  href: string;
  label: string;
};

function MatchBackButton({
  pathname,
  backLink,
  showOnMobile,
}: {
  pathname: string;
  backLink: BackLink;
  showOnMobile: boolean;
}) {
  const searchParams = useSearchParams();
  const games = useGameLinks();

  const game = games.find(
    (item) => pathname === `/jogos/${item.slug}`,
  );

  if (!pathname.startsWith("/jogos/") || !searchParams.has("partida")) {
    return <BackButton backLink={backLink} showOnMobile={showOnMobile} />;
  }

  return (
    <BackButton
      showOnMobile
      backLink={{
        href: gameUrl(pathname.slice("/jogos/".length), {
          development: searchParams.get("teste") === "1",
        }),
        label: `Voltar para ${game?.name ?? "o jogo"}`,
      }}
    />
  );
}

function BackButton({ backLink, showOnMobile = false }: { backLink: BackLink; showOnMobile?: boolean }) {
  const { requestBack } = usePageBack();

  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className={cn("shrink-0", showOnMobile ? "size-9 md:size-11" : "hidden md:inline-flex")}
    >
      <Link
        href={backLink.href}
        aria-label={backLink.label}
        onClick={(event) => {
          if (
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey &&
            event.button === 0 &&
            requestBack(backLink.href)
          ) {
            event.preventDefault();
          }
        }}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Link>
    </Button>
  );
}
