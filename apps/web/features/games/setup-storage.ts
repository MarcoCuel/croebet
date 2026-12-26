import { getGameDefinition, gameOptionsSchema, type GameDefinition, type GameOptions } from "@croebet/shared";

export type GamePreferences = {
  count: number;
  options: GameOptions;
  casual: boolean;
  entry: number;
};

export function defaultGamePreferences(definition: GameDefinition): GamePreferences {
  return {
    count: definition.minPlayers,
    options: gameOptionsSchema.parse(definition.defaults),
    casual: definition.casual?.only === true,
    entry: 0,
  };
}

export function readGamePreferences(game: string, userId: string, storage?: Storage): GamePreferences {
  const definition = getGameDefinition(game);
  if (!definition) throw Error("Jogo não registrado.");
  const fallback = defaultGamePreferences(definition);
  try {
    const source = storage ?? window.localStorage;
    const key = `croebet:${game}:setup`;
    const accountSetup = source.getItem(`${key}:${userId}`);
    const raw = accountSetup ?? source.getItem(key);
    if (!raw) return fallback;

    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return fallback;
    const rawOptions = "options" in saved ? saved.options : Object.fromEntries(Object.entries(saved).filter(([key]) => key !== "count"));
    const options = gameOptionsSchema.parse(definition.options.parse(rawOptions));
    const count = "count" in saved ? Number(saved.count) : NaN;
    if (!Number.isInteger(count) || count < definition.minPlayers || count > definition.maxPlayers(options)) return fallback;

    const casual = fallback.casual || (!!accountSetup && !!definition.casual && "casual" in saved && saved.casual === true);
    const entry = accountSetup && definition.croins && !definition.beta && "entry" in saved
      && typeof saved.entry === "number" && Number.isSafeInteger(saved.entry) && saved.entry > 0 ? saved.entry : 0;
    return { count, options, casual, entry };
  } catch {
    return fallback;
  }
}

export function saveGamePreferences(game: string, userId: string, preferences: GamePreferences, storage: Storage = window.localStorage) {
  const definition = getGameDefinition(game);
  if (!definition) throw Error("Jogo não registrado.");
  const { count, casual, entry } = preferences;
  const options = gameOptionsSchema.parse(definition.options.parse(preferences.options));
  if (!Number.isInteger(count) || count < definition.minPlayers || count > definition.maxPlayers(options)) throw Error("Quantidade inválida.");
  storage.setItem(`croebet:${game}:setup:${userId}`, JSON.stringify({ count, options, casual, entry }));
}
