"use client";

import { useEffect, useState } from "react";
import { ChevronDown, CircleHelp } from "lucide-react";
import {
  spyfallInfiltrators, spyfallScore, spyfallViewSchema, signalNames,
  type SpyfallAction, type SpyfallView,
} from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { playerProfile } from "../player-name";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { GameActionBar, GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { useGameActionBar } from "../use-game-action-bar";
import { GameOptionButton } from "../game-option-button";
import { GameControls } from "../game-controls";
import { GameTableLayout } from "../game-table-layout";
import { CancellationNotice } from "../match-cancellation";
import type { GamePresentation, GameTableProps } from "../game-module";

function PhaseClock({ deadline }: { deadline: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const initial = window.setTimeout(update, 0);
    const timer = window.setInterval(update, 250);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, []);
  if (now === null) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className="shrink-0 text-sm text-muted tabular-nums" role="timer" aria-label="Tempo restante">
    {seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Encerrando…"}
  </span>;
}

function Rules({ infiltrators }: { infiltrators: number }) {
  return <Dialog>
    <DialogTrigger asChild><GameOptionButton><CircleHelp className="size-4" aria-hidden="true" />Como jogar</GameOptionButton></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="w-[min(32rem,calc(100%-2rem))]">
      <DialogTitle>Como jogar Spyfall</DialogTitle>
      <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm text-muted">
        <li>Você joga pela equipe da estação ou pelos infiltrados. Só a equipe recebe o protocolo com os dois sinais válidos de cada transmissão.</li>
        <li>Envie um sinal por transmissão. Cada pessoa pode usar cada sinal uma vez na partida. As escolhas aparecem juntas quando a etapa termina.</li>
        <li>A equipe ganha 1 ponto quando recebe sinais válidos suficientes. Se a transmissão falhar, o ponto vai para os infiltrados. Um sinal ausente conta como inválido.</li>
        <li>Depois da terceira transmissão, vote em outra pessoa ou se abstenha. O limite de detenção nesta sala é {infiltrators}. Um grupo empatado só é detido se houver vagas para todos.</li>
        <li>A equipe ganha 2 pontos se detiver todos os infiltrados. Caso um escape, eles ganham os 2 pontos. Vence quem somar mais pontos.</li>
      </ol>
    </DialogContent>
  </Dialog>;
}

function SpyfallActions({ state, participants, busy, play }: {
  state: SpyfallView;
  participants: Parameters<typeof playerProfile>[0];
  busy: boolean;
  play: GameTableProps["play"];
}) {
  const [selection, setSelection] = useState<{ phase: string; value: string }>();
  const phase = `${state.stage}:${state.round}`;
  const selected = selection?.phase === phase ? selection.value : "";
  const ballot = state.stage === "ballot";
  const key = (action: SpyfallAction) => action.type === "signal-send" ? action.signal : String(action.target);
  const action = state.legalActions.find(action => key(action) === selected);
  const voteName = (target: number | null) => target === null ? "Abster-se" : state.players[target].name;
  const voteLabel = (target: number | null) => target === null ? voteName(target)
    : <GameActionPlayer profile={playerProfile(participants, target, voteName(target))} />;
  const choose = (value: string) => setSelection({ phase, value });
  const submit = () => { if (action && !busy) void play(action); };
  const settings = useGameActionBar("spyfall", [
    { id: "signal", label: "Enviar sinal", run: !ballot && action && !busy ? submit : undefined },
    { id: "vote", label: "Registrar voto", run: ballot && action && !busy ? submit : undefined },
  ]);
  const status = state.legalActions.length > 0
    ? (ballot ? "Escolha seu voto." : "Escolha um sinal.")
    : (state.briefing ? "Aguardando a próxima etapa." : "Você está assistindo à partida.");
  return <GameActionBar contained status={status} settings={settings}>
    {state.legalActions.length > 0 && (
      <form className="flex min-w-0 flex-wrap items-center justify-center gap-2" onSubmit={event => { event.preventDefault(); submit(); }}>
        {ballot ? <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="secondary" size="sm" className="min-h-8 w-36 justify-between" disabled={busy}
              aria-label={action?.type === "signal-vote" ? `Escolha do voto: ${voteName(action.target)}` : "Escolha do voto"}>
              {action?.type === "signal-vote" ? voteLabel(action.target) : "Selecione um jogador"}
              <ChevronDown className="size-3 shrink-0" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent aria-label="Escolha do voto">
            <DropdownMenuRadioGroup value={selected} onValueChange={choose}>
              {state.legalActions.map(option => option.type === "signal-vote" &&
                <DropdownMenuRadioItem key={key(option)} value={key(option)} textValue={voteName(option.target)}>
                  {voteLabel(option.target)}
                </DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu> : <Select aria-label="Escolha do sinal" className="min-h-8 w-36 py-1.5 text-xs" value={selected} disabled={busy}
          onChange={event => choose(event.target.value)}>
          <option value="">Selecione um sinal</option>
          {state.legalActions.map(option => option.type === "signal-send" &&
            <option key={key(option)} value={key(option)}>{signalNames[option.signal]}</option>)}
        </Select>}
        <GameShortcutButton type="submit" className="bg-tertiary text-white" disabled={busy || !action}
          label={ballot ? "Registrar voto" : "Enviar sinal"} shortcut={settings.shortcuts[ballot ? 1 : 0].key} />
      </form>
    )}
  </GameActionBar>;
}

export function SpyfallBoard({ state, participants, busy = false, play }: {
  state: SpyfallView;
  participants: readonly { seat: number; username?: string; avatarUrl: string | null }[];
  busy?: boolean;
  play?: GameTableProps["play"];
}) {
  const { verdict, reports, briefing } = state;
  const playing = !!play;
  const infiltrators = spyfallInfiltrators(state.mode, state.players.length);
  const title = state.stage === "result" ? "Placar final" : state.stage === "ballot" ? "Votação secreta" : `Transmissão ${state.round} de 3`;
  return <div className="grid min-w-0 gap-4" data-testid="spyfall-table">
    <Card asChild className="grid gap-4">
      <section aria-label={title}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">{title}</h2>
          {playing && state.deadline !== null && <PhaseClock deadline={state.deadline} />}
        </div>
        {playing && <p className="text-sm text-muted">
          {state.stage === "signal" ? `${state.players.length - infiltrators} sinais válidos para entregar.` : `Até ${infiltrators} ${infiltrators === 1 ? "detenção" : "detenções"}.`}
          {" "}{state.submissions.length}/{state.players.length} confirmados.
        </p>}
        {playing && briefing && <div className="grid gap-2 rounded-lg bg-contrast/6 p-3">
          <h3 className="text-sm font-medium">{briefing.faction === "crew" ? "Equipe da estação" : "Você é infiltrado"}</h3>
          {briefing.protocol && <dl className="grid gap-2 text-sm sm:grid-cols-3">
            {briefing.protocol.map((pair, index) => <div key={index}>
              <dt className="text-xs text-muted">Transmissão {index + 1}</dt>
              <dd>{pair.map(signal => signalNames[signal]).join(" ou ")}</dd>
            </div>)}
          </dl>}
        </div>}
        {verdict && <p className="text-sm">
          <strong>{verdict.winningFaction === "crew" ? "Equipe da estação venceu." : "Infiltrados venceram."}</strong>
          {" "}Equipe {verdict.crew} × {verdict.infiltrators} Infiltrados
        </p>}
      </section>
    </Card>
    {play && <SpyfallActions state={state} participants={participants} busy={busy} play={play} />}
    <Card asChild className="grid gap-3">
      <section aria-label="Participantes e sinais">
        <h2 className="text-sm font-semibold">Participantes</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {state.players.map((player, seat) => {
            const profile = playerProfile(participants, seat, player.name);
            return <li key={seat} className="flex gap-3 rounded-lg bg-contrast/6 p-2">
            <ProfileLink profile={profile} className="shrink-0" aria-label={player.name}><ProfileAvatar profile={profile} className="size-9" /></ProfileLink>
            <div className="min-w-0">
              <span className="block break-words text-sm font-medium"><ProfileLink profile={profile}>{player.name}</ProfileLink>{player.kind === "normal" && " · Bot"}</span>
              {reports.length > 0 && <span className="text-xs text-muted">{reports.map(report => {
                const signal = report.signals[seat];
                return signal ? signalNames[signal] : "Ausente";
              }).join(" · ")}</span>}
              {verdict && <span className="block text-xs text-muted">{verdict.votes[seat]} {verdict.votes[seat] === 1 ? "voto" : "votos"}{verdict.detained.includes(seat) && " · Detido"}</span>}
            </div>
          </li>; })}
        </ul>
      </section>
    </Card>
  </div>;
}

function Table({ game, room, busy, controls, exit, play, replayControls, resultControl, audio }: GameTableProps) {
  const state = spyfallViewSchema.parse(room.state);
  const mode = state.mode === "extended" ? "Expandido" : "Clássico";
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span><Badge variant="secondary">{mode}</Badge><Badge>Desenvolvimento</Badge></>;
  const infiltrators = spyfallInfiltrators(state.mode, state.players.length);
  const tableControls = <GameControls audio={audio} developmentControls={controls} exit={exit}><Rules infiltrators={infiltrators} /></GameControls>;
  return <GameTableLayout history={state.log.map(message => ({ message }))}>
    <div className="grid min-w-0 gap-4">
      <CancellationNotice match={room} />
      <MatchHeader identity={identity} controls={tableControls}>
        <div className="flex flex-wrap items-center gap-2">{identity}{tableControls}</div>
      </MatchHeader>
      {replayControls && <GameActionBar contained wide>{replayControls}</GameActionBar>}
      <SpyfallBoard state={state} participants={room.participants} busy={busy} play={room.status === "playing" && !replayControls ? play : undefined} />
      {resultControl && <GameActionBar contained>{resultControl}</GameActionBar>}
    </div>
  </GameTableLayout>;
}

export const presentation: GamePresentation = {
  managesLive: false,
  Table,
  result: room => {
    const { round, players, verdict } = spyfallViewSchema.parse(room.state);
    return {
      round, scoreLabel: "pts",
      players: players.map((player, seat) => {
        const winner = verdict?.winners.includes(seat) ?? false;
        const score = spyfallScore(verdict, seat);
        return { name: player.name, seat, score, winner };
      }),
    };
  },
};
