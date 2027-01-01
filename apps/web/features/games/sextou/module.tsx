"use client";

import { ReceiptText } from "lucide-react";
import { sextouViewSchema } from "@croebet/shared";
import type { GamePresentation } from "../game-module";
import { SextouRules } from "./rules";
import { SextouTable } from "./table";

export const presentation: GamePresentation = {
  managesLive: false,
  Table: SextouTable,
  rules: options => <SextouRules options={options} />,
  result: room => {
    const state = sextouViewSchema.parse(room.state);
    return {
      round: state.round, scoreLabel: "contas", scoreIcon: ReceiptText,
      players: state.players.map((player, seat) => ({ seat, name: player.name, score: player.score, winner: state.winners.includes(seat),
        // Fewer bills is better, so the order comes from the placement.
        placement: 1 + state.players.filter(other => other.score < player.score).length })),
    };
  },
};
