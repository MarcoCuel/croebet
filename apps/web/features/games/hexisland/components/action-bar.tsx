"use client";
import { ArrowLeftRight, Building2, Dices, Home, Landmark, Layers, Route, SkipForward } from "lucide-react";
import { COSTS, RESOURCES, type GameView, type Resources } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { Die, useSkin } from "../skins/svg";
import type { BuildMode, Capabilities } from "../ui/interaction";

export interface ActionBarProps {
  view: GameView;
  caps: Capabilities;
  mode: BuildMode;
  setMode: (m: BuildMode) => void;
  onRoll: () => void;
  onBuyDev: () => void;
  onEnd: () => void;
  onTrade: () => void;
  onBank: () => void;
  hint: string | null;
}

export function ActionBar(p: ActionBarProps) {
  const skin = useSkin();
  const cost = (c: Partial<Resources>) => RESOURCES.filter((r) => c[r]).map((r) => `${c[r]} ${skin.resources[r].label.toLowerCase()}`).join(" + ");
  const toggle = (m: Exclude<BuildMode, null>) => p.setMode(p.mode === m ? null : m);
  const build = (m: Exclude<BuildMode, null>, label: string, Icon: typeof Route, c: Partial<Resources>) => (
    <Button
      variant={p.mode === m ? "default" : "outline"} disabled={!p.caps.canBuy[m]} aria-pressed={p.mode === m}
      title={`${label}: ${cost(c)}`} onClick={() => toggle(m)}
    ><Icon className="size-4" />{label}</Button>
  );
  const dice = p.view.dice;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {p.caps.canRoll ? (
          <Button size="lg" className="bg-amber-500 text-black hover:bg-amber-400" onClick={p.onRoll}><Dices className="size-5" />Rolar dados</Button>
        ) : dice ? (
          <span className="inline-flex items-center gap-1.5" aria-label={`Dados: ${dice[0] + dice[1]}`}>
            <Die value={dice[0]} size={34} /><Die value={dice[1]} size={34} /><b className="ml-1 text-lg tabular-nums">{dice[0] + dice[1]}</b>
          </span>
        ) : null}
        {build("road", "Estrada", Route, COSTS.road)}
        {build("settlement", "Povoado", Home, COSTS.settlement)}
        {build("city", "Cidade", Building2, COSTS.city)}
        <Button variant="outline" disabled={!p.caps.canBuyDev} title={`Carta de desenvolvimento: ${cost(COSTS.devCard)}`} onClick={p.onBuyDev}><Layers className="size-4" />Comprar carta</Button>
        <Button variant="outline" disabled={!p.caps.canTrade} onClick={p.onTrade}><ArrowLeftRight className="size-4" />Trocar</Button>
        <Button variant="outline" disabled={!p.caps.canEnd} onClick={p.onBank}><Landmark className="size-4" />Banco</Button>
        <Button variant="secondary" className="ml-auto" disabled={!p.caps.canEnd} onClick={p.onEnd}><SkipForward className="size-4" />Encerrar turno</Button>
      </div>
      <p className="text-muted min-h-5 text-sm" role="status">{p.hint}</p>
    </div>
  );
}
