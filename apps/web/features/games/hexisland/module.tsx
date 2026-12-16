"use client";

import { useMemo, useState } from "react";
import { Crown, Hand, Layers, Route, Swords } from "lucide-react";
import { generateBoard, hexislandActionSchema, hexislandViewSchema, type ActionInput, type DevCard, type GameView } from "@croebet/shared/hexisland";
import { Badge } from "@/components/ui/badge";
import { GameControls } from "../game-controls";
import { GamePlayersPanel, GamePlayerRow } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import type { GamePresentation, GameTableProps } from "../game-module";
import { ActionBar } from "./components/action-bar";
import { DevCardsPanel } from "./components/dev-cards";
import { BankTradeDialog, DiscardDialog, PickResourceDialog, StealDialog, TradeDialog } from "./components/dialogs";
import { BankPanel, HandBar } from "./components/hand-bar";
import { TradeOffer } from "./components/trade-offer";
import { SvgBoard } from "./renderers/svg/svg-board";
import { classicSkin } from "./skins/classic";
import { getCapabilities, getInteraction, isMyTurn, type BuildMode } from "./ui/interaction";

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

function HexislandTable({ game, room, controls, exit, busy, play, audio, replayControls, resultControl }: GameTableProps) {
  const state = hexislandViewSchema.parse(room.state);
  const board = useMemo(() => generateBoard(state.boardSeed), [state.boardSeed]);
  const view = { ...state, board };
  const [selection, setSelection] = useState<{ version: number; mode: BuildMode }>();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const mode = selection?.version === state.version ? selection.mode : null;
  const active = room.status === "playing" && !replayControls && state.viewer !== null;
  const interactive = active && !busy;
  const interaction = interactive ? getInteraction(view, mode) : { kind: null, legal: [], hint: null };
  const caps = getCapabilities({ ...view, viewer: interactive ? state.viewer : null });
  const discard = active && state.viewer !== null && state.phase.type === "discard" ? state.phase.pending[state.viewer] : undefined;
  const act = (move: ActionInput, window?: number) => {
    if (!interactive) return;
    void play(hexislandActionSchema.parse({ type: "hexisland-move", move, window }));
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
      profile={{ name: player.name, username: person?.username || undefined, avatarUrl: person?.avatarUrl }}
      bot={player.kind === "normal"}
      avatarBadge={<span title={color.name} className="block size-3 rounded-full border" style={{ background: color.fill, borderColor: color.stroke }} />}
      detail={<span className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1" title="Recursos"><Hand className="size-3" />{player.resourceCount}</span>
        <span className="inline-flex items-center gap-1" title="Cartas de desenvolvimento"><Layers className="size-3" />{player.devCardCount}</span>
        {state.longestRoad.owner === player.id && <span className="inline-flex items-center gap-1" title="Estrada mais longa"><Route className="size-3" />{state.longestRoad.length}</span>}
        {state.largestArmy.owner === player.id && <span className="inline-flex items-center gap-1" title="Maior exército"><Swords className="size-3" />{state.largestArmy.size}</span>}
      </span>}
      summary={<span className="inline-flex items-center gap-1 text-sm tabular-nums" title="Pontos de vitória"><Crown className="size-3.5" />{player.publicPoints}</span>} />;
  })}</GamePlayersPanel>;
  return <GameTableLayout
    history={state.log.toReversed().map(message => ({ message }))}
    aside={<div className="space-y-3">
      {players}
      <BankPanel view={view} />
      <TradeOffer view={view} busy={!interactive} onRespond={accept => act({ type: "respondTrade", accept }, state.trade?.id)}
        onConfirm={withId => act({ type: "confirmTrade", with: withId })} onCancel={() => act({ type: "cancelTrade" })} />
      {active && <DevCardsPanel view={view} caps={caps} onPlay={playDev} />}
    </div>}
    topContent={<div className="flex flex-wrap items-center gap-2">
      <span data-game-title className="text-sm font-medium">{game.name}</span>
      {room.development && <Badge>Desenvolvimento</Badge>}
      <GameControls audio={audio} developmentControls={controls} exit={exit} />
    </div>}>
    <div className="grid gap-3">
      <p className="text-sm text-muted" aria-live="polite">{replayControls ? "Replay" : room.status === "abandoned" ? "Partida encerrada" : statusLine(view)}</p>
      <div className="mx-auto aspect-[1.06] w-full max-w-[min(80dvh,850px)]">
        <SvgBoard view={view} skin={classicSkin} interaction={interaction} onPick={pick} />
      </div>
      {active && <HandBar view={view} />}
      <ActionBar view={view} caps={caps} mode={mode} setMode={next => setSelection({ version: state.version, mode: next })}
        hint={interaction.hint} onRoll={() => act({ type: "rollDice" })} onBuyDev={() => act({ type: "buyDevCard" })}
        onEnd={() => act({ type: "endTurn" })} onTrade={() => setDialog("trade")} onBank={() => setDialog("bank")} />
      {resultControl}
      {replayControls}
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

export const presentation: GamePresentation = {
  managesLive: false,
  Table: props => <HexislandTable key={props.room.code} {...props} />,
  result(room) {
    const state = hexislandViewSchema.parse(room.state);
    return {
      round: state.round,
      scoreLabel: "pontos",
      players: state.players.map((player, seat) => ({
        seat, name: player.name, score: player.publicPoints, winner: state.winners.includes(seat),
      })),
    };
  },
};
