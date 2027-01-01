"use client";
import { HexislandReplayBoard } from "@/features/games/hexisland/renderers/svg/svg-board";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { gameReplaySchema, gameSchema, matchValiditySchema, socialSettings } from "@croebet/shared";
import { GameReplay } from "@/features/games/game-replay";
import { GameHistory } from "@/features/games/game-history";
import { hexislandHistory } from "@/features/games/hexisland/history";
import { CachetaTable } from "@/features/games/cacheta/module";
import { SextouBoard } from "@/features/games/sextou/board";
import { SoloTable } from "@/features/games/solo/solo-table";
import { LoveTable } from "@/features/games/love-letter/love-table";
import { SocialBoard } from "@/features/games/social/module";
import { SpyfallTableBoard } from "@/features/games/spyfall/table";
import { resultDuration } from "@/features/games/game-result";
import { usesTable2D } from "@/features/games/game-module";
import { useReplayMotion } from "@/features/games/table-2d/use-replay-motion";
import { ReplayControls } from "@/features/games/replay-controls";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PlayingCard } from "@/features/games/flip7/flip7-game";
import { ProfileLink } from "@/features/profile/profile-link";
import { MatchBadges, MatchPlayerAvatar, MatchPlayerIdentity } from "./admin-match-summary";
import { Badge } from "@/components/ui/badge";
import { CroinIcon } from "@/components/shared/croin-icon";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { managementRequest } from "./management-api";
import { AdminMatchCancelButton } from "./admin-match-cancel-button";
const replayDate = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value));
async function readReplayPage(path: string) {
  const response = await fetch(`/api/v1${path}`, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error(response.status === 401 ? "Entre novamente para rever a partida." : response.status === 404 ? "Partida não encontrada." : "Não foi possível carregar as jogadas.");
  return gameReplaySchema.parse(await response.json());
}
type Replay = ReturnType<typeof gameReplaySchema.parse>;
export function AdminMatchReplay({ initial }: { initial: Replay }) {
  const router = useRouter();
  const replayPath = `/admin/games/${initial.match.gameId}/matches/${initial.match.id}`;
  const [page,setPage]=useState(initial);
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [delay,setDelay]=useState(1000);
  const [presenting,setPresenting]=useState(false);
  const table2D = usesTable2D(initial.match.game);
  const motion = useReplayMotion(`admin-replay:${initial.match.id}`, playing, delay);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const [savedValidity, setSavedValidity] = useState<boolean>();
  const [savingValidity, setSavingValidity] = useState(false);
  const requestedOffset=Math.floor(index/100)*100;
  const visiblePage=requestedOffset===initial.offset?initial:page;
  const loading=visiblePage.offset!==requestedOffset;
  const frame=visiblePage.frames[index-visiblePage.offset];
  useEffect(()=>{
    if(requestedOffset===initial.offset) return;
    let active=true;
    readReplayPage(`${replayPath}?offset=${requestedOffset}&limit=100`)
      .then(value=>{if(active){setPage(value);setError("");}}).catch(reason=>{if(active){setPlaying(false);setError(reason instanceof Error?reason.message:"Não foi possível carregar as jogadas.");}});
    return ()=>{active=false;};
  },[initial,requestedOffset,retry,replayPath]);
  useEffect(()=>{
    if(!playing||presenting||loading||!frame)return;
    if(index>=initial.match.frameCount-1)return;
    const timer=setTimeout(()=>setIndex(value=>value+1),delay);
    return ()=>clearTimeout(timer);
  },[playing,presenting,loading,frame,index,delay,initial.match.frameCount]);
  function seek(value:number) {setPlaying(false);setError("");setIndex(value);if (table2D) motion.seek();}
  function step() {setPlaying(false);motion.step();setIndex(value => value + 1);}
  const match = { ...initial.match, validForStats: savedValidity ?? initial.match.validForStats };
  const participants = match.players.flatMap(player => player.userId ? [{ userId: player.userId, seat: player.seat, username: player.username ?? "", displayName: player.name, avatarUrl: player.avatarUrl, equippedHatUrl: player.equippedHatUrl }] : []);
  const flipState = frame && "brutal" in frame.state ? frame.state : null;
  const loveState = frame && !("choices" in frame.state) && !("game" in frame.state) && !("brutal" in frame.state) ? frame.state : undefined;
  const replayControls = <ReplayControls index={index} count={match.frameCount}
    playing={playing && (index < match.frameCount - 1 || (table2D && presenting))}
    delay={delay} loading={loading} error={error} presenting={presenting} canStepWhilePresenting={table2D && motion.canStepWhilePresenting}
    seek={seek} step={table2D ? step : undefined} toggle={() => { if (table2D) motion.toggle(); setPlaying(value => !value); }}
    setDelay={setDelay} />;
  const rankedPlayers = [...match.players].sort((a, b) => b.score - a.score);
  async function changeValidity(validForStats: boolean) {
    setSavingValidity(true);
    try {
      const updated = await managementRequest(`${replayPath}/validity`, matchValiditySchema, "PATCH", { validForStats });
      setSavedValidity(updated.validForStats);
      router.refresh();
      toast.success(updated.validForStats ? "Partida marcada como válida." : "Partida marcada como inválida.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível alterar a validade da partida.");
    } finally {
      setSavingValidity(false);
    }
  }
  const cancel = match.status === "playing" && <AdminMatchCancelButton gameId={match.gameId} match={match} onCancelled={() => router.refresh()} />;
  if (match.game === "codenames") return <div className="grid gap-4">
    {cancel && <div className="flex justify-end">{cancel}</div>}
    <GameReplay code={match.code} initialReplay={initial} endpoint={replayPath}
    game={gameSchema.parse({ id: match.gameId, slug: match.game, moduleId: match.game, name: "Codenames", version: 1, enabled: true, imageUrl: null })}
    onClose={() => router.push(`/admin/jogos/${match.gameId}`)} />
  </div>;
  return <div className="grid min-w-0 gap-4">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="grid gap-2"><h1 className="text-xl font-semibold">Partida <span className="font-mono">{match.code}</span></h1><MatchBadges match={match} /><p className="text-xs text-muted">{replayDate(match.startedAt)} · {match.players.length} participantes · Regras v{match.rulesVersion}</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {cancel}
        <Button asChild variant="secondary" size="sm"><Link href={`/admin/jogos/${match.gameId}`}><ChevronLeft className="size-4" aria-hidden="true" />Voltar ao jogo</Link></Button>
      </div>
    </div>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid min-w-0 gap-4">
        {(!loveState || loading || error) && <Card className="grid gap-4">
          <h2 className="font-semibold">Reprodução</h2>
          {replayControls}
        </Card>}
        {error ? <Card role="alert" className="grid justify-items-start gap-4 text-sm">{error}<Button variant="secondary" size="sm" onClick={() => { setError(""); setRetry(value => value + 1); }}>Tentar novamente</Button></Card> : loading || !frame ? <Card role="status" className="text-sm text-muted">Carregando jogadas…</Card> : loveState ? <LoveTable isReplay version={frame.version} motion={motion.options} onAnimating={setPresenting}
          state={loveState} busy play={async () => {}} participants={participants} replayControls={replayControls} />
          : "choices" in frame.state ? <SocialBoard variantCards={"variantCards" in match.options && match.options.variantCards === true} state={frame.state} name={socialSettings[frame.state.game].title} participants={match.players} replaying replayDelay={delay} tableMotion={table2D ? motion.options : undefined} onAnimating={setPresenting}/> : <>
          {"clock" in frame.state ? <SpyfallTableBoard state={frame.state} /> : "game" in frame.state && frame.state.game==="cacheta" ? <CachetaTable state={frame.state} participants={participants} motion={motion.options} onAnimating={setPresenting} replay busy play={async()=>{}}/> : "game" in frame.state && frame.state.game === "sextou" ? <SextouBoard state={frame.state} participants={participants} /> : "game" in frame.state && frame.state.game==="solo" ? <SoloTable isReplay version={frame.version} motion={motion.options} onAnimating={setPresenting} state={{...frame.state,legalActions:[]}} busy play={async()=>{}} participants={participants}/> : "game" in frame.state && frame.state.game === "hexisland" ? <HexislandReplayBoard state={frame.state} /> : flipState ? <Card className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Rodada {flipState.round}</h2><Badge variant="secondary">{frame.state.phase === "over" ? "Fim da partida" : frame.state.phase === "summary" ? "Fim da rodada" : `Vez de ${match.players.find(player => player.seat === flipState.turn)?.name ?? flipState.players[flipState.turn].name}`}</Badge></div>
            <div className="divide-y divide-contrast/6">{flipState.players.map((player, seat) => {
              const identity = match.players.find(person => person.seat === seat) ?? { name: player.name, avatarUrl: null };
              return <div key={seat} className="grid gap-4 py-4 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3"><ProfileLink profile={identity} className="flex min-w-0 items-center gap-3"><MatchPlayerAvatar player={identity} size="md" /><div className="min-w-0"><p data-profile-name className="w-fit max-w-full truncate text-sm font-semibold">{identity.name}</p><p className="text-xs text-muted tabular-nums">{player.total} pontos</p></div></ProfileLink>{player.kind !== "human" && <Badge variant="secondary">Bot</Badge>}</div>
                  <Badge variant="secondary" className={player.status === "busted" ? "bg-prediction-no/10 text-prediction-no" : undefined}>{{ playing: "Ativo", stayed: "Parou", frozen: "Congelado", busted: "Estourou" }[player.status]}</Badge>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2 sm:pl-13">{player.cards.map(card => <PlayingCard key={card.id} card={card} compact flipped={player.status === "busted"} />)}{!player.cards.length && <p className="text-xs text-muted">Sem cartas nesta rodada.</p>}</div>
              </div>;
            })}</div>
          </Card> : null}
          {"game" in frame.state && frame.state.game === "hexisland" ?
            <Card><h2 className="font-semibold">Histórico da jogada</h2><div className="mt-3 text-sm text-muted">
              <GameHistory entries={hexislandHistory(frame.state, participants).slice(0, 8)} />
            </div></Card> :
            "log" in frame.state && <Card><h2 className="font-semibold">Histórico da jogada</h2><ul className="mt-3 divide-y divide-contrast/6 text-sm text-muted">{frame.state.log.slice(0, 8).map((entry, index) => <li className="py-2 first:pt-0 last:pb-0" key={index}>{typeof entry === "string" ? entry : entry.message}</li>)}</ul></Card>}
        </>}
      </div>
      <aside className="grid min-w-0 gap-4 xl:sticky xl:top-[var(--header-height)]" aria-label="Resumo da partida">
        {match.validForStats !== null && <Card className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Validade da partida</h2>
            <Badge variant="secondary">{match.validForStats ? "Válida" : "Inválida"}</Badge>
          </div>
          <p className="text-sm text-muted">Partidas inválidas ficam fora dos rankings e das estatísticas de jogo.</p>
          <Button variant="secondary" size="sm" loading={savingValidity} onClick={() => void changeValidity(!match.validForStats)}>
            {match.validForStats ? "Marcar como inválida" : "Marcar como válida"}
          </Button>
        </Card>}
        <Card className="text-sm">Duração: {resultDuration(match.durationSeconds)}{match.activeDurationSeconds != null && <p className="mt-2 text-muted">Em reprodução: {resultDuration(match.activeDurationSeconds)}</p>}</Card>
        <Card><h2 className="font-semibold">{match.status === "finished" ? "Resultado" : "Pontuação registrada"}</h2><div className="mt-4 divide-y divide-contrast/6">{rankedPlayers.map(player => <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0" key={player.seat}><MatchPlayerIdentity player={player} /><span className="shrink-0 text-sm font-semibold tabular-nums">{player.score}<span className="ml-1 text-xs font-normal text-muted">{match.game === "love-letter" ? player.score === 1 ? "ficha" : "fichas" : "pts"}</span></span></div>)}</div></Card>
        {match.entryAmount > 0 && <Card className="grid gap-4"><h2 className="font-semibold">Croins da partida</h2><dl className="grid gap-4 text-sm"><div className="flex items-center justify-between gap-3"><dt className="text-muted">Entrada</dt><dd className="flex items-center gap-2 font-semibold tabular-nums"><CroinIcon />{match.entryAmount.toLocaleString("pt-BR")}</dd></div><div className="flex items-center justify-between gap-3"><dt className="text-muted">Pote</dt><dd className="flex items-center gap-2 font-semibold tabular-nums"><CroinIcon />{match.potTotal.toLocaleString("pt-BR")}</dd></div></dl><Badge variant="secondary">{{ pending: "Prêmio pendente", paid: "Pote distribuído", refunded: "Entradas devolvidas" }[match.settlement ?? "pending"]}</Badge>{match.payouts.length > 0 && <div className="grid gap-2 border-t border-contrast/6 pt-3">{match.payouts.map(payout => <div key={payout.seat} className="flex items-start justify-between gap-4 text-xs"><span className="min-w-0 text-muted">{match.players.find(player => player.seat === payout.seat)?.name}{payout.house ? " · Casa (vaga com bot)" : ""}</span><span className="flex shrink-0 items-center gap-2 font-semibold tabular-nums"><CroinIcon />{payout.amount.toLocaleString("pt-BR")}</span></div>)}</div>}</Card>}
        <p className="px-1 text-xs leading-relaxed text-muted">As jogadas confirmadas são exibidas em modo de reprodução. Os controles alteram apenas esta visualização.</p>
      </aside>
    </div>
  </div>;
}
