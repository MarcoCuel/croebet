"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useState, type FormEvent, type ReactNode } from "react";
import { CircleHelp, CircleX, Disc, Trophy } from "lucide-react";
import { gameSettingLabels, getGameDefinition, socialSettings, socialViewSchema, type Choice, type SocialView } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { CroinIcon } from "@/components/shared/croin-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { GameActionBar, GameActionPlayer } from "../game-action-bar";
import { GameOptionButton } from "../game-option-button";
import { GameControls } from "../game-controls";
import { GameTableLayout } from "../game-table-layout";
import type { GamePresentation, GameTableProps } from "../game-module";
import { playerProfile } from "../player-name";
import type { PlayerTargetSelection } from "../player-target-picker";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { CoupCoinCount, CoupTable, formatCoupHistory } from "./coup-table";
import { LoveTokenCount } from "../love-letter/love-scene";
import { PlayerCounter } from "../player-counter";
import { SkullTable, getSkullPlayerColor } from "./skull-table";
import { DixitCard } from "./face";
import { DixitScoreboard, DixitTable } from "./dixit-table";
import { useDixitReveal } from "./dixit-reveal";

const rules = {
  skull: [
    "De 3 a 6 jogadores, com 3 flores e 1 caveira cada. Todos colocam um disco fechado antes de começar os turnos.",
    "Na sua vez, adicione um disco ou inicie um desafio. Sem discos na mão, desafiar é obrigatório. No leilão, aumente o lance ou passe sem poder voltar.",
    "O maior lance revela primeiro toda a própria pilha, do topo para baixo. Depois escolhe livremente os topos das pilhas adversárias.",
    "Complete o desafio sem caveiras para ganhar um ponto. Uma caveira faz você perder um disco secreto: escolha se a caveira era sua; caso contrário a perda é aleatória.",
    "O desafiante inicia a próxima rodada se sobreviver. Se eliminado, começa o dono da caveira; numa autoeliminação, o desafiante escolhe quem começa.",
    "Vence quem completar dois desafios ou for o último jogador com discos.",
  ],
  coup: [
    `Jogue com ${socialSettings.coup.min} a ${socialSettings.coup.max} pessoas. Cada pessoa recebe duas influências dos mesmos cinco personagens.`,
    "O baralho tem 15 cartas para 2 a 6 pessoas, 20 para 7 a 8 e 25 para 9 a 10.",
    "Use Renda, Ajuda externa ou Golpe, ou declare uma ação de personagem. A mesa pode desafiar a influência declarada ou bloquear certas ações.",
    "Quem perde um desafio revela uma influência. Com sete moedas você pode dar um golpe e, a partir de dez, ele é obrigatório.",
    "Vence quem conservar a última influência.",
  ],
  dixit: [
    "O narrador escolhe uma imagem da mão e dá uma pista. Cada adversário envia uma imagem que combina com ela, duas numa mesa de três pessoas.",
    "As imagens são embaralhadas. Adivinhe a do narrador. Se todos ou ninguém acertar, o narrador fica sem pontos; cada adversário recebe dois, além dos bônus por voto.",
    "Vence quem somar mais pontos quando alguém chegar a 30 ou o monte acabar.",
  ],
  "secret-hitler": [
    "O presidente indica o chanceler e a mesa vota no governo. Um governo aprovado promulga uma política a partir de três cartas.",
    "O tabuleiro indica os poderes liberados. Três eleições rejeitadas seguidas promulgam a política do topo do monte.",
    "Liberais vencem com cinco políticas liberais ou se eliminarem Hitler. Fascistas vencem com seis políticas fascistas ou se Hitler for eleito chanceler com três ou mais políticas fascistas promulgadas.",
  ],
} satisfies Record<SocialView["game"], string[]>;

function TableRules({ game, name }: { game: SocialView["game"]; name: string }) {
  return <Dialog>
    <DialogTrigger asChild><GameOptionButton><CircleHelp className="size-4" aria-hidden="true" />Como jogar</GameOptionButton></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="w-[min(32rem,calc(100%-2rem))]">
      <DialogTitle>Como jogar {name}</DialogTitle>
      <p className="mt-3 text-sm text-muted">{socialSettings[game].purpose}</p>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">{rules[game].map(rule => <li key={rule}>{rule}</li>)}</ol>
      {game === "secret-hitler" && <p className="mt-3 text-xs text-muted">
        Jogo original de Goat, Wolf &amp; Cabbage. Adaptação da Croebet sob <a className="underline" href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. <a className="underline" href="https://www.secrethitler.com/">Créditos do original</a>.
      </p>}
    </DialogContent>
  </Dialog>;
}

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
  return <span role="timer" aria-label="Tempo restante" className="shrink-0 text-sm tabular-nums text-muted">
    {seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Encerrando…"}
  </span>;
}

