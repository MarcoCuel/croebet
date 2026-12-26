import type {ReactNode,ComponentType} from "react";
import type {GameAction,GameRecord,GameRoom} from "@croebet/shared";
import type {GameRankings} from "./game-ranking";
import type {GameResultSummary} from "./game-result";
import type {InitialMatches} from "./server-matches";
import type {useGameAudio} from "./use-game-audio";

import type {TableMotionOptions} from "./table-2d/motion";

export function usesTable2D(game: GameRoom["game"] | undefined) {
  return game === "skull" || game === "coup" || game === "solo" || game === "love-letter";
}

export type GameTableProps = {
  game:GameRecord; room:Exclude<GameRoom,{status:"lobby"}>;
  viewerId:string|null; busy:boolean; controls:ReactNode; exit:ReactNode;
  play:(action:GameAction, seat?:number)=>Promise<void>;
  resultControl?:ReactNode;
  onAbandoned?:(room:Exclude<GameRoom,{status:"lobby"}>)=>void;
  replayControls?:ReactNode;
  replayDelay?:number;
  tableMotion?:TableMotionOptions;
  /** Report active table motion so playback and the result can wait for it. */
  onAnimating?:(busy:boolean)=>void;
  audio?:ReturnType<typeof useGameAudio>;
};
export type GamePresentation = {
  managesLive:boolean;
  result:(room:Exclude<GameRoom,{status:"lobby"}>)=>GameResultSummary;
  Table:ComponentType<GameTableProps>;
  Entry?:ComponentType<{game:GameRecord|null;initial:InitialMatches;rankings?:GameRankings}>;
};
