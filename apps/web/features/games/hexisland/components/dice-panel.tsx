"use client";

import { Dices } from "lucide-react";
import type { GameView } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useGameSidebar } from "../../game-table-layout";
import { Die } from "../skins/svg";

type RollProps = {
  dice: GameView["dice"];
  onRoll?: () => void;
  canRoll: boolean;
};

function RollButton({ onRoll, canRoll, className }: Omit<RollProps, "dice"> & { className?: string }) {
  if (!onRoll) return null;
  return <Button className={className} disabled={!canRoll} onClick={onRoll}>
    <Dices aria-hidden="true" />Rolar dados
  </Button>;
}

export function DicePanel({ dice, roller, onRoll, canRoll }: RollProps & { roller: string | undefined }) {
  const { pinned } = useGameSidebar();
  if (!pinned) return null;

  return <Card role="region" aria-label="Dados" className="hidden justify-items-center gap-2 p-3 @3xl/game-table:grid">
    <div className="flex items-center gap-2" role="img" aria-label={dice ? `Dados: ${dice[0]} e ${dice[1]}` : "Dados ainda não rolados"}>
      {(dice ?? [null, null]).map((value, index) => (
        <div key={index} aria-hidden="true" className="grid size-16 place-items-center rounded-2xl bg-contrast/5 text-2xl font-semibold text-muted">
          {value === null ? "?" : <Die value={value} size={64} />}
        </div>
      ))}

      <strong className="block text-3xl tabular-nums ml-2">{dice ? dice[0] + dice[1] : "–"}</strong>
    </div>
    <div aria-live="polite" className="text-center leading-tight">
      <span className="text-xs text-muted">
        {dice ? roller ? `Rolagem de ${roller}` : "Resultado da rolagem" : "Aguardando a rolagem"}
      </span>
    </div>
    <RollButton onRoll={onRoll} canRoll={canRoll} className="mt-1 w-full" />
  </Card>;
}

export function CompactDice({ dice }: Pick<RollProps, "dice">) {
  if (!dice) return null;
  const [first, second] = dice;
  return <span className="inline-flex items-center gap-1.5" role="img" aria-label={`Dados: ${first} + ${second} = ${first + second}`}>
    <Die value={first} size={26} /><Die value={second} size={26} />
    <b className="text-sm tabular-nums">{first + second}</b>
  </span>;
}

export function DockDice({ dice, onRoll, canRoll }: RollProps) {
  const { pinned } = useGameSidebar();
  if (!dice && !onRoll) return null;
  return <div className={pinned ? "flex items-center gap-2 @3xl/game-table:hidden" : "flex items-center gap-2"}>
    <CompactDice dice={dice} />
    <RollButton onRoll={onRoll} canRoll={canRoll} />
  </div>;
}
