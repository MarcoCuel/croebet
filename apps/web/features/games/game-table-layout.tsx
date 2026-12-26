"use client";

import {
  createContext,
  useContext,
  useId,
  type CSSProperties,
  type ReactNode,
} from "react";

import { GameHistory, type GameHistoryEntry } from "./game-history";
import { useStoredFlag } from "./use-stored-flag";
import { cn } from "@/lib/utils";

const panelInteraction = "pointer-events-none group-hover/panel:pointer-events-auto group-focus-within/panel:pointer-events-auto";

const GameSidebarContext = createContext<{
  id: string;
  pinned: boolean;
  toggle: () => void;
} | null>(null);

export function useGameSidebar() {
  const sidebar = useContext(GameSidebarContext);

  if (!sidebar) {
    throw new Error("GameControls exige GameTableLayout.");
  }

  return sidebar;
}

function SidebarPanel({
  children,
  label,
  pinned,
  className,
  left = false,
}: {
  children: ReactNode;
  label: string;
  pinned: boolean;
  className?: string;
  left?: boolean;
}) {
  return (
    <div
      className={cn(
        "group/panel transition-transform duration-300 ease-in-out motion-reduce:transition-none",
        // A faixa continua sob o ponteiro quando o painel volta para dentro da margem.
        !pinned && (left ? "transform-[translateX(calc(-100%+1.5rem))]" : "pr-(--page-gap) transform-[translateX(calc(100%-1.5rem))]"),
        !pinned && "hover:transform-none focus-within:transform-none",
        className,
      )}
      tabIndex={pinned ? undefined : 0}
      role={pinned ? undefined : "group"}
      aria-label={pinned ? undefined : label}
      onPointerUp={pinned ? undefined : event => {
        if (event.pointerType === "touch" && event.target === event.currentTarget) event.currentTarget.focus();
      }}
    >
      {children}
    </div>
  );
}