function Players({ state, participants, ownSeat, currentSeat, targeting }: {
  targeting?: PlayerTargetSelection;
  state: SocialView; participants: readonly { seat: number; username?: string; avatarUrl: string | null; equippedHatUrl?: string | null }[]; ownSeat?: number; currentSeat?: number;
}) {
  return <GamePlayersPanel>
    {state.players.map((player, seat) => {
      const skullSeat = state.skull?.seats[seat];
      if (skullSeat) return <GamePlayerRow key={seat} seat={seat} profile={playerProfile(participants,seat,player.name)}
        current={currentSeat === seat} inactive={!player.active} compact targeting={targeting}
        detail={<span className="inline-flex items-center gap-1"><LoveTokenCount tokens={player.score} goal={2}/>
          {!player.active ? <span>Eliminado</span> : state.phase === "bidding" && skullSeat.passed && <span>Passou</span>}
        </span>}
        summary={<PlayerCounter icon={Disc} iconColor={getSkullPlayerColor(seat)} label="discos" className="gap-1 text-xs font-normal text-muted">{skullSeat.remaining}</PlayerCounter>} />;
      const coupSeat = state.coup?.seats[seat];
      return <GamePlayerRow key={seat} seat={seat} profile={playerProfile(participants, seat, player.name)}
        current={currentSeat === seat} inactive={!player.active}
        compact={state.game === "coup" && state.players.length > 6} targeting={targeting}
        bot={!coupSeat && player.kind !== "human"}
        detail={!coupSeat && <>{seat === ownSeat && "Você · "}{player.detail}</>}
        summary={coupSeat ? <CoupCoinCount coins={coupSeat.coins} />
          : state.winners.includes(seat) ? <Trophy aria-label="Venceu" className="size-4 shrink-0 text-tertiary" />
          : !player.active && <CircleX aria-label="Fora da rodada" className="size-4 shrink-0 text-muted" />} />;
    })}
  </GamePlayersPanel>;
}

function TableChoices({ state, seat, busy, play }: { state: SocialView; seat: number; busy: boolean; play: GameTableProps["play"] }) {
  const [message, setMessage] = useState("");
  const textLabel = state.choices.find(choice => choice.input)?.input;
  const cards = state.phase === "vote" ? [] : state.choices.filter(choice => choice.art !== undefined);
  const options = state.choices.filter(choice => choice.art === undefined);
  const submit = (choice: Choice) => {
    if (busy || (choice.input && !message.trim())) return;
    void play({ type: "social-choice", game: state.game, seat, key: choice.key, ...(choice.input ? { text: message.trim() } : {}) });
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (options.length === 1 && options[0].input) submit(options[0]);
  };
  return <form onSubmit={onSubmit} className="grid min-w-0 gap-4" aria-label="Ações da partida">
    {textLabel && <Input aria-label={textLabel} placeholder={textLabel} value={message} disabled={busy}
      maxLength={180} onChange={event => setMessage(event.target.value)} />}
    {cards.length > 0 && <div className="grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]">
      {cards.map(choice => <Button variant="flat" key={choice.key}
        className="grid w-full gap-0 rounded-lg p-0 text-foreground hover:ring-2 hover:ring-secondary focus-visible:outline-2 focus-visible:outline-secondary disabled:opacity-60"
        onClick={() => submit(choice)} disabled={busy || (!!choice.input && !message.trim())}>
        <DixitCard index={choice.art!} />
        <span className="block px-1 py-1.5 text-center text-xs">{choice.label}</span>
      </Button>)}
    </div>}
    {state.game === "dixit" && state.phase === "vote" && <ol aria-label="Galeria da rodada" className="grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]">
      {state.images.map((image, index) => {
        const vote = state.choices.find(choice => choice.art === image);
        return <li key={image}>
          <Button variant="flat" onClick={() => { if (vote) submit(vote); }} disabled={busy || !vote}
            className="grid w-full gap-0 rounded-lg p-0 text-foreground enabled:hover:ring-2 enabled:hover:ring-secondary focus-visible:outline-2 focus-visible:outline-secondary">
            <DixitCard index={image} />
            <span className="block px-1 py-1.5 text-center text-xs">{vote?.label ?? `Sua imagem ${index + 1}`}</span>
          </Button>
        </li>;
      })}
    </ol>}
    <div className="flex flex-wrap items-start gap-2">
      {options.map(choice => <Button key={choice.key} type="button" variant="secondary" onClick={() => submit(choice)} disabled={busy || (!!choice.input && !message.trim())}>
        {choice.label}
      </Button>)}
    </div>
  </form>;
}

