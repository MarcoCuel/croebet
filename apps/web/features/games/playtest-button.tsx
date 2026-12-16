"use client";

import { useEffect, useState } from "react";
import { playtestInterestSchema } from "@croebet/shared";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { managementRequest } from "@/features/admin/management-api";
import { useSession } from "@/features/auth/session-context";

const interestLabel = "Me avise quando disponível";

export function PlaytestButton({ gameId }: { gameId: string }) {
  const { userId, sessionReady, openLogin } = useSession();
  if (!userId) return <Button className="w-full xl:w-fit" disabled={!sessionReady} onClick={openLogin}>{interestLabel}</Button>;
  return <InterestButton key={`${gameId}:${userId}`} path={`/games/${gameId}/playtest`} />;
}

function InterestButton({ path }: { path: string }) {
  const [interested, setInterested] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let active = true;
    void managementRequest(path, playtestInterestSchema).then(result => {
      if (active) setInterested(result.interested);
    }).catch(error => {
      if (active) toast.error(error.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [path]);

  async function save() {
    setBusy(true);
    try {
      const result = interested === null
        ? await managementRequest(path, playtestInterestSchema)
        : await managementRequest(path, playtestInterestSchema, "PATCH", { interested: !interested });
      setInterested(result.interested);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar o interesse.");
    } finally {
      setBusy(false);
    }
  }

  return <Button size="lg" className="w-full xl:w-fit" variant={interested ? "secondary" : "default"} aria-pressed={interested ?? undefined} disabled={busy} loading={busy} onClick={() => void save()}>
    {interested ? "Interesse registrado" : interested === null && !busy ? "Tentar novamente" : interestLabel}
  </Button>;
}
