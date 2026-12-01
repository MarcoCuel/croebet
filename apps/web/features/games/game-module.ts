import type {ReactNode,ComponentType} from "react";
import type {GameAction,GameRecord,GameRoom} from "@croebet/shared";
import type {GameRankings} from "./game-ranking";
import type {GameResultSummary} from "./game-result";
import type {InitialMatches} from "./server-matches";
import type {useGameAudio} from "./use-game-audio";

export type GameTableProps = {
  game:GameRecord; room:Exclude<GameRoom,{status:"lobby"}>;
  viewerId:string|null; busy:boolean; controls:ReactNode; exit:ReactNode;
  play:(action:GameAction)=>Promise<void>;
  resultControl?:ReactNode;
  replayControls?:ReactNode;
  replayDelay?:number;
  onAnimating?:(busy:boolean)=>void;
  audio?:ReturnType<typeof useGameAudio>;
};
export type GamePresentation = {
  managesLive:boolean;
  result:(room:Exclude<GameRoom,{status:"lobby"}>)=>GameResultSummary;
  Table:ComponentType<GameTableProps>;
  Entry?:ComponentType<{game:GameRecord|null;initial:InitialMatches;rankings?:GameRankings}>;
};
