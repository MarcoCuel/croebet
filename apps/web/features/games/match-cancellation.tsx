"use client";
import { ProfileLink } from "@/features/profile/profile-link";
import {useEffect, useState} from "react";
import {LogOut} from "lucide-react";
import {toast} from "sonner";
import {cancellationDurationSeconds, commandResultSchema,type Match} from "@croebet/shared";
import {randomUUID} from "@/lib/uuid";
import {managementRequest} from "@/features/admin/management-api";
import {useSession} from "@/features/auth/session-context";
import {Button} from "@/components/ui/button";
import {Card} from "@/components/ui/card";
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogClose,DialogTrigger} from "@/components/ui/dialog";

type CancellationMatch=Pick<Match,"code"|"version"|"participants"|"entryAmount"|"cancellation"|"development">;
export const cancellationRules = "Uma recusa mantém a partida. Se todos aprovarem, ela encerra na hora. Ao fim de 60 segundos, encerra se mais da metade dos jogadores elegíveis tiver aprovado. As entradas são devolvidas no abandono coletivo.";

export async function proposeCancellation(match: Pick<Match, "code" | "version">) {
  await managementRequest(`/matches/${match.code}/cancel-proposal`, commandResultSchema, "POST", { commandId: randomUUID(), expectedVersion: match.version });
  toast.info("Proposta de abandono enviada.");
}

export function CancellationNotice({ match }: { match: CancellationMatch }) {
  const { userId } = useSession();
  const proposal = match.cancellation;
  if (!proposal || !userId || !proposal.eligibleUserIds.includes(userId)) return null;
  return <CancellationBallot key={proposal.id} match={match} proposal={proposal} userId={userId} />;
}

function CancellationBallot({ match, proposal, userId }: {
  match: CancellationMatch;
  proposal: NonNullable<Match["cancellation"]>;
  userId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const deadline = Date.parse(proposal.createdAt) + cancellationDurationSeconds * 1000;
    const update = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const timer = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(timer);
  }, [proposal.createdAt]);

  async function vote(accept: boolean) {
    if (busy || seconds === 0) return;
    setBusy(true);
    try {
      await managementRequest(`/matches/${match.code}/cancel-vote`, commandResultSchema, "POST", {
        commandId: randomUUID(), expectedVersion: match.version, proposalId: proposal.id, accept,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível votar.");
    } finally {
      setBusy(false);
    }
  }

  const proposer = match.participants.find(person => person.userId === proposal.proposedBy);
  return <Card className="mb-4 space-y-3">
    <p role="status" className="text-sm font-medium"><ProfileLink profile={{ ...proposer, name: proposer?.displayName || proposer?.username || "Um jogador" }}>{proposer?.displayName || proposer?.username || "Um jogador"}</ProfileLink> propôs abandonar a partida coletivamente.</p>
    <p className="text-sm text-muted">{cancellationRules}</p>
    <p className="text-sm">{proposal.acceptedUserIds.length}/{proposal.eligibleUserIds.length} aprovaram{seconds !== null && <> · <span role="timer">{seconds > 0 ? `${seconds}s restantes` : "Apurando votos…"}</span></>}</p>
    {proposal.acceptedUserIds.includes(userId) ? <p className="text-sm text-muted">Você aprovou.</p> :
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={busy} disabled={busy || seconds === 0} onClick={() => void vote(true)}>Aprovar abandono coletivo</Button>
        <Button size="sm" variant="secondary" disabled={busy || seconds === 0} onClick={() => void vote(false)}>Continuar partida</Button>
      </div>}
  </Card>;
}
/** The same door handles participants and the admin observing an all-bot test. */
export function MatchExitControl({
  match, onIndividual, onEndTest, onOpen, onLeave, label, canPropose = !match.development && !!onIndividual,
}: {
  match: CancellationMatch;
  onIndividual?: () => Promise<void>;
  onEndTest?: () => Promise<void>;
  onOpen?: () => void;
  onLeave?: () => void;
  label?: string;
  canPropose?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const buttonLabel = label ?? (onEndTest ? "Encerrar teste" : "Sair da partida");
  const descriptions = [
    onIndividual && (match.development ? "Abandonar sozinho entrega sua vaga a um bot e a partida continua para os demais."
      : match.entryAmount > 0 ? "Abandonar sozinho entrega sua vaga a um bot e você perde sua entrada."
        : "Abandonar sozinho entrega sua vaga a um bot."),
    canPropose && cancellationRules,
    onEndTest && "Cancelar partida encerra o teste inteiro. Não há Croins envolvidos.",
    onLeave && "Voltar ao lobby mantém sua vaga na partida.",
  ];

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível sair da partida.");
    } finally {
      setBusy(false);
    }
  }

  return <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
    <DialogTrigger asChild>
      <Button size={label ? "default" : "icon"} variant="destructive" aria-label={buttonLabel} title={buttonLabel} onClick={onOpen}>
        {label ?? <LogOut className="size-4" aria-hidden="true" />}
      </Button>
    </DialogTrigger>
    <DialogContent>
      <DialogTitle>{onEndTest ? "Encerrar partida de teste?" : "Sair da partida?"}</DialogTitle>
      <DialogDescription className="mt-3 text-sm text-muted">{descriptions.filter(Boolean).join(" ")}</DialogDescription>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <DialogClose asChild><Button variant="secondary" disabled={busy}>Continuar</Button></DialogClose>
        {onLeave && <DialogClose asChild><Button variant="secondary" disabled={busy} onClick={onLeave}>Voltar ao lobby</Button></DialogClose>}
        {canPropose && <Button variant="secondary" disabled={busy || !!match.cancellation}
          onClick={() => void act(() => proposeCancellation(match))}>Propor abandono coletivo</Button>}
        {onIndividual && <Button variant="destructive" disabled={busy} loading={busy}
          onClick={() => void act(onIndividual)}>Abandonar sozinho</Button>}
        {onEndTest && <Button variant="destructive" disabled={busy} loading={busy}
          onClick={() => void act(onEndTest)}>Cancelar partida</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
