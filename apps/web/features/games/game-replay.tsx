"use client";

import { useEffect, useState } from "react";
import { gameReplaySchema, type GameRecord, type GameRoom } from "@croebet/shared";
import { managementRequest } from "@/features/admin/management-api";
import { Button } from "@/components/ui/button";
import { ReplayControls } from "./replay-controls";
import { gamePresentations } from "./registry";

type Replay = ReturnType<typeof gameReplaySchema.parse>;
/** Replay consumes spectator frames only and never connects to the game executor. */
export function GameReplay({ game, code, room, initialReplay, onClose }: { game: GameRecord; code:string; room?:Exclude<GameRoom,{status:"lobby"}>; initialReplay?:Replay; onClose:()=>void }) {
 const [initial,setInitial]=useState<Replay|null>(initialReplay ?? null),[page,setPage]=useState<Replay|null>(null);
 const [index,setIndex]=useState(0),[playing,setPlaying]=useState(false),[delay,setDelay]=useState(1000),[error,setError]=useState("");
 const [presenting,setPresenting]=useState(false);
 const [retry,setRetry]=useState(0);
 const offset=Math.floor(index/100)*100;
 const visible=offset===0?initial:page;
 const loading=!visible || visible.offset!==offset;
 const frame=loading?null:visible.frames[index-offset];
 useEffect(()=>{
  if(!offset && initialReplay)return;
  let active=true;
  managementRequest(`/me/matches/${code}?offset=${offset}&limit=100`,gameReplaySchema).then(value=>{if(active){if(!offset)setInitial(value);else setPage(value);setError("");}}).catch(e=>{if(active){setError(e.message);setPlaying(false);}});
  return()=>{active=false;};
 },[code,initialReplay,offset,retry]);
 useEffect(()=>{
  if(!playing || presenting || loading || error || !initial || index>=initial.match.frameCount-1)return;
  const timer=setTimeout(()=>setIndex(i=>i+1),delay);
  return()=>clearTimeout(timer);
 },[playing,presenting,loading,error,initial,index,delay]);
 const history=initial?.match;
 const gameId=room?.game ?? history?.game;
 const Table=gameId ? gamePresentations[gameId].Table : undefined;
 const frameRoom=frame && (room ? {...room,state:frame.state,status:"finished" as const} : history && gameId ? {
  id:history.id, code, game:gameId, rulesVersion:history.rulesVersion, options:history.options, status:"finished" as const,
  state:frame.state, version:frame.version, capacity:history.players.length, hostId:history.id,
  participants:history.players.flatMap(person=>person.userId ? [{seat:person.seat,userId:person.userId,username:person.username ?? person.name,displayName:person.name,avatarUrl:person.avatarUrl}] : []),
  development:history.development, bots:history.players.filter(person=>person.bot).length, onlyBots:false,
  entryAmount:history.entryAmount, potTotal:history.potTotal, payouts:history.payouts, settlement:history.settlement,
  durationSeconds:history.durationSeconds, activeDurationSeconds:history.activeDurationSeconds,
 } : null);
 const exitLabel=room?"Voltar ao resultado":"Voltar ao lobby";
 const replayControls=<ReplayControls index={index} count={initial?.match.frameCount ?? 0} playing={playing && index < (initial?.match.frameCount ?? 0)-1} delay={delay} loading={loading} error={error} presenting={presenting} seek={value=>{setPlaying(false);setIndex(value);}} toggle={()=>setPlaying(p=>!p)} setDelay={setDelay}/>;
 return <div className="grid min-w-0 gap-4">
 {(error || loading || !frameRoom || !Table) && <Button className="justify-self-end" variant="secondary" size="sm" onClick={onClose}>{exitLabel}</Button>}
 {error?<div role="alert">{error}<Button variant="secondary" onClick={()=>setRetry(r=>r+1)}>Tentar novamente</Button></div>:loading?<p role="status">Carregando jogadas…</p>:frameRoom && Table?<Table game={game} room={frameRoom} viewerId={null} busy controls={null} exit={<Button variant="secondary" size="sm" onClick={onClose}>{exitLabel}</Button>} replayControls={replayControls} replayDelay={delay} onAnimating={gameId==="coup"?setPresenting:undefined} play={async()=>{}}/>:<p>Nenhuma jogada disponível.</p>}
 </div>;
}
