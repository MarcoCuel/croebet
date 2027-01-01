"use client";
import {useCallback,useEffect,useEffectEvent,useMemo,useRef,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {gameRoomSchema,gameIdSchema,commandResultSchema,type GameRecord,type GameAction} from "@croebet/shared";
import type {GameRankings} from "./game-ranking";
import {randomUUID} from "@/lib/uuid";
import {useSession} from "@/features/auth/session-context";
import {managementRequest} from "@/features/admin/management-api";
import {AdminMatchCancelButton} from "@/features/admin/admin-match-cancel-button";
import {Skeleton} from "@/components/ui/skeleton";
import {Button} from "@/components/ui/button";
import {Card} from "@/components/ui/card";
import {Pause,Play,StepForward} from "lucide-react";
import {gameUrl} from "./game-url";
import {CancellationNotice,MatchExitControl} from "./match-cancellation";
import {LobbyScreen} from "./lobby";
import {useRoomLive} from "./use-room-live";
import {MatchSpectatorsContext} from "./game-players-panel";
import {gamePresentations} from "./registry";
import {tableViewerSeat,usesTable2D} from "./game-module";
import {useGamePlayback} from "./use-game-playback";
import {sendGameCommand,abandonGame,changeLobby} from "./match-api";
import {GameReplay} from "./game-replay";
import {MatchResult} from "./match-result";
import {useGameAudio} from "./use-game-audio";
import {notifyTurn} from "./game-notifications";
import {standardDecision} from "./standard-decision";

type Room=ReturnType<typeof gameRoomSchema.parse>;
function LocalHandoff({ name, children }: { name: string; children: React.ReactNode }) {
 const [ready, setReady] = useState(false);
 return ready ? children : <Card className="mx-auto grid min-h-72 max-w-md place-content-center justify-items-center gap-4 p-6 text-center">
  <p role="status">Vez de <strong>{name}</strong></p>
  <Button onClick={() => setReady(true)}>Mostrar minha mão</Button>
 </Card>;
}

export function GameSession({game,initialRoom=null,rankings,development=false}:{game:GameRecord;initialRoom?:Room|null;rankings?:GameRankings;development?:boolean}){
 const {userId,permissions,refreshWallet}=useSession(),query=useSearchParams();
 const router=useRouter();
 const code=query.get("partida") ?? "";
 const audio=useGameAudio("game",game.moduleId ?? game.slug);
 const playback=useGamePlayback(initialRoom,()=>audio.play("card"));
 const {receive,clear}=playback;
 const loadedRoom=playback.room;
 const setRoom=useCallback((next:Room|null)=>{if(next)receive({room:next,frames:[],reset:true});else clear();},[receive,clear]);
 const [endedTestId,setEndedTestId]=useState<string|null>(null);
 const currentRoom=loadedRoom?.code===code && loadedRoom.game===(game.moduleId ?? game.slug)?loadedRoom:null;
 // The end-test receipt confirms closure even if the live update has not arrived.
 const room=useMemo(()=>currentRoom?.status==="playing" && currentRoom.id===endedTestId
  ? {...currentRoom,status:"abandoned" as const}
  : currentRoom,[currentRoom,endedTestId]);
 const timingQueue=useRef(Promise.resolve());
 const [replaying,setReplaying]=useState(false);
 const [running,setRunning]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const presentation=gamePresentations[gameIdSchema.parse(game.moduleId ?? game.slug)],Table=presentation.Table;
 const canTest=permissions.canTestGames;
 const ownSeat=room?.participants.find(person=>person.userId===userId)?.seat;
 const viewerSeat=room && room.status!=="lobby"?tableViewerSeat(room,userId):undefined;
 const refreshMatchWallet=useEffectEvent(()=>void refreshWallet());
 const walletMatch=!presentation.managesLive && ownSeat!==undefined && room && room.status!=="lobby" && room.entryAmount>0
  ? `${room.id}:${room.settlement}`
  : null;
 useEffect(()=>{
  if(walletMatch)refreshMatchWallet();
 },[walletMatch,userId]);
 const decision=room?.status==="playing"?standardDecision(room.state,viewerSeat):null;
 const notifiedTurn=useRef<string|null>(null);
 useEffect(()=>{
  if(replaying || !room || room.status==="lobby" || viewerSeat==null || decision?.seat!==viewerSeat){notifiedTurn.current=null;return;}
  if(notifiedTurn.current===decision.key)return;
  notifiedTurn.current=decision.key;
  audio.play("turn");
  notifyTurn(game.name,room.code,gameUrl(game.slug,{code:room.code}));
 },[replaying,room,viewerSeat,decision?.seat,decision?.key,audio,game.name,game.slug]);
 useEffect(()=>{if(!code)return;let active=true;void managementRequest(`/matches/${code}`,gameRoomSchema).then(next=>{if(active)setRoom(next);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[code,setRoom]);
 const simplifiedSpyfall=room?.game==="spyfall";
 const watchedCode=!replaying && (!development || userId) && (currentRoom?.status==="playing" || (simplifiedSpyfall && room?.status==="finished")) && !presentation.managesLive?currentRoom?.code:undefined;
 const tracksMotion=usesTable2D(room?.game) || room?.game==="dixit";
 const [connectionEpoch,setConnectionEpoch]=useState(-1);
 const {connected,spectators}=useRoomLive(watchedCode,room?.version ?? 0,!!watchedCode,sync=>playback.receive(sync),()=>{},message=>{setRunning(false);setError(message);},undefined,()=>{setError("");if(tracksMotion)setConnectionEpoch(epoch=>epoch+1);});
 async function run(action:()=>Promise<void>){if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setRunning(false);setError(e instanceof Error?e.message:"Não foi possível concluir.");}finally{setBusy(false);}}
 async function refresh(nextCode=code){setRoom(await managementRequest(`/matches/${nextCode}`,gameRoomSchema));}
 function openTest(nextCode:string){window.history.replaceState(null,"",gameUrl(game.slug,{code:nextCode}));void refresh(nextCode).catch(e=>setError(e instanceof Error?e.message:"Não foi possível abrir a partida."));}
 async function step(){await run(async()=>{await managementRequest(`/matches/${code}/test-step`,commandResultSchema,"POST",{commandId:randomUUID(),expectedVersion:playback.confirmed.current!.version});
  if(room?.game==="love-letter"){
   const next=await managementRequest(`/matches/${code}`,gameRoomSchema);
   playback.receive({room:next,frames:[],reset:false});
  }else await refresh();
 });}
 useEffect(()=>{
  if(!code || !canTest || room?.hostId!==userId || !room.onlyBots || room.status!=="playing")return;
  const report=(value:boolean)=>{const next=timingQueue.current.catch(()=>{}).then(()=>managementRequest(`/matches/${code}/test-playback`,commandResultSchema,"POST",{running:value})).then(()=>{});timingQueue.current=next;return next;};
  let active=true;
  const update=()=>{if(document.visibilityState!=="visible")setRunning(false);void report(running && document.visibilityState==="visible").catch(e=>{if(active){setRunning(false);setError(e.message);}});};
  update();
  const timer=window.setInterval(update,5000);
  document.addEventListener("visibilitychange",update);
  return()=>{active=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",update);void report(false).catch(()=>{});};
 },[code,canTest,room?.hostId,room?.onlyBots,room?.status,userId,running]);
 const waitForPresentation=room?.game!=="solo" && playback.animating;
 const stepOnTimer=useEffectEvent(()=>void step());
 useEffect(()=>{
  if(!running || busy || waitForPresentation || room?.status!=="playing" || !room.onlyBots)return;
  const timer=window.setTimeout(stepOnTimer,1000);
  return()=>window.clearTimeout(timer);
 },[running,busy,waitForPresentation,room?.code,room?.status,room?.onlyBots]);
 async function play(action:GameAction, seat?:number){
  if(room?.status!=="playing")return;
  // Card indices and target choices refer to the snapshot that rendered the controls.
  const expectedVersion=room.casual || room.game==="cacheta" || room.game==="sextou" || room.game==="coup" || room.game==="solo" || room.game==="spyfall" || room.game==="hexisland" || room.game==="love-letter"?room.version:playback.confirmed.current!.version;
  const commandSeat=seat ?? room.projectedSeat ?? undefined;
  if (room.game==="solo" && expectedVersion!==playback.confirmed.current?.version) return;
  await run(async()=>{
   const result=await sendGameCommand(code,{commandId:randomUUID(),expectedVersion,...(commandSeat === undefined ? {} : { seat:commandSeat }),action});
   // The Solo socket delivers the authorized projection before the command receipt.
   if(room.game==="solo")return;
   const next=await managementRequest(`/matches/${code}`,gameRoomSchema);
   const frames=room.projectedSeat === undefined && "frames" in result ? result.frames : [];
   playback.receive({room:next,frames,reset:!frames.length});
  });
 }
 const canAbandon=!simplifiedSpyfall && room?.status==="playing" && !room.onlyBots && room.participants.some(p=>{
   const player = room.state.players[p.seat];
   return p.userId===userId && player && "kind" in player && player.kind==="human";
 });
 const spyfallGuessing=room?.status==="playing" && "clock" in room.state && room.state.guessingSeat!==undefined;
 const canEnd=room?.status==="playing" && room.development && canTest && room.hostId===userId && !spyfallGuessing;
 const backToLobby=()=>router.push(gameUrl(game.slug),{scroll:false});
 const canPropose=!!room && !room.development && !spyfallGuessing && (canAbandon || (simplifiedSpyfall && ownSeat!==undefined));
 const exit=room?.status==="playing" && (canAbandon || canEnd || simplifiedSpyfall)
  ? <MatchExitControl
    match={room}
    canPropose={canPropose}
    onOpen={()=>setRunning(false)}
    onLeave={!development || simplifiedSpyfall ? backToLobby : undefined}
    onIndividual={canAbandon ? async()=>{
     await abandonGame(code,randomUUID(),playback.confirmed.current!.version);
     if(development)await refresh();else backToLobby();
    } : undefined}
    onEndTest={canEnd ? async()=>{
     await managementRequest(`/matches/${code}/end-test`,commandResultSchema,"POST",{
      commandId:randomUUID(),expectedVersion:playback.confirmed.current!.version,
     });
     setRunning(false);
     setEndedTestId(room.id);
    } : undefined}
   /> : null;
 const controls=room?.development && canTest && room.hostId===userId && room.status==="playing" && room.onlyBots?<div role="group" aria-label="Controles de desenvolvimento" className="flex items-center gap-1"><Button size="icon" variant="ghost" disabled={busy || waitForPresentation} aria-label={running?"Pausar teste":"Reproduzir teste"} title={running?"Pausar teste":"Reproduzir teste"} aria-pressed={running} onClick={()=>setRunning(!running)}>{running?<Pause className="size-4"/>:<Play className="size-4"/>}</Button><Button size="icon" variant="ghost" disabled={busy || running || waitForPresentation} aria-label="Avançar jogada" title="Avançar jogada" onClick={()=>void step()}><StepForward className="size-4"/></Button></div>:null;
 if(code && !room)return error?<div role="alert" className="space-y-4"><p>{error}</p><Button variant="secondary" onClick={()=>{setError("");void refresh().catch(e=>setError(e instanceof Error?e.message:"Não foi possível abrir a partida."));}}>Tentar novamente</Button></div>:<Skeleton className="min-h-96 w-full" aria-label="Carregando partida"/>;
 if(replaying && room && room.status==="finished")return <GameReplay game={game} code={room.code} room={room} endpoint={`/matches/${room.code}/replay`} onClose={()=>setReplaying(false)}/>;
 const disconnected=room?.status==="playing" && connectionEpoch>=0 && !connected;
 const rematch=simplifiedSpyfall && room?.status==="finished" && (!room.development || canTest) && room.hostId===userId
  ? <Button disabled={busy || !connected} onClick={()=>void run(async()=>{
    await changeLobby(code,"start",randomUUID(),room.version);
    await refresh();
  })}>Jogar novamente</Button> : null;
 const result=simplifiedSpyfall ? rematch : room?.status==="finished" && !presentation.managesLive && !playback.animating && !playback.presenting
  ? <MatchResult key={room.id} room={room} result={presentation.result(room)} onReplay={()=>setReplaying(true)} onBackToLobby={backToLobby}/>
  : null;
 const exitControl=room?.status==="abandoned"
  ? <MatchResult key={room.id} room={room} onBackToLobby={backToLobby}/>
  : exit ?? ((!development || simplifiedSpyfall) ? <Button variant="secondary" size="sm" onClick={backToLobby}>Voltar ao lobby</Button> : null);
 const tableExit=permissions.canManageSite && !presentation.managesLive && room?.status==="playing" ? <>
  <AdminMatchCancelButton compact key={room.id} gameId={game.id} match={room} onCancelled={()=>{
   setRunning(false);
   void refresh().catch(reason=>setError(reason instanceof Error?reason.message:"Não foi possível atualizar a partida."));
  }}/>
  {exitControl}
 </> : exitControl;
 const table=room && room.status!=="lobby" && <MatchSpectatorsContext value={spectators}><Table game={game} room={room} viewerId={userId} busy={room.status==="abandoned" || busy || (room.game==="solo" ? playback.catchingUp : playback.animating) || (!presentation.managesLive && !connected)} controls={controls} exit={tableExit} play={play} onAbandoned={room.development ? setRoom : undefined} onAnimating={playback.setPresentationBusy} tableMotion={tracksMotion?{scope:`${room.code}:${Math.max(0,connectionEpoch)}:${playback.motionEpoch}:${disconnected?"offline":"online"}`}:undefined} audio={audio} resultControl={result}/></MatchSpectatorsContext>;
 const handoffName=room?.status==="playing" && room.projectedSeat != null ? room.state.players[room.projectedSeat]?.name : undefined;
 return <div className="space-y-4">
 {development && (!room || room.status==="lobby") && <LobbyScreen key={room?.id ?? "new"} development game={game} rankings={rankings} initial={{revision:code,match:null,lobby:room?.status==="lobby"?room:null,directory:{items:[],joined:[],owned:null,active:null},items:[],error:"",unavailable:false}} onTestOpen={setRoom} onTestStarted={openTest}/>}
 {room?.status==="playing" && !room.development && <CancellationNotice match={room}/>}
 {handoffName ? <LocalHandoff key={`${room!.code}:${viewerSeat}`} name={handoffName}>{table}</LocalHandoff> : table}
 {error && room?.status!=="abandoned" && <p role="alert" className="text-sm text-danger">{error}</p>}
 </div>;
}
