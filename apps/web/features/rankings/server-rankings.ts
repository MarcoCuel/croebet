import "server-only";
import { cookies } from "next/headers";
import { rankingSchema, type GameRecord, type RankingQuery } from "@croebet/shared";
import type { GameRankings } from "@/features/games/game-ranking";

export async function getRanking(query: RankingQuery) {
  const jar = await cookies();
  const session = jar.get("__Host-croebet-session") ?? jar.get("croebet-session");
  const params = new URLSearchParams({ category: query.category, period: query.period, page: String(query.page) });
  if (query.game) params.set("game", query.game);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  try {
    const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/rankings?${params}`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: session ? { cookie: `${session.name}=${encodeURIComponent(session.value)}` } : {},
    });
    return response.ok ? rankingSchema.parse(await response.json()) : null;
  } catch { return null; }
}

export async function getGameRankings(game: GameRecord): Promise<GameRankings> {
  const moduleId = game.moduleId ?? game.slug;
  const options = { period: "all", page: 1, limit: 100 } as const;
  if (moduleId === "spyfall") {
    const [points, wins] = await Promise.all([
      getRanking({ ...options, category: "spyfall-points" }),
      getRanking({ ...options, category: "spyfall-wins" }),
    ]);
    return { points, wins };
  }
  const query = { ...options, game: game.slug };
  const [wins, flip7s] = await Promise.all([
    getRanking({ ...query, category: "wins" }),
    moduleId === "flip7" ? getRanking({ ...query, category: "flip7s" }) : undefined,
  ]);
  return { wins, flip7s };
}
