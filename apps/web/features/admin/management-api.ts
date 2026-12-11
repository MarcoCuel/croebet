export class ManagementRequestError extends Error {
  readonly code?: string;
  readonly details?: unknown;
  constructor(message: string, code?: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export async function managementRequest<T>(path: string, schema: { parse: (value: unknown) => T }, method = "GET", body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== "GET") {
    const csrf = await fetch("/api/v1/auth/csrf", { cache: "no-store", credentials: "same-origin" });
    if (!csrf.ok) throw new Error("Não foi possível conectar. Tente novamente.");
    headers["x-csrf-token"] = (await csrf.json()).token;
    if (body !== undefined) headers["Content-Type"] = body instanceof Blob ? body.type : "application/json";
  }
  const response = await fetch(`/api/v1${path}`, { method, headers, credentials: "same-origin", cache: "no-store", body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ManagementRequestError(error?.error?.message ?? "Não foi possível concluir a operação.", error?.error?.code, error?.error?.details);
  }
  return schema.parse(await response.json());
}
