"use client";
import { playerProfile } from "../player-name";
import { useMemo } from "react";
import { soloViewSchema, soloActionSchema, soloCardPoints } from "@croebet/shared";
import { CircleMinus } from "lucide-react";
import type { GamePresentation, GameTableProps } from "../game-module";
import { Badge } from "@/components/ui/badge";
import { GameControls } from "../game-controls";
import { CancellationNotice } from "../match-cancellation";
import { SoloTable } from "./solo-table";
function Table({game,room,controls,exit,viewerId,busy,play,onAnimating,replayControls,resultControl,replayDelay,tableMotion,audio}:GameTableProps){
 const state=useMemo(()=>soloViewSchema.parse(room.state),[room.state]);
 const history=[...state.log].reverse().map(message=>{const seat=state.players.findIndex(p=>message.startsWith(`${p.name} `));const player=state.players[seat];return {message,player:player?playerProfile(room.participants, seat, player.name):undefined};});
 return <SoloTable history={history} notice={<CancellationNotice match={room}/>} key={room.code} version={room.version} isReplay={!!replayControls} motion={{ timeScale: replayDelay ? 1000 / replayDelay : undefined, ...tableMotion }} state={room.status==="playing"?state:{...state,legalActions:[]}} busy={busy} play={action=>play(soloActionSchema.parse(action))} viewerSeat={room.participants.find(p=>p.userId===viewerId)?.seat} participants={room.participants} onAnimating={onAnimating} replayControls={replayControls} resultControl={resultControl} header={{identity:<><span data-game-title className="text-sm font-medium">{game.name}</span><Badge>Desenvolvimento</Badge></>,controls:<GameControls audio={audio} developmentControls={controls} exit={exit}/>}}/>;
}
export const presentation: GamePresentation = {
  managesLive: false,
  Table,
  result: room => {
    const state = soloViewSchema.parse(room.state);
    const handScores = state.players.map(player => player.hand?.reduce((sum, card) => sum + soloCardPoints(card), 0));
    // At the end of a round, turn is the first round winner. Tied winners
    // in a blocked round have the same hand value and take no penalty.
    const winningHand = handScores[state.turn];
    return {
      round: state.round,
      scoreLabel: "pontos no total",
      scoreIcon: CircleMinus,
      players: state.players.map((player, seat) => {
        const handScore = handScores[seat];
        const roundScore = state.round === 1 ? -player.points
          : state.phase === "over" && handScore !== undefined && winningHand !== undefined
            ? handScore === winningHand ? 0 : -handScore
            : undefined;
        return { seat, name: player.name, score: -player.points, roundScore, winner: state.winners.includes(seat) };
      }),
    };
  },
};
