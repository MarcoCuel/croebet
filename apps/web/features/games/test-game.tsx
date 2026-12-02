"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {gameRoomSchema,gameIdSchema,commandResultSchema,type GameRecord,type GameAction} from "@croebet/shared";
import type {GameRankings} from "./game-ranking";
import {randomUUID} from "@/lib/uuid";
import {useSession} from "@/features/auth/session-context";
import {managementRequest} from "@/features/admin/management-api";
import {Skeleton} from "@/components/ui/skeleton";
import {Button} from "@/components/ui/button";
import {Pause,Play,StepForward} from "lucide-react";
import {gameUrl} from "./game-url";
import {MatchExitControl} from "./match-cancellation";
import {LobbyScreen} from "./lobby";
import {useRoomLive} from "./use-room-live";
import {gamePresentations} from "./registry";
import {useGamePlayback} from "./use-game-playback";
import {sendGameCommand,abandonGame} from "./match-api";
import {TestReplay} from "./test-replay";
import {MatchResult} from "./match-result";
import {useGameAudio} from "./use-game-audio";
import {notifyTurn} from "./game-notifications";
import {standardDecision} from "./standard-decision";

type Room=ReturnType<typeof gameRoomSchema.parse>;
export function TestGame({game,initialRoom=null,rankings}:{game:GameRecord;initialRoom?:Room|null;rankings?:GameRankings}){
 const {userId,permissions}=useSession(),query=useSearchParams();
 const code=query.get("partida") ?? "";
 const audio=useGameAudio("game",game.moduleId ?? game.slug);
 const playback=useGamePlayback(userId ?? undefined,initialRoom,()=>audio.play("card"));
 const {receive,clear}=playback;
 const loadedRoom=playback.room;
 const setRoom=useCallback((next:Room|null)=>{if(next)receive({room:next,frames:[],reset:true});else clear();},[receive,clear]);
 const room=loadedRoom?.code===code && loadedRoom.game===(game.moduleId ?? game.slug)?loadedRoom:null;
 const timingQueue=useRef(Promise.resolve());
 const [replaying,setReplaying]=useState(false);
 const [running,setRunning]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const presentation=gamePresentations[gameIdSchema.parse(game.moduleId ?? game.slug)],Table=presentation.Table;
 const admin=permissions.canManageSite;
 const ownSeat=room?.participants.find(person=>person.userId===userId)?.seat;
 const decision=room?.status==="playing"?standardDecision(room.state,ownSeat):null;
 const notifiedTurn=useRef<string|null>(null);
 useEffect(()=>{
  if(replaying || !room || room.status==="lobby" || ownSeat==null || decision?.seat!==ownSeat){notifiedTurn.current=null;return;}
  if(notifiedTurn.current===decision.key)return;
  notifiedTurn.current=decision.key;
  audio.play("turn");
  notifyTurn(game.name,room.code,gameUrl(game.slug,{code:room.code}));
 },[replaying,room,ownSeat,decision?.seat,decision?.key,audio,game.name,game.slug]);
 useEffect(()=>{if(!code)return;let active=true;void managementRequest(`/matches/${code}`,gameRoomSchema).then(next=>{if(active)setRoom(next);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[code,setRoom]);
 const watchedCode=!replaying && userId && room?.status!=="lobby" && !presentation.managesLive?room?.code:undefined;
 const connected=useRoomLive(watchedCode,room?.version ?? 0,!!watchedCode,sync=>playback.receive(sync),()=>{},message=>{setRunning(false);setError(message);},undefined,()=>setError(""));
 async function run(action:()=>Promise<void>){if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setRunning(false);setError(e instanceof Error?e.message:"Não foi possível concluir.");}finally{setBusy(false);}}
 async function refresh(nextCode=code){setRoom(await managementRequest(`/matches/${nextCode}`,gameRoomSchema));}
 function openTest(nextCode:string){window.history.replaceState(null,"",gameUrl(game.slug,{code:nextCode,development:query.get("teste")==="1"}));void refresh(nextCode).catch(e=>setError(e instanceof Error?e.message:"Não foi possível abrir a partida."));}
 async function step(){await run(async()=>{await managementRequest(`/matches/${code}/test-step`,commandResultSchema,"POST",{commandId:randomUUID(),expectedVersion:playback.confirmed.current!.version});await refresh();});}
 useEffect(()=>{
  if(!code || !admin || room?.hostId!==userId || !room.onlyBots || room.status!=="playing")return;
  const report=(value:boolean)=>{const next=timingQueue.current.catch(()=>{}).then(()=>managementRequest(`/matches/${code}/test-playback`,commandResultSchema,"POST",{running:value})).then(()=>{});timingQueue.current=next;return next;};
  let active=true;
  const update=()=>{if(document.visibilityState!=="visible")setRunning(false);void report(running && document.visibilityState==="visible").catch(e=>{if(active){setRunning(false);setError(e.message);}});};
  update();
  const timer=window.setInterval(update,5000);
  document.addEventListener("visibilitychange",update);
  return()=>{active=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",update);void report(false).catch(()=>{});};
 },[code,admin,room?.hostId,room?.onlyBots,room?.status,userId,running]);
 useEffect(()=>{if(!running || busy || playback.animating || room?.status!=="playing" || !room.onlyBots)return;const timer=window.setTimeout(()=>void step(),1000);return()=>window.clearTimeout(timer);});
 async function play(action:GameAction){
  if(!room)return;
  // Card indices and target choices refer to the snapshot that rendered the controls.
  const expectedVersion=room.game==="coup"?room.version:playback.confirmed.current!.version;
  await run(async()=>{const result=await sendGameCommand(code,{commandId:randomUUID(),expectedVersion,action});const next=await managementRequest(`/matches/${code}`,gameRoomSchema);playback.receive({room:next,frames:"frames" in result?result.frames:[],reset:!("frames" in result)});});
 }
 const canAbandon=room?.status==="playing" && !room.onlyBots && room.participants.some(p=>p.userId===userId && room.state.players[p.seat]?.kind==="human");
 const canEnd=room?.status==="playing" && admin && room.hostId===userId;
 const exit=room?.status==="playing" && (canAbandon || canEnd)?<MatchExitControl match={room} onOpen={()=>setRunning(false)} onIndividual={canAbandon?async()=>{await abandonGame(code,randomUUID(),playback.confirmed.current!.version);await refresh();}:undefined} onEndTest={canEnd?async()=>{await managementRequest(`/matches/${code}/end-test`,commandResultSchema,"POST",{commandId:randomUUID(),expectedVersion:playback.confirmed.current!.version});setRoom(null);window.history.replaceState(null,"",gameUrl(game.slug,{development:admin}));}:undefined}/>:null;
 const controls=admin && room?.hostId===userId && room.status!=="lobby"?<div role="group" aria-label="Controles de desenvolvimento" className="flex items-center gap-1">{room.onlyBots && room.status==="playing" && <><Button size="icon" variant="ghost" disabled={busy || playback.animating} aria-label={running?"Pausar teste":"Reproduzir teste"} title={running?"Pausar teste":"Reproduzir teste"} aria-pressed={running} onClick={()=>setRunning(!running)}>{running?<Pause className="size-4"/>:<Play className="size-4"/>}</Button><Button size="icon" variant="ghost" disabled={busy || running || playback.animating} aria-label="Avançar jogada" title="Avançar jogada" onClick={()=>void step()}><StepForward className="size-4"/></Button></>}</div>:null;
 if(code && !room)return error?<div role="alert" className="space-y-4"><p>{error}</p><Button variant="secondary" onClick={()=>{setError("");void refresh().catch(e=>setError(e instanceof Error?e.message:"Não foi possível abrir a partida."));}}>Tentar novamente</Button></div>:<Skeleton className="min-h-96 w-full" aria-label="Carregando partida"/>;
 if(replaying && room && room.status!=="lobby")return <TestReplay game={game} room={room} onClose={()=>setReplaying(false)}/>;
 const resultInActionBar=room?.game==="coup";
 const result=room?.status==="finished" && !presentation.managesLive && !(resultInActionBar && playback.animating)
  ? <MatchResult key={room.code} room={room} result={presentation.result(room)} onReplay={()=>setReplaying(true)} triggerVariant={resultInActionBar?"default":"secondary"}/>
  : null;
 return <div className="space-y-4">
 {(!room || room.status==="lobby") && <LobbyScreen key={room?.id ?? "new"} development game={game} rankings={rankings} initial={{revision:code,match:null,lobby:room?.status==="lobby"?room:null,directory:{items:[],joined:[],owned:null,active:null},items:[],error:"",unavailable:false}} onTestOpen={setRoom} onTestStarted={openTest}/>}
 {room?.status==="abandoned" && <p role="status">Teste encerrado.</p>}
 {room && room.status!=="lobby" && <Table game={game} room={room} viewerId={userId} busy={busy || playback.animating || (!presentation.managesLive && !connected)} controls={controls} exit={exit} play={play} onAnimating={playback.setPresentationBusy} audio={audio} resultControl={resultInActionBar?result:undefined}/>}
 {!resultInActionBar && result}
 {error && <p role="alert" className="text-sm text-danger">{error}</p>}
 </div>;
}
