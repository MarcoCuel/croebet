"use client";

import { useEffect, useState } from "react";
import type { SocialView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { GameActionBar } from "../game-action-bar";
import type { GameTableProps } from "../game-module";

export function SpyfallDesk({ state, seat, busy, play, sharedDevice = false }: {
  sharedDevice?: boolean;
  state: SocialView; seat?: number; busy: boolean; play?: GameTableProps["play"];
}) {
  const info = state.investigation!;
  const [hidden, setHidden] = useState(false);
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [suspects, setSuspects] = useState<number[]>([]);
  const [selection, setSelection] = useState("");
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [clock, setClock] = useState({ server: info.serverNow, local: 0 });
  useEffect(() => {
    const local = Date.now();
    const update = () => setClock({ server: info.serverNow + Date.now() - local, local });
    const initial = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 250);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); };
  }, [info.serverNow]);
  const remaining = state.deadline === null ? info.remaining : Math.max(0, state.deadline - clock.server);
  const seconds = Math.ceil(remaining / 1000);
  const choices = play && seat !== undefined ? state.choices : [];
  const send = (key: string) => {
    if (!busy && seat !== undefined && choices.some(choice => choice.key === key)) {
      void play?.({ type: "social-choice", game: "spyfall", seat, key });
      setSelection(""); setConfirmation(null);
    }
  };
  const groups = [
    { prefix: "accuse:", label: "Acusar jogador", action: "Acusar" },
    { prefix: "guess:", label: "Adivinhar local", action: "Confirmar palpite" },
  ];
  return <>
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">{state.heading}</h2><p className="text-sm text-muted">Rodada {state.round} de {info.totalRounds}</p></div>
        <div className="text-right"><p role="timer" aria-label="Tempo restante" className="text-3xl font-semibold tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</p><p className="text-xs text-muted">{state.phase === "vote" ? "Pausado para votação" : info.paused ? "Pausado" : state.phase === "discuss" ? "Conversem pelo Discord" : "Relógio encerrado"}</p></div>
      </div>
      {info.expanded && <p className="text-xs text-muted">Expandido Croebet: espiões aliados se conhecem. A investigação continua até os dois saírem; um acerto ou a condenação de um inocente dá vitória à dupla. Exige unanimidade dos ativos, exceto o acusado.</p>}
      {state.board.slice(1).map(line => <p key={line} className="text-sm">{line}</p>)}
      {state.phase === "vote" && <p role="status">{info.submitted.length} de {info.eligible} votos confirmados. Escolhas secretas até a resolução.</p>}
      {seat !== undefined && state.notes.length > 0 && <div className="rounded-lg bg-contrast/6 p-3" aria-label="Sua identidade">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted">Sua identidade · somente você</p><Button variant="flat" onClick={() => setHidden(value => !value)}>{hidden ? "Revelar identidade" : "Esconder identidade"}</Button></div>
        {!hidden && state.notes.map(note => <p className="font-semibold" key={note}>{note}</p>)}
      </div>}
    </Card>
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Locais possíveis</h3>{!sharedDevice && <Button variant="flat" onClick={() => setMarks({})}>Limpar marcações</Button>}</div>
      <p className="text-xs text-muted">{sharedDevice ? "Locais para consulta de todos neste aparelho." : "Anotações privadas nesta aba. Clique para alternar: normal, possível, descartado. Reiniciam a cada rodada."}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {state.locations.map(location => {
          const mark = marks[location] ?? 0;
          return <Button disabled={sharedDevice} key={location} variant={mark === 1 ? "secondary" : "flat"} aria-label={`${location}: ${["normal", "possível", "descartado"][mark]}`} onClick={() => setMarks(current => ({ ...current, [location]: (mark + 1) % 3 }))} className={`h-auto min-h-11 whitespace-normal text-sm ${mark === 2 ? "text-muted line-through opacity-60" : ""}`}>{mark === 1 && "✓ "}{location}</Button>;
        })}
      </div>
      {!sharedDevice && seat !== undefined && <details><summary className="cursor-pointer text-sm">Suspeitas privadas</summary><div className="mt-2 flex flex-wrap gap-2">{state.players.map((player, index) => index !== seat && <Button variant={suspects.includes(index) ? "secondary" : "flat"} aria-pressed={suspects.includes(index)} key={index} onClick={() => setSuspects(current => current.includes(index) ? current.filter(value => value !== index) : [...current, index])}>{player.name}</Button>)}</div></details>}
    </Card>
    {play && <GameActionBar contained status={state.phase === "final" ? `Acusação final: ${state.players[state.turn].name}` : state.phase === "vote" ? "Votação simultânea" : "Conversa livre"}>
      <div className="flex flex-wrap justify-center gap-2">
        {choices.filter(choice => !choice.key.startsWith("accuse:") && !choice.key.startsWith("guess:")).map(choice => <Button variant="secondary" key={choice.key} disabled={busy} onClick={() => send(choice.key)}>{choice.label}</Button>)}
        {groups.map(group => {
          const options = choices.filter(choice => choice.key.startsWith(group.prefix));
          if (!options.length) return null;
          const selected = options.find(choice => choice.key === selection);
          return <div className="flex min-w-0 max-w-full gap-2" key={group.prefix}><Select aria-label={group.label} disabled={busy} value={selected?.key ?? ""} onChange={event => setSelection(event.target.value)}><option value="">{group.label}</option>{options.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</Select><Button disabled={busy || !selected} onClick={() => { if (selected) { if (group.prefix === "guess:") setConfirmation(selected.key); else send(selected.key); } }}>{group.action}</Button></div>;
        })}
      </div>
    </GameActionBar>}
    <Dialog open={confirmation !== null} onOpenChange={open => { if (!open) setConfirmation(null); }}><DialogContent aria-describedby={undefined}><DialogTitle>Confirmar palpite?</DialogTitle><p className="text-sm">{choices.find(choice => choice.key === confirmation)?.label}. Se errar, você sai da rodada. No Clássico, os investigadores vencem.</p><div className="flex gap-2"><Button variant="secondary" onClick={() => setConfirmation(null)}>Cancelar</Button><Button disabled={busy || !choices.some(choice => choice.key === confirmation)} onClick={() => { if (confirmation) send(confirmation); }}>Confirmar palpite</Button></div></DialogContent></Dialog>
  </>;
}
