"use client";

import { deploymentNoticeSchema, type DeploymentNotice } from "@croebet/shared";
import { useEffect, useState } from "react";
import { CircleCheck, Clock, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { hasPendingMatchRequest } from "@/features/games/realtime";

async function release(signal = AbortSignal.timeout(5000)) {
  const response = await fetch("/api/deployment", { cache: "no-store", signal });
  if (!response.ok) throw Error("Update unavailable");
  const data: unknown = await response.json();
  const notice = deploymentNoticeSchema.safeParse(data && typeof data === "object" && "notice" in data ? data.notice : null);
  return { notice: notice.success && notice.data.expiresAt > Date.now() ? notice.data : null, release: data && typeof data === "object" && "release" in data && typeof data.release === "string" ? data.release : null };
}

export function DeploymentUpdate() {
  const [notice, setNotice] = useState<DeploymentNotice | null>(null);
  const [available, setAvailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    if (refreshing) return;
    if (hasPendingMatchRequest()) {
      setMessage("Aguarde a confirmação da jogada antes de atualizar.");
      return;
    }
    setRefreshing(true);
    setMessage(null);
    try {
      if (!(await release()).release) throw Error("Update unavailable");
      if (hasPendingMatchRequest()) {
        setMessage("Aguarde a confirmação da jogada antes de atualizar.");
      } else {
        window.location.reload();
      }
    } catch {
      setMessage("A atualização está em andamento. Tente novamente em instantes.");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    const initial = process.env.NEXT_PUBLIC_RELEASE_ID ?? "development";
    let active = true, checking = false;
    const controller = new AbortController();
    async function check() {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const next = await release(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]));
        if (active) {
          setNotice(next.notice);
          if (next.release) setAvailable(next.release !== initial);
        }
      } catch {
        // An origin outage after the announcement means the swap may have begun.
        if (active && !controller.signal.aborted) setNotice(current =>
          current?.phase === "scheduled" || current?.phase === "switching"
            ? { ...current, phase: "switching" } : current);
      }
      finally { checking = false; }
    }
    const timer = setInterval(() => { void check(); }, 5000);
    const visible = () => { if (!document.hidden) void check(); };
    window.addEventListener("online", visible);
    document.addEventListener("visibilitychange", visible);
    void check();
    return () => {
      active = false; controller.abort(); clearInterval(timer);
      window.removeEventListener("online", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  const phase = available ? "available" : notice?.phase;
  if (!phase) return null;

  const title = {
    available: "Nova versão disponível",
    scheduled: "Atualização a caminho",
    switching: "Atualizando a Croebet",
    aborted: "Publicação cancelada",
  }[phase];
  const description = available
    ? "Atualize a página para continuar de onde parou."
    : phase === "scheduled"
      ? "Você pode continuar jogando normalmente. Haverá uma breve pausa para atualizar."
      : phase === "aborted"
        ? "A versão anterior voltou. Você pode continuar jogando nesta página."
        : "Aguarde nesta página. Vamos reconectar sua mesa quando terminar.";

  return (
    <Card
      data-deployment-notification
      className="pointer-events-none fixed inset-x-4 top-[calc(var(--header-height)+0.5rem)] z-50 mx-auto max-w-[26.25rem] border border-contrast/12 shadow-lg"
    >
      <div role="status" className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-contrast/6" aria-hidden="true">
          <Clock className={cn("col-start-1 row-start-1 size-5 text-muted motion-safe:transition-opacity", phase !== "scheduled" && "opacity-0")} />
          <LoaderCircle className={cn("col-start-1 row-start-1 size-5 text-secondary motion-safe:transition-opacity", phase === "switching" ? "motion-safe:animate-spin" : "opacity-0")} />
          <CircleCheck className={cn("col-start-1 row-start-1 size-5 text-tertiary motion-safe:transition-opacity", !available && phase !== "aborted" && "opacity-0")} />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-sm text-muted">{description}</p>
        </div>
      </div>
      <div
        inert={!available}
        className={cn("grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200", available ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
      >
        <div className="min-h-0 overflow-hidden">
          {available && <div className="space-y-3 pt-4">
            {message && <p role="status" className="text-sm text-muted">{message}</p>}
            <Button variant="tertiary" className="pointer-events-auto w-full" loading={refreshing} onClick={() => { void refresh(); }}>
              Atualizar página
            </Button>
          </div>}
        </div>
      </div>
    </Card>
  );
}