export function SocialBoard({ state, name, participants, ownSeat, playing = false, replaying = false, busy = false, header,
  replayControls, replayDelay, tableMotion, onAnimating, play, resultControl, roomCode, variantCards = false }: {
  roomCode?: string;
  variantCards?: boolean;
  state: SocialView; name: string; participants: Parameters<typeof Players>[0]["participants"];
  ownSeat?: number; playing?: boolean; replaying?: boolean; busy?: boolean; header?: ReactNode; replayControls?: ReactNode;
  replayDelay?: GameTableProps["replayDelay"];
  tableMotion?: GameTableProps["tableMotion"];
  onAnimating?: GameTableProps["onAnimating"];
  play?: GameTableProps["play"];
  resultControl?: ReactNode;
}) {
  const { reveal, finishReveal } = useDixitReveal(state, `${tableMotion?.scope ?? roomCode}:${ownSeat}`,
    !!state.dixit && !replaying && !tableMotion?.scope?.endsWith(":offline"));
  const [movingDixitCards, setMovingDixitCards] = useState(false);
  const dixitPresenting = !!reveal || movingDixitCards;
  const reportDixitPresentation = useEffectEvent((value: boolean) => onAnimating?.(value));
  const hasDixitTable = !!state.dixit;
  useLayoutEffect(() => {
    if (!hasDixitTable || !dixitPresenting) return;
    reportDixitPresentation(true);
    return () => reportDixitPresentation(false);
  }, [hasDixitTable, dixitPresenting]);
  const hasChoices = playing && play && ownSeat !== undefined && state.choices.length > 0;
  const visibleLog = reveal && reveal.elapsed < reveal.plan.awards ? state.log.slice(0, state.phase === "over" ? -2 : -1) : state.log;
  const history = [...visibleLog].reverse().map(message => {
    const seat = state.game === "coup"
      ? state.players.reduce((match, player, index) =>
        message.startsWith(player.name + " ") && (match < 0 || player.name.length > state.players[match].name.length) ? index : match, -1)
      : state.players.findIndex(player => message.startsWith(player.name + " "));
    const name = state.players[seat]?.name;
    return {
      ...(state.game === "coup" ? formatCoupHistory(message, name, variantCards) : { message }),
      player: name === undefined ? undefined : playerProfile(participants, seat, name),
    };
  });
  const court = state.game === "coup" ? state.coup : undefined;
  const votingWithCards = hasChoices && state.game === "dixit" && state.phase === "vote";

  const renderPlayers = (currentSeat: number | undefined, targeting?: PlayerTargetSelection) => (
    <Players state={state} participants={participants} ownSeat={ownSeat} currentSeat={currentSeat} targeting={targeting} />
  );
  if (state.skull) return <SkullTable state={state} participants={participants} ownSeat={ownSeat}
    playing={playing} busy={busy} play={play} header={header} history={history} aside={renderPlayers(playing ? state.turn : undefined)} replayControls={replayControls} resultControl={resultControl} motion={{timeScale:replayDelay ? 1000 / replayDelay : undefined,...tableMotion}} onAnimating={onAnimating} />;
  if (court) {
    return <CoupTable state={state} court={court} name={name} participants={participants} ownSeat={ownSeat} playing={playing}
      replaying={replaying} busy={busy} play={play} replayControls={replayControls} resultControl={resultControl}
      motion={{ timeScale: replayDelay ? 1000 / replayDelay : undefined, ...tableMotion }} onAnimating={onAnimating}
      reactionClock={playing && state.deadline !== null ? <PhaseClock deadline={state.deadline} /> : undefined}
      history={history} header={header} renderPlayers={renderPlayers} />;
  }

  if (state.dixit) return <GameTableLayout history={history}
    aside={<DixitScoreboard state={state} table={state.dixit} participants={participants} playing={playing} reveal={reveal} />}>
    <section aria-label="Mesa de Dixit" className="grid min-w-0 gap-3" data-testid="dixit-table">
      {header}
      {replayControls && <GameActionBar contained wide>{replayControls}</GameActionBar>}
      <DixitTable key={ownSeat} state={state} table={state.dixit} participants={participants} ownSeat={ownSeat}
        busy={busy} play={playing ? play : undefined} replaying={replaying} reveal={reveal} finishReveal={finishReveal} onAnimating={setMovingDixitCards}
        resultControl={resultControl && <GameActionBar contained>{resultControl}</GameActionBar>} />
    </section>
  </GameTableLayout>;

  return <GameTableLayout aside={renderPlayers(playing ? state.turn : undefined)} history={history}>
    <section aria-label={`Mesa de ${name}`} className="grid min-w-0 gap-4" data-testid={`${state.game}-table`}>
      {header}
      {replayControls && <GameActionBar contained wide>{replayControls}</GameActionBar>}
      <Card className="grid min-w-0 gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-semibold">{state.heading}</h2>
          {playing && state.deadline !== null && <PhaseClock deadline={state.deadline} />}
        </div>
        {state.board.length > 0 && <ul className="grid gap-1 text-sm text-muted">
          {state.board.map((line, index) => <li key={index} className="wrap-anywhere">{line}</li>)}
        </ul>}
        {state.images.length > 0 && !votingWithCards && <ol aria-label="Galeria da rodada" className="grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]">
          {state.images.map((image, index) => <li key={image}>
            <DixitCard index={image} /><span className="block text-center text-xs text-muted">{index + 1}</span>
          </li>)}
        </ol>}
        {ownSeat !== undefined && state.notes.length > 0 && <div aria-label="Informações privadas" className="grid gap-1 rounded-lg bg-contrast/6 p-3 text-sm">
          {state.notes.map((note, index) => <p className="wrap-anywhere" key={index}>{note}</p>)}
        </div>}
        {ownSeat !== undefined && state.hand.length > 0 && !(hasChoices && state.choices.some(choice => choice.key.startsWith("card:"))) && <details className="text-sm">
          <summary className="cursor-pointer font-medium">Sua mão · {state.hand.length} imagens</summary>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]">
            {state.hand.map(image => <DixitCard key={image} index={image} />)}
          </div>
        </details>}
        {state.locations.length > 0 && <details className="text-sm">
          <summary className="cursor-pointer font-medium">Locais possíveis</summary>
          <ul className="mt-2 columns-2 gap-4 text-muted sm:columns-3">
            {state.locations.map(location => <li className="break-inside-avoid py-0.5" key={location}>{location}</li>)}
          </ul>
        </details>}
        {hasChoices && <TableChoices key={state.step} state={state} seat={ownSeat} busy={busy} play={play} />}
      </Card>
      {resultControl && <GameActionBar contained>{resultControl}</GameActionBar>}
      {playing && !hasChoices && <GameActionBar contained status={<>Aguardando <GameActionPlayer profile={playerProfile(participants, state.turn, state.players[state.turn].name)} />.</>} />}
    </section>
  </GameTableLayout>;
}

