"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { aviadorBetSchema, aviadorLimits, aviadorPayout, aviadorRoundSchema, aviadorStateSchema, type AviadorRound, type AviadorState } from "@croebet/shared";
import { CroinIcon } from "@/components/shared/croin-icon";
import { Heading } from "@/components/shared/heading";
import { BetInput } from "@/components/ui/bet-input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { managementRequest } from "@/features/admin/management-api";
import { useSession } from "@/features/auth/session-context";
import { formatBalance } from "@/features/wallet/wallet";
import { cn } from "@/lib/utils";
import { randomUUID } from "@/lib/uuid";
import { AviadorBoard, type Flight } from "./aviador-board";
import { formatMultiplier, parseMultiplier } from "./format";

const resultMs = 3500;
const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível falar com a torre.";
const net = (round: AviadorRound) => round.status === "cashed" ? round.payout - round.stake : -round.stake;
const signed = (amount: number) => `${amount > 0 ? "+" : amount < 0 ? "−" : ""}${formatBalance.format(Math.abs(amount))}`;
const crashTone = (crash: number) => crash >= 1000 ? "text-brand" : crash >= 200 ? "text-quaternary" : "text-secondary";
const takeOff = (round: AviadorRound): Flight => ({ round, startedAt: performance.now() - (round.status === "flying" ? round.elapsedMs : 0) });

