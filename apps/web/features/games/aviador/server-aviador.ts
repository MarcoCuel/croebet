import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { aviadorStateSchema } from "@croebet/shared";

/** null para visitantes e contas que ainda não descobriram o código. */
export const getAviadorState = cache(async () => {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-croebet-session") ?? cookieStore.get("croebet-session");
  if (!session) return null;
  try {
    const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/aviador`, {
      headers: { cookie: `${session.name}=${encodeURIComponent(session.value)}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    return response.ok ? aviadorStateSchema.parse(await response.json()) : null;
  } catch { return null; }
});
