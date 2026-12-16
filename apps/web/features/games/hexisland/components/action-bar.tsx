"use client";

import { ArrowLeftRight, Building2, Dices, Home, Landmark, Layers, Route, SkipForward } from "lucide-react";
import { COSTS, RESOURCES, type GameView, type Resources } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { Die, useSkin } from "../skins/svg";
import type { BuildMode, Capabilities } from "../ui/interaction";

type ActionButtonsProps = {
  phase: GameView["phase"]["type"];
  caps: Capabilities;
  mode: BuildMode;
  setMode: (mode: BuildMode) => void;
  onRoll: () => void;
  onBuyDev: () => void;
  onEnd: () => void;
  onTrade: () => void;
  onBank: () => void;
};

export function HexislandActionButtons({ phase, caps, mode, setMode, onRoll, onBuyDev, onEnd, onTrade, onBank }: ActionButtonsProps) {
  const skin = useSkin();
  const cost = (resources: Partial<Resources>) => RESOURCES
    .filter(resource => resources[resource])
    .map(resource => `${resources[resource]} ${skin.resources[resource].label.toLowerCase()}`)
    .join(" + ");

  const build = (choice: Exclude<BuildMode, null>, label: string, Icon: typeof Route, materials: Partial<Resources>) => (
    <Button size="sm" variant={mode === choice ? "default" : "secondary"} disabled={!caps.canBuy[choice]}
      aria-pressed={mode === choice} title={`${label}: ${cost(materials)}`}
      onClick={() => setMode(mode === choice ? null : choice)}>
      <Icon aria-hidden="true" />{label}
    </Button>
  );

  if (phase === "roll") return <Button size="sm" disabled={!caps.canRoll} onClick={onRoll}>
    <Dices aria-hidden="true" />Rolar dados
  </Button>;
  if (phase !== "main") return null;

  return <>
    {build("road", "Estrada", Route, COSTS.road)}
    {build("settlement", "Povoado", Home, COSTS.settlement)}
    {build("city", "Cidade", Building2, COSTS.city)}
    <Button size="sm" variant="secondary" disabled={!caps.canBuyDev} title={`Carta de desenvolvimento: ${cost(COSTS.devCard)}`} onClick={onBuyDev}>
      <Layers aria-hidden="true" />Comprar carta
    </Button>
    <Button size="sm" variant="secondary" disabled={!caps.canTrade} onClick={onTrade}>
      <ArrowLeftRight aria-hidden="true" />Trocar
    </Button>
    <Button size="sm" variant="secondary" disabled={!caps.canEnd} onClick={onBank}>
      <Landmark aria-hidden="true" />Banco
    </Button>
    <Button size="sm" disabled={!caps.canEnd} onClick={onEnd}>
      <SkipForward aria-hidden="true" />Encerrar turno
    </Button>
  </>;
}

export function HexislandDice({ dice }: { dice: GameView["dice"] }) {
  if (!dice) return null;
  const [first, second] = dice;
  return <span className="inline-flex items-center gap-1.5" role="img" aria-label={`Dados: ${first} + ${second}`}>
    <Die value={first} size={26} /><Die value={second} size={26} />
    <b className="text-sm tabular-nums">{first + second}</b>
  </span>;
}
