import { getInitialLobbyDirectory } from "@/features/games/server-matches";
import { getPublicGames } from "@/features/games/server-games";
import { OpenMatches } from "./open-matches";

export async function HomeOpenMatches() {
  const [directory, games] = await Promise.all([getInitialLobbyDirectory(), getPublicGames(undefined, "most-played")]);
  return <OpenMatches initialDirectory={directory} games={games?.items ?? []} />;
}