function Table({ game, room, viewerId, busy, controls, exit, play, replayControls, replayDelay, tableMotion, onAnimating, audio, resultControl }: GameTableProps) {
  const state = socialViewSchema.parse(room.state);
  const ownSeat = room.participants.find(person => person.userId === viewerId)?.seat;
  const labels = gameSettingLabels(getGameDefinition(room.game)!, room.options);
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>
    {labels.map(label => <Badge key={label} variant="secondary">{label}</Badge>)}
    {room.development ? <Badge>Dev</Badge> : room.beta ? <Badge>Beta</Badge> : null}
    {room.entryAmount > 0 && <Badge className="gap-2 tabular-nums">Pote: {room.potTotal.toLocaleString("pt-BR")} <CroinIcon /></Badge>}
  </>;
  const controlsInHeader = <GameControls audio={audio} exit={exit} developmentControls={controls}><TableRules game={state.game} name={game.name} /></GameControls>;
  return <SocialBoard variantCards={"variantCards" in room.options && room.options.variantCards === true} roomCode={room.code} key={room.code} state={state} name={game.name} participants={room.participants}
    ownSeat={ownSeat} playing={room.status === "playing" && !replayControls} replaying={Boolean(replayControls)} busy={busy}
    play={play} replayControls={replayControls} replayDelay={replayDelay} tableMotion={tableMotion} onAnimating={onAnimating} resultControl={resultControl} header={<MatchHeader identity={identity} controls={controlsInHeader}>
      <div className="flex flex-wrap items-center gap-2">{identity}{controlsInHeader}</div>
    </MatchHeader>} />;
}

export const presentation: GamePresentation = {
  managesLive: false,
  Table,
  result: room => {
    const state = socialViewSchema.parse(room.state);
    const players = state.players.map((player, seat) => ({
      seat, name: player.name, score: player.score, winner: state.winners.includes(seat),
      ...(player.placement !== undefined && { placement: player.placement }),
    }));
    return {
      round: state.round,
      scoreLabel: "pts",
      ...(state.game === "coup" && {
        standingsTitle: "Classificação final",
        showScores: false,
      }),
      players,
    };
  },
};
