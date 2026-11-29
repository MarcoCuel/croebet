"use client";

import type { ReactNode } from "react";
import { Clock3, UsersRound } from "lucide-react";
import {
  maxGamePlayers,
  type GameDefinition,
  type GameRecord,
  type Lobby,
} from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Heading } from "@/components/shared/heading";
import { cn } from "@/lib/utils";
import { GameCover } from "./game-cover";
import { GameModeSwitch } from "./mode-switch";

export function LobbyAside({
  game,
  definition,
  development,
  settings,
  userId,
  connected,
  busy,
  creationBlocked,
  hasLobby,
  playDisabled,
  playLoading = false,
  rules,
  onLogin,
  onPlay,
  onCreate,
  onResume,
}: {
  game: Pick<
    GameRecord,
    | "name"
    | "description"
    | "slug"
    | "moduleId"
    | "imageUrl"
    | "averageDurationSeconds"
  >;
  definition: GameDefinition;
  development: boolean;
  settings: Lobby["options"];
  userId: string | null;
  connected: boolean;
  busy: boolean;
  creationBlocked: boolean;
  hasLobby: boolean;
  playDisabled: boolean;
  playLoading?: boolean;
  rules?: (options: Lobby["options"]) => ReactNode;
  onLogin: () => void;
  onPlay: () => void;
  onCreate: () => void;
  onResume?: () => void;
}) {
  const action = !userId ? (
    <Button className="w-full" onClick={onLogin}>
      Entrar para jogar
    </Button>
  ) : !hasLobby ? (
    <Button
      className="w-full bg-brand text-white"
      loading={busy}
      disabled={creationBlocked || busy || !connected}
      onClick={onCreate}
    >
      Criar sala
    </Button>
  ) : (
    <Button
      className={cn(
        "w-full",
        !playDisabled && "bg-tertiary text-white"
      )}
      variant={playDisabled ? "secondary" : "default"}
      loading={playLoading}
      disabled={playDisabled || busy || !connected}
      onClick={onPlay}
    >
      {playDisabled && !playLoading
        ? "Esperando jogadores"
        : "Jogar"}
    </Button>
  );
  return (
    <GameOverview game={game} definition={definition} development={development} action={<>
      {action}
      {hasLobby && !creationBlocked && !development && userId && <Button className="w-full" disabled={busy || !connected} onClick={onCreate}>Criar sala</Button>}
      {onResume && <Button variant="secondary" className="w-full" onClick={onResume}>Continuar partida</Button>}
    </>}>
      {rules?.(settings)}
    </GameOverview>
  );
}

export function GameOverview({
  game, definition, development = false, comingSoon = false, action, children,
}: {
  game: Pick<GameRecord, "name" | "description" | "slug" | "moduleId" | "imageUrl" | "averageDurationSeconds">;
  definition?: GameDefinition;
  development?: boolean;
  comingSoon?: boolean;
  action: ReactNode;
  children?: ReactNode;
}) {
  const durationMinutes = game.averageDurationSeconds == null
    ? null
    : Math.max(1, Math.round(game.averageDurationSeconds / 60));

  return (
    <aside
      aria-label="Apresentação do jogo"
      className={cn("flex min-w-0 flex-col gap-4", comingSoon
        ? "xl:grid xl:grid-cols-[21rem_minmax(0,1fr)] xl:items-start"
        : "xl:sticky xl:top-(--header-height) xl:min-h-[var(--column-height)]")}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <Card className="relative isolate aspect-square shrink-0 overflow-hidden p-0">
          <GameCover imageUrl={game.imageUrl} name={game.name} />

          {game.imageUrl && (
            <span
              className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/40 via-transparent to-transparent"
              aria-hidden="true"
            />
          )}

          <div
            className={cn(
              "absolute inset-0 flex flex-col justify-between gap-10 p-4",
              game.imageUrl && "text-white"
            )}
          >
            <div className="flex min-h-6 items-start justify-between gap-3">
              <div>
                {development && <Badge>Desenvolvimento</Badge>}
                {comingSoon && <Badge variant="secondary">Em breve</Badge>}
              </div>

              <GameModeSwitch
                moduleId={game.moduleId}
                slug={game.slug}
                development={development}
              />
            </div>

            <Heading
              className={cn(
                "relative max-w-full text-4xl leading-tight tracking-tight text-balance",
                game.imageUrl && "text-white text-shadow-cover"
              )}
              asChild={comingSoon}
            >
              {comingSoon ? <h1>{game.name}</h1> : game.name}
            </Heading>
          </div>
        </Card>
        {action}
      </div>
      <Card
        className="flex flex-1 flex-col gap-4"
        aria-label="Sobre o jogo"
      >
        {(definition || durationMinutes !== null) && <div
          className="flex flex-wrap gap-2"
          aria-label="Informações do jogo"
        >
          {definition && <Badge variant="secondary" className="gap-2">
            <UsersRound className="size-4" aria-hidden="true" />
            {definition.minPlayers} /{" "}
            {maxGamePlayers(definition, definition.defaults)}
          </Badge>}

          {durationMinutes !== null && (
            <Badge variant="secondary" className="gap-2">
              <Clock3 className="size-4" aria-hidden="true" />
              {durationMinutes} min.
            </Badge>
          )}
        </div>}

        {game.description && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted my-auto">
            {game.description}
          </p>
        )}

        {children}
      </Card>
    </aside>
  );
}
