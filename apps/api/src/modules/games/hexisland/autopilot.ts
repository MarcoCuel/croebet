import { legalRoadEdges, legalSetupRoadEdges, legalSettlementVertices, RESOURCES, type Action, type Resources } from "@croebet/shared/hexisland";
import { handSize } from "./engine.ts";
import type { GameState } from "./state.ts";

/** Jogadores de quem o jogo espera uma ação agora (quem rola/joga, ou todos que precisam descartar). */
export function pendingActors(s: GameState): string[] {
  const ph = s.phase;
  if (ph.type === "finished") return [];
  if (ph.type === "discard") return Object.keys(ph.pending);
  return [s.players[s.turn]!.id];
}

const pips = (token: number | null) => (token ? 6 - Math.abs(7 - token) : 0);
const byScoreThenId = <T extends { id: string; score: number }>(a: T, b: T) => b.score - a.score || (a.id < b.id ? -1 : 1);

function bestSettlement(s: GameState, pid: string): string {
  return legalSettlementVertices(s, pid, true)
    .map((id) => ({ id, score: s.board.vertices[id]!.hexes.reduce((n, h) => n + pips(s.board.hexes[h]!.token), 0) }))
    .sort(byScoreThenId)[0]!.id;
}

/** Hexágono que mais atrapalha os rivais (e menos a si mesmo). */
function bestRobberHex(s: GameState, pid: string): string {
  const legal = Object.keys(s.board.hexes).filter((h) => h !== s.robberHex);
  return legal
    .map((id) => {
      let score = 0;
      for (const v of Object.values(s.board.vertices)) {
        const b = s.buildings[v.id];
        if (!b || !v.hexes.includes(id)) continue;
        const w = pips(s.board.hexes[id]!.token) * (b.kind === "city" ? 2 : 1);
        score += b.owner === pid ? -2 * w : w;
      }
      return { id, score };
    })
    .sort(byScoreThenId)[0]!.id;
}

function discardChoice(s: GameState, pid: string, need: number): Resources {
  const left = { ...s.players.find((p) => p.id === pid)!.resources };
  const out: Resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
  for (let i = 0; i < need; i++) {
    const r = RESOURCES.reduce((best, k) => (left[k] > left[best] ? k : best), RESOURCES[0]!);
    left[r] -= 1;
    out[r] += 1;
  }
  return out;
}

/**
 * A jogada mínima e legal de `pid`, usada quando o tempo acaba, quando o jogador está em piloto
 * automático ou desistiu. Não constrói nem negocia: só mantém o jogo andando. Null se não é a vez dele.
 */
export function autoAction(s: GameState, pid: string): Action | null {
  if (!pendingActors(s).includes(pid)) return null;
  const ph = s.phase;
  switch (ph.type) {
    case "setup":
      return ph.step === "settlement"
        ? { type: "buildSettlement", vertex: bestSettlement(s, pid) }
        : { type: "buildRoad", edge: legalSetupRoadEdges(s, ph.lastSettlement!)[0]! };
    case "roll": return { type: "rollDice" };
    case "discard": return { type: "discard", resources: discardChoice(s, pid, ph.pending[pid]!) };
    case "moveRobber": return { type: "moveRobber", hex: bestRobberHex(s, pid) };
    case "steal": return { type: "steal", victim: [...ph.candidates].sort((a, b) => handSize(s.players.find((p) => p.id === b)!) - handSize(s.players.find((p) => p.id === a)!))[0]! };
    case "roadBuilding": return { type: "buildRoad", edge: legalRoadEdges(s, pid)[0]! };
    case "main": return { type: "endTurn" };
    case "finished": return null;
  }
}
