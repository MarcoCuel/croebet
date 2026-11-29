"use client";
import {gameIdSchema,type GameRecord} from "@croebet/shared";
import type {InitialMatches} from "./server-matches";
import type {GameRankings} from "./game-ranking";
import {gamePresentations} from "./registry";

export function GameScreen({slug,game,initial,rankings}:{slug:string;game:GameRecord|null;initial:InitialMatches;rankings?:GameRankings}){
 const Entry=gamePresentations[gameIdSchema.parse(game?.moduleId ?? slug)].Entry;
 return Entry?<Entry game={game} initial={initial} rankings={rankings}/>:null;
}
