"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { RotateCcw, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { LoveTable } from "@/features/games/love-letter/love-table";
import { CoupTable } from "@/features/games/social/coup-table";
import { SoloTable } from "@/features/games/solo/solo-table";
import {
  coupPreview, initialTableScenario, lovePreview, previewPlayer, soloPreview, tablePresets,
  type PreviewGame, type TableScenario,
} from "./scenario";

const publicCardsLabels = {
  coup: "Mostrar influências reveladas",
  solo: "Mostrar carta no descarte",
  "love-letter": "Mostrar descartes dos jogadores",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
    {label}
    {children}
  </label>;
}

function numbers(min: number, max: number, label: (value: number) => ReactNode = value => value) {
  return Array.from({ length: max - min + 1 }, (_, index) => {
    const value = min + index;
    return <option key={value} value={value}>{label(value)}</option>;
  });
}

async function previewOnly() {}

function Preview({ scenario }: { scenario: TableScenario }) {
  const viewerSeat = scenario.view === "player" ? scenario.seat : undefined;
  const state = useMemo(() => {
    switch (scenario.game) {
      case "coup": return coupPreview(scenario);
      case "solo": return soloPreview(scenario);
      case "love-letter": return lovePreview(scenario);
    }
  }, [scenario]);
  const motion = { scope: JSON.stringify(scenario) };

  if ("coup" in state) {
    return <CoupTable state={state} court={state.coup} name="Coup" participants={[]} ownSeat={viewerSeat}
      tableOnly playing busy={false} replaying={false} history={[]} motion={motion} renderPlayers={() => null} />;
  }
  if ("game" in state) {
    return <SoloTable state={state} busy={false} play={previewOnly} viewerSeat={viewerSeat} participants={[]}
      tableOnly version={0} motion={motion} />;
  }
  return <LoveTable state={state} busy={false} play={previewOnly} viewerSeat={viewerSeat} participants={[]}
    tableOnly version={0} motion={motion} />;
}

export function TableLaboratory() {
  const [scenario, setScenario] = useState(initialTableScenario);
  const [configOpen, setConfigOpen] = useState(false);
  const configButton = useRef<HTMLButtonElement>(null);
  const preset = tablePresets[scenario.game];

  function update(patch: Partial<TableScenario>) {
    setScenario(current => {
      const next = { ...current, ...patch };
      next.seat = Math.min(next.seat, next.players - 1);
      next.turn = Math.min(next.turn, next.players - 1);
      return next;
    });
  }

  function chooseGame(game: PreviewGame) {
    const { players, localCards, otherCards, deck } = tablePresets[game];
    update({ game, players: Math.min(scenario.players, players), localCards, otherCards, deck, publicCards: false });
  }

  return <div className="relative min-h-[calc(100dvh-var(--header-height)-2rem)] min-w-0 pb-10">
    <h1 className="sr-only">Laboratório 2D</h1>
    <div className="pointer-events-none sticky top-(--header-height) z-20 h-0">
      <Button ref={configButton} className="pointer-events-auto absolute top-3 right-3" size="icon" variant="secondary"
        aria-label="Configuração da mesa" aria-expanded={configOpen} aria-controls="laboratory-2d-settings"
        onClick={() => setConfigOpen(open => !open)}>
        {configOpen ? <X className="size-4" aria-hidden="true" /> : <Settings2 className="size-4" aria-hidden="true" />}
      </Button>
      {configOpen && <aside id="laboratory-2d-settings" aria-label="Configuração da mesa" data-lenis-prevent
        className="pointer-events-auto absolute top-16 right-3 grid max-h-[calc(100dvh-var(--header-height)-5rem)] w-80 max-w-[calc(100%-1.5rem)] gap-4 overflow-y-auto overscroll-contain rounded-panel border border-contrast/6 bg-background/95 p-4 shadow-lg backdrop-blur-md"
        onKeyDown={event => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.stopPropagation();
          setConfigOpen(false);
          configButton.current?.focus();
        }}>
        <h2 className="font-semibold">Configuração</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Jogo">
            <Select value={scenario.game} onChange={event => chooseGame(event.target.value as PreviewGame)}>
              {Object.entries(tablePresets).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Visão">
            <Select value={scenario.view} onChange={event => update({ view: event.target.value === "player" ? "player" : "spectator" })}>
              <option value="spectator">Espectador</option>
              <option value="player">Jogador</option>
            </Select>
          </Field>
          <Field label="Jogadores">
            <Select value={scenario.players} onChange={event => update({ players: Number(event.target.value) })}>
              {numbers(2, preset.players)}
            </Select>
          </Field>
          {scenario.view === "player" && <Field label="Sua vaga">
            <Select value={scenario.seat} onChange={event => update({ seat: Number(event.target.value) })}>
              {numbers(0, scenario.players - 1, seat => previewPlayer(seat).name)}
            </Select>
          </Field>}
          <Field label="Vez de jogar">
            <Select value={scenario.turn} onChange={event => update({ turn: Number(event.target.value) })}>
              {numbers(0, scenario.players - 1, seat => previewPlayer(seat).name)}
            </Select>
          </Field>
          {scenario.view === "player" && <Field label="Cartas na sua mão">
            <Select value={scenario.localCards} onChange={event => update({ localCards: Number(event.target.value) })}>
              {numbers(0, preset.maxHand)}
            </Select>
          </Field>}
          <Field label={scenario.view === "player" ? "Cartas por adversário" : "Cartas por jogador"}>
            <Select value={scenario.otherCards} onChange={event => update({ otherCards: Number(event.target.value) })}>
              {numbers(0, preset.maxHand)}
            </Select>
          </Field>
          <Field label="Cartas no baralho">
            <Input type="number" min={0} max={108} value={scenario.deck}
              onChange={event => update({ deck: Math.max(0, Math.min(108, Math.trunc(event.target.valueAsNumber || 0))) })} />
          </Field>
        </div>
        <label className="inline-flex items-center gap-2 text-sm">
          <Checkbox checked={scenario.publicCards} onChange={event => update({ publicCards: event.target.checked })} />
          {publicCardsLabels[scenario.game]}
        </label>
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setScenario(initialTableScenario)}>
          <RotateCcw className="size-4" aria-hidden="true" /> Reiniciar cenário
        </Button>
      </aside>}
    </div>
    <Preview scenario={scenario} />
  </div>;
}
