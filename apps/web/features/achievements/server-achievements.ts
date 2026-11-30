import "server-only";
import { cookies } from "next/headers";
import { achievementsSchema, emblemCollectionSchema } from "@croebet/shared";

export const getOwnAchievements = () => readOwnProgress("achievements", achievementsSchema);
export const getOwnEmblems = () => readOwnProgress("emblems", emblemCollectionSchema);

async function readOwnProgress<T>(path: string, schema: { parse: (input: unknown) => T }) {
  const jar = await cookies();
  const session = jar.get("__Host-croebet-session") ?? jar.get("croebet-session");
  if (!session) return { status: "unauthenticated" } as const;
  try {
    const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/me/${path}`, {
      headers: { cookie: `${session.name}=${encodeURIComponent(session.value)}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401) return { status: "unauthenticated" } as const;
    if (!response.ok) return { status: "unavailable" } as const;
    return { status: "ok", data: schema.parse(await response.json()) } as const;
  } catch { return { status: "unavailable" } as const; }
}
