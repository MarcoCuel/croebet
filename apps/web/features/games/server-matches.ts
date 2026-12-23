import "server-only";
import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { matchCodeSchema, gameRoomSchema, matchListSchema, lobbySchema, lobbyListSchema, type GameRoom, type MatchSummary, type Lobby, type LobbyList, gameReplaySchema, type GameId } from "@croebet/shared";

export async function getPublicLobbyHost(code: string, game: string): Promise<string | null> {
  if (!matchCodeSchema.safeParse(code).success) return null;
  try {
    const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/matches/${code}`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const lobby = lobbySchema.safeParse(await response.json());
    if (!lobby.success || lobby.data.development || lobby.data.game !== game) return null;
    const { participants, hostId, lobbyExpiresAt } = lobby.data;
    if (lobbyExpiresAt && Date.parse(lobbyExpiresAt) <= Date.now()) return null;
    const host = participants.find(player => player.userId === hostId);
    return host?.displayName.trim() || host?.username || null;
  } catch {
    return null;
  }
}

export type InitialMatches = { replay?: ReturnType<typeof gameReplaySchema.parse>; revision: string; match: Exclude<GameRoom,{status:"lobby"}> | null; lobby: Lobby | null; directory: LobbyList; items: MatchSummary[]; error: string; unavailable: boolean };
export async function getInitialMatches(code: string | undefined, game?:GameId): Promise<InitialMatches> {
  const empty: InitialMatches = { revision: randomUUID(), match: null, lobby:null,directory:{items:[],joined:[],owned:null,active:null},items: [], error: "", unavailable: false };
  const jar=await cookies();
  const cookie=jar.get("__Host-croebet-session") ?? jar.get("croebet-session");
  if(code && !matchCodeSchema.safeParse(code).success)return {...empty,error:"Sala não encontrada."};
  const request=async(path:string)=>{
    const response=await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/matches${path}`,{headers:cookie?{cookie:`${cookie.name}=${encodeURIComponent(cookie.value)}`} : {},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
    if(response.status===401)throw Error("Entre novamente para acessar as salas.");
    if(response.status===404)throw Error("Sala não encontrada.");
    if(!response.ok)throw Error("unavailable");
    return response.json();
  };
  try {
    if (code) {
      let room: GameRoom | null = null;
      try { room = gameRoomSchema.parse(await request(`/${code}`)); }
      catch (error) { if (!(error instanceof Error) || error.message !== "Sala não encontrada.") throw error; }
      if(room && game && room.game!==game)throw Error("Sala não encontrada.");
      if ((!room || room.status === "abandoned" || (room.status === "finished" && (room.game === "flip7" || room.game === "codenames" || room.game === "spyfall"))) && cookie) {
        const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/me/matches/${code}?limit=100`, { headers: { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) });
        if (response.ok) return {
          ...empty,
          match: room?.game === "flip7" && room.status === "finished" ? room : null,
          replay: gameReplaySchema.parse(await response.json()),
        };
        if (response.status !== 401 && response.status !== 404) throw Error("unavailable");
      }
      if (!room) throw Error("Sala não encontrada.");
      if (room.status === "finished") return { ...empty, match: room };
      const directory = lobbyListSchema.parse(await request("/lobbies"));
      return room.status === "lobby" ? { ...empty, directory, lobby: room } : { ...empty, directory, match: room };
    }
    const [data,lobbies]=await Promise.all([request(""),request("/lobbies")]);
    const directory=lobbyListSchema.parse(lobbies);
    return {...empty,directory,lobby:directory.owned,items:matchListSchema.parse(data).items};
  }catch(error){const message=error instanceof Error?error.message:"unavailable";return {...empty,unavailable:message==="unavailable" || !["Entre novamente para acessar as salas.","Sala não encontrada."].includes(message),error:message==="unavailable"?"Não foi possível carregar as salas.":message};}
}

/** Resolve development links before rendering, including public spectator views. */
export async function getInitialTestRoom(code: string, gamePath: string): Promise<GameRoom | null> {
  const jar = await cookies();
  const cookie = jar.get("__Host-croebet-session") ?? jar.get("croebet-session");
  let response: Response;
  try {
    response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/matches/${code}`, {
      headers: cookie ? { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` } : {},
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
  } catch { return null; }
  if (response.status === 404) redirect(gamePath);
  if (response.status === 401) notFound();
  if (!response.ok) return null;
  const parsed = gameRoomSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

/** Lightweight directory for the home; never loads a game state. */
export async function getInitialLobbyDirectory(): Promise<LobbyList | null> {
  const jar = await cookies();
  const cookie = jar.get("__Host-croebet-session") ?? jar.get("croebet-session");
  try {
    const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001"}/api/v1/matches/lobbies`, {
      headers: cookie ? { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` } : {},
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    return lobbyListSchema.parse(await response.json());
  } catch { return null; }
}
