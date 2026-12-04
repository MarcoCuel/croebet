"use client";

import type { GamePresentation } from "../game-module";
import { CodenamesTable } from "./codenames-table";
import { teamLabels } from "./labels";

export const presentation: GamePresentation = {
  managesLive: false,
  Table: CodenamesTable,
  result: room => {
    const state = room.state;
    if ("masterSlots" in state) return {
      round: state.round, scoreLabel: "Palavras restantes", players: [],
      teamWinner: state.winner ? teamLabels[state.winner] : undefined,
      teams: (["brand", "secondary"] as const).map(team => ({ name: teamLabels[team], remaining: state.remaining[team], winner: state.winner === team })),
    };
    return { round: 1, scoreLabel: "", players: [] };
  },
};
