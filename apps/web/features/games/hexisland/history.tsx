import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import {
  RESOURCES, diceSchema, type HexislandHistoryEvent, type HexislandProjection, type Resource,
} from "@croebet/shared/hexisland";
import { ProfileLink } from "@/features/profile/profile-link";
import type { GameHistoryEntry } from "../game-history";
import type { GameTableProps } from "../game-module";
import { BuildingArt } from "./renderers/svg/board-pieces";
import { classicSkin } from "./skins/classic";
import { DevCardIcon, Die, ResourceIcon, pieceStyle } from "./skins/svg";

type Piece = Extract<HexislandHistoryEvent, { type: "piece" }>["piece"];
const pieceLabels = { road: "Estrada", settlement: "Povoado", city: "Cidade", robber: "Ladrão" };

function PieceIcon({ piece, seat }: { piece: Piece; seat: number }) {
  const color = classicSkin.playerColors[seat]!;
  return <svg className="size-6 shrink-0" viewBox="-14 -14 28 28" role="img" aria-label={pieceLabels[piece]}
    style={pieceStyle(color.fill, color.stroke)}>
    {piece === "road" ? <g strokeLinecap="round">
      <path d="M-7 7 7-7" stroke={color.stroke} strokeWidth={7} />
      <path d="M-7 7 7-7" stroke={color.fill} strokeWidth={4} />
    </g> : piece === "robber" ?
      <g dangerouslySetInnerHTML={{ __html: classicSkin.pieces.robber }} /> :
      <g transform={piece === "settlement" ? "scale(.78)" : undefined}>
        <BuildingArt kind={piece} color={color} art={classicSkin.pieces[piece]} />
      </g>}
  </svg>;
}

function ResourceChip({ resource, count }: { resource: Resource; count?: number }) {
  const { color, label } = classicSkin.resources[resource];
  const description = count === undefined ? label : `${label}: ${count}`;
  return <span role="img" aria-label={description} title={description}
    className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded border px-1 font-semibold text-foreground tabular-nums"
    style={{ borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 24%, transparent)` }}>
    <ResourceIcon resource={resource} size={16} />
    {count !== undefined && <span aria-hidden="true">{count}</span>}
  </span>;
}

const legacyPieces: Record<string, Piece> = {
  "construiu uma estrada.": "road",
  "construiu um povoado.": "settlement",
  "construiu uma cidade.": "city",
  "moveu o ladrão.": "robber",
};

function legacyEvent(message: string, players: HexislandProjection["players"]): HexislandHistoryEvent | string {
  const owners = players.filter(player => message.startsWith(player.name + " "));
  const [owner] = owners;
  if (!owner || owners.length !== 1) return message;
  const player = Number(owner.id);
  const text = message.slice(owner.name.length + 1);
  const roll = /^rolou ([1-6]) \+ ([1-6])\.$/.exec(text);
  if (roll) return { type: "dice", player, dice: diceSchema.parse([Number(roll[1]), Number(roll[2])]) };
  if (Object.hasOwn(legacyPieces, text)) return { type: "piece", player, piece: legacyPieces[text]! };
  return { type: "notice", player, text };
}

export function hexislandHistory(view: HexislandProjection, participants: GameTableProps["room"]["participants"]): GameHistoryEntry[] {
  const profiles = view.players.map((player, seat) => {
    const participant = participants.find(person => person.seat === seat);
    return { name: player.name, username: participant?.username, avatarUrl: participant?.avatarUrl, equippedHatUrl: participant?.equippedHatUrl };
  });
  const line = (seat: number, action: string, detail?: ReactNode): GameHistoryEntry => {
    const profile = profiles[seat];
    if (!profile) return { message: <span className="flex flex-wrap items-center gap-1">{action}{detail}</span> };
    const color = classicSkin.playerColors[seat]?.fill;
    return {
      player: profile,
      message: <span className="flex flex-wrap items-center gap-1">
        <ProfileLink profile={profile} className="min-w-0 font-semibold wrap-anywhere text-foreground">
          <span className="rounded px-1 py-0.5" style={{ backgroundColor: `color-mix(in srgb, ${color} 35%, transparent)` }}>{profile.name}</span>
        </ProfileLink>
        <span>{action}</span>
        {detail}
      </span>,
    };
  };

  return view.log.toReversed().flatMap((entry): GameHistoryEntry[] => {
    const event = typeof entry === "string" ? legacyEvent(entry, view.players) : entry;
    if (typeof event === "string") return [{ message: event }];
    switch (event.type) {
      case "dice":
        return [line(event.player, "rolou", <span className="flex gap-0.5">
          <Die value={event.dice[0]} size={22} /><Die value={event.dice[1]} size={22} />
        </span>)];
      case "production": {
        const entries = event.gains.map(({ player, resources }) => line(player, "recebeu",
          RESOURCES.filter(resource => resources[resource] > 0)
            .map(resource => <ResourceChip key={resource} resource={resource} count={resources[resource]} />)));
        if (event.blocked.length) entries.push({ message: <span className="flex flex-wrap items-center gap-1">
          Estoque insuficiente {event.blocked.map(resource => <ResourceChip key={resource} resource={resource} />)}
        </span> });
        return entries.length ? entries : [{ message: "Sem produção." }];
      }
      case "piece":
        return [line(event.player, event.piece === "robber" ? "moveu" : "construiu", <PieceIcon piece={event.piece} seat={event.player} />)];
      case "card": {
        const label = event.card ? classicSkin.devCards[event.card].label : "Carta de desenvolvimento";
        return [line(event.player, event.card ? "jogou" : "comprou",
          <span role="img" aria-label={label} title={label} className="inline-flex size-6 items-center justify-center rounded border border-contrast/15 bg-contrast/5 text-foreground">
            <DevCardIcon card={event.card} className="size-4" />
          </span>)];
      }
      case "bankTrade":
        return [line(event.player, "trocou no banco", <span className="flex items-center gap-1">
          <ResourceChip resource={event.give} count={event.giveCount} />
          <ArrowRight className="size-3" aria-hidden="true" />
          <ResourceChip resource={event.receive} count={1} />
        </span>)];
      case "turn":
        return [{ ...line(event.player, `Turno ${event.number}`), separator: true }];
      case "notice":
        return [line(event.player, event.text)];
    }
  });
}
