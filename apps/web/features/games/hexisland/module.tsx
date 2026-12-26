"use client";

import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";
import { Box, Crown, Hand, Layers, Route, Swords } from "lucide-react";
import { generateBoard, hexislandActionSchema, hexislandViewSchema, type ActionInput, type DevCard, type GameView } from "@croebet/shared/hexisland";
import { toast } from "sonner";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import { GameControls } from "../game-controls";
import { GameOptionButton } from "../game-option-button";
import { GamePlayersPanel, GamePlayerRow } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import type { GameTableProps } from "../game-module";
import { HexislandActionButtons } from "./components/action-bar";
import { DevCardsPanel } from "./components/dev-cards";
import { CompactDice, DicePanel, DockDice } from "./components/dice-panel";
import { BankTradeDialog, DiscardDialog, PickResourceDialog, StealDialog, TradeDialog } from "./components/dialogs";
import { BankPanel, HandBar } from "./components/hand-bar";
import { TradeOffer } from "./components/trade-offer";
import { hexislandHistory } from "./history";
import { Board3DBoundary } from "./renderers/board-3d-boundary";
import { SvgBoard } from "./renderers/svg/svg-board";
import { classicSkin } from "./skins/classic";
import { getCapabilities, getInteraction, isMyTurn, type BuildMode } from "./ui/interaction";

const ThreeBoard = lazy(() => import("./renderers/three/three-board"));

type Dialog = "trade" | "bank" | "yearOfPlenty" | "monopoly";

function statusLine(view: GameView) {
  const name = view.players[view.turn]?.name ?? "";
  const mine = isMyTurn(view);
  switch (view.phase.type) {
    case "setup": return mine ? "Sua vez na preparação" : `Preparação · vez de ${name}`;
    case "roll": return mine ? "Sua vez de rolar os dados" : `${name} vai rolar os dados`;
    case "discard": return "Descarte obrigatório";
    case "moveRobber": return mine ? "Mova o ladrão" : `${name} vai mover o ladrão`;
    case "steal": return mine ? "Escolha de quem roubar" : `${name} vai roubar uma carta`;
    case "roadBuilding": return mine ? "Construa as estradas gratuitas" : `${name} está construindo estradas`;
    case "main": return mine ? "Sua vez" : `Vez de ${name}`;
    case "finished": return "Fim de jogo";
  }
}

export default function HexislandTable(props: GameTableProps) {
  const { room, replayControls } = props;
  const state = hexislandViewSchema.parse(room.state);
  const shared = !replayControls && room.casual && room.controlledSeats && room.controlledSeats.length > 1;
  return <HexislandTableView key={shared ? state.viewer ?? "public" : "table"} {...props} shared={!!shared} />;
}

