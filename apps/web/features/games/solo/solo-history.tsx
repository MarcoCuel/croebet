import { soloCardLabel, soloColors, type SoloCardFace, type SoloView } from "@croebet/shared";
import type { GameHistoryEntry } from "../game-history";
import { playerProfile } from "../player-name";
import { SoloCardPreview } from "./solo-card";

const faces: SoloCardFace[] = [
  ...soloColors.flatMap(color => [
    ...Array.from({ length: 9 }, (_, index) => ({ kind: "number" as const, color, number: index + 1 })),
    ...(["skip", "reverse", "draw2", "swap"] as const).map(kind => ({ kind, color, number: null })),
  ]),
  ...(["wild", "draw4", "rotate"] as const).map(kind => ({ kind, color: null, number: null })),
];
const facesByLabel = new Map(faces.map(face => [soloCardLabel(face), face]));

export function soloHistory(
  { players, log }: Pick<SoloView, "players" | "log">,
  participants: Parameters<typeof playerProfile>[0],
): GameHistoryEntry[] {
  const seats = players.map(({ name }, seat) => ({ name, seat }))
    .sort((a, b) => b.name.length - a.name.length);

  // Saved replays keep the public log even after the discard pile is recycled.
  return [...log].reverse().map(message => {
    const actor = seats.find(({ name }) => message.startsWith(`${name} `));
    if (!actor) return { message };

    const player = playerProfile(participants, actor.seat, actor.name);
    const play = message.slice(actor.name.length).match(/^ jogou (.+?)(?: \(.*| em .*|\.)$/);
    if (!play) return { message, player };
    const face = facesByLabel.get(play[1]);
    if (!face) return { message, player };

    return {
      message: `${actor.name} jogou`,
      player,
      card: <SoloCardPreview card={face} />,
    };
  });
}
