import {
  COSTS, PIECE_LIMITS, canAfford, legalCityVertices, legalRoadEdges, legalSettlementVertices, legalSetupRoadEdges,
  type GameView,
} from "@croebet/shared/hexisland";

export type PickKind = "settlement" | "city" | "road" | "robber";
export type BuildMode = "road" | "settlement" | "city" | null;
export interface Interaction {
  kind: PickKind | null;
  /** ids legais: vértices, arestas ou hexágonos, conforme `kind`. */
  legal: string[];
  hint: string | null;
}

export const meOf = (v: GameView) => v.players.find((p) => p.id === v.viewer);
export const isMyTurn = (v: GameView) => v.players[v.turn]?.id === v.viewer;

const count = (v: GameView) => {
  const me = v.viewer;
  const b = Object.values(v.buildings).filter((x) => x.owner === me);
  return {
    road: Object.values(v.roads).filter((o) => o === me).length,
    settlement: b.filter((x) => x.kind === "settlement").length,
    city: b.filter((x) => x.kind === "city").length,
  };
};

/** O que o jogador pode escolher no tabuleiro agora. */
export function getInteraction(v: GameView, mode: BuildMode): Interaction {
  const none: Interaction = { kind: null, legal: [], hint: null };
  if (!isMyTurn(v)) return none;
  const me = v.viewer;
  if (me === null) return none;
  const ph = v.phase;
  switch (ph.type) {
    case "setup":
      return ph.step === "settlement"
        ? { kind: "settlement", legal: legalSettlementVertices(v, me, true), hint: "Escolha um vértice livre para o seu povoado." }
        : { kind: "road", legal: legalSetupRoadEdges(v, ph.lastSettlement!), hint: "Agora uma estrada saindo desse povoado." };
    case "roadBuilding":
      return { kind: "road", legal: legalRoadEdges(v, me), hint: `Construção de Estradas: ${ph.remaining} restante(s), sem custo.` };
    case "moveRobber":
      return { kind: "robber", legal: Object.keys(v.board.hexes).filter((h) => h !== v.robberHex), hint: "Mova o ladrão para outro hexágono." };
    case "main": {
      const have = meOf(v)?.resources;
      const used = count(v);
      if (mode === "road" && have && canAfford(have, COSTS.road) && used.road < PIECE_LIMITS.road)
        return { kind: "road", legal: legalRoadEdges(v, me), hint: "Escolha onde construir a estrada." };
      if (mode === "settlement" && have && canAfford(have, COSTS.settlement) && used.settlement < PIECE_LIMITS.settlement)
        return { kind: "settlement", legal: legalSettlementVertices(v, me), hint: "Escolha onde construir o povoado." };
      if (mode === "city" && have && canAfford(have, COSTS.city) && used.city < PIECE_LIMITS.city)
        return { kind: "city", legal: legalCityVertices(v, me), hint: "Escolha o povoado que vira cidade." };
      return none;
    }
    default:
      return none;
  }
}

export interface Capabilities {
  canRoll: boolean;
  canEnd: boolean;
  canBuy: Record<"road" | "settlement" | "city", boolean>;
  canBuyDev: boolean;
  canTrade: boolean;
  canPlayDev: boolean;
}

/** Quais botões ficam ativos (o servidor revalida tudo; isto só evita cliques inúteis). */
export function getCapabilities(v: GameView): Capabilities {
  const viewer = v.viewer;
  const mine = viewer !== null && isMyTurn(v);
  const have = meOf(v)?.resources;
  const used = count(v);
  const main = mine && v.phase.type === "main";
  const afford = (c: Parameters<typeof canAfford>[1]) => !!have && canAfford(have, c);
  return {
    canRoll: mine && v.phase.type === "roll",
    canEnd: main,
    canBuy: {
      road: main && afford(COSTS.road) && used.road < PIECE_LIMITS.road && legalRoadEdges(v, viewer).length > 0,
      settlement: main && afford(COSTS.settlement) && used.settlement < PIECE_LIMITS.settlement && legalSettlementVertices(v, viewer).length > 0,
      city: main && afford(COSTS.city) && used.city < PIECE_LIMITS.city && legalCityVertices(v, viewer).length > 0,
    },
    canBuyDev: main && afford(COSTS.devCard) && v.devDeckCount > 0,
    canTrade: main && !v.trade,
    canPlayDev: mine && (v.phase.type === "roll" || v.phase.type === "main") && !v.devCardPlayed,
  };
}
