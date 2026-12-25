import type { ReactNode } from "react";
import { Clock3, UsersRound } from "lucide-react";
import {
  maxGamePlayers,
  type GameDefinition,
  type GameRecord,
  type Lobby,
} from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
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
  rules,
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
  rules?: (options: Lobby["options"]) => ReactNode;
}) {
  return (
    <GameOverview
      game={game}
      definition={definition}
      development={development}
    >
      {rules?.(settings)}
    </GameOverview>
  );
}

export function GameOverview({
  game,
  definition,
  development = false,
  comingSoon = false,
  children,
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
  definition?: GameDefinition;
  development?: boolean;
  comingSoon?: boolean;
  children?: ReactNode;
}) {
  const durationMinutes =
    game.averageDurationSeconds == null
      ? null
      : Math.max(1, Math.round(game.averageDurationSeconds / 60));

  const hasGameInfo =
    !!definition ||
    durationMinutes !== null ||
    !!game.description?.trim() ||
    !!children;

  return (
    <aside
      aria-label="Apresentação do jogo"
      className={cn(
        "flex min-w-0 flex-col gap-4",
        !comingSoon &&
          "xl:sticky xl:top-(--header-height) xl:min-h-[var(--column-height)]"
      )}
    >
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
          <div className="flex min-h-6 items-start justify-between gap-4">
            <div>
              {development && <Badge>Dev</Badge>}
              {!development && definition?.beta && (
                <Badge className="bg-tertiary">Beta</Badge>
              )}
              {comingSoon && (
                <Badge variant="secondary">{definition ? "Dev" : "Em breve"}</Badge>
              )}
            </div>

            <GameModeSwitch
              moduleId={game.moduleId}
              slug={game.slug}
              development={development}
            />
          </div>

          <Heading
            className={cn(
              "relative max-w-full text-4xl leading-tight tracking-brand text-balance",
              game.imageUrl && "text-white text-shadow-cover"
            )}
            asChild={comingSoon}
          >
            {comingSoon ? <h1>{game.name}</h1> : game.name}
          </Heading>
        </div>
      </Card>

      {!development && definition?.beta && <Card className="bg-brand/12 text-brand text-xs text-center">Este jogo ainda é beta. As partidas são gratuitas e não contam para os rankings oficiais.</Card>}

      {hasGameInfo && (
        <Card
          className="flex flex-1 flex-col gap-4"
          aria-label="Sobre o jogo"
        >
          {(definition || durationMinutes !== null) && (
            <div
              className="flex flex-wrap gap-2"
              aria-label="Informações do jogo"
            >
              {definition && (
                <Badge variant="secondary" className="gap-2">
                  <UsersRound className="size-4" aria-hidden="true" />
                  {definition.minPlayers} /{" "}
                  {maxGamePlayers(definition, definition.defaults)}
                </Badge>
              )}

              {durationMinutes !== null && (
                <Badge variant="secondary" className="gap-2">
                  <Clock3 className="size-4" aria-hidden="true" />
                  {durationMinutes} min.
                </Badge>
              )}
            </div>
          )}

          {game.description?.trim() && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted my-auto">
              {game.description}
            </p>
          )}

          {children}
        </Card>
      )}
    </aside>
  );
}