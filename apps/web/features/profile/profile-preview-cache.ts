import { profilePreviewSchema, type ProfilePreview } from "@croebet/shared";

const previews = new Map<string, { data: ProfilePreview | null; expiresAt: number }>();
const requests = new Map<string, Promise<ProfilePreview | null>>();

export function cachedProfilePreview(username: string) {
  const entry = previews.get(username.toLowerCase());
  return entry && entry.expiresAt > Date.now() ? entry.data : undefined;
}

export async function loadProfilePreview(username: string) {
  const cached = cachedProfilePreview(username);
  if (cached !== undefined) return cached;
  const key = username.toLowerCase();
  const pending = requests.get(key);
  if (pending) return pending;

  const request = fetch(`/api/v1/profiles/${encodeURIComponent(username)}/preview`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).then(async response => {
    if (!response.ok && response.status !== 404) throw new Error("Perfil indisponível.");
    const data = response.ok ? profilePreviewSchema.parse(await response.json()) : null;
    previews.delete(key);
    previews.set(key, { data, expiresAt: Date.now() + (data ? 60_000 : 10_000) });
    if (previews.size > 128) previews.delete(previews.keys().next().value!);
    return data;
  }).finally(() => requests.delete(key));
  requests.set(key, request);
  return request;
}
