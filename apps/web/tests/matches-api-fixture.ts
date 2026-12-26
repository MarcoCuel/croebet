import { lobbyInvitationDurationMs, matchSummarySchema, flip7OptionsSchema } from "@croebet/shared";
import type { IncomingMessage, ServerResponse, Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { randomUUID } from "node:crypto";
import { casualSeatCommandSchema, realtimeRequestSchema, createMatchSchema, updateLobbySchema, matchCommandSchema, matchResultSchema, type Room, type MatchFrame, type MatchParticipant } from "@croebet/shared";
import { flip7Driver } from "../../api/src/modules/games/flip7/driver";
import { createGame, replaceWithBot, type Game } from "../../api/src/modules/games/flip7/engine";
import { execute } from "../../api/src/modules/matches/execution";

export const matchUsers=[{id:"93089d02-0b34-4b78-9d3e-f2679c190b5b",username:"Marco",displayName:"Marco",role:"user"},{id:"93089d02-0b34-4b78-9d3e-f2679c190b5d",username:"Beto",displayName:"Beto",role:"user"}];
export const fixtureUser=(req:IncomingMessage)=>!req.headers.cookie?.includes("game-fixture-")?null:matchUsers[req.headers.cookie?.includes("game-fixture-beto")?1:0];
export function matchesFixture() {
  const states=new Map<string,{room:Room;privateState?:Game;frames:MatchFrame[]}>();
  const receipts=new Map<string,unknown>();
  const commands:unknown[]=[];
  const invitations=new Map<string,{code:string;sender:string;target:string;expiresAt:string}>();
  const streams=new Set<{socket:Socket;code:string|null;actor:string;version:number;active:boolean}>();
  let failAfterCommit=false;
  let createdCount=0;
  let csrfCount=0;
  const roomFor = (room: Room, actor: string): Room => room.status === "playing" && room.casual ? {
    ...room, controlledSeats: room.participants.filter(player => player.userId === actor || player.localControllerId === actor)
      .filter(player => room.state.players[player.seat]?.kind === "human").map(player => player.seat),
  } : room;
  const directory=(actor:string)=>{
    for(const {room} of states.values())if(room.status==="lobby"){
      room.confirmedUserIds=room.entryAmount>0?[...new Set([room.hostId,...room.confirmedUserIds.filter(id=>room.participants.some(p=>p.userId===id))])]:[];
      room.onlineUserIds=[...new Set([...streams].filter(s=>s.active && room.participants.some(p=>p.userId===s.actor)).map(s=>s.actor))];
      room.onlineUserIds.push(...room.participants.filter(p => p.localControllerId && room.onlineUserIds.includes(p.localControllerId)).map(p => p.userId));
      room.pendingInvitations=[...invitations.values()].filter(i=>i.code===room.code && !room.participants.some(p=>p.userId===i.target)).map(i=>({userId:i.target,username:matchUsers.find(u=>u.id===i.target)?.username ?? "Ana",avatarUrl:null}));
    }
    const items=[...states.values()].map(s=>s.room).filter(room=>room.status==="lobby");
    const joined=items.filter(room=>room.participants.some(person=>person.userId===actor));
    const ownedLobbies=joined.filter(room=>!room.development && room.hostId===actor);
    const owned=ownedLobbies[0] ?? null;
    const active=[...states.values()].map(s=>s.room).find(room=>room.status==="playing" && room.participants.some(p=>p.userId===actor && room.state.players[p.seat].kind==="human")) ?? null;
    const testRooms=[...states.values()].map(s=>s.room).filter(r=>r.development && (r.hostId===actor || r.participants.some(p=>p.userId===actor)));
    const testLobbies=testRooms.filter(r=>r.status==="lobby");
    const testMatches=testRooms.filter(r=>r.status==="playing").map(r=>{if(r.status==="lobby")throw Error("Partida não iniciada");const {state,durationSeconds,activeDurationSeconds,...summary}=r;void durationSeconds;void activeDurationSeconds;return matchSummarySchema.parse({...summary,round:state.round,controllerIds:[]});});
    return {items:items.filter(r=>!r.development),joined:joined.filter(r=>!r.development),ownedLobbies,owned:owned?.development?null:owned,active:active?.development?null:active,testLobbies,testMatches};
  };
  function replace(saved:{room:Room;privateState?:Game;frames:MatchFrame[]},seat:number){
    if(!saved.privateState)throw Error("Partida não iniciada");
    const before=flip7Driver.project(saved.privateState),state=replaceWithBot(saved.privateState,seat),version=saved.room.version+1;
    const humans=saved.room.participants.filter(person=>state.players[person.seat].kind==="human");
    const result=humans.length?execute(flip7Driver,state,version):{state,version,frames:[],status:"abandoned" as const};
    const frames:MatchFrame[]=[{action:{type:"replace",seat},state:flip7Driver.project(state),version},...result.frames];
    saved.privateState=result.state;saved.frames.push(...frames);
    saved.room={...saved.room,activeDurationSeconds:null,durationSeconds:result.status==="finished"?754:null,status:result.status,version:result.version,state:flip7Driver.project(result.state),hostId:humans.some(p=>p.userId===saved.room.hostId)?saved.room.hostId:humans[0]?.userId ?? saved.room.hostId};
    return {match:saved.room,before,frames};
  }
  const matchSummaries=()=>[...states.values()].flatMap(({room})=>{
    if(room.status!=="playing")return [];
    const {state,durationSeconds,activeDurationSeconds,...summary}=room;void durationSeconds;void activeDurationSeconds;
    return [{...summary,round:state.round,controllerIds:room.participants.filter(p=>state.players[p.seat]?.kind==="human").map(p=>p.userId)}];
  });
  function notify(){for(const stream of streams){
    stream.socket.emit("lobbies",directory(stream.actor));
    stream.socket.emit("matches",{items:matchSummaries()});
    stream.socket.emit("invitations",{items:[...invitations.values()].filter(i=>i.target===stream.actor && states.get(i.code)?.room.status==="lobby").map(i=>({code:i.code,username:matchUsers.find(u=>u.id===i.sender)!.username,avatarUrl:null,expiresAt:i.expiresAt}))});
    if(!stream.code)continue;
    const saved=states.get(stream.code);
    if(!saved){stream.socket.emit("room-closed",{matchCode:stream.code,message:"Sala encerrada."});stream.code=null;continue;}
    if(saved.room.version<=stream.version && saved.room.status!=="lobby")continue;
    const frames=saved.frames.filter(f=>f.version>stream.version);
    const reset=!frames.length || frames[0].version!==stream.version+1;
    stream.socket.emit("room",{room:roomFor(saved.room,stream.actor),frames:reset?[]:frames,reset});stream.version=saved.room.version;
  }}
  let rejectedWatches=0;
  const watches: {code?:string;active?:boolean}[]=[];
  return {commands,states,watches,rejectNextWatch(){rejectedWatches++;},disconnectUser(userId:string){for(const stream of streams)if(stream.actor===userId)stream.socket.conn.close();},attach(server:HttpServer){
    const io=new Server(server,{path:"/api/v1/realtime",addTrailingSlash:false,transports:["websocket"]});
    io.use((socket,next)=>{
      const csrf=socket.request.headers.cookie?.match(/(?:^|; )fixture-csrf=([^;]+)/)?.[1];
      next(csrf && socket.handshake.auth.csrf===csrf?undefined:new Error("CSRF must precede WebSocket upgrade"));
    });
    io.on("connection",socket=>{
      const actor=fixtureUser(socket.request)?.id ?? "visitor";
      const stream={socket,actor,code:null as string|null,version:0,active:false};streams.add(stream);notify();
      socket.on("watch",(input,ack)=>{
        watches.push(input);
        if(input.active!==false && rejectedWatches>0){rejectedWatches--;ack({ok:false,error:{code:"RATE_LIMIT",message:"Muitas alterações de sala. Reconectando em até um minuto."}});return;}
        stream.active=input.active!==false;stream.code=stream.active?input.code ?? null:null;stream.version=input.afterVersion ?? 0;
        notify();ack({ok:true,data:{ok:true}});
      });
      socket.on("request",async(value,ack)=>{
        try{
          const request=realtimeRequestSchema.parse(value);
          const suffix=request.type==="create"?"":request.type==="presence"?"/presence":`/${"code" in request?request.code:""}/${request.type==="command"?"commands":request.type}`;
          const response=await fetch(`http://127.0.0.1:3201/api/v1/matches${suffix}`,{method:"POST",headers:{cookie:socket.request.headers.cookie ?? "","content-type":"application/json"},body:JSON.stringify("input" in request?request.input:{})});
          const data=await response.json();
          ack(response.ok?{ok:true,data}:{ok:false,error:{code:"FIXTURE_ERROR",message:data.error.message}});
        }catch{ack({ok:false,error:{code:"FIXTURE_ERROR",message:"Ação indisponível."}});}
      });
      socket.on("disconnect",()=>{streams.delete(stream);notify();});
    });
    return ()=>{io.disconnectSockets(true);io.engine.close();};
  },failNextResponse(){failAfterCommit=true;},async handler(request:IncomingMessage,response:ServerResponse){
    const url=new URL(request.url ?? "/","http://fixture"),path=url.pathname;
    if(!path.startsWith("/api/v1/matches") && path!=="/api/v1/auth/csrf")return false;
    const actor=fixtureUser(request) ?? {id:"visitor",username:"Visitante",displayName:"Visitante"};
    response.setHeader("content-type","application/json");
    const send=(body:unknown,status=200)=>{response.statusCode=status;response.end(JSON.stringify(body));return true;};
    if(path==="/api/v1/auth/csrf"){
      const token=`test-csrf-${++csrfCount}`;
      response.setHeader("set-cookie",`fixture-csrf=${token}; Path=/; HttpOnly; SameSite=Lax`);
      return send({token});
    }
    if(path==="/api/v1/matches/lobbies")return send(directory(actor.id));
    if(path==="/api/v1/matches/presence")return send({items:[...invitations.values()].filter(i=>i.target===actor.id && states.get(i.code)?.room.status==="lobby" && !states.get(i.code)?.room.participants.some(p=>p.userId===actor.id)).map(i=>({code:i.code,username:matchUsers.find(u=>u.id===i.sender)!.username,avatarUrl:null,expiresAt:i.expiresAt}))});
    if(path.endsWith("/players")){
      const room=states.get(path.split("/")[4])?.room;
      const candidates=[
        ...matchUsers.map(user=>({userId:user.id,username:user.username,displayName:user.displayName,avatarUrl:null,online:true})),
        {userId:"93089d02-0b34-4b78-9d3e-f2679c190b5e",username:"Ana",displayName:"Ana Ribeiro",avatarUrl:null,online:false},
      ];
      const query = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      const items = candidates
        .filter(user => !room?.participants.some(person => person.userId === user.userId)
          && [user.username, user.displayName].some(value => value.toLowerCase().includes(query)))
        .map(user => ({ ...user, invited: invitations.has(`${room?.code}:${user.userId}`) }));
      return send({items,hasMore:false});
    }

    if(request.method==="GET" && path==="/api/v1/matches")return send({items:matchSummaries()});
    const code=path.split("/")[4];
    if(request.method==="GET")return states.has(code)?send(roomFor(states.get(code)!.room,actor.id)):send({error:{message:"Sala não encontrada."}},404);
    if(actor.id==="visitor")return send({error:{message:"Entre para jogar."}},401);
    let raw="";for await(const chunk of request)raw+=String(chunk);const body=raw?JSON.parse(raw):{};
    if(path.endsWith("/decline")){invitations.delete(`${code}:${actor.id}`);const saved=states.get(code);if(saved)saved.room.version++;notify();return send({ok:true});}
    if(path.endsWith("/invite")){invitations.set(`${code}:${body.targetUserId}`,{code,sender:actor.id,target:body.targetUserId,expiresAt:new Date(Date.now()+lobbyInvitationDurationMs).toISOString()});const saved=states.get(code);if(saved)saved.room.version++;notify();return send({ok:true});}
    const key=`${actor.id}:${body.commandId ?? body.requestId}`;
    if(receipts.has(key)){notify();return send(receipts.get(key));}
    const person=(seat:number):MatchParticipant=>({userId:actor.id,username:actor.username,displayName:actor.displayName,avatarUrl:null,seat});
    const rematch=path.endsWith("/rematch");
    if(path==="/api/v1/matches" || rematch){
      const source=rematch ? states.get(code)?.room : undefined;
      if(rematch && (source?.status!=="finished" || !source.participants.some(player=>player.userId===actor.id)))
        return send({error:{message:"Revanche indisponível."}},409);
      const input=source ?? createMatchSchema.parse(body);
      if(directory(actor.id).ownedLobbies.some(lobby => !!lobby.casual === !!input.casual))return send({error:{message:"Você já tem um lobby criado."}},409);
      const nextCode=(++createdCount).toString(16).padStart(12,"0").toUpperCase();
      const room:Room={...(input.casual ? { casual: true } : {}),development:input.development,bots:input.bots,onlyBots:input.onlyBots,entryAmount:input.entryAmount,potTotal:0,payouts:[],settlement:null,confirmedUserIds:input.entryAmount>0?[actor.id]:[],id:randomUUID(),code:nextCode,game:"flip7",rulesVersion:1,version:1,status:"lobby",state:null,pendingInvitations:[],onlineUserIds:[],capacity:input.capacity,options:input.options,hostId:actor.id,participants:[person(0)]};
      for(const player of source?.participants ?? []){
        if(player.userId===actor.id)continue;
        invitations.set(`${nextCode}:${player.userId}`,{code:nextCode,sender:actor.id,target:player.userId,expiresAt:new Date(Date.now()+lobbyInvitationDurationMs).toISOString()});
      }
      states.set(nextCode,{room,frames:[]});receipts.set(key,room);notify();return send(room);
    }
    const saved=states.get(code);if(!saved)return send({error:{message:"Sala não encontrada."}},404);
    if(path.endsWith("/casual-seat")){
      const { change, expectedVersion } = casualSeatCommandSchema.parse(body);
      const { room } = saved;
      if (room.status !== "lobby" || !room.casual || room.hostId !== actor.id || room.version !== expectedVersion)
        return send({ error: { message: "Vaga indisponível." } }, 409);
      if (change.type === "add") {
        const { settings } = change;
        const seat = Array.from({ length: room.capacity }, (_, index) => index).find(index => !room.participants.some(p => p.seat === index));
        if (seat === undefined) return send({ error: { message: "Não há vagas." } }, 409);
        room.participants.push({ userId: randomUUID(), username: "", displayName: settings.name, avatarUrl: null, seat,
          ...(settings.kind === "bot" ? { bot: true } : { localControllerId: actor.id }) });
      } else if (change.type === "edit") {
        room.participants = room.participants.map(p => p.userId === change.participantId ? { ...p, displayName: change.settings.name } : p);
      } else room.participants = room.participants.filter(p => p.userId !== change.participantId);
      saved.room = { ...room, version: room.version + 1 };
      receipts.set(key, saved.room); notify(); return send(saved.room);
    }
    if(path.endsWith("/kick")){
      const target=saved.room.participants.find(p=>p.userId===body.targetUserId);
      if(saved.room.hostId!==actor.id || !target || target.userId===actor.id || body.expectedVersion!==saved.room.version)return send({error:{message:"Expulsão indisponível."}},409);
      if(saved.room.status==="lobby")saved.room={...saved.room,version:saved.room.version+1,participants:saved.room.participants.filter(p=>p.userId!==target.userId)};
      else replace(saved,target.seat);
      receipts.set(key,saved.room);notify();return send(saved.room);
    }
    if(path.endsWith("/confirm-entry")){
      if(saved.room.status!=="lobby" || !saved.room.participants.some(p=>p.userId===actor.id) || saved.room.version!==body.expectedVersion || saved.room.entryAmount!==body.entryAmount)return send({error:{message:"A sala mudou. Confira o valor."}},409);
      saved.room={...saved.room,version:saved.room.version+1,confirmedUserIds:[...new Set([...saved.room.confirmedUserIds,actor.id])]};
      receipts.set(key,saved.room);notify();return send(saved.room);
    }
    if(path.endsWith("/update")){
      const settings=updateLobbySchema.parse(body);
      if(saved.room.status!=="lobby" || saved.room.hostId!==actor.id)return send({error:{message:"Somente o host pode alterar uma sala aberta."}},403);
      if(settings.expectedVersion!==saved.room.version || settings.capacity<saved.room.participants.length)return send({error:{message:"Confira os participantes e tente novamente."}},409);
      saved.room={...saved.room,version:saved.room.version+1,capacity:settings.capacity,options:settings.options,entryAmount:settings.entryAmount,confirmedUserIds:settings.entryAmount===saved.room.entryAmount?saved.room.confirmedUserIds:settings.entryAmount>0?(settings.entryAmount<saved.room.entryAmount?saved.room.participants.map(p=>p.userId):[saved.room.hostId]):[]};
      receipts.set(key,saved.room);notify();return send(saved.room);
    }
    if(path.endsWith("/join")){
      if(saved.room.status!=="lobby" || saved.room.participants.length>=saved.room.capacity)return send({error:{message:"Sala indisponível."}},409);
      if(!saved.room.participants.some(p=>p.userId===actor.id))saved.room={...saved.room,version:saved.room.version+1,confirmedUserIds:saved.room.entryAmount>0?[...saved.room.confirmedUserIds,actor.id]:saved.room.confirmedUserIds,participants:[...saved.room.participants,person(saved.room.participants.length)]};
      invitations.delete(`${code}:${actor.id}`);
      receipts.set(key,saved.room);notify();return send(saved.room);
    }
    if(path.endsWith("/leave") || path.endsWith("/close")){
      const closing=path.endsWith("/close");
      if(saved.room.status!=="lobby" || !saved.room.participants.some(p=>p.userId===actor.id))return send({error:{message:"Sala indisponível."}},409);
      const isHost=saved.room.hostId===actor.id;
      if(closing && (!isHost || saved.room.version!==body.expectedVersion))return send({error:{message:"Não foi possível encerrar a sala."}},409);
      const people=saved.room.participants.filter(p=>p.userId!==actor.id);
      const nextHost=isHost ? people.find(person=>![...states.values()].some(({room})=>room.status==="lobby" && room.game===saved.room.game && room.hostId===person.userId))?.userId : saved.room.hostId;
      if(closing || !nextHost){
        const reason=closing ? "host-closed" : "no-eligible-host";
        for(const stream of streams)if(saved.room.participants.some(person=>person.userId===stream.actor))stream.socket.emit("lobby-closed",{code,reason});
        const closed={code,status:"closed"};states.delete(code);receipts.set(key,closed);notify();return send(closed);
      }
      saved.room={...saved.room,version:saved.room.version+1,participants:people,hostId:nextHost};
      receipts.set(key,saved.room);notify();return send(saved.room);
    }
    if(path.endsWith("/start")){
      if(saved.room.status==="lobby" && saved.room.entryAmount>0 && saved.room.confirmedUserIds.length!==saved.room.participants.length)return send({error:{message:"Todos precisam confirmar a entrada."}},409);
      if(saved.room.hostId!==actor.id || saved.room.participants.length<2 || (saved.room.status==="lobby" && (saved.room.pendingInvitations.length>0 || saved.room.participants.some(p=>!p.bot && ![...streams].some(s=>s.active && s.actor===(p.localControllerId ?? p.userId))))))return send({error:{message:"Aguarde mais jogadores."}},409);
      const game=createGame(saved.room.participants.map(p=>({name:p.displayName,kind:p.bot ? "normal" as const : "human" as const})),42,flip7OptionsSchema.parse(saved.room.options));
      for(const value of [11,10]){const index=game.deck.findIndex(c=>c.type==="number" && c.value===value);game.deck.push(...game.deck.splice(index,1));}
      const version=saved.room.version+1,result=execute(flip7Driver,game,version);
      saved.privateState=result.state;saved.frames.push({action:{type:"start"},state:result.before,version},...result.frames);
      const {pendingInvitations: _pending,onlineUserIds: _online,confirmedUserIds: _confirmed,...base}=saved.room as Extract<Room,{status:"lobby"}>;
      void _pending;void _online;void _confirmed;
      saved.room={...base,activeDurationSeconds:null,durationSeconds:null,potTotal:base.entryAmount*base.participants.length,settlement:base.entryAmount?"pending":null,status:result.status,version:result.version,state:flip7Driver.project(result.state)};
      receipts.set(key,saved.room);notify();return send(saved.room);
    }
    if(saved.room.status==="lobby" || !saved.privateState)return send({error:{message:"A partida não começou."}},409);
    commands.push(body);
    if(body.expectedVersion!==saved.room.version)return send({error:{message:"A partida mudou."}},409);
    const seat=saved.privateState.bonusChoice ?? saved.privateState.pending?.source ?? saved.privateState.turn;
    if(!path.endsWith("/abandon") && !saved.room.participants.some(p => p.seat === seat && (p.userId === actor.id || (saved.room.casual && body.seat === seat && p.localControllerId === actor.id))))return send({error:{message:"Aguarde sua vez."}},403);
    if(path.endsWith("/abandon")){
      const member=saved.room.participants.find(p=>p.userId===actor.id)!;
      const reply=matchResultSchema.parse(replace(saved,member.seat));receipts.set(key,reply);notify();return send(reply);
    }
    const result=execute(flip7Driver,saved.privateState,saved.room.version,matchCommandSchema.parse(body).action);
    saved.privateState=result.state;saved.frames.push(...result.frames);saved.room={...saved.room,version:result.version,status:result.status,state:flip7Driver.project(result.state)};
    const reply=matchResultSchema.parse({match:saved.room,before:result.before,frames:result.frames});receipts.set(key,reply);
    if(failAfterCommit){failAfterCommit=false;return send({error:{message:"Resposta indisponível."}},503);}
    notify();return send(reply);
  }};
}
