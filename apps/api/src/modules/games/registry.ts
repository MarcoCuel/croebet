import {gameDefinitions, spyfallViewSchema, type GameId, type GameView, type GameEngineAction} from "@croebet/shared";
import type { MatchDriver } from "../matches/driver.ts";
import { matchDriver as flip7 } from "./flip7/driver.ts";
import { soloDriver } from "./solo/driver.ts";
import { loveDriver } from "./love-letter/driver.ts";
import { spyfallDriver } from "./spyfall/driver.ts";
import { socialDriver } from "./social/driver.ts";
import { spyfall as spyfallV2 } from "./social/spyfall-v2.ts";
import { spyfall } from "./social/spyfall.ts";
import { coup } from "./social/coup.ts";
import { dixit } from "./social/dixit.ts";
import { dixitV2 } from "./social/dixit-v2.ts";
import { prepareDixitSetup } from "./dixit-deck.ts";
import { government } from "./social/government.ts";

const drivers: Record<GameId,MatchDriver<GameView,GameEngineAction>> = {
  flip7,
  solo:soloDriver,
  "love-letter":loveDriver,
  spyfall:socialDriver(spyfall, 4),
  coup:socialDriver(coup),
  dixit: { ...socialDriver(dixitV2, 2), prepareSetup: prepareDixitSetup },
  "secret-hitler":socialDriver(government),
};
export function gameDriver(game:GameId) { return drivers[game]; }

export function gameDriverVersions(game: GameId) {
  if (game === "spyfall") return [drivers.spyfall, socialDriver(spyfall, 3), socialDriver(spyfallV2, 2), spyfallDriver];
  if (game === "dixit") return [drivers.dixit, socialDriver(dixit)];
  return [drivers[game]];
}

export function gameDriverForVersion(game: GameId, rulesVersion: number) {
  return gameDriverVersions(game).find(driver => driver.rulesVersion === rulesVersion);
}

/** Legacy archives contain the public projection but no game slug. */
export function archivedGame(state:unknown):GameId {
  for(const [id,definition] of Object.entries(gameDefinitions))if(definition.view.safeParse(state).success)return id as GameId;
  if (spyfallViewSchema.safeParse(state).success) return "spyfall";
  throw Error("Estado público de jogo inválido.");
}
