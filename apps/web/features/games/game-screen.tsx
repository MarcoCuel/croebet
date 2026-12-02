"use client";
import {useRouter} from "next/navigation";
import {gameIdSchema,gameSchema,type GameRecord} from "@croebet/shared";
import {Button} from "@/components/ui/button";
import type {InitialMatches} from "./server-matches";
import type {GameRankings} from "./game-ranking";
import {gamePresentations} from "./registry";
import {LobbyScreen} from "./lobby";
import {GameSession} from "./game-session";
import {GameReplay} from "./game-replay";
import {gameUrl} from "./game-url";

export function GameScreen({slug,game,initial,rankings}:{slug:string;game:GameRecord|null;initial:InitialMatches;rankings?:GameRankings}){
 const router=useRouter();
 const id=gameIdSchema.parse(initial.replay?.match.game ?? game?.moduleId ?? slug);
 const Entry=gamePresentations[id].Entry;
 if(Entry)return <Entry game={game} initial={initial} rankings={rankings}/>;
 if(initial.replay){
  const replay=initial.replay;
  const record=game ?? gameSchema.parse({id:replay.match.gameId,slug:id,moduleId:id,name:id.toUpperCase(),version:1,enabled:false,imageUrl:null});
  return <GameReplay key={initial.revision} game={record} code={replay.match.code} initialReplay={replay} onClose={()=>router.push(game?gameUrl(game.slug):"/jogos",{scroll:false})}/>;
 }
 if(!game)return null;
 if(initial.unavailable)return <div role="alert" className="space-y-4"><p>{initial.error}</p><Button onClick={()=>router.refresh()}>Tentar novamente</Button></div>;
 if(initial.match)return <GameSession key={initial.revision} game={game} initialRoom={initial.match}/>;
 return <LobbyScreen key={initial.revision} game={game} initial={initial} rankings={rankings}/>;
}