export function AviadorGame({ initial }: { initial: AviadorState }) {
  const { balance, economy, refreshWallet } = useSession();
  const [flight, setFlight] = useState<Flight | null>(null);
  const [history, setHistory] = useState(initial.history);
  const [chosenStake, setChosenStake] = useState<number | null>(null);
  const [automatic, setAutomatic] = useState(false);
  const [target, setTarget] = useState("2,00");
  const [pending, setPending] = useState(false);
  const request = useRef<{ key: string; id: string } | null>(null);
  const cashLabel = useRef<HTMLSpanElement>(null);
  const onFrame = useRef<((multiplier: number) => void) | null>(null);
  const settled = useRef(new Set<string>());

  const stake = chosenStake ?? economy?.defaultBet ?? 5;
  const flying = flight?.round.status === "flying" ? flight.round : null;
  const flyingId = flying?.id;
  const maxStake = Math.max(aviadorLimits.minStake, Math.min(aviadorLimits.maxStake, balance));

  // O saque e a espera pela queda podem confirmar o mesmo voo; vale a primeira resposta.
  const land = useCallback((round: AviadorRound) => {
    if (round.status === "flying" || settled.current.has(round.id)) return;
    settled.current.add(round.id);
    setFlight({ round, startedAt: 0 });
    setHistory(previous => [round, ...previous.filter(item => item.id !== round.id)].slice(0, 20));
    void refreshWallet();
  }, [refreshWallet]);

  // Página recarregada no meio do voo: retoma pelo relógio do servidor.
  const resume = initial.active !== null;
  useEffect(() => {
    if (!resume) return;
    let active = true;
    void managementRequest("/aviador", aviadorStateSchema).then(state => {
      if (!active) return;
      setHistory(state.history);
      if (state.active) setFlight(takeOff(state.active));
    }, () => {});
    return () => { active = false; };
  }, [resume]);

  useEffect(() => {
    if (!flyingId) return;
    let active = true;
    void (async () => {
      while (active) {
        try {
          const round = await managementRequest(`/aviador/rounds/${flyingId}`, aviadorRoundSchema);
          if (active) land(round);
          if (round.status !== "flying") return;
        } catch { await new Promise(resolve => setTimeout(resolve, 1500)); }
      }
    })();
    return () => { active = false; };
  }, [flyingId, land]);

  useEffect(() => {
    onFrame.current = multiplier => {
      if (cashLabel.current && flying) cashLabel.current.textContent = formatBalance.format(aviadorPayout(flying.stake, multiplier));
    };
  }, [flying]);

  const finished = flight !== null && !flying;
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(() => setFlight(null), resultMs);
    return () => clearTimeout(timer);
  }, [finished, flight]);

  async function bet() {
    if (pending || flying) return;
    const autoTarget = automatic ? parseMultiplier(target) : null;
    if (automatic && autoTarget === null) return void toast.error("Informe o saque automático como 2,00.");
    // Repetir depois de uma falha de rede reaproveita o pedido e não cobra duas vezes.
    const key = `${stake}:${autoTarget}`;
    if (request.current?.key !== key) request.current = { key, id: randomUUID() };
    const input = aviadorBetSchema.safeParse({ requestId: request.current.id, stake, autoTarget });
    if (!input.success) return void toast.error(input.error.issues[0].message);
    setPending(true);
    try {
      const round = await managementRequest("/aviador/rounds", aviadorRoundSchema, "POST", input.data);
      request.current = null;
      if (round.status === "flying") { setFlight(takeOff(round)); void refreshWallet(); }
      else land(round);
    } catch (error) { toast.error(message(error)); }
    finally { setPending(false); }
  }
  async function cashOut() {
    if (pending || !flying) return;
    setPending(true);
    try { land(await managementRequest(`/aviador/rounds/${flying.id}/cashout`, aviadorRoundSchema, "POST", {})); }
    catch (error) { toast.error(message(error)); }
    finally { setPending(false); }
  }

  const result = flight?.round;
  return <div className="grid content-start items-start gap-4 xl:grid-cols-[21rem_minmax(0,1fr)]">
    <div className="grid min-w-0 gap-4 xl:order-last">
      <ul className="flex min-h-7 gap-2 overflow-x-auto" aria-label="Últimas quedas">
        {history.map(round => round.status !== "flying" && <li key={round.id} className={cn("shrink-0 rounded-full bg-contrast/6 px-3 py-1.5 text-xs font-semibold tabular-nums", crashTone(round.crash))}>{formatMultiplier(round.crash)}</li>)}
      </ul>
      <AviadorBoard flight={flight} onFrame={onFrame} />
      <p className="sr-only" role="status">{result?.status === "crashed" ? `Se fudeu em ${formatMultiplier(result.crash)}.`
        : result?.status === "cashed" ? `Você sacou ${result.payout} Croins em ${formatMultiplier(result.cashout)}.` : flying ? "Avião no ar." : ""}</p>
      <Card className="grid items-end gap-4 md:grid-cols-2">
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Modo de saque">
            <Button variant={automatic ? "ghost" : "secondary"} aria-pressed={!automatic} disabled={!!flying} onClick={() => setAutomatic(false)}>Aposta</Button>
            <Button variant={automatic ? "secondary" : "ghost"} aria-pressed={automatic} disabled={!!flying} onClick={() => setAutomatic(true)}>Automático</Button>
          </div>
          {automatic && <Field>Sacar sozinho em<Input inputMode="decimal" autoComplete="off" value={target} disabled={!!flying} onChange={event => setTarget(event.target.value)} /></Field>}
          <BetInput value={stake} onValueChange={setChosenStake} presets={economy?.suggestedBets ?? []} max={maxStake} disabled={!!flying || pending} />
        </div>
        {flying
          ? <Button className="h-24 flex-col gap-1 bg-flip-amber bg-none text-xl text-black" aria-label="Sacar agora" onClick={cashOut} disabled={pending}>
            Sacar<span className="flex items-center gap-1.5 tabular-nums"><CroinIcon size={20} /><span ref={cashLabel}>{formatBalance.format(flying.stake)}</span></span>
          </Button>
          : <Button className="h-24 flex-col gap-1 bg-tertiary text-xl" onClick={bet} disabled={pending || balance < stake}>
            {balance < stake ? "Sem Croins" : "Apostar"}<span className="flex items-center gap-1.5 tabular-nums"><CroinIcon size={20} />{formatBalance.format(stake)}</span>
          </Button>}
      </Card>
    </div>
    <Card className="grid gap-3">
      <Heading className="text-lg">Seus voos</Heading>
      {!history.length ? <p className="text-sm text-muted">Nenhum voo ainda. A casa está esperando.</p>
        : <ul className="grid max-h-[32rem] gap-2 overflow-y-auto" data-lenis-prevent>{history.map(round => <li key={round.id} className="grid grid-cols-3 items-center rounded-lg bg-contrast/6 px-3 py-2 text-sm tabular-nums">
          <span className="flex items-center gap-1.5"><CroinIcon />{formatBalance.format(round.stake)}</span>
          <span className="text-center text-muted">{round.status === "cashed" ? formatMultiplier(round.cashout) : "Caiu"}</span>
          <span className={cn("text-right font-semibold", net(round) < 0 ? "text-brand" : "text-tertiary")}>{signed(net(round))}</span>
        </li>)}</ul>}
      <p className="text-xs text-muted">Retorno teórico de 96%. O prêmio é arredondado para baixo em Croins inteiros.</p>
    </Card>
  </div>;
}
