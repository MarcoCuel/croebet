import {gameDefinitions, type GameId, type GameView, type GameEngineAction} from "@croebet/shared";
import type { MatchDriver } from "../matches/driver.ts";
import { matchDriver as flip7 } from "./flip7/driver.ts";
import { cachetaDriver } from "./cacheta/driver.ts";
import { sextouDriver } from "./sextou/driver.ts";
import { soloDriver } from "./solo/driver.ts";
import { loveDriver } from "./love-letter/driver.ts";
import { hexislandDriver } from "./hexisland/driver.ts";
import { spyfallTableDriver } from "./spyfall/table.ts";
import { prepareSpyfallSetup } from "./spyfall/catalog.ts";
import { socialDriver } from "./social/driver.ts";
import { skull } from "./social/skull.ts";
import { coup } from "./social/coup.ts";
import { dixit } from "./social/dixit.ts";
import { prepareDixitSetup } from "./dixit-deck.ts";
import { government } from "./social/government.ts";

import { adedonhaDriver } from "./adedonha/driver.ts";
import { codenamesDriver } from "./codenames/driver.ts";

const drivers: Record<GameId,MatchDriver<GameView,GameEngineAction>> = {
  flip7,
  skull:socialDriver(skull),
  codenames: codenamesDriver,
  cacheta:cachetaDriver,
  sextou:sextouDriver,
  solo:soloDriver,
  "love-letter":loveDriver,
  hexisland: hexislandDriver,
  spyfall: { ...spyfallTableDriver, prepareSetup: prepareSpyfallSetup },
  coup:socialDriver(coup),
  // Keep the persisted rules ID for existing illustrated matches.
  dixit: { ...socialDriver(dixit, 2), prepareSetup: prepareDixitSetup },
  "secret-hitler":socialDriver(government),
  adedonha:adedonhaDriver,
};
export function gameDriver(game:GameId) { return drivers[game]; }

export function gameDriverVersions(game: GameId) {
  return [drivers[game]];
}

export function gameDriverForVersion(game: GameId, rulesVersion: number) {
  return gameDriverVersions(game).find(driver => driver.rulesVersion === rulesVersion);
}

/** Legacy archives contain the public projection but no game slug. */
export function archivedGame(state:unknown):GameId {
  for(const [id,definition] of Object.entries(gameDefinitions))if(definition.view.safeParse(state).success)return id as GameId;
  throw Error("Estado público de jogo inválido.");
}