function HexislandTableView({ game, room, controls, exit, busy, play, audio, replayControls, resultControl, shared }: GameTableProps & { shared: boolean }) {
  const tableRef = useRef<HTMLDivElement>(null);
  const projected = hexislandViewSchema.parse(room.state);
  const [handRevealed, setHandRevealed] = useState(false);
  const handoff = shared && projected.viewer !== null && !handRevealed;
  const playerName = projected.players.find(player => player.id === projected.viewer)?.name;
  const state = handoff ? { ...projected, viewer: null, decision: null, players: projected.players.map(player => ({
    ...player, resources: null, devCards: null, devCardsNew: null,
  })) } : projected;
  const board = useMemo(() => generateBoard(state.boardSeed), [state.boardSeed]);
  const view = { ...state, board };
  const [selection, setSelection] = useState<{ version: number; mode: BuildMode }>();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [show3D, setShow3D] = useState(false);
  const returnTo2D = useCallback(() => {
    setShow3D(false);
    toast.error("O navegador não conseguiu abrir o tabuleiro 3D. A mesa voltou ao 2D.", { id: "hexisland-board-3d" });
  }, []);
  function toggleBoardRenderer() {
    if (show3D) {
      setShow3D(false);
      return;
    }
    try {
      const context = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance" });
      if (context && !context.isContextLost()) {
        context.getExtension("WEBGL_lose_context")?.loseContext();
        setShow3D(true);
        return;
      }
    } catch {
      // Some browsers throw when WebGL is disabled.
    }
    returnTo2D();
  }

  const mode = selection?.version === state.version ? selection.mode : null;
  const active = room.status === "playing" && !replayControls && state.viewer !== null;
  const interactive = active && !busy;
  const interaction = interactive ? getInteraction(view, mode) : { kind: null, legal: [], hint: null };
  const caps = getCapabilities({ ...view, viewer: interactive ? state.viewer : null });
  const discard = active && state.viewer !== null && state.phase.type === "discard" ? state.phase.pending[state.viewer] : undefined;
  const act = (move: ActionInput, window?: number) => {
    if (!interactive) return;
    void play(hexislandActionSchema.parse({ type: "hexisland-move", move, window }), room.casual && state.viewer !== null ? Number(state.viewer) : undefined);
  };
  const submit = (move: ActionInput) => {
    act(move);
    setDialog(null);
  };
  const pick = (id: string) => {
    switch (interaction.kind) {
      case "settlement": return act({ type: "buildSettlement", vertex: id });
      case "city": return act({ type: "buildCity", vertex: id });
      case "road": return act({ type: "buildRoad", edge: id });
      case "robber": return act({ type: "moveRobber", hex: id });
    }
  };
  const playDev = (card: DevCard) => {
    if (card === "knight") act({ type: "playKnight" });
    if (card === "roadBuilding") act({ type: "playRoadBuilding" });
    if (card === "yearOfPlenty" || card === "monopoly") setDialog(card);
  };
  const players = <GamePlayersPanel>{state.players.map((player, seat) => {
    const person = room.participants.find(participant => participant.seat === seat);
    const color = classicSkin.playerColors[seat]!;
    return <GamePlayerRow key={player.id} seat={seat} current={room.status === "playing" && state.turn === seat}
      profile={{ name: player.name, username: person?.username || undefined, avatarUrl: person?.avatarUrl, equippedHatUrl: person?.equippedHatUrl }}
      bot={player.kind === "normal"}
      avatarBadge={<span title={color.name} className="block size-3 rounded-full border" style={{ background: color.fill, borderColor: color.stroke }} />}
      detail={<span className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1" title="Recursos"><Hand className="size-3" />{player.resourceCount}</span>
        <span className="inline-flex items-center gap-1" title="Cartas de desenvolvimento"><Layers className="size-3" />{player.devCardCount}</span>
        <span className="inline-flex items-center gap-1" title="Cavaleiros jogados"><Swords className="size-3" />{player.knightsPlayed}</span>
        {state.longestRoad.owner === player.id && <span className="inline-flex items-center gap-1" title="Estrada mais longa"><Route className="size-3" />{state.longestRoad.length}</span>}
        {state.largestArmy.owner === player.id && <span className="inline-flex items-center gap-1" title="Maior exército"><Swords className="size-3" />{state.largestArmy.size}</span>}
      </span>}
      summary={<span className="inline-flex items-center gap-1 text-sm tabular-nums" title="Pontos de vitória"><Crown className="size-3.5" />{player.publicPoints}</span>} />;
  })}</GamePlayersPanel>;
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>
    {room.development && <Badge>Dev</Badge>}{room.casual && <Badge>Casual</Badge>}</>;
  const headerControls = <GameControls audio={audio} developmentControls={controls} exit={exit}>
    <GameOptionButton aria-pressed={show3D} onClick={toggleBoardRenderer}>
      <Box aria-hidden="true" />
      {show3D ? "Usar tabuleiro 2D" : "Usar tabuleiro 3D"}
    </GameOptionButton>
  </GameControls>;
  const live = room.status === "playing" && !replayControls;
  const ownTurn = active && isMyTurn(view);
  const onRoll = ownTurn && state.phase.type === "roll" ? () => act({ type: "rollDice" }) : undefined;
  const status = room.status === "abandoned" ? "Partida encerrada" : handoff ? `Passe o aparelho para ${playerName}` : shared && playerName ? `${playerName} · ${interaction.hint ?? statusLine(view)}` : interaction.hint ?? statusLine(view);

  return <GameTableLayout
    history={hexislandHistory(state, room.participants)}
    leftAside={<div className="space-y-3">
      {live && <DicePanel dice={state.dice} roller={state.players[state.turn]?.name} onRoll={onRoll} canRoll={caps.canRoll} />}
      {active && <DevCardsPanel view={view} caps={caps} onPlay={playDev} />}
      <BankPanel view={view} />
    </div>}
    leftAsideLabel={active ? "Espiar suas cartas e banco" : "Espiar banco"}
    asideLabel="Espiar jogadores e ofertas"
    aside={<div className="space-y-3">
      {players}
      <TradeOffer view={view} busy={!interactive} onRespond={accept => act({ type: "respondTrade", accept }, state.trade?.id)}
        onConfirm={withId => act({ type: "confirmTrade", with: withId })} onCancel={() => act({ type: "cancelTrade" })} />
    </div>}>
    <div ref={tableRef} className={cn("grid gap-3", live && "@container [--hexisland-dock:calc(var(--game-action-height,3rem)+max(1rem,env(safe-area-inset-bottom)))] pb-(--hexisland-dock)",
      active ? "[--hexisland-hand:5rem]" : "[--hexisland-hand:0px]")}>
      <MatchHeader identity={identity} controls={headerControls}>
        <div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div>
      </MatchHeader>
      <div className={cn("mx-auto w-full", live
        ? "h-[max(10rem,min(94cqw,calc(100dvh-var(--header-height)-var(--hexisland-dock)-var(--hexisland-hand)-0.75rem)))]"
        : "aspect-[1.06] max-w-[min(65dvh,53rem)]")}>
        {show3D ? <Board3DBoundary onUnavailable={returnTo2D}>
          <Suspense fallback={<p role="status" className="grid h-full place-items-center text-sm text-muted">Carregando tabuleiro 3D…</p>}>
            <ThreeBoard view={view} skin={classicSkin} interaction={interaction} onPick={pick} onUnavailable={returnTo2D} />
          </Suspense>
        </Board3DBoundary> : <SvgBoard view={view} skin={classicSkin} interaction={interaction} onPick={pick} />}
      </div>
      {active && <HandBar view={view} />}
      {live && <GameActionBar anchor={tableRef} reserveSpace inlineStatus status={status}>
        {handoff && <Button onClick={() => setHandRevealed(true)}>Mostrar mão de {playerName}</Button>}
        <DockDice dice={state.dice} onRoll={onRoll} canRoll={caps.canRoll} />
        {ownTurn && <HexislandActionButtons phase={state.phase.type} caps={caps}
          mode={mode} setMode={next => setSelection({ version: state.version, mode: next })}
          onBuyDev={() => act({ type: "buyDevCard" })}
          onEnd={() => act({ type: "endTurn" })} onTrade={() => setDialog("trade")} onBank={() => setDialog("bank")} />}
      </GameActionBar>}
      {(resultControl || replayControls) && <GameActionBar contained>
        {replayControls && <CompactDice dice={state.dice} />}
        {resultControl}{replayControls}
      </GameActionBar>}
    </div>
    {active && dialog === "trade" && <TradeDialog view={view} onClose={() => setDialog(null)}
      onSubmit={(give, want, to) => submit({ type: "offerTrade", give, want, to })} />}
    {active && dialog === "bank" && <BankTradeDialog view={view} onClose={() => setDialog(null)}
      onSubmit={(give, receive) => submit({ type: "bankTrade", give, receive })} />}
    {active && dialog === "yearOfPlenty" && <PickResourceDialog title="Invenção" description="Escolha 2 recursos do banco." count={2}
      onClose={() => setDialog(null)} disabled={resource => view.bank[resource] === 0}
      onSubmit={([first, second]) => { if (first && second) submit({ type: "playYearOfPlenty", resources: [first, second] }); }} />}
    {active && dialog === "monopoly" && <PickResourceDialog title="Monopólio" description="Escolha o recurso a receber dos outros jogadores." count={1}
      onClose={() => setDialog(null)}
      onSubmit={([resource]) => { if (resource) submit({ type: "playMonopoly", resource }); }} />}
    {discard !== undefined && <DiscardDialog key={state.discardWindow} view={view} need={discard} busy={busy}
      onSubmit={resources => act({ type: "discard", resources }, state.discardWindow)} />}
    {active && state.phase.type === "steal" && isMyTurn(view) && <StealDialog view={view} candidates={state.phase.candidates} busy={busy}
      onPick={victim => act({ type: "steal", victim })} />}
  </GameTableLayout>;
}
