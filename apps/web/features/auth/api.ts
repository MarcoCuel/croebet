import { sessionSchema, usernameAvailabilitySchema } from "@croebet/shared";

export async function checkUsernameAvailability(username: string, signal: AbortSignal) {
  const query = new URLSearchParams({ username });
  const response = await fetch(`/api/v1/auth/username-availability?${query}`, {
    cache: "no-store", credentials: "same-origin", signal,
  });
  if (!response.ok) throw new Error("Não foi possível verificar o nome de usuário.");
  return usernameAvailabilitySchema.parse(await response.json()).available;
}

export class AuthRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function authRequest(path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
  const headers: Record<string, string> = {};
  if (method !== "GET") {
    const csrf = await fetch("/api/v1/auth/csrf", { credentials: "same-origin", cache: "no-store" });
    if (!csrf.ok) throw new AuthRequestError("Não foi possível conectar à autenticação.", csrf.status);
    const data = await csrf.json();
    headers["x-csrf-token"] = data.token;
    if (body instanceof File) headers["Content-Type"] = body.type;
    else headers["Content-Type"] = "application/json";
  }
  // Explicit JSON also works when a reverse proxy streams an otherwise empty POST.
  const payload = body instanceof File ? body : body === undefined ? (method === "GET" ? undefined : "{}") : JSON.stringify(body);
  const response = await fetch(`/api/v1${path}`, { method, headers, credentials: "same-origin", cache: "no-store", body: payload, signal });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const { message, code } = error?.error ?? {};
    throw new AuthRequestError(
      typeof message === "string" ? message : "Serviço indisponível. Tente novamente.",
      response.status,
      typeof code === "string" ? code : undefined,
    );
  }
  if (response.status === 204) return null;
  return sessionSchema.parse(await response.json()).user;
}
