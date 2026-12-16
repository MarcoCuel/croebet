"use client";

import dynamic from "next/dynamic";
import { hexislandViewSchema } from "@croebet/shared/hexisland";
import { Skeleton } from "@/components/ui/skeleton";
import type { GamePresentation } from "../game-module";

const HexislandTable = dynamic(() => import("./module"), {
  loading: () => <Skeleton className="min-h-96 w-full" aria-label="Carregando mesa do HEXISLAND" />,
});

export const presentation: GamePresentation = {
  managesLive: false,
  Table: props => <HexislandTable key={props.room.code} {...props} />,
  result(room) {
    const state = hexislandViewSchema.parse(room.state);
    return {
      round: state.round,
      scoreLabel: "pontos",
      players: state.players.map((player, seat) => ({
        seat, name: player.name, score: player.publicPoints, winner: state.winners.includes(seat),
      })),
    };
  },
};
