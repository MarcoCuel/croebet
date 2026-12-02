"use client";
import { playerProfile } from "../player-name";
import { useMemo } from "react";
import { soloViewSchema, soloActionSchema } from "@croebet/shared";
import type { GamePresentation, GameTableProps } from "../game-module";
import { Badge } from "@/components/ui/badge";
import { GameTableLayout } from "../game-table-layout";
import { GameControls } from "../game-controls";
import { CancellationNotice } from "../match-cancellation";
import { SoloTable } from "./solo-table";
function Table({game,room,controls,exit,viewerId,busy,play,onAnimating,replayControls,replayDelay,tableMotion,audio}:GameTableProps){
 const state=useMemo(()=>soloViewSchema.parse(room.state),[room.state]);
 const history=[...state.log].reverse().map(message=>{const seat=state.players.findIndex(p=>message.startsWith(`${p.name} `));const player=state.players[seat];return {message,player:player?playerProfile(room.participants, seat, player.name):undefined};});
 return <GameTableLayout history={history}><div className="min-w-0"><CancellationNotice match={room}/><SoloTable key={room.code} version={room.version} isReplay={!!replayControls} motion={{ timeScale: replayDelay ? 1000 / replayDelay : undefined, ...tableMotion }} state={room.status==="playing"?state:{...state,legalActions:[]}} busy={busy} play={action=>play(soloActionSchema.parse(action))} viewerSeat={room.participants.find(p=>p.userId===viewerId)?.seat} participants={room.participants} onAnimating={onAnimating} replayControls={replayControls} header={{identity:<><span data-game-title className="text-sm font-medium">{game.name}</span><Badge>Desenvolvimento</Badge></>,controls:<GameControls audio={audio} developmentControls={controls} exit={exit}/>}}/></div></GameTableLayout>;
}
export const presentation:GamePresentation={managesLive:false,Table,result:room=>{const s=soloViewSchema.parse(room.state);return {round:s.round,scoreLabel:"pts",players:s.players.map((p,seat)=>({seat,name:p.name,score:-p.points,winner:s.winners.includes(seat)}))};}};
