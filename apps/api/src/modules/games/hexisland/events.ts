import type { DevCard, Resource, Resources, TradeOffer } from "@croebet/shared/hexisland";

export interface Gain {
  player: string;
  hex: string;
  vertex: string;
  resource: Resource;
  amount: number;
}

export type GameEvent =
  | { type: "diceRolled"; player: string; dice: [number, number] }
  | { type: "resourcesProduced"; gains: Gain[]; blocked: Resource[] }
  | { type: "discardRequired"; pending: Record<string, number> }
  | { type: "discarded"; player: string; resources: Resources }
  | { type: "robberMoved"; player: string; from: string; to: string }
  | { type: "stolen"; from: string; to: string; resource: Resource | null }
  | { type: "settlementBuilt"; player: string; vertex: string }
  | { type: "cityBuilt"; player: string; vertex: string }
  | { type: "roadBuilt"; player: string; edge: string }
  | { type: "bankTrade"; player: string; give: Resource; giveCount: number; receive: Resource }
  | { type: "longestRoadChanged"; from: string | null; to: string | null; length: number }
  | { type: "turnEnded"; from: string; to: string }
  | { type: "devCardBought"; player: string; card: DevCard | null; remaining: number }
  | { type: "knightPlayed"; player: string }
  | { type: "roadBuildingPlayed"; player: string }
  | { type: "yearOfPlentyPlayed"; player: string; resources: [Resource, Resource] }
  | { type: "monopolyPlayed"; player: string; resource: Resource; taken: Record<string, number> }
  | { type: "largestArmyChanged"; from: string | null; to: string | null; size: number }
  | { type: "tradeOffered"; trade: TradeOffer }
  | { type: "tradeResponded"; tradeId: number; player: string; accept: boolean }
  | { type: "tradeCancelled"; tradeId: number }
  | { type: "tradeCompleted"; from: string; to: string; give: Resources; want: Resources }
  | { type: "gameWon"; player: string; points: number };