export function GameTableLayout({
  children,
  history,
  aside,
  asideLabel = "Espiar jogadores",
  leftAside,
  leftAsideLabel = "Espiar equipe à esquerda",
  alwaysShowSidebars = false,
  topContent,
  centerWidth,
  fillViewport = false,
  mobileAsideHeight = "clamp(5rem,25dvh,16rem)",
}: {
  children: ReactNode;
  history?: GameHistoryEntry[];
  aside: ReactNode;
  asideLabel?: string;
  leftAside?: ReactNode;
  leftAsideLabel?: string;
  alwaysShowSidebars?: boolean;
  topContent?: ReactNode;
  centerWidth?: string;
  fillViewport?: boolean;
  mobileAsideHeight?: string;
}) {
  const id = useId();
  // A visibilidade escolhida continua valendo entre partidas e recarregamentos.
  const [savedPinned, setPinned] = useStoredFlag("croebet:game-sidebar:pinned", true);
  const pinned = alwaysShowSidebars || savedPinned;
  const centered = !!centerWidth && !!leftAside;
  const columns = centered
    ? "@3xl:grid-cols-[minmax(var(--history-width),1fr)_minmax(0,var(--game-table-center-width))_minmax(var(--history-width),1fr)]"
    : leftAside ? "@3xl:grid-cols-[var(--history-width)_minmax(0,1fr)_var(--history-width)]" : "@3xl:grid-cols-[minmax(0,1fr)_var(--history-width)]";
  const fixedAside = fillViewport && pinned && "min-h-0 self-stretch overflow-y-auto overscroll-contain";
  return (
    <GameSidebarContext.Provider
      value={{
        id: leftAside ? `${id} ${id}-left` : id,
        pinned,
        toggle: () => setPinned(!pinned),
      }}
    >
      <div className="@container/game-table min-w-0" style={{ "--game-table-center-width": centerWidth, "--game-mobile-aside-height": mobileAsideHeight } as CSSProperties} data-game-table-layout>
        <div
          className={cn(
            // Estende o recorte até a borda da tela, preservando a largura da mesa.
            "relative -mr-(--page-gap) grid grid-cols-[minmax(0,1fr)] items-start overflow-x-clip pr-(--page-gap)",
            "[--history-width:clamp(8rem,25cqi,14rem)]",
            "@3xl:transition-[grid-template-columns,gap] duration-300 ease-in-out motion-reduce:transition-none",
            fillViewport && "h-[calc(100dvh-var(--header-height)-1rem)] grid-rows-[auto_minmax(0,1fr)] overflow-clip",
            pinned ? cn("gap-4", columns) : "gap-0 @3xl:grid-cols-[minmax(0,1fr)_0px]",
            fillViewport && pinned && "@max-3xl:grid-cols-2 @max-3xl:grid-rows-[auto_minmax(0,1fr)_var(--game-mobile-aside-height)] @max-3xl:gap-2",
          )}
        >
          {topContent && <div className={cn("min-w-0 px-0.5", pinned && (leftAside ? "@3xl:col-start-2" : "@3xl:col-start-1"),
            fillViewport && pinned && "@max-3xl:col-span-2")}>{topContent}</div>}
          <div
            className={cn("min-w-0 px-0.5", topContent && !pinned && "col-start-1 row-start-2", leftAside && pinned && "@3xl:col-start-2", pinned && (leftAside || topContent) && (topContent ? "@3xl:row-start-2" : "@3xl:row-start-1"),
              fillViewport && "flex min-h-0 flex-col self-stretch",
              fillViewport && pinned && "@max-3xl:col-span-2")}
            data-game-table-content
          >
            {children}
          </div>

          {leftAside && <div id={`${id}-left`} data-game-table-left-aside data-lenis-prevent={fixedAside ? "" : undefined} className={cn(
            "min-w-0",
            topContent && !pinned && "row-start-2",
            pinned && centered && "@3xl:w-(--history-width) @3xl:justify-self-center",
            pinned ? cn("@3xl:sticky @3xl:top-(--header-height) @3xl:col-start-1", topContent ? "@3xl:row-start-2" : "@3xl:row-start-1")
              : "pointer-events-none absolute top-0 left-0 z-10 w-[min(14rem,100%)] [&>*]:pointer-events-auto",
            fixedAside,
          )}>
            <SidebarPanel pinned={pinned} left label={leftAsideLabel}>
              <div className={cn(!pinned && panelInteraction)}>{leftAside}</div>
            </SidebarPanel>
          </div>}

          <div
            id={id}
            data-game-table-aside
            data-lenis-prevent={fixedAside ? "" : undefined}
            className={cn(
              "flex min-w-0 flex-col gap-3",
              topContent && (pinned ? "@3xl:row-start-2" : "row-start-2"),
              // Em telas estreitas o aside fica abaixo da mesa e precisa
              // reservar a área da barra inferior fixa, como o conteúdo.
              pinned
                ? cn(topContent ? "pb-0" : "pb-60 sm:pb-64", "@3xl:sticky @3xl:top-(--header-height) @3xl:w-(--history-width) @3xl:pb-0 @3xl:max-h-[calc(100dvh-var(--header-height)-1rem)]",
                  centered ? "@3xl:justify-self-center" : "@3xl:justify-self-end")
                : "pointer-events-none absolute top-0 right-0 z-10 max-h-[calc(100dvh-var(--header-height)-1rem)] w-full max-w-[calc(14rem+var(--page-gap))] @3xl:w-[calc(var(--history-width)+var(--page-gap))] [&>*]:pointer-events-auto",
              fixedAside,
            )}
          >
            {aside && <SidebarPanel pinned={pinned} label={asideLabel} className="shrink-0">
              <div
                className={cn(!pinned && "max-h-[calc((100dvh-var(--header-height)-1rem)*0.6)] overflow-y-auto overscroll-contain rounded-panel", !pinned && panelInteraction)}
                data-lenis-prevent
              >
                {aside}
              </div>
            </SidebarPanel>}

            {history && <SidebarPanel pinned={pinned} label="Espiar histórico" className={cn("flex min-h-0", fillViewport && pinned && "@max-3xl:shrink-0 @3xl:min-h-24")}>
              <div
                role="complementary"
                aria-label="Histórico da partida"
                className={cn(
                  "min-h-0 w-full overflow-y-auto overscroll-contain",
                  "rounded-panel bg-surface p-4 text-xs leading-relaxed text-muted",
                  "max-h-[calc(100dvh-var(--header-height)-1rem)]",
                  "@3xl:max-h-none",
                  !pinned && panelInteraction,
                )}
                tabIndex={0}
                data-lenis-prevent
              >
                <GameHistory entries={history} />
              </div>
            </SidebarPanel>}
          </div>
        </div>
      </div>
    </GameSidebarContext.Provider>
  );
}
