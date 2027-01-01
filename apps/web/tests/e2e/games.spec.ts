import { lobbyCapacity, setLobbyCapacity } from "./lobby-controls";
import { hexislandDriver } from "../../../api/src/modules/games/hexisland/driver";
import { parseMatch as parseHexislandMatch } from "../../../api/src/modules/games/hexisland/state";
import { adedonhaViewSchema, codenamesOptionsSchema, sextouViewSchema, soloViewSchema, type AdedonhaView, type SextouView } from "@croebet/shared";
import { changeBoardMember, createBoard, playBoard, projectBoard, type State as WordState } from "../../../api/src/modules/games/codenames/engine";
import { applyLove, createLove, projectLove } from "../../../api/src/modules/games/love-letter/engine";
import { gameDriver, gameDriverForVersion } from "../../../api/src/modules/games/registry";
import { flip7Driver } from "../../../api/src/modules/games/flip7/driver";
import { applySolo, createSolo, projectSolo, soloDeck } from "../../../api/src/modules/games/solo/engine";
import { Server as SocketServer } from "socket.io";
import { coupCardRole, dixitDeckEditorSchema, dixitDeckWriteSchema, gameDefinitions, socialIds, socialSettings, socialViewSchema, gameReplaySchema, gameRoomSchema, gameMatchSchema, lobbySchema, realtimeRequestSchema, seoFieldsSchema, type PersonalMatches } from "@croebet/shared";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { expect, test, type Page, type Locator } from "@playwright/test";
import type { GameRecord, PublicUser, LoveView, SoloAction, SoloCard } from "@croebet/shared";
import { spyfallLocationImportSchema, spyfallLocationWriteSchema, type SpyfallLocationEditor } from "@croebet/shared";

async function openMatchOptions(page: Page) {
 const menu = page.locator('[data-slot="dropdown-menu-content"][data-state="open"]');
 if (!await menu.isVisible()) await page.getByRole("button", {name:"Opções da partida", exact:true}).click();
 await expect(menu).toBeVisible();
}
async function closeMatchOptions(page: Page) {
 const menu = page.locator('[data-slot="dropdown-menu-content"][data-state="open"]');
 const trigger = page.getByRole("button", {name:"Opções da partida", exact:true});
 if (await menu.isVisible()) await trigger.click();
 await expect(menu).toBeHidden();
 await expect(trigger).toHaveAttribute("aria-expanded", "false");
}

async function checkTableControls(page: Page, table: Locator, desktop: boolean) {
 await openMatchOptions(page);
 const controls = page.getByLabel("Controles da partida", {exact:true});
 const options = page.getByRole("menu", {name:"Opções da partida", exact:true});
 const fullscreen = controls.getByRole("button", {name:"Tela cheia", exact:true});
 const toggle = options.getByRole("button", {name:"Esconder barra lateral", exact:true});
 await expect(fullscreen).toBeVisible();
 await expect(toggle).toHaveAttribute("aria-expanded", "true");
 const panel = page.getByRole("complementary", {name:"Histórico da partida"});
 await expect(toggle).toHaveAttribute("aria-controls", await page.locator("[data-game-table-aside]").getAttribute("id") ?? "");
 if (desktop) {
  const panelBox = await panel.boundingBox();
  const tableBox = await table.boundingBox();
  expect(panelBox!.width).toBeCloseTo(224, 0);
  expect(panelBox!.x).toBeGreaterThan(tableBox!.x + tableBox!.width);
 }
 await closeMatchOptions(page);
 await fullscreen.click();
 await expect(controls.getByRole("button", {name:"Sair da tela cheia", exact:true})).toBeVisible();
 await expect(panel).toBeVisible();
 await controls.getByRole("button", {name:"Sair da tela cheia", exact:true}).click();
 await openMatchOptions(page);
 await options.getByRole("button", {name:"Esconder barra lateral", exact:true}).click();
 await expect(options.getByRole("button",{name:"Mostrar barra lateral",exact:true})).toHaveAttribute("aria-expanded", "false");
 await expect(panel).toBeInViewport();
 await page.getByRole("button",{name:"Mostrar barra lateral",exact:true}).click();
 await expect(page.getByRole("complementary",{name:"Histórico da partida"})).toBeVisible();
 await closeMatchOptions(page);
}

const id = "93089d02-0b34-4b78-9d3e-f2679c190b5c";
const matchId = "93089d02-0b34-4b78-9d3e-f2679c190b5a";
const codenamesWords = "Abajur Abelheira Abóbora Abraço Abrigo Açafrão Açaí Açude Adesivo Adulto Agulha Aipim Albatroz Alcachofra Alcaparra Aldeia Alecrim Alfazema Alfeneiro Algodão Aliança Almanaque Almofada Alpendre Alpinista".split(" ");
const replayState = flip7Driver.project(flip7Driver.create({ setup: [{name:"Ana",kind:"human"},{name:"Beto",kind:"human"}], options:{mode:"classic",brutal:false} },"Ana"));
const replayFrames = Array.from({length:105},(_,index)=>({ version:index+1, action:{type:"step" as const}, state:{...replayState, round:index+1, log:[{message:`Jogada registrada ${index+1}.`}]}}));
const historyMatch = { id:matchId, gameId:id, code:"ABCDEF123456",rulesVersion:1,status:"finished",options:{mode:"classic",brutal:false},startedAt:"2026-11-20T01:00:00Z",endedAt:"2026-11-20T02:00:00Z",players:[{seat:0,userId:id,name:"Ana",equippedHatUrl:"/croin.png",score:210,winner:true,bot:false},{seat:1,userId:null,name:"Beto",score:180,winner:false,bot:false}],frameCount:105 };
const historyFinalState = { ...replayState, phase: "over" as const, round: 7, players: replayState.players.map((player, seat) => ({ ...player, total: historyMatch.players[seat].score })) };
replayFrames[104].state = { ...historyFinalState, log: [{ message: "Jogada registrada 105." }] };
let game: GameRecord;
let upcoming: GameRecord | null = null;
let playtestInterest = false;
let failure = false;
let sessionRole: PublicUser["role"] = "admin";
let api: Server;
let sockets: SocketServer;
let developmentHistory=false;
let validForStats = true;
let historyStatus = "finished";
let expandedRankings = false;
let loveRoom: ReturnType<typeof gameRoomSchema.parse> | null = null;
let archivedReplay: ReturnType<typeof gameReplaySchema.parse> | null = null;
let personalMatches: PersonalMatches = {items:[]};
let gameCommands:unknown[]=[];
let createRequest:((input:Record<string,unknown>)=>unknown)|undefined;
let dixitPlayerLimit: number | undefined;
let testLobbies: ReturnType<typeof lobbySchema.parse>[] = [];
let dixitDraft: ReturnType<typeof dixitDeckEditorSchema.parse> | null = null;
let spyfallLocations: SpyfallLocationEditor | null = null;
const spyfallMatchLocations: SpyfallLocationEditor = Array.from({ length: 30 }, (_, index) => {
  const locationId = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
  return { id: locationId, name: index === 0 ? "Aquário" : `Local ${index + 1}`,
    imageUrl: `/api/v1/media/${locationId}.webp`, active: true, version: 1, identities: ["visitante"] };
});
let dixitMedia: { id: string; name: string; width: number; height: number; title: string; description: string; url: string; bytes: number; createdAt: string }[] = [];
let wordRoom: ReturnType<typeof lobbySchema.parse> | null = null;
let wordBoard: ReturnType<typeof gameMatchSchema.parse> | null = null;
let wordState: WordState | null = null;
let wordSignalReceipts: (() => void)[] | null = null;
let roomWatches: { code: string; afterVersion: number }[] = [];
function respond(path: string, method: string, body: Record<string, unknown> = {}): { status: number; data: unknown } {
  const url=new URL(path,"http://fixture");
  path=url.pathname;
  if (upcoming && path === `/api/v1/games/${upcoming.id}/playtest`) {
    if (method === "PATCH") playtestInterest = body.interested === true;
    return { status: 200, data: { interested: playtestInterest } };
  }
  if (path === "/api/v1/games/codenames/words") return { status: 200, data: {
    words: [{ id: matchId, word: "Girassol", active: true }], suggestions: [], more: false, moreSuggestions: false,
    settings: { minimumVotes: 5, approvalPercent: 70 },
  } };
  if(loveRoom && path===`/api/v1/matches/${loveRoom.code}`)return {status:200,data:loveRoom};
  if (wordRoom && method === "POST" && path === `/api/v1/matches/${wordRoom.code}/board/team`) {
    const team = body.team === "brand" || body.team === "secondary" ? body.team : null;
    const options = codenamesOptionsSchema.parse(wordRoom.options);
    let member = wordRoom.participants.find(person => person.userId === id);
    let participants = wordRoom.participants;
    if (!member) {
      member = { userId: id, username: "Admin", displayName: "Admin", avatarUrl: null, seat: participants.length };
      participants = [...participants, member];
    }
    if (wordBoard?.status === "playing" && wordState) {
      wordState = changeBoardMember(wordState, member.seat, member.displayName);
      wordState = playBoard(wordState, member.seat, { game: "codenames", type: "word-team", team }, 1);
      wordBoard = gameMatchSchema.parse({
        ...wordBoard, version: wordBoard.version + 1, participants, state: projectBoard(wordState, member.seat),
      });
    }
    wordRoom = lobbySchema.parse({ ...wordRoom, version: wordRoom.version + 1, participants,
      options: wordBoard?.status === "playing" ? options : { ...options, teamChoices: { ...options.teamChoices, [id]: team } },
    });
    sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
    return { status: 200, data: wordRoom };
  }
  if (wordRoom && method === "POST" && path === `/api/v1/matches/${wordRoom.code}/board/master`) {
    const options = codenamesOptionsSchema.parse(wordRoom.options);
    const masterChoices = options.masterChoices?.filter(user => user !== id) ?? [];
    if (body.claim) masterChoices.push(id);
    wordRoom = lobbySchema.parse({ ...wordRoom, version: wordRoom.version + 1, options: { ...options, masterChoices } });
    sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
    return { status: 200, data: wordRoom };
  }
  if (wordRoom && method === "POST" && path === `/api/v1/matches/${wordRoom.code}/board/slots`) {
    wordRoom = lobbySchema.parse({ ...wordRoom, version: wordRoom.version + 1, options: { ...wordRoom.options, masterSlots: body.masterSlots } });
    sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
    return { status: 200, data: wordRoom };
  }
  if (wordRoom && method === "POST" && path === `/api/v1/matches/${wordRoom.code}/board`) {
    const { teamChoices, masterChoices, ...options } = codenamesOptionsSchema.parse(wordRoom.options);
    wordState = createBoard(codenamesWords, wordRoom.participants.map(person => ({ name: person.displayName, team: teamChoices?.[person.userId] ?? null, master: masterChoices?.includes(person.userId) })),
      Number(body.masterSlots), () => 0, typeof body.guessSeconds === "number" ? body.guessSeconds : null);
    wordRoom = lobbySchema.parse({ ...wordRoom, options, version: wordRoom.version + 1 });
    wordBoard = gameMatchSchema.parse({
      id: crypto.randomUUID(), code: wordRoom.version.toString(16).padStart(12, "0").toUpperCase(), game: "codenames", rulesVersion: 1, version: 1, status: "playing",
      hostId: wordRoom.hostId, capacity: wordRoom.capacity, participants: wordRoom.participants, options: wordRoom.options,
      development: wordRoom.development, beta: wordRoom.beta, state: projectBoard(wordState, 0),
    });
    sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
    return { status: 200, data: wordRoom };
  }
  if (wordRoom && wordBoard && method === "POST" && path === `/api/v1/matches/${wordRoom.code}/board/reset`) {
    wordRoom = lobbySchema.parse({ ...wordRoom, version: wordRoom.version + 1 });
    wordBoard = gameMatchSchema.parse({ ...wordBoard, status: "abandoned", version: wordBoard.version + 1 });
    sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
    return { status: 200, data: wordRoom };
  }
  if (upcoming?.moduleId === "codenames" && path === "/api/v1/matches") return { status: 200, data: { items: [] } };
  if (upcoming?.moduleId === "codenames" && path === "/api/v1/matches/lobbies") return { status: 200, data: {
    items: [], joined: [], owned: null, active: null, continuousRooms: wordRoom ? [{ room: wordRoom, boardStatus: wordBoard?.status ?? null }] : [],
  } };
  if((upcoming?.moduleId==="coup" || upcoming?.moduleId==="adedonha" || loveRoom?.game==="cacheta" || loveRoom?.game==="sextou") && path==="/api/v1/matches")return {status:200,data:{items:[]}};
  if((upcoming?.moduleId==="coup" || loveRoom?.game==="adedonha" || loveRoom?.game==="cacheta" || loveRoom?.game==="sextou" || loveRoom?.casual) && path==="/api/v1/matches/lobbies"){
    const lobby=loveRoom?.status==="lobby" && !loveRoom.development ? loveRoom : null;
    return {status:200,data:{items:lobby?[lobby]:[],joined:lobby?[lobby]:[],owned:lobby,active:null}};
  }
  if(path===`/api/v1/admin/games/${id}/matches`) {
    const development=url.searchParams.get("source")==="development";
    developmentHistory=development;
    return {status:200,data:{items:url.searchParams.get("q")==="ninguém"?[]:[{...historyMatch,status:historyStatus,development,validForStats:development||historyStatus!=="finished"?null:validForStats,durationSeconds:3600,activeDurationSeconds:development?120:null}],hasMore:false,averages:development?[{game:"flip7",options:historyMatch.options,players:2,onlyBots:true,count:3,durationSeconds:3600,activeDurationSeconds:120}]:[]}};
  }
  if (path === `/api/v1/admin/games/${id}/matches/${matchId}/cancel` && method === "POST" && historyStatus === "playing") {
    historyStatus = "abandoned";
    return { status: 200, data: { ok: true } };
  }
  if (archivedReplay && (path === `/api/v1/me/matches/${archivedReplay.match.code}` ||
    path === `/api/v1/matches/${archivedReplay.match.code}/replay` ||
    path === `/api/v1/admin/games/${archivedReplay.match.gameId}/matches/${archivedReplay.match.id}`)) {
    return { status: 200, data: archivedReplay };
  }
  if(loveRoom && loveRoom.status!=="lobby" && (path===`/api/v1/me/matches/${loveRoom.code}` || path===`/api/v1/matches/${loveRoom.code}/replay`)) {
    const state=loveRoom.state;
    if(!("tokens" in state.players[0]))throw Error("Fixture de outro jogo");
    const publicState={...state,legalActions:[],privateInfo:[],players:state.players.map(p=>({...p,hand:null}))};
    return {status:200,data:{match:{...historyMatch,code:loveRoom.code,game:"love-letter",gameId:loveRoom.id,development:true,options:loveRoom.options,durationSeconds:125,activeDurationSeconds:90,frameCount:2,players:state.players.map((p,seat)=>({seat,userId:null,name:p.name,score:"tokens" in p?p.tokens:0,winner:seat===0,bot:true}))},finalState:publicState,frames:[{version:1,action:{type:"start"},state:{...publicState,phase:"playing",log:["Primeira jogada do teste."]}},{version:2,action:{type:"step"},state:{...publicState,phase:"over",log:["Última jogada do teste."]}}],offset:0,hasMore:false}};
  }
  if(path==="/api/v1/me/history")return {status:200,data:{items:[{id:`game:${matchId}`,matchId,matchCode:historyMatch.code,gameSlug:"flip7",kind:"game",description:"Flip 7 · Partida concluída",createdAt:historyMatch.endedAt,amount:null}],hasMore:false}};
  if(path===`/api/v1/me/matches/${historyMatch.code}` || path===`/api/v1/admin/games/${id}/matches/${matchId}`) {
    const offset=Number(url.searchParams.get("offset")??0),limit=Number(url.searchParams.get("limit")??100);
    return {status:200,data:{match:{...historyMatch,status:historyStatus,development:developmentHistory,validForStats:developmentHistory||historyStatus!=="finished"?null:validForStats,activeDurationSeconds:developmentHistory?120:null},finalState:historyFinalState,frames:replayFrames.slice(offset,offset+limit),offset,hasMore:offset+limit<105}};
  }
  if (path === `/api/v1/admin/games/${id}/matches/${matchId}/validity` && method === "PATCH" && !developmentHistory && typeof body.validForStats === "boolean") {
    validForStats = body.validForStats;
    return { status: 200, data: { validForStats } };
  }
  if (path === "/api/v1/me") return { status: 200, data: { user: { id, username: "Admin", displayName: "Admin", role: sessionRole } } };
  if (path === "/api/v1/economy") return { status: 200, data: { initialBalance: 30, dailyReward: 10, dailyResetTimeZone: "America/Sao_Paulo", suggestedBets: [1, 5, 10, 50], defaultBet: 5 } };
  if (path === "/api/v1/rewards/daily") return { status: 200, data: { balance: 30, eligible: true, lastClaimAt: null, nextClaimAt: null, serverNow: new Date().toISOString() } };
  if (path === "/api/v1/auth/csrf") return { status: 200, data: { token: "fixture" } };
  if (path === "/api/v1/pages") return { status: 200, data: { items: [] } };
  if (path === "/api/v1/navigation") return { status: 200, data: { main: [], footer: [] } };
  if (failure && path.includes("games")) return { status: 503, data: {} };
  if (path === "/api/v1/admin/pages" || path === "/api/v1/admin/markets") return {status:200,data:{items:[]}};
  if (path === "/api/v1/admin/coupons") return {status:200,data:{items:[],hasMore:false,total:0,counts:{Todos:0,Ativo:0,Agendado:0,Pausado:0,Expirado:0,Esgotado:0,Arquivado:0}}};
  if (path === "/api/v1/admin/games") {
    if (method === "POST") {
      upcoming = {...body,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",version:1} as GameRecord;
      return {status:200,data:upcoming};
    }
    return { status: 200, data: { items: [game, ...(upcoming ? [upcoming] : [])] } };
  }
  if ((dixitDraft || spyfallLocations) && path === "/api/v1/admin/media") return { status: 200, data: { items: dixitMedia, hasMore: false } };
  if (spyfallLocations && path === "/api/v1/admin/media/folders") return { status: 200, data: [] };
  if (upcoming && spyfallLocations && path === `/api/v1/admin/games/${upcoming.id}/spyfall-locations/import` && method === "POST") {
    const imported: string[] = [];
    const ignored: string[] = [];
    for (const location of spyfallLocationImportSchema.parse(body)) {
      if (spyfallLocations.some(existing => existing.name.toLowerCase() === location.name.toLowerCase())) {
        ignored.push(location.name);
      } else {
        spyfallLocations.push({ ...location, id: crypto.randomUUID(), version: 1 });
        imported.push(location.name);
      }
    }
    return { status: 200, data: { locations: spyfallLocations, imported, ignored, errors: [] } };
  }
  if (upcoming && spyfallLocations && path === `/api/v1/admin/games/${upcoming.id}/spyfall-locations`) {
    if (method === "PUT") {
      const input = spyfallLocationWriteSchema.parse(body);
      if (input.action === "delete") spyfallLocations = spyfallLocations.filter(location => location.id !== input.id);
      else {
        const { name, imageUrl, identities, active } = input;
        const fields = { name, imageUrl, identities, active };
        if (input.action === "create") spyfallLocations.push({ ...fields, id: matchId, version: 1 });
        else spyfallLocations = spyfallLocations.map(location => location.id === input.id
          ? { ...fields, id: input.id, version: input.version + 1 } : location);
      }
    }
    return { status: 200, data: spyfallLocations };
  }
  if (upcoming && dixitDraft && path === `/api/v1/admin/games/${upcoming.id}/dixit-deck`) {
    if (method === "PUT") {
      const input = dixitDeckWriteSchema.parse(body);
      const revision = dixitDraft.revision + 1;
      dixitDraft = {
        ...dixitDraft,
        revision,
        cards: input.cards.map(card => {
          const art = dixitMedia.find(item => item.id === card.mediaId) ?? dixitDraft!.cards.find(item => item.mediaId === card.mediaId)!;
          return { ...card, name: art.name, width: art.width, height: art.height, available: true };
        }),
        ...(input.publish && { publishedRevision: revision, publishedVersion: dixitDraft.publishedVersion + 1, publishedCount: input.cards.length }),
      };
    }
    return { status: 200, data: dixitDraft };
  }
  if (upcoming && path === `/api/v1/admin/games/${upcoming.id}/matches`) return {status:200,data:{items:[],hasMore:false}};
  if (upcoming && path === `/api/v1/admin/games/${upcoming.id}`) {
    if(method === "DELETE") { upcoming=null; return {status:200,data:{ok:true}}; }
    if(method === "PATCH") upcoming = {...upcoming,...body,version:upcoming.version+1} as GameRecord;
    return {status:200,data:upcoming};
  }
  if (upcoming?.enabled && path === `/api/v1/games/${upcoming.slug}`) return {status:200,data:upcoming};
  if (path === `/api/v1/admin/games/${id}`) {
    if (method === "PATCH") {
      if (body.version !== game.version) return { status: 409, data: { error: { code: "VERSION_CONFLICT", message: "O jogo foi alterado. Recarregue antes de salvar." } } };
      game = { ...game, ...body, version: game.version + 1 } as GameRecord;
    }
    return { status: 200, data: game };
  }
  if (path === "/api/v1/games") {
    const items = [game, upcoming].filter((item): item is GameRecord => Boolean(item?.enabled));
    if (url.searchParams.get("sort") !== "most-played") items.sort((a, b) => a.name.localeCompare(b.name));
    return { status: 200, data: { items } };
  }
  if ((path === `/api/v1/games/${game.slug}` || path === "/api/v1/games/flip7") && game.enabled) return { status: 200, data: game };
  if (path === "/api/v1/rankings") {
    const category = url.searchParams.get("category") ?? "wins";
    if (category === "spyfall-points" || category === "spyfall-wins") {
      const winner = category === "spyfall-wins";
      const items = [{ userId: winner ? id : matchId, username: winner ? "Admin" : "Beto",
        displayName: winner ? "Admin" : "Beto", avatarUrl: null, position: 1, value: winner ? 3 : 8, games: 4 }];
      return { status: 200, data: { category, period: "all", page: 1, hasMore: false, own: null, items } };
    }
    if (url.searchParams.get("game") === "coup" && category === "wins") {
      const items = [{ userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, position: 1, value: 2, games: 4 }];
      return { status: 200, data: { category, period: "all", page: 1, hasMore: false, own: null, items } };
    }
    let items = category === "flip7s" ? [
      { userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, position: 1, value: 5, games: 2 },
    ] : [
      { userId: id, username: "Admin", displayName: "Admin", avatarUrl: null, position: 1, value: 3, games: 4 },
      { userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, position: 2, value: 1, games: 2 },
    ];
    if (expandedRankings) {
      const count = Number(url.searchParams.get("limit") ?? 10);
      items = Array.from({length: count}, (_, index) => ({
        userId: `93089d02-0b34-4b78-9d3e-${String(index).padStart(12, "0")}`,
        username: `Jogador${index + 1}`, displayName: `Jogador ${index + 1}`, avatarUrl: null,
        position: index + 1, value: count - index, games: count,
      }));
    }
    return { status: 200, data: { category, period: url.searchParams.get("period") ?? "month", page: Number(url.searchParams.get("page") ?? 1), hasMore: false, own: null, items } };
  }
  return { status: 404, data: {} };
}
test.beforeAll(async () => {
  api = createServer((req, res) => {
    const result = respond(req.url ?? "", req.method ?? "GET");
    res.writeHead(result.status, { "content-type": "application/json" }); res.end(JSON.stringify(result.data));
  });
  sockets = new SocketServer(api,{path:"/api/v1/realtime",addTrailingSlash:false});
  sockets.on("connection",socket=>{
    socket.emit("personal-matches",personalMatches);
    socket.on("request",(value,ack)=>{
      const request=realtimeRequestSchema.parse(value);
      if(request.type==="keep-open"){
        personalMatches={items:personalMatches.items.map(item=>item.code===request.code?{...item,lobbyExpiresAt:new Date(Date.now()+32*60000).toISOString()}:item)};
        socket.emit("personal-matches",personalMatches);ack?.({ok:true,data:{id:matchId,code:request.code,game:"flip7",rulesVersion:1,version:2,status:"lobby",state:null,hostId:id,capacity:2,options:{mode:"classic",brutal:false},participants:[],lobbyExpiresAt:personalMatches.items.find(item=>item.code===request.code)?.lobbyExpiresAt}});
      }
      else if(request.type==="review-idea" && loveRoom?.code===request.code && loveRoom.game==="adedonha"){
        const ideas=gameDefinitions.adedonha.ideas!;
        const options=request.input.accept?ideas.accept(loveRoom.options,request.input.name):ideas.dismiss(loveRoom.options,request.input.name);
        loveRoom=lobbySchema.parse({...loveRoom,version:loveRoom.version+1,options});
        const remaining=ideas.read(loveRoom.options);
        personalMatches={items:personalMatches.items.map(item=>item.code===request.code?{...item,pendingIdeas:remaining.length?remaining:undefined}:item)};
        socket.emit("personal-matches",personalMatches);
        socket.emit("room",{room:loveRoom,frames:[],reset:true});
        ack?.({ok:true,data:loveRoom});
      }
      else if(request.type==="create" && createRequest)ack?.({ok:true,data:createRequest(request.input)});
      else if(request.type==="start" && loveRoom?.code===request.code && loveRoom.game==="coup" && loveRoom.status==="lobby" && !loveRoom.development){
        const driver=gameDriver("coup");
        const state=driver.create({setup:loveRoom.participants.map(person=>({name:person.displayName,kind:"human"})),options:loveRoom.options},"Ana");
        const {lobbyExpiresAt:_expires,pendingInvitations:_pending,onlineUserIds:_online,confirmedUserIds:_confirmed,...room}=loveRoom;
        void _expires; void _pending; void _online; void _confirmed;
        loveRoom=gameRoomSchema.parse({...room,version:room.version+1,status:"playing",state:driver.projectFor(state,0),
          potTotal:room.entryAmount*room.participants.length,settlement:room.entryAmount>0?"pending":null});
        ack?.({ok:true,data:loveRoom});
        socket.emit("room",{room:loveRoom,frames:[],reset:true});
      }
      else if (wordRoom && request.type === "join" && request.code === wordRoom.code) {
        wordRoom = lobbySchema.parse({ ...wordRoom, version: wordRoom.version + 1,
          participants: [...wordRoom.participants, { userId: id, username: "Admin", displayName: "Admin", avatarUrl: null, seat: 1 }],
        });
        ack?.({ ok: true, data: wordRoom });
        socket.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
      }
      else if (wordRoom && wordBoard && wordState && request.type === "command" && "game" in request.input.action && request.input.action.game === "codenames") {
        wordState = playBoard(wordState, 0, request.input.action, 1);
        wordBoard = gameMatchSchema.parse({ ...wordBoard, state: projectBoard(wordState, 0), version: wordBoard.version + 1,
          status: wordState.phase === "finished" ? "finished" : "playing" });
        const acknowledge = () => ack?.({ ok: true, data: { ok: true } });
        if (request.input.action.type === "word-signal" && wordSignalReceipts) wordSignalReceipts.push(acknowledge);
        else acknowledge();
        socket.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
      }
      else if (request.type === "start" && loveRoom?.game === "spyfall" && loveRoom.status === "finished") {
        const driver = gameDriver("spyfall");
        const setup = loveRoom.participants.map(person => ({ name: person.displayName, kind: "human" as const }));
        const state = driver.create({ setup, options: loveRoom.options, content: spyfallMatchLocations }, "Ana");
        loveRoom = gameRoomSchema.parse({ ...loveRoom, id: "93089d02-0b34-4b78-9d3e-f2679c190b70", status: "playing",
          version: loveRoom.version + 1, state: driver.projectFor(state, 0) });
        ack?.({ ok: true, data: { code: loveRoom.code, status: "started" } });
        socket.emit("room", { room: loveRoom, frames: [], reset: true });
      }
      else if(request.type==="command"){gameCommands.push(request.input.action);ack?.({ok:true,data:{ok:true}});}
      else if(request.type==="abandon")ack?.({ok:true,data:{ok:true}});
      else ack?.({ok:false,error:{code:"UNSUPPORTED",message:"Operação não configurada na fixture."}});
    });
    socket.on("watch",(request,ack)=>{
      if (request.active !== false && request.directory && dixitPlayerLimit !== undefined) {
        socket.emit("lobbies", { items: [], joined: [], owned: null, active: null, dixitPlayerLimit });
      }
      ack?.({ok:true,data:{}});
      if (request.active !== false && request.directory && testLobbies.length) {
        socket.emit("lobbies", { items: [], joined: [], owned: null, active: null, testLobbies });
      }
      if (upcoming?.moduleId === "codenames" && request.active !== false && request.directory) socket.emit("lobbies", {
        items: [], joined: [], owned: null, active: null, continuousRooms: wordRoom ? [{ room: wordRoom, boardStatus: wordBoard?.status ?? null }] : [],
      });
      if (wordRoom && request.active !== false && request.code === wordRoom.code)
        socket.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
      if(loveRoom && request.active!==false && request.code===loveRoom.code){
        roomWatches.push({code:request.code,afterVersion:request.afterVersion});
        // Bound a regression loop so the test fails without flooding its server.
        if(roomWatches.length<=10)socket.emit("room",{room:loveRoom,frames:[],reset:true});
      }
      if(loveRoom && loveRoom.status==="playing" && request.directory){
        const {
          state: _state,
          durationSeconds: _duration,
          activeDurationSeconds: _activeDuration,
          ...summary
        }=loveRoom;
        void _state; void _duration; void _activeDuration;
        socket.emit("lobbies",{items:[],joined:[],owned:null,active:null,testMatches:[{...summary,round:1,controllerIds:[]}]});
      }
    });
  });
  await new Promise<void>((resolve, reject) => { api.once("error", reject); api.listen(3201, "127.0.0.1", resolve); });
});
test.afterAll(async () => {
  try { await new Promise<void>((resolve,reject) => sockets.close(error => error ? reject(error) : resolve())); }
  finally {
    if (api.listening) {
      api.closeAllConnections();
      await new Promise<void>((resolve,reject) => api.close(error => error ? reject(error) : resolve()));
    }
  }
});
test.beforeEach(async ({ page, context }) => {
  playtestInterest = false;
  developmentHistory=false;
  validForStats = true;
  historyStatus = "finished";
  expandedRankings = false;
  dixitDraft = null;
  spyfallLocations = null;
  dixitPlayerLimit = undefined;
  testLobbies = [];
  dixitMedia = [];
  archivedReplay = null;
  wordRoom = null; wordBoard = null; wordState = null;
  wordSignalReceipts = null;
  loveRoom = null;createRequest=undefined;roomWatches=[];gameCommands=[];personalMatches={items:[]};
  game = { id, seo: seoFieldsSchema.parse({}), slug: "flip7", name: "Flip 7", description: "", enabled: true, imageUrl: null, version: 1 }; failure = false; upcoming = null; sessionRole = "admin";
  await context.addCookies([{ name: "croebet-session", value: "games-test", url: "http://127.0.0.1:3100" }]);
  await page.route("**/api/v1/**", async route => {
    const req = route.request(); const result = respond(new URL(req.url()).pathname+new URL(req.url()).search, req.method(), req.postDataJSON() ?? {});
    await route.fulfill({ status: result.status, json: result.data });
  });
});
test("Home lista os jogos mais jogados primeiro e o catálogo segue a ordem alfabética", async ({ page }) => {
  upcoming = { ...game, id: matchId, slug: "coup", name: "Coup" };
  const cards = page.getByRole("main").locator('li > a[href^="/jogos/"]');
  await page.goto("/");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toHaveAttribute("href", "/jogos/flip7");
  await expect(cards.nth(1)).toHaveAttribute("href", "/jogos/coup");
  await page.goto("/jogos");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toHaveAttribute("href", "/jogos/coup");
  await expect(cards.nth(1)).toHaveAttribute("href", "/jogos/flip7");
});
test("jogo em breve mostra a descrição no aside e o pedido de aviso na área principal", async ({ page }, testInfo) => {
  upcoming = { ...game, id: matchId, moduleId: matchId, slug: "em-breve", name: "Jogo em breve", description: "Apresentação do próximo jogo." };
  await page.goto("/jogos");
  const upcomingGame = page.getByRole("link", { name: /Jogo em breve/ });
  await upcomingGame.click();
  const overview = page.getByLabel("Apresentação do jogo");
  await expect(overview.getByRole("heading", { name: "Jogo em breve" })).toBeVisible();
  await expect(overview.getByLabel("Sobre o jogo").getByText("Apresentação do próximo jogo.")).toBeVisible();
  const requestNotice = page.getByRole("button", { name: "Me avise quando disponível", exact: true });
  await expect(requestNotice).toBeVisible();
  await expect(overview.getByRole("button", { name: "Me avise quando disponível" })).toHaveCount(0);
  const overviewBox = (await overview.boundingBox())!;
  const noticeBox = (await requestNotice.boundingBox())!;
  if (testInfo.project.name === "mobile") {
    expect(noticeBox.y).toBeGreaterThanOrEqual(overviewBox.y + overviewBox.height);
  } else {
    expect(noticeBox.x).toBeGreaterThanOrEqual(overviewBox.x + overviewBox.width);
    expect(noticeBox.y).toBe(overviewBox.y);
  }
  await expect(page.getByRole("button", { name: "Criar sala" })).toHaveCount(0);
  await expect(page.getByText("Salas abertas", { exact: true })).toHaveCount(0);
  await requestNotice.click();
  const registered = page.getByRole("button", { name: "Interesse registrado" });
  await expect(registered).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(registered).toBeVisible();
  await registered.click();
  await expect(requestNotice).toHaveAttribute("aria-pressed", "false");
});
test("topbar exibe a capa do jogo ao lado do título na interna e na partida", async ({ page }) => {
  game = { ...game, imageUrl: "/cover-fixture.svg" };
  await page.route("**/cover-fixture.svg", route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="purple"/></svg>' }));
  await page.goto("/jogos/flip7");
  const topbar = page.getByRole("banner");
  const cover = topbar.getByRole("img", { name: "Capa de Flip 7" });
  const title = topbar.getByText("Flip 7", { exact: true });
  await expect(cover).toBeVisible();
  await expect(title).toBeVisible();
  const [coverBox, titleBox] = await Promise.all([cover.boundingBox(), title.boundingBox()]);
  expect(coverBox!.x + coverBox!.width).toBeLessThanOrEqual(titleBox!.x);
  await page.evaluate(() => window.history.pushState(null, "", "/jogos/flip7?partida=ABCDEF123456"));
  await expect(cover).toBeVisible();
  await expect(title).toBeVisible();
});

test("lista administrativa edita o catálogo persistente e pausa sua publicação", async ({ page, browser }) => {
  await page.goto("/admin/jogos");
  const list = page.getByRole("list", { name: "Jogos", exact: true });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.locator("img")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Buscar jogos no admin" }).fill("roleta");
  await expect(page.getByText("Nenhum jogo encontrado.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar jogos no admin" }).fill("");
  await expect(list.getByRole("button")).toHaveCount(0);
  await expect(list.getByText("/jogos/flip7", { exact: true })).toHaveCount(0);
  const gameLink = list.getByRole("link", { name: "Flip 7", exact: true });
  // Click the row padding, away from the title and cover.
  await gameLink.click({ position: { x: 5, y: 5 } });
  await expect(page).toHaveURL(`/admin/jogos/${id}`);
  await expect(page.getByRole("button", {name:"Selecionar imagem",exact:true})).toBeVisible();
  await page.getByLabel("Nome do jogo").fill("Flip da comunidade");
  await page.locator('textarea[name="description"]').fill("Compre cartas com seus amigos.");
  await page.getByRole("button", { name: "Salvar jogo" }).click();
  await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`/admin/jogos/${id}`);
  expect(game.description).toBe("Compre cartas com seus amigos.");
  const visitor = await browser.newContext({ javaScriptEnabled: false });
  const publicPage = await visitor.newPage();
  await publicPage.goto("/jogos");
  await expect(publicPage.getByRole("link", { name: "Flip da comunidade" })).toBeVisible();
  await expect(publicPage.getByRole("main").locator("img")).toHaveCount(0);
  await page.getByRole("switch", { name: "Jogo ativo" }).uncheck();
  await page.getByRole("button", { name: "Salvar jogo" }).click();
  await expect.poll(() => game.enabled).toBe(false);
  await expect(page).toHaveURL(`/admin/jogos/${id}`);
  await page.goto("/admin/jogos");
  await expect(list.getByRole("link", { name: "Flip da comunidade" })).toBeVisible();
  await expect(list.getByText("Inativo", { exact: true })).toBeVisible();
  expect(game.description).toBe("Compre cartas com seus amigos.");
  await publicPage.reload();
  await expect(publicPage.getByText("Nenhum jogo disponível.")).toBeVisible();
  const response = await publicPage.goto("/jogos/flip7");
  expect(response?.status()).toBe(404);
  await expect(publicPage.locator('head meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await list.getByRole("link", { name: "Flip da comunidade", exact: true }).click();
  await page.getByRole("switch", { name: "Jogo ativo" }).check();
  await page.getByRole("button", { name: "Salvar jogo" }).click();
  await expect.poll(() => game.enabled).toBe(true);
  await expect(page).toHaveURL(`/admin/jogos/${id}`);
  await page.goto("/admin/jogos");
  await expect(list.getByText("Ativo", { exact: true })).toBeVisible();
  await visitor.close();
});
test("falha de serviço oferece nova tentativa sem exibir um catálogo vazio", async ({ page }) => {
  failure = true;
  await page.goto("/jogos");
  await expect(page.getByText("Não foi possível carregar estes dados.")).toBeVisible();
  await expect(page.getByText("Nenhum jogo disponível.")).toHaveCount(0);
  failure = false;
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("link", { name: "Flip 7", exact: true })).toBeVisible();
});

test("interna usa nome de exibição no resumo, na mesa e no turno", async ({ page }) => {
  const archivedName = historyMatch.players[0].name;
  historyMatch.players[0].name = "Ana Pessoa";
  try {
    await page.goto(`/admin/jogos/${id}/partidas/${matchId}`);
    await expect(page.getByText("Vez de Ana Pessoa", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Resumo da partida").getByText("Ana Pessoa", { exact: true })).toBeVisible();
    await expect(page.getByText("Ana Pessoa", { exact: true })).toHaveCount(2);
  } finally {
    historyMatch.players[0].name = archivedName;
  }
});
test("admin consulta vencedores e reproduz jogadas sem alterar a partida", async ({ page }) => {
  await page.goto(`/admin/jogos/${id}`);
  const list=page.getByRole("list",{name:"Partidas do jogo"});
  await expect(list.getByText("Vencedor: Ana",{exact:true})).toBeVisible();
  await expect(list.locator("[data-slot=avatar]")).toHaveCount(2);
  await expect(list.getByText("Concluída",{exact:true})).toBeVisible();
  await expect(list.getByText("Clássico",{exact:true})).toBeVisible();
  await page.getByRole("searchbox",{name:"Buscar partidas por código ou participante"}).fill("ninguém");
  await expect(page.getByText("Nenhuma partida encontrada.")).toBeVisible();
  await page.getByRole("searchbox",{name:"Buscar partidas por código ou participante"}).fill("");
  await list.getByRole("link",{name:"Ver histórico"}).click();
  await expect(page.getByText("Jogada registrada 1.",{exact:true})).toBeVisible();
  await expect(page.getByRole("complementary",{name:"Resumo da partida"}).getByRole("heading",{name:"Resultado",exact:true})).toBeVisible();
  await expect(page.getByRole("complementary",{name:"Resumo da partida"}).locator("[data-slot=avatar]")).toHaveCount(2);
  await page.getByRole("button",{name:"Próxima jogada",exact:true}).click();
  await expect(page.getByText("Jogada registrada 2.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Jogada anterior",exact:true}).click();
  await expect(page.getByText("Jogada registrada 1.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Reproduzir",exact:true}).click();
  await expect(page.getByText("Jogada registrada 2.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Pausar",exact:true}).click();
  const position=await page.getByRole("slider",{name:"Ir para jogada"}).inputValue();
  await page.waitForTimeout(1200);
  await expect(page.getByRole("slider",{name:"Ir para jogada"})).toHaveValue(position);
  await page.getByRole("button",{name:"Final",exact:true}).click();
  await expect(page.getByText("Jogada registrada 105.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Início",exact:true}).click();
  await expect(page.getByText("Jogada registrada 1.",{exact:true})).toBeVisible();
});


test("ações de criação ficam após a busca nas quatro listagens, com layout responsivo", async ({page},testInfo) => {
  for (const [section,label,destination] of [
    ["paginas","Criar página","nova"], ["apostas","Criar aposta","nova"],
    ["cupons","Criar cupom","novo"], ["jogos","Criar jogo","novo"],
  ]) {
    await page.goto(`/admin/${section}`);
    const toolbar = page.locator('[data-slot="admin-list-header"]');
    const action = toolbar.getByRole("link",{name:label,exact:true});
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute("href",`/admin/${section}/${destination}`);
    await expect(page.locator("header").getByRole("link",{name:label,exact:true})).toHaveCount(0);
    await expect(action).toHaveCSS("background-image","none");
    const search = await toolbar.getByRole("searchbox").boundingBox();
    const button = await action.boundingBox();
    expect(button!.x).toBeGreaterThan(search!.x + search!.width);
    expect(Math.abs(button!.y-search!.y)).toBeLessThan(2);
    if(testInfo.project.name === "mobile") await expect(action.locator("span")).toBeHidden();
    else await expect(action.locator("span")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await action.click();
    await expect(page).toHaveURL(`/admin/${section}/${destination}`);
  }
});

test("admin cadastra um jogo em desenvolvimento e publica página em breve sem lobby",async ({page})=>{
  await page.goto("/admin/jogos");
  await page.getByRole("link",{name:"Criar jogo",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Criar jogo",exact:true})).toBeVisible();
  await page.getByLabel("Nome do jogo",{exact:true}).fill("Blackjack");
  await page.getByLabel("Nome do jogo",{exact:true}).blur();
  await expect(page.getByLabel("Endereço do jogo",{exact:true})).toHaveValue("blackjack");
  await page.locator('textarea[name="description"]').fill("Um novo jogo para a comunidade.");
  await page.getByRole("button",{name:"Criar jogo",exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/jogos\/[\da-f-]{36}$/);
  await expect(page.getByLabel("Nome do jogo", { exact: true })).toHaveValue("Blackjack");
  await page.goto("/admin/jogos");
  await expect(page.getByRole("link",{name:"Blackjack",exact:true})).toBeVisible();
  await page.goto("/jogos/blackjack");
  await expect(page.getByRole("heading",{name:"Blackjack",exact:true})).toBeVisible();
  await expect(page.getByText("Um novo jogo para a comunidade.",{exact:true})).toBeVisible();
  await expect(page.getByText("Lobbies abertos",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Jogar",exact:true})).toHaveCount(0);
  await page.goto(`/admin/jogos/${upcoming!.id}`);
  await page.getByRole("switch",{name:"Jogo ativo"}).uncheck();
  await page.getByRole("button",{name:"Salvar jogo",exact:true}).click();
  await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`/admin/jogos/${upcoming!.id}`);
  await page.goto("/jogos");
  await expect(page.getByRole("link",{name:/Blackjack/})).toHaveCount(0);
});

test("editor de jogos salva configurações e SEO pelo aside", async ({ page }) => {
  await page.goto(`/admin/jogos/${id}`);
  const aside = page.getByRole("complementary", { name: "Configurações do jogo" });
  await expect(aside.getByRole("button", { name: "Salvar jogo", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Partidas", exact: true })).toBeVisible();
  await page.getByLabel("Nome do jogo", { exact: true }).fill("Novo nome do jogo");
  await page.locator("#game-editor").getByLabel("Descrição", { exact: true }).fill("Descrição atualizada.");
  await aside.getByRole("switch", { name: "Jogo ativo" }).uncheck();
  await aside.locator("summary").filter({ hasText: "SEO" }).click();
  await aside.getByLabel("Título SEO", { exact: true }).fill("Título para buscas");
  await aside.getByLabel("Descrição", { exact: true }).fill("Descrição para buscas.");
  await aside.getByRole("button", { name: "Salvar jogo", exact: true }).click();
  await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`/admin/jogos/${id}`);
  expect(game.name).toBe("Novo nome do jogo");
  expect(game.description).toBe("Descrição atualizada.");
  expect(game.enabled).toBe(false);
  expect(game.seo.title).toBe("Título para buscas");
  expect(game.seo.description).toBe("Descrição para buscas.");
});

test("histórico abre o link original com resultado; Replay usa a mesa e a barra inferior", async ({ page }, testInfo) => {
  sessionRole="user";
  const requests:string[]=[];
  page.on("request",request=>{if(request.url().includes("/matches/"))requests.push(request.url());});
  await page.goto("/");
  await page.locator("header").getByRole("button",{name:"Conta de Admin",exact:true}).click();
  await page.getByRole("menuitem",{name:"Configurações",exact:true}).click();
  const settings=page.getByRole("dialog");
  await settings.getByRole("button",{name:"Histórico",exact:true}).click();
  const link=settings.getByRole("link",{name:/Flip 7 · Partida concluída/});
  const url=`/jogos/flip7?partida=${historyMatch.code}`;
  await expect(link).toHaveAttribute("href",url);
  await link.click();
  await expect(page).toHaveURL(url);
  const result=page.getByRole("dialog",{name:"Resultado da partida",exact:true});
  await expect(result).toBeVisible();
  await expect(result.getByText("Ana",{exact:true}).first()).toBeVisible();
  await expect(result.locator('[data-slot="avatar-hat"]')).toHaveCount(2);
  await expect(page.getByLabel("Controles de reprodução")).toHaveCount(0);
  await result.getByRole("button",{name:"Rever partida",exact:true}).click();
  await expect(result).not.toBeVisible();
  await expect(page.getByRole("region",{name:"Mesa de Flip7",exact:true})).toBeVisible();
  const controls=page.locator("[data-game-actions]");
  await expect(controls.getByLabel("Controles de reprodução")).toBeVisible();
  await controls.getByRole("button",{name:"Pausar",exact:true}).click();
  await checkTableControls(page, page.locator("[data-game-table-content]"), testInfo.project.name === "desktop");
  await controls.getByRole("button",{name:"Próxima jogada",exact:true}).click();
  await expect(page.getByText("Jogada registrada 2.",{exact:true})).toBeVisible();
  await controls.getByRole("button",{name:"Início",exact:true}).click();
  await expect(page.getByText("Jogada registrada 1.",{exact:true})).toBeVisible();
  await controls.getByRole("button",{name:"Próxima jogada",exact:true}).click();
  await expect(page.getByText("Jogada registrada 2.",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Comprar",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Parar",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Abandonar partida",exact:true})).toHaveCount(0);
  await controls.getByRole("button",{name:"Final",exact:true}).click();
  await expect(page.getByText("Jogada registrada 105.",{exact:true})).toBeVisible();
  expect(requests.some(path=>path.includes(`/me/matches/${historyMatch.code}?offset=100`))).toBe(true);
  expect(requests.some(path=>path.includes("/admin/") || path.includes("/commands"))).toBe(false);
  await controls.getByRole("button",{name:"Ver resultado",exact:true}).click();
  await expect(result).toBeVisible();
  await page.reload();
  await expect(result).toBeVisible();
  await expect(page.getByLabel("Controles de reprodução")).toHaveCount(0);
});

test("Love Letter ignora o modo legado e oferece apenas a criação pública", async ({ page }) => {
  upcoming = { ...game, slug: "love-letter", moduleId: "love-letter", name: "Love Letter" };
  await page.goto("/jogos/love-letter?teste=1");
  await expect(page).toHaveURL("/jogos/love-letter");
  await expect(page.getByRole("switch", { name: "Modo dev", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: "Casual", exact: true })).toBeVisible();
  await expect(dialog.getByRole("switch", { name: "Somente bots", exact: true })).toHaveCount(0);
});

test("Desenvolvimento lista as salas e permite criar outra sem seletor", async ({ page }) => {
  sessionRole = "developer";
  expect((await page.goto("/admin/usuarios"))?.status()).toBe(404);
  const gameId = "secret-hitler";
  const definition = gameDefinitions[gameId];
  upcoming = { ...game, slug: gameId, moduleId: gameId, name: "Secret Hitler" };
  const otherHost = "93089d02-0b34-4b78-9d3e-f2679c190b5d";
  const ownRoom = lobbySchema.parse({
    id: matchId, code: "ABCDEF123456", game: gameId, rulesVersion: 1, version: 1,
    status: "lobby", state: null, capacity: definition.minPlayers, options: definition.defaults,
    development: true, hostId: id, participants: [{ userId: id, username: "Admin", displayName: "Admin", avatarUrl: null, seat: 0 }],
  });
  testLobbies = [ownRoom, lobbySchema.parse({
    ...ownRoom, id: otherHost, code: "654321FEDCBA", hostId: otherHost,
    participants: [{ userId: otherHost, username: "Beto", displayName: "Beto", avatarUrl: null, seat: 0 }],
  })];
  await page.goto(`/jogos/${gameId}`);
  const rooms = page.getByRole("region", { name: "Salas e partidas" });
  await expect(rooms.getByText("Beto", { exact: true })).toBeVisible();
  await expect(rooms.getByRole("button", { name: "Editar sala", exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Modo dev", exact: true })).toHaveCount(0);
  await rooms.getByRole("button", { name: "Criar sala", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("switch", { name: "Somente bots", exact: true })).toBeVisible();
  let creation: Record<string, unknown> | undefined;
  createRequest = input => {
    creation = input;
    return lobbySchema.parse({ ...ownRoom, code: "ABCDEF654322" });
  };
  await dialog.getByRole("button", { name: "Criar sala", exact: true }).click();
  await expect(page).toHaveURL(`/jogos/${gameId}?partida=ABCDEF654322`);
  expect(creation).toMatchObject({ game: gameId, entryAmount: 0 });
  expect(creation).not.toHaveProperty("development");
});

test("convidado de HEXISLAND vê apenas a sala do convite", async ({ page }) => {
  sessionRole = "user";
  upcoming = { ...game, moduleId: "hexisland", slug: "hexisland", name: "HEXISLAND" };
  const hostId = "93089d02-0b34-4b78-9d3e-f2679c190b5d";
  const invitedRoom = lobbySchema.parse({
    id: matchId, game: "hexisland", code: "ABCDEF123456", rulesVersion: 1, version: 1, capacity: 2,
    status: "lobby", state: null, development: true, options: { mode: "hexisland" }, hostId,
    participants: [{ userId: hostId, username: "Beto", displayName: "Beto", avatarUrl: null, seat: 0 }],
    pendingInvitations: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null }],
  });
  loveRoom = invitedRoom;
  testLobbies = [lobbySchema.parse({
    ...invitedRoom, id: hostId, code: "ABCDEF654322", pendingInvitations: [],
    participants: [{ ...invitedRoom.participants[0], username: "Iara", displayName: "Iara" }],
  })];
  await page.goto("/jogos/hexisland");
  await expect(page.getByRole("region", { name: "Salas e partidas" })).toHaveCount(0);
  await page.goto("/jogos/hexisland?partida=ABCDEF123456");
  const rooms = page.getByRole("region", { name: "Salas e partidas" });
  await expect(rooms.getByRole("button", { name: "Aceitar convite", exact: true })).toBeEnabled();
  await expect(rooms.getByText("Iara", { exact: true })).toHaveCount(0);
  await expect(rooms.getByRole("button", { name: /Criar sala|Encerrar sala|Editar sala/ })).toHaveCount(0);
});

for (const entryAmount of [0, 5]) test(`Love Letter público permite sala ${entryAmount ? "com Croins" : "gratuita"}`, async ({ page }) => {
 upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", moduleId: "love-letter", slug: "love-letter", name: "Love Letter" };
 sessionRole = "user";
 let creation: Record<string, unknown> | undefined;
 createRequest = input => {
  creation = input;
  loveRoom = lobbySchema.parse({ game: "love-letter", id: matchId, code: "ABCDEF654321", rulesVersion: 1,
   version: 1, status: "lobby", state: null, hostId: id,
   participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
   options: input.options, capacity: input.capacity, development: input.development, bots: input.bots, onlyBots: input.onlyBots, entryAmount: input.entryAmount });
  return loveRoom;
 };
 await page.goto("/jogos/love-letter");
 await expect(page.getByRole("switch", { name: "Modo dev", exact: true })).toHaveCount(0);
 await expect(page.getByText("Em breve", { exact: true })).toHaveCount(0);
 await page.getByRole("button", { name: /^(Criar sala|Jogar)$/ }).click();
 const dialog = page.getByRole("dialog");
 await expect(dialog.getByRole("switch", { name: "Somente bots", exact: true })).toHaveCount(0);
 const betting = dialog.getByRole("switch", { name: "Jogar apostando" });
 await expect(betting).not.toBeChecked();
 if (entryAmount) await betting.check();
 await dialog.getByRole("button", { name: "Criar sala", exact: true }).click();
 await expect(page).toHaveURL("/jogos/love-letter?partida=ABCDEF654321");
 expect(creation).toMatchObject({ game: "love-letter", entryAmount, bots: 0, onlyBots: false });
});


test("link de uma partida de teste do Dixit redireciona visitantes para a página do jogo", async ({ page, context }) => {
  upcoming = { ...game, id: matchId, moduleId: "dixit", slug: "dixit", name: "Dixit" };
  await context.clearCookies();

  await page.goto("/jogos/dixit?partida=8C4906E18FDB");

  await expect(page).toHaveURL("/jogos/dixit");
  await expect(page.getByRole("main").getByRole("heading", { name: "Dixit", exact: true }).first()).toBeAttached();
});

test("código de partida inválido do Dixit redireciona para a página do jogo", async ({ page, context }) => {
  upcoming = { ...game, id: matchId, moduleId: "dixit", slug: "dixit", name: "Dixit" };
  await context.clearCookies();

  await page.goto("/jogos/dixit?partida=qualquercoisa");

  await expect(page).toHaveURL("/jogos/dixit");
  await expect(page.getByRole("main").getByRole("heading", { name: "Dixit", exact: true }).first()).toBeAttached();
});

test("link de teste cancelado do Dixit redireciona para a página do jogo", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "dixit", slug: "dixit", name: "Dixit" };

  // A API responde 404 ao consultar uma partida abandonada.
  const response = await page.goto("/jogos/dixit?partida=04EDF26995FC");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL("/jogos/dixit");
  await expect(page.getByRole("main").getByRole("heading", { name: "Dixit", exact: true }).first()).toBeAttached();
});

test("abrir teste do Love Letter mantém link, recarga e volta para o jogo",async({page},testInfo)=>{
 upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",slug:"love-letter",name:"Love Letter"};
 loveRoom=gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"love-letter",rulesVersion:1,version:2,capacity:2,options:{mode:"classic",brutal:false},hostId:id,participants:[],development:true,bots:2,onlyBots:true,status:"playing",state:{mode:"classic",round:1,turn:0,phase:"playing",deckCount:12,removed:[],winners:[],log:[],pending:false,players:["Bot 1","Bot 2"].map(name=>({name,kind:"normal",hand:null,handCount:1,discard:[],protected:false,out:false,tokens:0})),privateInfo:[],legalActions:[]}});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page).toHaveURL("/jogos/love-letter?partida=ABCDEF654321");
 await openMatchOptions(page);
 await expect(page.getByLabel("Controles de desenvolvimento",{exact:true})).toBeVisible();
 await page.reload();
 await openMatchOptions(page);
 await expect(page.getByLabel("Controles de desenvolvimento",{exact:true})).toBeVisible();
 if(testInfo.project.name==="desktop"){
  await page.getByRole("link",{name:"Voltar para Love Letter",exact:true}).click();
  await expect(page).toHaveURL("/jogos/love-letter");
  await page.getByRole("button",{name:"Criar sala",exact:true}).click();
  await expect(page.getByRole("dialog").getByLabel("Modo do Love Letter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:"Visualizar",exact:true})).toHaveCount(0);
  await expect(page.getByText("Conectando às salas…",{exact:true})).toHaveCount(0);
 }
});

function prepareLoveTable() {
 upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",slug:"love-letter",name:"Love Letter"};
 loveRoom=gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"love-letter",rulesVersion:1,version:2,capacity:6,options:{mode:"modern",brutal:false},hostId:id,participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],development:true,bots:5,onlyBots:false,status:"playing",state:{mode:"modern",round:1,turn:0,phase:"playing",deckCount:12,removed:[],winners:[],log:["Rodada 1 iniciada.","Bot 1 jogou 4."],history:[{type:"round",round:1},{type:"play",round:1,actor:1,card:4,result:"protected"}],pending:false,players:[{name:"Ana",kind:"human",hand:[1,4],handCount:2,discard:[],protected:false,out:false,tokens:1},...[1,2,3,4,5].map(index=>({name:`Bot ${index}`,kind:"normal",hand:null,handCount:1,discard:[4],protected:index===1,out:index===5,tokens:0}))],privateInfo:["Bot 2: 4 (ao jogar Padre)."],legalActions:[{type:"play",card:1,target:2,guess:9},{type:"play",card:1,target:3,guess:8},{type:"play",card:4}]}});
}

test("carteira fica no centro do topbar durante a partida", async ({ page, isMobile }) => {
  test.skip(isMobile, "No celular, a carteira fica no menu lateral");
  prepareLoveTable();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/jogos/love-letter?partida=ABCDEF654321");

  const topbar = page.getByRole("banner");
  const wallet = topbar.getByRole("link", { name: "Ver carteira" });
  const coupon = topbar.getByRole("button", { name: "Resgatar cupom" });
  const options = topbar.getByRole("button", { name: "Opções da partida" });
  const checkCenter = async () => {
    await expect(wallet).toBeVisible();
    await expect(coupon).toBeVisible();
    const [barBox, walletBox, couponBox] = await Promise.all([
      topbar.boundingBox(), wallet.boundingBox(), coupon.boundingBox(),
    ]);
    const walletCenter = (walletBox!.x + couponBox!.x + couponBox!.width) / 2;
    expect(Math.abs(walletCenter - (barBox!.x + barBox!.width / 2))).toBeLessThan(1);
    await options.click({ trial: true });
  };

  for (const width of [1920, 1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await checkCenter();
    await page.getByRole("button", { name: "Mostrar menu lateral" }).click();
    await checkCenter();
    await page.getByRole("button", { name: "Ocultar menu lateral" }).click();
  }
});

test("link de teste abre a mesa sem exibir o lobby durante a revalidação", async ({page}) => {
 prepareLoveTable();
 await page.addInitScript(() => {
  const state = window as typeof window & { lobbyFlashed?: boolean };
  state.lobbyFlashed = false;
  new MutationObserver(() => {
   if (document.querySelector('[aria-label="Apresentação do jogo"]')) state.lobbyFlashed = true;
  }).observe(document, {childList:true, subtree:true});
 });
 let release!: () => void;
 const pending = new Promise<void>(resolve => { release = resolve; });
 await page.route("**/api/v1/matches/ABCDEF654321", async route => {
  await pending;
  await route.fulfill({json:loveRoom});
 });
 try {
  await page.goto("/jogos/love-letter?partida=ABCDEF654321");
  await expect(page.getByLabel("Mesa do Love Letter")).toBeVisible();
  expect(await page.evaluate(() => (window as typeof window & {lobbyFlashed?:boolean}).lobbyFlashed)).toBe(false);
 } finally { release(); }
});

async function selectLoveCard(page: import("@playwright/test").Page, name: string) {
 const card = page.getByRole("button", { name, exact: true });
 await card.focus(); await card.press("Enter");
}

test("mesa Love Letter seleciona cartas, valida alvo/palpite e recolhe histórico",async({page},testInfo)=>{
 prepareLoveTable();
 if (!loveRoom || loveRoom.status === "lobby" || !("privateInfo" in loveRoom.state)) throw new Error("Fixture Love Letter ausente");
 loveRoom.state.players[0].discard = [2, 5, 6];
 loveRoom.state.players[2].discard = [4, 7, 8];
 const commands=gameCommands;
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const table=page.getByLabel("Mesa do Love Letter");
 await expect(table.locator("[data-table-playfield]")).toBeVisible();
 await expect(table.locator("canvas")).toHaveCount(0);
 await expect(table.locator("[data-table-surface]")).toBeVisible();
 await expect(table.getByTestId("love-table-scene").locator("[data-game-actions]")).toBeVisible();
 const localSeat = table.getByRole("group", { name: "Jogador Ana", exact: true });
 await expect(localSeat.getByText("Ana", { exact: true })).toBeVisible();
 await expect(localSeat.getByText("Você", { exact: true })).toHaveCount(0);
 await expect(localSeat.getByText(/cartas/)).toHaveCount(0);
 await expect(localSeat.getByLabel("1 de 3 fichas para vencer", { exact: true })).toHaveCount(0);
 await expect(localSeat.getByText("1/3", { exact: true })).toBeVisible();
 await expect(localSeat.locator('[data-table-anchor="tokens:0"] img[src="/games/love-letter/coin.png"]')).toHaveCount(1);
 await expect(table.locator('[data-table-anchor="token-supply"] img[src="/games/love-letter/coin.png"]').first()).toBeVisible();
 await expect(localSeat.locator('[data-slot="avatar"]')).toBeVisible();

 await expect(table.getByRole("status")).toHaveText("Escolha uma carta para jogar");
 await expect(table.getByText("Toque na carta que deseja descartar.",{exact:true})).toHaveCount(0);
 await expect(table.getByLabel("Informações privadas")).toHaveCount(0);
 await expect(table.getByText("Bot 2: 4 (ao jogar Padre).",{exact:true})).toHaveCount(0);
 await expect(page.getByLabel("Carta oculta",{exact:true})).toHaveCount(5);
 await expect(table.getByText("Protegido",{exact:false})).toBeVisible();
 await expect(table.getByText("Eliminado",{exact:false})).toBeVisible();
 await expect(table.getByRole("combobox")).toHaveCount(0);
 await expect(table.getByRole("button",{name:"Jogar 1 · Guarda",exact:true})).toBeVisible();
 const localCardRow = localSeat.locator("[data-love-card-row]");
 const hand = localSeat.getByLabel("Sua mão", { exact: true });
 const handFits = await hand.evaluate(element => {
  const viewport = element.closest("[data-love-card-row]")!.getBoundingClientRect();
  const bounds = element.getBoundingClientRect();
  return bounds.left >= viewport.left && bounds.right <= viewport.right;
 });
 expect(handFits).toBe(true);
 await expect(localCardRow.getByLabel("Descartes de Ana").locator("[data-table-card]")).toHaveCount(3);
 const actions = page.locator("[data-game-actions]");
 await expect(actions.getByRole("button", { name: "Comprar", exact: true })).toHaveCount(0);
 await expect(actions.getByRole("button", { name: "Parar", exact: false })).toHaveCount(0);
 const scene = table.getByTestId("love-table-scene");
 const deck = scene.getByRole("img", { name: "Baralho", exact: true });
 await expect(deck).toHaveText("12");
 await expect(deck.locator("[data-table-deck-count]")).toHaveCSS("bottom", "0px");
 const assertArtworkFits = async () => {
  await expect.poll(() => scene.locator("[data-table-card], [data-table-deck]").evaluateAll(cards =>
   cards.flatMap(card => {
    const art = card.querySelector("[data-table-card-face] img");
    const face = art?.closest("[data-table-card-face]")?.getBoundingClientRect();
    const image = art?.getBoundingClientRect();
    if (face && image && Math.abs(face.width - image.width) < 1 && Math.abs(face.height - image.height) < 1) return [];
    return [card.getAttribute("aria-label")];
   }))).toEqual([]);
 };
 const assertActionsBelowHand = async () => {
  const rowBounds = (await localCardRow.boundingBox())!;
  const panel = (await actions.locator("[data-game-action-panel]").boundingBox())!;
  expect(panel.y).toBeGreaterThanOrEqual(rowBounds.y + rowBounds.height);
  expect(Math.abs(rowBounds.x + rowBounds.width / 2 - panel.x - panel.width / 2)).toBeLessThan(2);
  expect(await hand.evaluate(element => {
   const { top, bottom } = element.getBoundingClientRect();
   return top >= 0 && bottom <= window.innerHeight;
  })).toBe(true);
 };
 await assertArtworkFits();
 await assertActionsBelowHand();
 if (testInfo.project.name === "desktop") {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(async () => {
   const surface = (await scene.locator("[data-table-surface]").boundingBox())!;
   const panel = (await actions.locator("[data-game-action-panel]").boundingBox())!;
   return Math.abs(panel.x + panel.width / 2 - surface.x - surface.width / 2);
  }).toBeLessThan(2);
  await assertArtworkFits();
  await assertActionsBelowHand();
 }
 const panel = actions.locator("[data-game-action-panel]");
 await panel.getByRole("button", { name: "Configurar barra de ações" }).click();
 const settings = page.getByRole("dialog", { name: "Barra de ações" });
 await expect(settings.getByLabel("Continuar", { exact: true })).toHaveValue("");
 await settings.getByRole("button", { name: "Fechar", exact: true }).click();
 await selectLoveCard(page, "Jogar 1 · Guarda");
 await expect(actions.getByRole("status")).toContainText("Escolha um jogador para adivinhar a carta.");
 await expect(actions.getByRole("button", { name: "Cancelar" })).toBeVisible();
 const players = page.getByRole("region", { name: "Jogadores da mesa" });
 await expect(players.getByRole("listitem")).toHaveCount(6);
 await expect(players.locator('[data-player-seat="0"]')).toHaveAttribute("aria-current", "true");
 await expect(players.locator('[data-player-seat="5"]')).toContainText("Eliminado");
 if (testInfo.project.name === "desktop") {
  await players.getByRole("button", { name: "Escolher Bot 2 na lista de jogadores" }).click();
  await expect(scene).toHaveAttribute("data-choice", "true");
  await page.keyboard.press("Escape");
  await expect(scene).toHaveAttribute("data-choice", "false");
  await selectLoveCard(page, "Jogar 1 · Guarda");
  await page.keyboard.press("3");
  await expect(players.locator('[data-player-seat="2"]')).toHaveAttribute("data-target-preview", "true");
  await expect(scene).toHaveAttribute("data-choice", "false");
  await page.keyboard.press("Enter");
  await expect(scene).toHaveAttribute("data-choice", "true");
  await actions.getByRole("button", { name: "Cancelar" }).click();
  await selectLoveCard(page, "Jogar 1 · Guarda");
 }
 await assertActionsBelowHand();
 await expect(table.getByRole("button",{name:"Escolher jogador Bot 1",exact:true})).toHaveCount(0);
 await table.getByRole("button",{name:"Escolher jogador Bot 2",exact:true}).click();
 await expect(scene).toHaveAttribute("data-choice", "true");
 await actions.getByRole("button", { name: "Cancelar", exact: true }).click();
 await selectLoveCard(page, "Jogar 1 · Guarda");
 await expect(scene.getByRole("button", { name: "Escolher jogador Bot 1", exact: true })).toHaveCount(0);
 const targetCard = scene.getByRole("button", { name: "Escolher jogador Bot 2", exact: true });
 await targetCard.focus(); await targetCard.press("Enter");
 await expect(table.getByRole("button",{name:"Adivinhar 8 · Condessa",exact:true})).toHaveCount(0);
 await expect(table.getByTestId("love-table-scene")).toHaveAttribute("data-choice", "true");
 await expect(actions.getByRole("status")).toHaveText("Qual carta você acha que ele tem?");
 await assertActionsBelowHand();
 await selectLoveCard(page, "Adivinhar 9 · Princesa");
 await expect(table.getByTestId("love-table-scene")).toHaveAttribute("data-choice", "false");
 await expect(table.getByLabel("Descartes de Bot 1", { exact: true }).getByRole("img", { name: "4 · Criado" })).toBeVisible();
 await expect.poll(()=>commands).toEqual([{type:"play",card:1,target:2,guess:9}]);
 await selectLoveCard(page, "Jogar 4 · Criado");
 await expect.poll(()=>commands.length).toBe(2);
 expect(commands[1]).toEqual({type:"play",card:4});
 const history=page.getByRole("complementary",{name:"Histórico da partida"});
 const played=history.getByRole("listitem").filter({hasText:"Bot 1 jogou Criado"}).last();
 const thumbnail=played.getByRole("img",{name:"4 · Criado",exact:true});
 await expect(thumbnail).toBeAttached();
 await expect(played.locator('[data-slot="avatar"]')).toHaveText("B");
 const row=await played.evaluate(element=>{
  const [avatar,message,card]=Array.from(element.children).map(child=>child.getBoundingClientRect());
  return {avatarWidth:avatar.width,cardWidth:card.width,cardHeight:card.height,ordered:avatar.right<=message.left && message.right<=card.left};
 });
 expect(row).toEqual({avatarWidth:28,cardWidth:36,cardHeight:56,ordered:true});
 await expect(history.getByText("Protegido",{exact:true})).toBeVisible();
 await expect(history.getByText("Rodada 1",{exact:true})).toBeVisible();
 const navbar = page.getByRole("banner");
 await expect(navbar).toContainText("Love Letter");
 await expect(page.getByTestId("love-table-scene").getByLabel("Controles da partida", {exact:true})).toHaveCount(0);
 await checkTableControls(page, table, testInfo.project.name === "desktop");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath("love-letter-table.png"),fullPage:true});
});

test("Love Letter mantém o ícone da Espiã após a eliminação", async ({ page }) => {
 prepareLoveTable();
 const state = loveRoom!.state as LoveView;
 state.players[0].discard = [0];
 state.players[5].discard = [0];
 await page.goto(`/jogos/love-letter?partida=${loveRoom!.code}`);
 const table = page.getByTestId("love-table-scene");
 const spy = (seat: number) => table.locator(`[data-table-seat="${seat}"]`).getByRole("img", { name: "Espiã no descarte" });
 await expect(spy(0)).toHaveClass(/text-brand/);
 await expect(spy(5)).toHaveClass(/text-muted/);
 await expect(spy(1)).toHaveCount(0);
});

test("Love Letter exibe a meta e empilha as fichas conquistadas", async ({ page }) => {
 prepareLoveTable();
 const state = loveRoom!.state as LoveView;
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, bots: 3, capacity: 4, state: { ...state, players: state.players.slice(0, 4).map((player, seat) => ({ ...player, tokens: seat === 0 ? 3 : 0 })) } });
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const localSeat = page.getByTestId("love-table-scene").getByRole("group", { name: "Jogador Ana", exact: true });
 await expect(localSeat.getByLabel("3 de 4 fichas para vencer", { exact: true })).toHaveCount(0);
 const players = page.getByLabel("Jogadores da mesa", { exact: true });
 const progress = players.getByRole("img", { name: "3 de 4 fichas para vencer", exact: true });
 await expect(progress).toBeVisible();
 await expect(progress.locator('[data-love-token="earned"]')).toHaveCount(3);
 await expect(progress.locator('[data-love-token="missing"]')).toHaveCount(1);
 await expect(progress.locator('[data-love-token="earned"]').first()).toHaveClass(/bg-quaternary/);
 await expect(progress.locator('[data-love-token="missing"]')).toHaveClass(/bg-contrast\/6/);
 await expect(players.getByText("3/4", { exact: true })).toHaveCount(0);
 const stack = localSeat.locator('[data-table-anchor="tokens:0"]');
 await expect(stack.locator('[data-table-token][src="/games/love-letter/coin.png"]')).toHaveCount(3);
});

test("Love Letter sobrepõe descartes e mostra a mão fora da vez", async ({ page }) => {
 prepareLoveTable();
 const state = loveRoom!.state as LoveView;
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, state: { ...state, turn: 1, legalActions: [], players: state.players.map((player, seat) => ({ ...player,
   ...(seat === 0 ? { hand: [4], handCount: 1, discard: [0, 1, 5] } : {}),
   ...(seat === 2 ? { out: true, hand: null, handCount: 0, discard: [1, 3] } : {}),
 })) } });
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const table = page.getByTestId("love-table-scene");
 await expect(table.locator('[data-table-seat="1"]')).toHaveClass(/shadow-\[/);
 await expect(table.locator('[data-table-seat="1"] [data-slot="avatar"]')).not.toHaveClass(/ring-brand/);
 await expect(page.locator('[data-table-seat="0"]')).not.toHaveClass(/shadow-\[/);
 for (const width of [1440, 390]) {
   await page.setViewportSize({ width, height: 900 });
   const hand = page.locator('[data-table-anchor="hand:0"]');
   await expect(hand.getByRole("img", { name: "4 · Criado", exact: true })).toBeVisible();
   await expect(hand.locator('[data-table-hidden]')).toHaveCount(0);
   const localSeat = page.locator('[data-table-seat="0"]');
   const content = localSeat.locator('[data-love-card-row] > div');
   const rem = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
   const seatBox = (await localSeat.boundingBox())!;
   expect(seatBox.width).toBeGreaterThan(150);
   const nameBox = (await localSeat.locator('p[title]').boundingBox())!;
   expect(nameBox.width).toBeGreaterThan(15);
   const rowSize = await localSeat.locator('[data-love-card-row]').evaluate(node => ({ client: node.clientWidth, scroll: node.scrollWidth }));
   expect(rowSize.scroll).toBeLessThanOrEqual(rowSize.client + 1);
   const contentBox = (await content.boundingBox())!;
   expect(seatBox.width).toBeLessThanOrEqual(contentBox.width + 4 * rem);
   const discard = page.locator('[data-table-anchor="discard:0"] [data-table-card]');
   const boxes = await discard.evaluateAll(cards => cards.map(card => { const r = card.getBoundingClientRect(); return { x: r.x, width: r.width }; }));
   expect(boxes).toHaveLength(3);
   expect(Math.abs(boxes[1].x - boxes[0].x - boxes[0].width / 2)).toBeLessThan(1);
   const seat = table.locator('[data-table-seat="2"]');
   const opponentBox = (await seat.boundingBox())!;
   const opponentCards = (await seat.locator('[data-love-card-row] > div').boundingBox())!;
   expect(opponentBox.width).toBeLessThanOrEqual(Math.max(10 * rem, opponentCards.width + 4 * rem));
   const badge = await seat.getByText("Eliminado", { exact: true }).boundingBox();
   const name = await seat.locator('p[title]').boundingBox();
   expect(badge).not.toBeNull(); expect(name).not.toBeNull();
   await expect(seat.getByRole("img", { name: /fichas para vencer/ })).toHaveCount(0);
   expect(name!.width).toBeGreaterThan(10);
   expect(Math.abs(badge!.y + badge!.height / 2 - name!.y - name!.height / 2)).toBeLessThan(2);
 }
});

test("Guarda com um único alvo válido abre palpites sem confirmar jogador",async({page})=>{
 prepareLoveTable();
 if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw Error("Fixture Love Letter ausente");
 loveRoom.state.legalActions=[...[0,2,3,4,5,6,7,8,9].map(guess => ({type:"play" as const,card:1,target:2,guess})),{type:"play",card:4}];
 const commands=gameCommands;
 await page.emulateMedia({ reducedMotion: "no-preference" });
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const table=page.getByLabel("Mesa do Love Letter");
 await page.evaluate(() => document.addEventListener("transitionrun", event => {
   if (event.target instanceof Element && event.target.closest('[aria-label="Palpites"]')) document.documentElement.dataset.guardEntry = "animated";
 }));
 await expect(page.getByRole("button", { name: "Jogar 1 · Guarda", exact: true })).toBeEnabled();
 await selectLoveCard(page,"Jogar 1 · Guarda");
 await expect(table).toHaveAttribute("data-choice","true");
 await expect(page.getByText("Qual carta você acha que ele tem?",{exact:true})).toBeVisible();
 const guesses = table.getByRole("group", { name: "Palpites", exact: true });
 await expect(guesses).toBeVisible();
 await expect(page.locator("html")).toHaveAttribute("data-guard-entry", "animated");
 await expect(guesses.getByRole("button")).toHaveCount(9);
 for (const width of [1440, 1050, 390]) {
   await page.setViewportSize({ width, height: 900 });
   const options = guesses.getByRole("button");
   for (const option of await options.all()) {
     const size = (await option.boundingBox())!;
     await option.click({ trial: true, position: { x: size.width / 4, y: size.height / 2 } });
   }
   const first = (await options.nth(0).boundingBox())!;
   const second = (await options.nth(1).boundingBox())!;
   expect(Math.abs(second.x - first.x - first.width / 2)).toBeLessThan(1);
   const box = (await guesses.boundingBox())!;
   const deck = await table.locator('[data-table-anchor="deck"]').evaluate(node => {
     const r = node.parentElement!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
   });
   expect(Math.abs(box.x + box.width / 2 - deck.x - deck.width / 2)).toBeLessThan(1);
   expect(Math.abs(box.y + box.height / 2 - deck.y - deck.height / 2)).toBeLessThan(1);
   await expect(page.locator('[data-table-seat="0"]').getByRole("group", { name: "Palpites", exact: true })).toHaveCount(0);
 }
 expect(commands).toEqual([]);
 await page.getByRole("button",{name:"Cancelar",exact:true}).click();
 await expect(table).toHaveAttribute("data-choice","false");
 await expect(page.getByRole("button", { name: "Jogar 1 · Guarda", exact: true })).toBeEnabled();
 await selectLoveCard(page,"Jogar 1 · Guarda");
 await selectLoveCard(page,"Adivinhar 9 · Princesa");
 await expect.poll(()=>commands).toEqual([{type:"play",card:1,target:2,guess:9}]);
});

test("Love Letter mostra uma instrução curta com cancelar à direita sem tooltip", async ({page})=>{
 prepareLoveTable();
 const state=loveRoom!.state as LoveView;
 state.players[0].hand=[3,4];
 state.legalActions=[{type:"play",card:3,target:2},{type:"play",card:3,target:3},{type:"play",card:4}];
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await selectLoveCard(page,"Jogar 3 · Barão");
 const actions=page.locator("[data-game-actions]");
 const heading=actions.getByRole("status").locator(":scope > div > div");
 const cancel=actions.getByRole("button",{name:"Cancelar",exact:true});
 await expect(heading).toBeVisible();
 await expect(heading).toContainText("Escolha um jogador para comparar as cartas.");
 await expect(actions.getByRole("status").locator("p")).toHaveCount(0);
 await expect(cancel.locator("kbd")).toHaveText("Esc");
 await expect(cancel.locator("kbd")).toBeVisible();
 await expect(cancel).not.toHaveAttribute("title");
 const headingBox=(await heading.boundingBox())!;
 const cancelBox=(await cancel.boundingBox())!;
 expect(cancelBox.x).toBeGreaterThanOrEqual(headingBox.x+headingBox.width);
 await cancel.click();
 await expect(heading).not.toContainText("Escolha um jogador para comparar as cartas.");
 expect(gameCommands).toEqual([]);
});

for (const card of [2,3,5,7]) test(`Love Letter resolve carta ${card} com alvo único ao clicar`, async ({page})=>{
 prepareLoveTable();
 const state=loveRoom!.state as LoveView;
 state.players[0].hand=[card,4];state.players[0].handCount=2;
 state.legalActions=[{type:"play",card,target:2},{type:"play",card:4}];
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const names:Record<number,string>={2:"Padre",3:"Barão",5:"Príncipe",7:"Rei"};
 await page.getByRole("button",{name:`Jogar ${card} · ${names[card]}`,exact:true}).click();
 await expect.poll(()=>gameCommands).toEqual([{type:"play",card,target:2}]);
 await expect(page.getByRole("button",{name:"Escolher jogador Bot 2",exact:true})).toHaveCount(0);
});

test("Love Letter escolhe Padre pela tecla 2 e ignora digitação", async ({page})=>{
 prepareLoveTable();
 const state=loveRoom!.state as LoveView;
 state.players[0].hand=[2,4];state.players[0].handCount=2;
 state.legalActions=[{type:"play",card:2,target:2},{type:"play",card:4}];
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page.getByRole("button",{name:"Jogar 2 · Padre",exact:true})).toBeEnabled();
 await page.evaluate(()=>{const input=document.createElement('input');input.id='typing-fixture';document.body.append(input);input.focus();});
 await page.keyboard.press("2");expect(gameCommands).toEqual([]);
 await page.locator('#typing-fixture').evaluate(node=>node.remove());
 await page.keyboard.press("2");
 await expect.poll(()=>gameCommands).toEqual([{type:"play",card:2,target:2}]);
 await expect(page.getByRole("button",{name:"Escolher jogador Bot 2",exact:true})).toHaveCount(0);
});

for(const kind of ["priest","baron"] as const)test(`${kind}: revelação permanece até Continuar e sobrevive à recarga`,async({page})=>{
 prepareLoveTable();
 if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw Error("Fixture Love Letter ausente");
 const state=loveRoom.state;
 state.players[0].hand=[4];state.players[0].handCount=1;
 state.inspection={kind,actor:0,target:2,controller:0,deadline:Date.now()+30000,cards:kind==="priest"?[{seat:2,value:9}]:[{seat:0,value:4},{seat:2,value:9}]};
 state.legalActions=[{type:"continue"}];
 const commands=gameCommands;
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const scene=page.getByTestId("love-table-scene");
 await expect(scene).toHaveAttribute("data-staging-count",kind==="priest"?"1":"2");
 await expect(page.getByRole("button",{name:"Continuar",exact:true})).toBeEnabled();
 const status = page.locator("[data-game-actions]").getByRole("status");
 await expect(status).toHaveText(kind === "priest" ? /^Carta de B\s*Bot 2 · \d+s$/ : /^A\s*Ana tem a menor carta · \d+s$/);
 await expect(scene.getByLabel("Bot 2 · 9",{exact:true})).toBeAttached();
 await expect(scene.getByRole("group", { name: "Revelação", exact: true })).toBeVisible();
 for (const width of [1440, 390]) {
   await page.setViewportSize({ width, height: 900 });
   const reveal = scene.locator('[data-table-anchor="reveal"]');
   const cards = reveal.locator('[data-table-card]');
   const area = await scene.locator('[data-table-anchor="deck"]').evaluate(node => {
     const r = node.parentElement!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
   });
   const box = (await reveal.boundingBox())!;
   expect(Math.abs(box.y + box.height / 2 - area.y - area.height / 2)).toBeLessThan(1);
   expect(Math.abs(box.x + box.width / 2 - area.x - area.width / 2)).toBeLessThan(1);
   await expect(cards.first()).toBeVisible();
   const local = (await page.locator('[data-table-seat="0"]').boundingBox())!;
   const card = (await cards.first().boundingBox())!;
   expect(card.y + card.height).toBeLessThanOrEqual(local.y + 1);
 }

 expect(commands).toEqual([]);
 await page.waitForTimeout(1800); // Longer than the normal playback frame: reading has no automatic timeout.
 expect(commands).toEqual([]);
 await page.reload();
 await expect(scene).toHaveAttribute("data-staging-count",kind==="priest"?"1":"2");
 await expect(page.getByRole("button",{name:"Continuar",exact:true})).toHaveAttribute("aria-keyshortcuts", "Enter");
 await page.locator("body").click({position:{x:2,y:2}});
 await page.keyboard.press("Enter");
 await expect.poll(()=>commands).toEqual([{type:"continue"}]);
 state.inspection=null;state.turn=1;state.legalActions=[];
 loveRoom.version++;
 sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 await expect(scene).toHaveAttribute("data-staging-count","0");
 await expect(page.getByRole("button",{name:"Continuar",exact:true})).toHaveCount(0);
});

test("revelação privada mostra somente versos e espera para os demais jogadores",async({page})=>{
 prepareLoveTable();
 if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw Error("Fixture Love Letter ausente");
 loveRoom.state.turn=2;loveRoom.state.legalActions=[];
 loveRoom.state.inspection={kind:"priest",actor:2,target:3,controller:2,cards:[{seat:3,value:null}]};
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const scene=page.getByTestId("love-table-scene");
 await expect(scene).toHaveAttribute("data-staging-count","1");
 await expect(scene.getByLabel("Bot 3 · Carta oculta",{exact:true})).toBeAttached();
 await expect(page.getByRole("button",{name:"Continuar",exact:true})).toHaveCount(0);
 const status = page.locator("[data-game-actions]").getByRole("status");
 await expect(status).toHaveText("BBot 2 está olhando as cartas");
 await expect(status.locator('[data-slot="avatar-fallback"]')).toBeVisible();
});

for(const mode of ["classic","modern"] as const)for(const other of ["king","prince"] as const)test(`Love Letter avisa Condessa obrigatória com ${other} em ${mode}`,async({page})=>{
 prepareLoveTable();
 const countess=8;
 const card=other==="prince"?5:7;
 const state=loveRoom!.state as LoveView;
 loveRoom=gameRoomSchema.parse({...loveRoom!,options:{mode,brutal:false},capacity:4,bots:3,state:{...state,mode,players:state.players.slice(0,4).map((player,seat)=>seat===0?{...player,hand:[card,countess],handCount:2}:player),legalActions:[{type:"play",card:countess}]}});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const invalid=page.getByRole("button",{name:`Escolher ${card} · ${other==="prince"?"Príncipe":"Rei"}`,exact:true});
 await expect(invalid).toBeEnabled();
 await invalid.click();
 const status=page.locator('[data-game-actions]').getByRole('status');
 await expect(status).toHaveText("Você deve jogar a Condessa quando também tem o Rei ou o Príncipe na mão.");
 expect(gameCommands).toEqual([]);
 await page.reload();
 await expect(invalid).toBeEnabled();
 await page.keyboard.press(String(card));
 await expect(status).toHaveText("Você deve jogar a Condessa quando também tem o Rei ou o Príncipe na mão.");
 expect(gameCommands).toEqual([]);
 await page.keyboard.press(String(countess));
 await expect.poll(()=>gameCommands).toEqual([{type:"play",card:countess}]);
 await expect(status).not.toContainText("Você deve jogar a Condessa");
});

test("Love Letter anima cada devolução do Chanceler e retoma a segunda após reconexão", async ({ page }) => {
 prepareLoveTable();
 const game = createLove([{ name: "Ana", kind: "human" }, { name: "Beto", kind: "human" }], "modern");
 game.turn = 0; game.players[0].hand = [6, 4]; game.players[1].hand = [2]; game.deck = [1, 2, 4, 9];
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, capacity: 2, bots: 0, state: projectLove(game, 0) });
 await page.emulateMedia({ reducedMotion: "no-preference" });
 await page.goto(`/jogos/love-letter?partida=${loveRoom.code}`);
 const table = page.getByTestId("love-table-scene");
 const bar = table.locator("[data-game-actions]");
 const hand = table.getByLabel("Sua mão", { exact: true });
 const cards = hand.locator("[data-table-card]");
 const movingBack = table.locator('[data-table-collecting]:has(img[src="/games/love-letter/card.webp"])');
 const sync = (state: typeof game) => {
  const version = loveRoom!.version + 1;
  loveRoom = gameRoomSchema.parse({ ...loveRoom!, version, state: projectLove(state, 0) });
  sockets.emit("room", { room: loveRoom, reset: false, frames: [{ version, action: { type: "step" }, state: projectLove(state, null) }] });
 };

 await expect.poll(() => roomWatches.some(watch => watch.code === loveRoom!.code)).toBe(true);
 await expect(hand.getByRole("button", { name: "Jogar 6 · Chanceler", exact: true })).toBeEnabled();
 await selectLoveCard(page, "Jogar 6 · Chanceler");
 await expect.poll(() => gameCommands).toEqual([{ type: "play", card: 6 }]);
 const pending = applyLove(game, { type: "play", card: 6 });
 sync(pending);
 await expect(bar).toContainText("Devolva duas cartas ao baralho.");
 await expect(cards).toHaveCount(3);
 await expect(bar.getByRole("button", { name: /Cancelar|Confirmar/ })).toHaveCount(0);
 const held = await cards.nth(1).getAttribute("data-table-card");

 const firstAction = { type: "return", slot: 0 } as const;
 await hand.getByRole("button", { name: "Devolver carta 1: 4 · Criado", exact: true }).click();
 await expect.poll(() => gameCommands).toEqual([{ type: "play", card: 6 }, firstAction]);
 const first = applyLove(pending, firstAction);
 sync(first);
 await expect(movingBack).toHaveCount(1);
 await expect(cards).toHaveCount(2);
 await expect(cards.first()).toHaveAttribute("data-table-card", held!);
 await expect(bar).toContainText("Devolva mais uma carta ao baralho.");
 await expect(table).not.toHaveAttribute("data-table-animating", "");

 const watchCount = roomWatches.length;
 await page.reload();
 await expect.poll(() => roomWatches.length).toBeGreaterThan(watchCount);
 await expect(bar).toContainText("Devolva mais uma carta ao baralho.");
 await expect(cards).toHaveCount(2);
 const secondAction = { type: "return", slot: 1 } as const;
 await selectLoveCard(page, "Devolver carta 2: 9 · Princesa");
 await expect.poll(() => gameCommands).toEqual([{ type: "play", card: 6 }, firstAction, secondAction]);
 sync(applyLove(first, secondAction));
 await expect(movingBack).toHaveCount(1);
 await expect(cards).toHaveCount(1);
 await expect(hand.getByLabel("4 · Criado", { exact: true })).toBeVisible();
 await expect(bar.getByRole("status")).toContainText(/Vez de .*Beto/);
});

test("Love Letter permite distribuir a próxima rodada pelo baralho", async ({ page }) => {
 prepareLoveTable();
 const state = loveRoom!.state as LoveView;
 state.phase = "summary"; state.winners = [0]; state.legalActions = [{ type: "next" }];
 await page.goto(`/jogos/love-letter?partida=${loveRoom!.code}`);
 await page.getByRole("button", { name: "Distribuir próxima rodada", exact: true }).click();
 await expect.poll(() => gameCommands).toEqual([{ type: "next" }]);
});

test("Love Letter clássico mantém 7, 8 e 9 nas regras e omite 0 e 6", async ({page}) => {
 prepareLoveTable();
 const state=loveRoom!.state as LoveView;
 loveRoom=gameRoomSchema.parse({...loveRoom!,options:{mode:"classic",brutal:false},capacity:4,bots:3,state:{...state,mode:"classic",players:state.players.slice(0,4)}});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await page.getByRole("button",{name:"Regras das cartas",exact:true}).click();
 const rules=page.getByRole("region",{name:"Regras das cartas",exact:true});
 await expect(rules.getByRole("listitem")).toHaveCount(8);
 for(const text of ["(9) Princesa","(8) Condessa","(7) Rei","x5"])await expect(rules).toContainText(text);
 await expect(rules).not.toContainText("Chanceler");
 await expect(rules).not.toContainText("Espiã");
});

test("Love Letter abre regras das cartas acima do Info sem bloquear a mesa", async ({page}) => {
 prepareLoveTable();
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const trigger=page.getByRole("button",{name:"Regras das cartas",exact:true});
 const rules=page.getByRole("region",{name:"Regras das cartas",exact:true});
 await expect(rules).not.toBeVisible();
 await trigger.click();
 await expect(rules).toBeVisible();
 await expect(rules.getByRole("listitem")).toHaveCount(10);
 await expect(rules).toContainText("(9) Princesa x1");
 await expect(rules).toContainText("(1) Guarda x6");
 await expect(rules).toContainText("(0) Espiã x2");
 const popup=(await rules.boundingBox())!, button=(await trigger.boundingBox())!;
 expect(popup.y+popup.height).toBeLessThan(button.y);
 expect(popup.x).toBeGreaterThanOrEqual(0);
 expect(popup.x+popup.width).toBeLessThanOrEqual(page.viewportSize()!.width);
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.keyboard.press("Escape");
 await expect(rules).not.toBeVisible();
 await trigger.click();
 await page.mouse.click(page.viewportSize()!.width-4, 100);
 await expect(rules).not.toBeVisible();
 await trigger.click();
 await trigger.click();
 await expect(rules).not.toBeVisible();
});

test("Love Letter encadeia balões públicos do Guarda e o resultado do Barão",async({page})=>{
 prepareLoveTable();
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect.poll(()=>roomWatches.some(watch=>watch.code===loveRoom!.code)).toBe(true);
 const speech=(seat:number)=>page.locator(`[data-table-seat="${seat}"] [aria-live="polite"]`);
 const initial=loveRoom!.state as LoveView;
 const wrong={...initial,turn:1,legalActions:[],log:[...initial.log,"Ana jogou 1 em Bot 2 (palpite: 9)."],players:initial.players.map((p,i)=>i===0?{...p,hand:[4],handCount:1,discard:[...p.discard,1]}:p)};
 loveRoom=gameRoomSchema.parse({...loveRoom!,version:loveRoom!.version+1,state:wrong});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[]});
 await expect(speech(0)).toContainText("Você é a Princesa!");
 await expect(speech(2)).not.toContainText("Não sou a Princesa.");
 await expect(speech(2)).toContainText("Não sou a Princesa.");
 await expect(speech(2).locator('> div')).toHaveCSS("font-size", "14px");
 for(const [width,height] of [[1440,900],[1061,617],[390,844]]){
  await page.setViewportSize({width,height});
  const box=(await speech(2).locator('> div').boundingBox())!;
  const header=(await page.getByRole("banner").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(header.y+header.height-1);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x+box.width).toBeLessThanOrEqual(width+1);
 }
 await expect(speech(0).locator('> div')).toBeVisible();
 const inspection={kind:"baron" as const,actor:1,target:0,controller:0,cards:[{seat:1,value:3},{seat:0,value:4}]};
 const compare={...wrong,inspection,log:[...wrong.log,"Bot 1 jogou 3 em Ana."],legalActions:[{type:"continue" as const}],players:wrong.players.map((p,i)=>i===1?{...p,discard:[...p.discard,3]}:p)};
 loveRoom=gameRoomSchema.parse({...loveRoom!,version:loveRoom!.version+1,state:compare});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[]});
 await expect(speech(1)).toContainText("Vamos comparar.");
 await expect(speech(0)).not.toContainText("Venci!");
 const resolved={...compare,inspection:null,legalActions:[],turn:2,players:compare.players.map((p,i)=>i===1?{...p,out:true,hand:null,handCount:0,discard:[...p.discard,3]}:p),log:[...compare.log,"Bot 1 saiu da rodada."]};
 loveRoom=gameRoomSchema.parse({...loveRoom!,version:loveRoom!.version+1,state:resolved});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[]});
 await expect(speech(1)).toContainText("Perdi!");
 await expect(speech(0)).toContainText("Venci!");
 await page.reload();
 await expect(speech(0)).not.toContainText("Venci!");
});

test("Love Letter preserva troca do Rei e revelação do Guarda antes da nova rodada", async ({page}) => {
 prepareLoveTable();
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect.poll(()=>roomWatches.some(watch=>watch.code===loveRoom!.code)).toBe(true);
 const initial=loveRoom!.state as LoveView;
 const scene=page.getByTestId("love-table-scene");
 const king={...initial,turn:1,legalActions:[],log:[...initial.log,"Ana jogou 7 em Bot 2."],players:initial.players.map((p,i)=>i===0?{...p,hand:[9],handCount:1,discard:[...p.discard,7]}:p)};
 const caught={...king,phase:"summary",winners:[1],log:[...king.log,"Bot 1 jogou 1 em Ana (palpite: 9).","Ana saiu da rodada."],players:king.players.map((p,i)=>i===0?{...p,out:true,hand:[],handCount:0,discard:[...p.discard,9]}:i===1?{...p,discard:[...p.discard,1]}:p)};
 const next={...initial,round:initial.round+1,legalActions:[],log:[...caught.log,"Nova rodada."],players:initial.players.map(p=>({...p,discard:[],out:false,protected:false}))};
 const version=loveRoom!.version;
 for(const [index,state] of [king,caught,next].entries()) {
   loveRoom=gameRoomSchema.parse({...loveRoom!,version:version+index+1,state});
   sockets.emit("room",{room:loveRoom,reset:false,frames:[]});
 }
 await expect(scene.locator('[data-table-seat="0"] [aria-live="polite"]')).toContainText("Vamos trocar de cartas.");
 await expect(scene).toHaveAttribute("data-table-animating", "");
 await expect(scene.locator('[data-table-seat="1"] [aria-live="polite"]')).toContainText("Você é a Princesa!");
 await expect(scene.locator('[data-table-seat="0"] [aria-live="polite"]')).toContainText("Acertou!");
 await expect(scene.locator('[data-table-anchor="discard:0"] [data-table-card]').last()).toHaveAccessibleName("9 · Princesa");
 await expect(scene.locator('[data-table-anchor="discard:0"] [data-table-card]')).toHaveCount(0);
});

test("Love Letter simula bots com descartes animados em sequência", async ({ page }) => {
 prepareLoveTable();
 const initial = loveRoom!.state as LoveView;
 const publicState = { ...initial, legalActions: [], turn: 1, players: initial.players.map(player => ({ ...player, hand: null, handCount: 1 })) };
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, participants: [], onlyBots: true, bots: initial.players.length, state: publicState });
 await page.emulateMedia({ reducedMotion: "no-preference" });
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const scene = page.getByTestId("love-table-scene");
 await expect(scene).toBeVisible();
 const first = { ...publicState, turn: 2, players: publicState.players.map((player, seat) => seat === 1 ? { ...player, discard: [...player.discard, 4] } : player) };
 const second = { ...first, turn: 3, players: first.players.map((player, seat) => seat === 2 ? { ...player, discard: [...player.discard, 1] } : player) };
 await expect.poll(() => roomWatches.some(watch => watch.code === loveRoom!.code)).toBe(true);
 await scene.evaluate(node => {
   const layer = node.querySelector('[data-table-motion-layer]')!;
   new MutationObserver(records => {
     const added = records.reduce((sum, record) => sum + record.addedNodes.length, 0);
     node.setAttribute('data-observed-motions', String(Number(node.getAttribute('data-observed-motions')) + added));
   }).observe(layer, { childList: true });
 });
 const version = loveRoom!.version;
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, version: version + 2, state: second });
 sockets.emit("room", { room: loveRoom, reset: false, frames: [
   { version: version + 1, action: { type: "step" }, state: first },
   { version: version + 2, action: { type: "step" }, state: second },
 ] });
 await expect(scene.locator('[data-table-anchor="discard:1"] [data-table-card]')).toHaveCount(first.players[1].discard.length);
 await expect.poll(() => scene.getAttribute("data-observed-motions").then(Number)).toBeGreaterThan(0);
 await expect(scene.locator('[data-table-anchor="discard:2"] [data-table-card]')).toHaveCount(publicState.players[2].discard.length);
 await expect(scene.locator('[data-table-anchor="discard:2"] [data-table-card]')).toHaveCount(second.players[2].discard.length);
});

test("Love Letter mostra a carta distribuída antes da primeira vez na nova rodada", async ({page})=>{
 prepareLoveTable();
 const initial=loveRoom!.state as LoveView;
 loveRoom=gameRoomSchema.parse({...loveRoom!,state:{...initial,phase:"summary",winners:[1],legalActions:[]}});
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect.poll(()=>roomWatches.some(watch=>watch.code===loveRoom!.code)).toBe(true);
 const dealt={...initial,round:initial.round+1,turn:1,phase:"playing" as const,legalActions:[],log:[...initial.log,`Rodada ${initial.round+1}.`],players:initial.players.map(player=>({...player,hand:null,handCount:1,discard:[],out:false,protected:false}))};
 const botPlayed={...dealt,turn:2,log:[...dealt.log,"Bot 1 jogou 4."],players:dealt.players.map((player,seat)=>seat===1?{...player,discard:[4]}:player)};
 const final={...botPlayed,turn:0,players:botPlayed.players.map((player,seat)=>seat===0?{...player,hand:[4,2],handCount:2}:player),legalActions:[{type:"play" as const,card:4}]};
 const version=loveRoom!.version;
 loveRoom=gameRoomSchema.parse({...loveRoom!,version:version+3,state:final});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[
  {version:version+1,action:{type:"step"},state:dealt},
  {version:version+2,action:{type:"step"},state:botPlayed},
  {version:version+3,action:{type:"step"},state:{...final,players:final.players.map(player=>({...player,hand:null}))}},
 ]});
 const hand=page.locator('[data-table-anchor="hand:0"]');
 await expect(hand.locator('[data-table-card]')).toHaveCount(1);
 await expect(hand.getByRole("img",{name:"4 · Criado",exact:true})).toBeVisible();
 await expect(hand.locator('[data-table-hidden]')).toHaveCount(0);
 await expect(page.locator('[data-table-seat="1"]')).toHaveAttribute("aria-current","true");
 await expect(hand.getByRole("img",{name:"2 · Padre",exact:true})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Jogar 4 · Criado",exact:true})).toBeEnabled({timeout:10000});
 await expect(hand.locator('[data-table-card]')).toHaveCount(2);
});

test("Love Letter mantém a mão privada visível ao receber frames públicos dos bots",async({page})=>{
 prepareLoveTable();
 if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw Error("Fixture ausente");
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const turnStatus=page.locator("[data-game-actions]").getByRole("status");
 await expect(turnStatus).toHaveText("Escolha uma carta para jogar");
 const initial=structuredClone(loveRoom);
 if(!("privateInfo" in initial.state))throw Error("Fixture Love Letter ausente");
 const publicState={...initial.state,turn:2,legalActions:[],privateInfo:[],players:initial.state.players.map((p,i)=>({...p,hand:null,discard:i===0?[...p.discard,1]:p.discard,handCount:i===0?1:p.handCount}))};
 const second={...publicState,turn:3,deckCount:10,log:[...publicState.log,"Bot 2 jogou 4."],players:publicState.players.map((p,i)=>i===2?{...p,discard:[4,4]}:p)};
 const finalState={...second,turn:0,legalActions:initial.state.legalActions};
 loveRoom=gameRoomSchema.parse({...initial,version:5,state:{...initial.state,log:second.log,deckCount:9}});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[{version:3,action:{type:"step"},state:publicState},{version:4,action:{type:"step"},state:second},{version:5,action:{type:"step"},state:finalState}]});
 const table=page.getByLabel("Mesa do Love Letter");
 await expect(page.locator('[data-table-anchor="hand:0"] [data-table-hidden]')).toHaveCount(0);
 await expect(table.getByRole("img",{name:"Baralho",exact:true})).toBeVisible();
 // Repeated snapshots preserve the authorized local hand.
 sockets.emit("room",{room:loveRoom,reset:false,frames:[]});
 await expect(turnStatus).toHaveText("Escolha uma carta para jogar");
 await expect(page.getByRole("button",{name:"Jogar 1 · Guarda",exact:true})).toBeEnabled({timeout:10000});
 await expect(page.getByRole("button",{name:"Jogar 1 · Guarda",exact:true})).toBeVisible();
});

for (const target of [0, 2]) test(`Love Letter não mostra a mão local de costas na troca do Rei com a vaga ${target}`, async ({ page }) => {
 prepareLoveTable();
 const engine = createLove([
  { name: "Ana", kind: "human" }, { name: "Beto", kind: "normal" },
  { name: "Caio", kind: "normal" }, { name: "Duda", kind: "normal" },
 ], "modern");
 engine.turn = 1;
 engine.players.forEach((player, seat) => { player.hand = [[9], [7, 2], [4], [1]][seat]; });
 engine.deck = [1, 3, 4, 5];
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, capacity: 4, bots: 3, state: projectLove(engine, 0) });
 await page.emulateMedia({ reducedMotion: "no-preference" });
 await page.goto(`/jogos/love-letter?partida=${loveRoom.code}`);
 await expect.poll(() => roomWatches.some(watch => watch.code === loveRoom!.code)).toBe(true);
 const hand = page.getByLabel("Sua mão", { exact: true });
 await expect(hand.getByRole("img", { name: "9 · Princesa" })).toBeVisible();

 const swapped = applyLove(engine, { type: "play", card: 7, target });
 const final = applyLove(swapped, { type: "play", card: 5, target: 2 });
 const version = loveRoom.version;
 loveRoom = gameRoomSchema.parse({ ...loveRoom, version: version + 2, state: projectLove(final, 0) });
 sockets.emit("room", { room: loveRoom, reset: false, frames: [
  { version: version + 1, action: { type: "step" }, state: projectLove(swapped, null) },
  { version: version + 2, action: { type: "step" }, state: projectLove(final, null) },
 ] });

 await expect(page.locator('[data-table-seat="2"]')).toHaveAttribute("aria-current", "true");
 await expect(hand.getByRole("img", { name: "Carta oculta" })).toHaveCount(0);
 if (target === 2) await expect(hand.getByRole("img", { name: "9 · Princesa" })).toBeVisible();
 await expect(hand.getByRole("img", { name: target === 0 ? "2 · Padre" : "9 · Princesa" })).toBeVisible();
});

test("Love Letter abre resultado após as jogadas, permite reabrir e voltar ao lobby dev",async({page})=>{
 prepareLoveTable();
 await page.emulateMedia({reducedMotion:"no-preference"});
 if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw Error("Fixture ausente");
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page.getByLabel("Mesa do Love Letter")).toBeVisible();
 await expect.poll(()=>roomWatches.some(watch=>watch.code===loveRoom!.code)).toBe(true);
 await expect(page.getByRole("button",{name:"Jogar 1 · Guarda",exact:true})).toBeEnabled();
 const result=page.getByRole("dialog",{name:"Resultado da partida"});
 await expect(result).toHaveCount(0);
 const initial=structuredClone(loveRoom);
 const finalState={...initial.state,phase:"over",round:5,winners:[0,1],legalActions:[],players:initial.state.players.map((player,seat)=>({...player,tokens:seat<2?3:0}))};
 loveRoom=gameRoomSchema.parse({...initial,status:"finished",version:4,durationSeconds:125,state:finalState});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[{version:3,action:{type:"step"},state:{...initial.state,turn:2,legalActions:[]}},{version:4,action:{type:"step"},state:finalState}]});
 const status = page.locator("[data-game-actions]").getByRole("status");
 await expect(status).toHaveText(/^Vez de B\s*Bot 2$/);
 await expect(status.locator('[data-slot="avatar-fallback"]')).toBeVisible();
 await expect(result).toBeVisible({timeout:10000});
 await expect(result.getByText("Ana e Bot 1",{exact:true})).toBeVisible();
 await expect(result.getByText("2 min 05 s",{exact:true})).toBeVisible();
 await expect(result.getByRole("list",{name:"Classificação final"}).getByRole("listitem")).toHaveCount(6);
 await expect(result.getByText("3 fichas",{exact:true})).toHaveCount(2);
 await result.getByRole("button",{name:"Fechar",exact:true}).first().click();
 sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 await expect(result).toHaveCount(0);
 await page.getByLabel("Mesa do Love Letter").locator("[data-game-actions]").getByRole("button",{name:"Ver resultado",exact:true}).click();
 await expect(result).toBeVisible();
 await page.reload();
 await expect(result).toBeVisible();
 await result.getByRole("button",{name:"Voltar ao lobby",exact:true}).click();
 await expect(page).toHaveURL("/jogos/love-letter");
 await expect(result).toHaveCount(0);
});

test("Love Letter mantém a carta na mão e anima só a compra ao chegar a vez",async({page})=>{
 prepareLoveTable();
 const initial=loveRoom!.state as LoveView;
 loveRoom=gameRoomSchema.parse({...loveRoom!,state:{...initial,turn:1,legalActions:[],players:initial.players.map((player,seat)=>seat===0?{...player,hand:[4],handCount:1}:player)}});
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect.poll(()=>roomWatches.some(watch=>watch.code===loveRoom!.code)).toBe(true);
 const hand=page.locator('[data-table-anchor="hand:0"]');
 const id=await hand.locator('[data-table-card]').getAttribute('data-table-card');
 const state=loveRoom!.state as LoveView;
 loveRoom=gameRoomSchema.parse({...loveRoom!,version:loveRoom!.version+1,state:{...state,turn:0,deckCount:state.deckCount-1,legalActions:[{type:"play",card:4}],players:state.players.map((player,seat)=>seat===0?{...player,hand:[4,2],handCount:2}:player)}});
 sockets.emit("room",{room:loveRoom,reset:false,frames:[]});
 const scene=page.getByTestId("love-table-scene");
 await expect(scene).toHaveAttribute("data-table-animating","");
 await expect(hand.locator('[data-table-card]').first()).toHaveAttribute('data-table-card',id!);
 await expect(scene.locator('[data-table-motion-layer] > *')).toHaveCount(1);
 await expect(scene.locator('[data-table-motion-layer] img[src="/games/love-letter/4.png"]')).toHaveCount(0);
 await expect(hand.locator('[data-table-card]').first()).toHaveCSS('opacity','1');
 await expect(scene).not.toHaveAttribute("data-table-animating","");
 await expect(hand.locator('[data-table-card]')).toHaveCount(2);
});

test("Love Letter anima o descarte local e a compra seguinte", async ({ page }) => {
 prepareLoveTable();
 const engine = createLove(Array.from({ length: 4 }, (_, seat) => ({ name: seat === 0 ? "Ana" : `Bot ${seat}`, kind: seat === 0 ? "human" : "normal" })), "modern");
 engine.turn = 0;
 engine.players.forEach((player, seat) => { player.hand = seat === 0 ? [4, 2] : [1]; });
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, capacity: 4, bots: 3, state: projectLove(engine, 0) });
 await page.emulateMedia({ reducedMotion: "no-preference" });
 await page.goto(`/jogos/love-letter?partida=${loveRoom.code}`);
 const table = page.getByTestId("love-table-scene");
 await expect.poll(() => roomWatches.some(watch => watch.code === loveRoom!.code)).toBe(true);
 await expect(page.getByRole("button", { name: "Jogar 4 · Criado", exact: true })).toBeEnabled();
 await selectLoveCard(page, "Jogar 4 · Criado");
 await expect.poll(() => gameCommands).toEqual([{ type: "play", card: 4 }]);
 const played = applyLove(engine, { type: "play", card: 4 });
 const version = loveRoom.version + 1;
 loveRoom = gameRoomSchema.parse({ ...loveRoom, version, state: projectLove(played, 0) });
 sockets.emit("room", { room: loveRoom, reset: false, frames: [{ version, action: { type: "step" }, state: projectLove(played, null) }] });
 await expect(table).toHaveAttribute("data-table-animating", "");
 await expect(table.locator("[data-table-motion-layer] > *")).toHaveCount(2);
 await expect(table).not.toHaveAttribute("data-table-animating", "");
 await expect(table.locator("[data-table-motion-layer] > *")).toHaveCount(0);
});

for (const mode of ["classic", "modern"] as const) for (const count of (mode === "classic" ? [2, 3, 4] : [2, 3, 4, 5, 6])) {
 test(`Love Letter: mesa e replays no modo ${mode} com ${count} jogadores`, async ({ page }) => {
  prepareLoveTable();
  if (!loveRoom || loveRoom.status === "lobby") throw new Error("Fixture Love Letter ausente");
  const room = loveRoom;
  const engine = createLove(Array.from({ length: count }, (_, seat) => ({
   name: seat === 0 ? "Ana" : `Bot ${seat}`, kind: seat === 0 ? "human" : "normal",
  })), mode);
  engine.turn = 0;
  // Criado produz um descarte público e a compra automática do próximo assento.
  engine.players.forEach((player, seat) => { player.hand = seat === 0 ? [4, 2] : [1]; });
  const played = applyLove(engine, { type: "play", card: 4 });
  const initial = projectLove(engine, null);
  const next = projectLove(played, null);
  const last: LoveView = { ...next, phase: "over", winners: [0] };
  const options = { ...room.options, mode };
  const code = room.code;
  const gameId = upcoming!.id;
  loveRoom = gameRoomSchema.parse({ ...room, options, capacity: count, bots: count - 1, state: projectLove(engine, 0) });
  await page.goto(`/jogos/love-letter?partida=${code}`);
  const table = page.getByTestId("love-table-scene");
  const players = page.getByRole("region", { name: "Jogadores da mesa" });
  await expect(players.getByRole("listitem")).toHaveCount(count);
  await expect(table.locator("[data-table-surface]")).toBeVisible();
  await expect(table.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem")).toHaveCount(count - 1);
  await expect(table.getByLabel("Cartas fora da rodada", { exact: true })).toHaveCount(count === 2 ? 1 : 0);
  const card = table.getByRole("button", { name: "Jogar 4 · Criado" });
  await expect(card).toBeEnabled();
  const handFace = card.locator("[data-table-hand-face]");
  const restY = (await handFace.boundingBox())!.y;
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
   await card.hover();
   await expect.poll(async () => (await handFace.boundingBox())!.y).toBeLessThan(restY - 8);
  }
  await card.click();
  await expect.poll(() => gameCommands).toEqual([{ type: "play", card: 4 }]);
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 3, state: projectLove(played, 0) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: false });
  await expect(table).toHaveAttribute("data-table-animating", "");
  await expect(table.locator("[data-table-motion-layer] > *")).toHaveCount(2);
  const playedCard = table.getByLabel("Descartes de Ana").getByRole("img", { name: "4 · Criado" });
  await expect(playedCard).toBeVisible();
  await expect(playedCard.locator('img[src="/games/love-letter/4.png"]')).toHaveCount(1);
  await expect.poll(async () => {
   const discard = (await playedCard.boundingBox())!;
   const held = (await table.getByLabel("Sua mão", { exact: true }).locator("[data-table-card]").boundingBox())!;
   return { sameSize: Math.abs(discard.width - held.width) < 1, sameLine: Math.abs(discard.y - held.y) < 1, separated: discard.x + discard.width < held.x };
  }).toEqual({ sameSize: true, sameLine: true, separated: true });
  await expect(table).not.toHaveAttribute("data-table-animating", "");

  archivedReplay = gameReplaySchema.parse({
   match: { ...historyMatch, game: "love-letter", gameId, code, options, development: true, frameCount: 3,
    players: engine.players.map((player, seat) => ({
     seat, name: player.name, userId: seat === 0 ? id : null, score: seat === 0 ? 1 : 0, winner: seat === 0, bot: seat !== 0,
    })) },
   finalState: last,
   frames: [initial, next, last].map((state, index) => ({ version: index + 1, action: { type: "step" }, state })),
   offset: 0, hasMore: false,
  });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, status: "finished", version: 4, state: last });
  await page.reload();
  await page.getByRole("dialog", { name: "Resultado da partida" }).getByRole("button", { name: "Rever partida", exact: true }).click();
  async function verifyReplay() {
   const controls = table.getByLabel("Controles de reprodução");
   await expect(controls).toBeVisible();
   await expect(players.getByRole("listitem")).toHaveCount(count);
   await expect(table.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem")).toHaveCount(count);
   await expect(table.getByLabel("Carta oculta", { exact: true })).toHaveCount(count + 1);
   await expect(table.getByRole("button", { name: /^Jogar/ })).toHaveCount(0);
   await controls.getByRole("button", { name: "Próxima jogada", exact: true }).click();
   await expect(table).toHaveAttribute("data-table-animating", "");
   await controls.getByRole("button", { name: "Final", exact: true }).click();
   await expect(table).not.toHaveAttribute("data-table-animating", "");
   await expect(table.getByLabel("Descartes de Ana").getByRole("img", { name: "4 · Criado" })).toBeVisible();
   await expect(table.locator("[data-table-motion-layer] > *")).toHaveCount(0);
  }
  await verifyReplay();
  if (count === (mode === "classic" ? 4 : 6)) {
   await page.goto(`/admin/jogos/${gameId}/partidas/${matchId}`);
   await verifyReplay();
  }
  expect(gameCommands).toEqual([{ type: "play", card: 4 }]);
 });
}

test("Love Letter separa o resumo de rodada do encerramento recebido ao vivo",async({page})=>{
 prepareLoveTable();
 if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw Error("Fixture ausente");
 loveRoom.state.phase="summary";loveRoom.state.winners=[0];
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page.locator("[data-game-actions]").getByRole("status")).toContainText("Rodada encerrada");
 await expect(page.getByRole("dialog",{name:"Resultado da partida"})).toHaveCount(0);
 await expect.poll(()=>roomWatches.some(watch=>watch.code===loveRoom!.code)).toBe(true);
 loveRoom=gameRoomSchema.parse({...loveRoom,version:3,status:"abandoned"});
 sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 const cancelled=page.getByRole("dialog",{name:"Partida cancelada"});
 await expect(cancelled).toBeVisible();
 await expect(cancelled).toContainText("O teste foi encerrado sem vencedor.");
 await expect(page.getByRole("button",{name:"Ver resultado",exact:true})).toHaveCount(0);
 await expect(cancelled.getByRole("list",{name:"Classificação final"})).toHaveCount(0);
 await expect(cancelled.getByRole("button",{name:"Rever partida"})).toHaveCount(0);
 await expect(page.getByText("Teste encerrado.",{exact:true})).toHaveCount(0);
 await cancelled.getByRole("button",{name:"Fechar",exact:true}).click();
 await expect(page.getByLabel("Mesa do Love Letter",{exact:true})).toBeVisible();
 await expect(page.getByRole("complementary",{name:"Histórico da partida",includeHidden:true})).toContainText("Bot 1 jogou Criado");
 await page.getByRole("button",{name:"Ver encerramento",exact:true}).click();
 await cancelled.getByRole("button",{name:"Voltar ao lobby",exact:true}).click();
 await expect(page).toHaveURL("/jogos/love-letter");
});

test("catálogo Love Letter reutiliza cartas, miniaturas e versos das duas edições",async({page})=>{
 await page.goto("/admin/jogos/laboratorio/love-letter");
 await expect(page.getByRole("heading",{name:"Cartas do Love Letter",exact:true})).toBeVisible();
 await expect(page.getByRole("region",{name:"Edição clássica"}).getByRole("article")).toHaveCount(8);
 await expect(page.getByRole("region",{name:"Edição moderna"}).getByRole("article")).toHaveCount(10);
 const classicKing = page.getByRole("region", { name: "Edição clássica" }).getByRole("article").filter({ hasText: "7 · Rei" });
 await expect(classicKing.locator('img[src="/games/love-letter/7.webp"]')).toHaveCount(3);
 await expect(classicKing.locator('span[aria-hidden="true"]').filter({ hasText: /^6$/ })).toHaveCount(0);
 await expect(page.getByText("Verso · normal, reduzido e miniatura",{exact:true})).toHaveCount(2);
 const layout=await page.evaluate(()=>({
  viewport:window.innerWidth,
  scrollWidth:document.documentElement.scrollWidth,
  offenders:[...document.querySelectorAll<HTMLElement>("main *")].map(element=>{
   const rect=element.getBoundingClientRect();
   return {tag:element.tagName,className:element.className,left:rect.left,right:rect.right,width:rect.width};
  }).filter(rect=>rect.right>window.innerWidth+1 || rect.left < -1).sort((a,b)=>b.right-a.right).slice(0,8),
 }));
 expect(layout.scrollWidth,JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewport);
});

test("estados de teste não recriam assinaturas e sair remove a observação",async({page})=>{
 prepareLoveTable();
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page.getByRole("region",{name:"Mesa do Love Letter"})).toBeVisible();
 await expect.poll(()=>roomWatches.length).toBe(1);
 for(let index=0;index<5;index++){
  if(!loveRoom || loveRoom.status==="lobby" || !("privateInfo" in loveRoom.state))throw new Error("Fixture Love Letter ausente");
  const round=index+2;
  loveRoom=gameRoomSchema.parse({...loveRoom,version:loveRoom.version+1,state:{...loveRoom.state,round,log:[...loveRoom.state.log,`Rodada ${round} iniciada.`]}});
  sockets.emit("room",{room:loveRoom,frames:[],reset:false});
  await expect(page.getByText(`Rodada ${round} iniciada.`,{exact:true})).toBeVisible();
 }
 expect(roomWatches).toHaveLength(1);
 const latestVersion=loveRoom!.version;
 for(const socket of sockets.sockets.sockets.values())socket.conn.close();
 await expect.poll(()=>roomWatches.length).toBe(2);
 expect(roomWatches.at(-1)?.afterVersion).toBe(latestVersion);
 await page.goto("/jogos");
 sockets.emit("room",{room:loveRoom,frames:[],reset:false});
 await expect(page.getByRole("region",{name:"Mesa do Love Letter"})).toHaveCount(0);
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page.getByRole("region",{name:"Mesa do Love Letter"})).toBeVisible();
 await expect.poll(()=>roomWatches.length).toBe(3);
});

test("navbar acompanha partidas e avisa turno fora da mesa sem repetir alertas", async ({page,isMobile}) => {
 await page.route("**/avatar-fixture.svg",route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="pink"/></svg>'}));
 await page.route("**/cover-fixture.svg",route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="purple"/></svg>'}));
 game={...game,imageUrl:"/cover-fixture.svg"};
 const flip={code:"ABCDEF123456",game:"flip7" as const,gameName:"Flip 7",status:"playing" as const,development:false,yourTurn:false,turnKey:null,participants:[{userId:id,username:"ana",displayName:"Ana",avatarUrl:null,seat:0},{userId:matchId,username:"beto",displayName:"Beto",avatarUrl:"/avatar-fixture.svg",seat:1}]};
 const love={...flip,code:"ABCDEF654321",game:"love-letter" as const,gameName:"Love Letter",status:"lobby" as const,development:true,participants:[...flip.participants,...Array.from({length:6},(_,i)=>({userId:null,seat:i+2,username:`Bot ${i+1}`,displayName:`Bot ${i+1}`,avatarUrl:null,bot:true}))]};
 personalMatches={items:[flip]};
 await page.goto("/jogos");
 const direct=page.getByRole("link",{name:"Voltar à partida de Flip 7"});
 await expect(direct).toHaveAttribute("href","/jogos/flip7?partida=ABCDEF123456");
 if(isMobile)await page.getByRole("button",{name:"Abrir menu",exact:true}).click();
 await page.getByRole("link",{name:"Ver carteira",exact:true}).filter({visible:true}).first().click();
 await expect(page).toHaveURL(/\/carteira$/);
 await expect(direct).toBeVisible();
 personalMatches={items:[flip,love]};sockets.emit("personal-matches",personalMatches);
 await page.getByRole("button",{name:"Minhas partidas (2)"}).click();
 const menu=page.getByRole("menu");
 const loveLink=menu.getByRole("menuitem",{name:"Love Letter Dev No lobby"});
 await expect(loveLink).toHaveAttribute("href","/jogos/love-letter?partida=ABCDEF654321");
 const card=loveLink.locator("..");
 await expect(card.getByLabel("Ana",{exact:true})).toBeVisible();
 await expect(card.getByLabel("Beto",{exact:true}).locator("img")).toHaveAttribute("src",/\/avatar-fixture\.svg$/);
 for(let i=1;i<=6;i++)await expect(card.getByLabel(`Bot ${i}`,{exact:true})).toBeVisible();
 await expect(card.getByText("No lobby",{exact:true})).toBeVisible();
 const menuCover=menu.getByRole("menuitem",{name:"Flip 7 Em andamento"}).locator('img[alt=""]');
 await expect(menuCover).toHaveAttribute("src","/cover-fixture.svg");
 await expect(menuCover).toHaveJSProperty("naturalWidth",32);
 await expect(menu.getByText(/^#[0-9A-F]{6}$/i)).toHaveCount(0);
 await page.keyboard.press("Escape");
 await page.reload();
 await expect(page.getByRole("button",{name:"Minhas partidas (2)"})).toBeVisible();
 personalMatches={items:[{...flip,yourTurn:true,turnKey:"1:0"},love]};
 sockets.emit("personal-matches",personalMatches);
 const alert=page.getByRole("link",{name:"Sua vez em Flip 7"});
 await expect(alert).toBeVisible();
 const cover=alert.locator("img");
 await expect(cover).toHaveAttribute("src","/cover-fixture.svg");
 await expect(cover).toHaveJSProperty("naturalWidth",32);
 sockets.emit("personal-matches",personalMatches);
 await expect(alert).toHaveCount(1);
 await page.getByRole("button",{name:"Fechar notificação",exact:true}).click();
 await expect(alert).toHaveCount(0);
 sockets.emit("personal-matches",personalMatches);
 await page.getByRole("button",{name:"Minhas partidas (2)"}).click();
 await expect(page.getByRole("menuitem").filter({hasText:"Flip 7"}).getByText("Sua vez",{exact:true})).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(alert).toHaveCount(0);
 // Reconnection replays the same summary without resurrecting a dismissed alert.
 const connections=[...sockets.sockets.sockets.keys()];
 for(const socket of sockets.sockets.sockets.values())socket.conn.close();
 await expect.poll(()=>[...sockets.sockets.sockets.keys()].filter(key=>!connections.includes(key)).length).toBe(connections.length);
 sockets.emit("personal-matches",personalMatches);
 await expect(alert).toHaveCount(0);
 // A new turn can notify again, but the toast expires instead of blocking forever.
 personalMatches={items:[{...flip,yourTurn:true,turnKey:"2:0"},love]};
 sockets.emit("personal-matches",personalMatches);
 await expect(alert).toBeVisible();
 await page.mouse.move(0,0);
 await expect(alert).toHaveCount(0,{timeout:10000});
 sockets.emit("personal-matches",personalMatches);
 await expect(alert).toHaveCount(0);
 personalMatches={items:[{...flip,yourTurn:true,turnKey:"3:0"},love]};
 sockets.emit("personal-matches",personalMatches);
 await expect(alert).toBeVisible();
 await alert.click();
 await expect(page).toHaveURL(/\/jogos\/flip7\?partida=ABCDEF123456/);
 await expect(alert).toHaveCount(0);
 // Completion removes the stale shortcut; only the other game's lobby remains.
 personalMatches={items:[love]};sockets.emit("personal-matches",personalMatches);
 await expect(page.getByRole("link",{name:"Voltar à partida de Love Letter"})).toBeVisible();
 personalMatches={items:[]};sockets.emit("personal-matches",personalMatches);
 await expect(page.getByRole("link",{name:"Voltar à partida de Love Letter"})).toHaveCount(0);
});

test("configurações declaradas pelo jogo respeitam limites e guardam a escolha pessoal",async({page})=>{
 upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",slug:"love-letter",name:"Love Letter"};
 await page.goto("/jogos/love-letter");
 await expect(page.getByRole("button",{name:"Criar sala",exact:true})).toBeEnabled();
 await page.getByRole("button",{name:"Criar sala",exact:true}).click();
 let dialog=page.getByRole("dialog");
 const mode=dialog.getByLabel("Modo do Love Letter");
 await expect(dialog.getByText("Até 6 jogadores")).toBeVisible();
 await mode.selectOption("modern");
 await setLobbyCapacity(dialog, 6);
 await page.reload();
 await page.getByRole("button",{name:"Criar sala",exact:true}).click();
 dialog=page.getByRole("dialog");
 await expect(dialog.getByLabel("Modo do Love Letter")).toHaveValue("modern");
 await expect(lobbyCapacity(dialog)).toHaveText("6");
 await dialog.getByLabel("Modo do Love Letter").selectOption("classic");
 await expect(lobbyCapacity(dialog)).toHaveText("4");
 await page.reload();
 await page.getByRole("button",{name:"Criar sala",exact:true}).click();
 await expect(page.getByRole("dialog").getByLabel("Modo do Love Letter")).toHaveValue("classic");
 await expect(lobbyCapacity(page.getByRole("dialog"))).toHaveText("4");
});

test("aviso de expiração permite manter lobby aberto fora da página do jogo", async ({page}) => {
 personalMatches={items:[{code:"ABCDEF123456",game:"flip7",gameName:"Flip 7",status:"lobby",development:false,yourTurn:false,turnKey:null,participants:[],lobbyExpiresAt:new Date(Date.now()+31*60000).toISOString()}]};
 await page.goto("/jogos");
 const keep=page.getByRole("button",{name:"Manter lobby aberto"});
 await expect(keep).toHaveCount(0);
 personalMatches={items:personalMatches.items.map(item=>({...item,lobbyExpiresAt:new Date(Date.now()+90000).toISOString()}))};
 sockets.emit("personal-matches",personalMatches);
 await expect(keep).toBeVisible();
 await keep.click();
 await expect(keep).toHaveCount(0);
 await expect(page).toHaveURL(/\/jogos$/);
 // A second warning disappears when the lobby closes, including other tabs.
 personalMatches={items:personalMatches.items.map(item=>({...item,lobbyExpiresAt:new Date(Date.now()+90000).toISOString()}))};
 sockets.emit("personal-matches",personalMatches);await expect(keep).toBeVisible();
 personalMatches={items:[]};sockets.emit("personal-matches",personalMatches);await expect(keep).toHaveCount(0);
});

test("admin confirma o cancelamento de uma partida em andamento", async ({ page }) => {
  historyStatus = "playing";
  await page.goto(`/admin/jogos/${id}`);
  const list = page.getByRole("list", { name: "Partidas do jogo" });
  const cancel = list.getByRole("button", { name: "Cancelar partida", exact: true });
  const dialog = page.getByRole("dialog", { name: "Cancelar partida?" });
  await cancel.click();
  await dialog.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(list.getByText("Em andamento", { exact: true })).toBeVisible();
  await cancel.click();
  await dialog.getByRole("button", { name: "Confirmar cancelamento", exact: true }).click();
  await expect(list.getByText("Encerrada sem vencedor", { exact: true })).toBeVisible();
  await expect(cancel).toHaveCount(0);
  await expect(list.getByRole("link", { name: `Ver histórico da partida ${historyMatch.code}` })).toBeVisible();
});

test("admin cancela pelo detalhe da partida com um corpo JSON e mantém o replay", async ({ page }) => {
  historyStatus = "playing";
  await page.goto(`/admin/jogos/${id}/partidas/${matchId}`);
  const cancel = page.getByRole("button", { name: "Cancelar partida", exact: true });
  await cancel.click();
  const post = page.waitForRequest(request => request.method() === "POST" && request.url().endsWith(`/matches/${matchId}/cancel`));
  await page.getByRole("dialog", { name: "Cancelar partida?" }).getByRole("button", { name: "Confirmar cancelamento" }).click();
  const request = await post;
  expect(request.headers()["content-type"]).toBe("application/json");
  expect(request.postDataJSON()).toEqual({});
  await expect(page.getByText("Encerrada sem vencedor", { exact: true })).toBeVisible();
  await expect(cancel).toHaveCount(0);
  await expect(page.getByText("Jogada registrada 1.", { exact: true })).toBeVisible();
});

test("admin invalida e revalida uma partida preservando o replay", async ({ page }) => {
  await page.goto(`/admin/jogos/${id}`);
  const list = page.getByRole("list", { name: "Partidas do jogo" });
  await list.getByRole("link", { name: `Ver histórico da partida ${historyMatch.code}` }).click();
  await page.getByRole("button", { name: "Marcar como inválida", exact: true }).click();
  await expect(page.getByRole("button", { name: "Marcar como válida", exact: true })).toBeVisible();
  await expect(page.getByText("Jogada registrada 1.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Voltar ao jogo" }).click();
  await expect(list.getByText("Inválida", { exact: true })).toBeVisible();
  await list.getByRole("link", { name: `Ver histórico da partida ${historyMatch.code}` }).click();
  await page.getByRole("button", { name: "Marcar como válida", exact: true }).click();
  await expect(page.getByRole("button", { name: "Marcar como inválida", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Marcar como inválida", exact: true })).toBeVisible();
});

test("admin separa testes e mostra duração média e replay paginado",async({page})=>{
 await page.goto(`/admin/jogos/${id}`);
 await expect(page.getByRole("list",{name:"Partidas do jogo"}).getByRole("link")).toHaveCount(1);
 const source=page.getByRole("combobox",{name:"Origem das partidas"});
 await source.selectOption("development");
 await expect(source).toHaveValue("development");
 const averages=page.getByLabel("Médias dos testes");
 await expect(averages).toContainText("3 partidas");
 await expect(averages).toContainText("Em reprodução: 2 min 00 s");
 await page.getByRole("list",{name:"Partidas do jogo"}).getByRole("link").click();
 await expect(page.getByText("Jogada registrada 1.",{exact:true})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Validade da partida",exact:true})).toHaveCount(0);
 await page.getByRole("button",{name:"Final",exact:true}).click();
 await expect(page.getByText("Jogada registrada 105.",{exact:true})).toBeVisible();
});

test("resultado de teste Love Letter mostra tempo ativo e reproduz na barra compartilhada sem comandos",async({page})=>{
 prepareLoveTable();
 if(!loveRoom || loveRoom.status==="lobby" || !("winners" in loveRoom.state))throw Error("Fixture ausente");
 loveRoom=gameRoomSchema.parse({...loveRoom,status:"finished",durationSeconds:125,activeDurationSeconds:90,state:{...loveRoom.state,phase:"over",winners:[0],legalActions:[]}});
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const result=page.getByRole("dialog",{name:"Resultado da partida"});
 await expect(result).toContainText("Em reprodução: 1 min 30 s");
 await result.getByRole("button",{name:"Rever partida",exact:true}).click();
 const table=page.getByLabel("Mesa do Love Letter",{exact:true});
 const bar=table.locator("[data-game-actions]");
 const controls=bar.getByLabel("Controles de reprodução",{exact:true});
 await expect(controls).toBeVisible();
 await expect(controls).toContainText("Jogada 1 de 2");
 await expect(page.getByLabel("Controles de reprodução",{exact:true})).toHaveCount(1);
 await expect(bar.getByRole("heading")).toHaveCount(0);
 const panel=bar.locator(":scope > div");
 expect(await panel.evaluate(el=>el.getBoundingClientRect().width)).toBeLessThanOrEqual(576);
 const slider=controls.getByLabel("Ir para jogada");
 await expect(slider).toHaveCSS("appearance","none");
 await expect(slider).toHaveCSS("border-top-width","0px");
 await controls.getByLabel("Velocidade da reprodução").selectOption("500");
 await expect(controls.getByLabel("Velocidade da reprodução")).toHaveValue("500");
 await controls.getByRole("button",{name:"Próxima jogada",exact:true}).click();
 await expect(controls).toContainText("Jogada 2 de 2");
 await expect(controls.getByRole("button",{name:"Reproduzir",exact:true})).toBeDisabled();
 await controls.getByRole("button",{name:"Início",exact:true}).click();
 await expect(controls).toContainText("Jogada 1 de 2");
 await controls.getByRole("button",{name:"Reproduzir",exact:true}).click();
 await expect(controls).toContainText("Jogada 2 de 2");
 await expect(controls.getByRole("button",{name:"Pausar",exact:true})).toHaveCount(0);
 expect(gameCommands).toEqual([]);
 await page.getByRole("button",{name:"Voltar ao resultado"}).click();
 await expect(result).toBeVisible();
});

test("hero do Flip 7 usa a capa quadrada e o lobby alterna os rankings no mesmo card", async ({page}) => {
 await page.route("**/cover-fixture.svg",route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="purple"/></svg>'}));
 game={...game,imageUrl:"/cover-fixture.svg"};
 await page.goto("/jogos/flip7");
 const aside=page.getByLabel("Apresentação do jogo");
 const hero=aside.locator('[data-slot="card"]').first();
 const cover=aside.getByRole("img",{name:"Capa de Flip 7"});
 await expect(cover).toBeVisible();
 const [heroBox,coverBox]=await Promise.all([hero.boundingBox(),cover.boundingBox()]);
 expect(Math.abs(heroBox!.width-heroBox!.height)).toBeLessThan(2);
 expect(coverBox!.width).toBeCloseTo(heroBox!.width,0);
 expect(coverBox!.height).toBeCloseTo(heroBox!.height,0);
 const ranking=page.getByRole("region",{name:"Ranking",exact:true});
 const winsTab=ranking.getByRole("button",{name:"Vitórias",exact:true});
 const flipTab=ranking.getByRole("button",{name:"Flip 7",exact:true});
 await expect(ranking).toBeVisible();
 await expect(winsTab).toHaveAttribute("aria-pressed","true");
 await expect(ranking.getByRole("list",{name:"Ranking de vitórias em Flip 7"}).getByRole("listitem")).toHaveCount(2);
 await expect(ranking.getByText("3x",{exact:true})).toBeVisible();
 await expect(ranking.getByRole("link",{name:"Admin",exact:true})).toHaveAttribute("href","/perfil/Admin");
 await expect(page.getByRole("list",{name:"Ranking de Flip 7 completados"})).toHaveCount(0);
 await flipTab.click();
 await expect(flipTab).toHaveAttribute("aria-pressed","true");
 await expect(winsTab).toHaveAttribute("aria-pressed","false");
 await expect(page.getByRole("list",{name:"Ranking de vitórias em Flip 7"})).toHaveCount(0);
 const flipLeader=ranking.getByRole("list",{name:"Ranking de Flip 7 completados"}).getByRole("listitem");
 await expect(flipLeader.getByText("5x",{exact:true})).toBeVisible();
 await expect(flipLeader.getByRole("link",{name:"Beto",exact:true})).toHaveAttribute("href","/perfil/Beto");
 await winsTab.click();
 await expect(ranking.getByText("3x",{exact:true})).toBeVisible();
});

test("abas do ranking do Flip 7 mostram 100 posições com rolagem interna", async ({page}) => {
  expandedRankings = true;
  await page.goto("/jogos/flip7");
  const ranking = page.getByRole("region", {name: "Ranking", exact: true});
  const list = ranking.getByRole("list");
  for (const category of ["Vitórias", "Flip 7"]) {
    await ranking.getByRole("button", {name: category, exact: true}).click();
    await expect(list.getByRole("listitem")).toHaveCount(100);
    expect(await list.evaluate(element => element.scrollTop)).toBe(0);
    await list.focus();
    await page.keyboard.press("End");
    await expect.poll(() => list.evaluate(element => element.scrollTop + element.clientHeight >= element.scrollHeight - 1)).toBe(true);
  }
});

test("sidebar do jogo mostra jogadores e duração", async ({page}) => {
 upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",slug:"love-letter",name:"Love Letter",averageDurationSeconds:1260};
 await page.goto("/jogos/love-letter");
 const aside=page.getByLabel("Apresentação do jogo");
 const info=aside.getByLabel("Sobre o jogo");
 await expect(info.getByText("2 / 6",{exact:true})).toBeVisible();
 await expect(info.getByText("21 min.",{exact:true})).toBeVisible();
 await expect(page.getByRole("region",{name:"Mais vitoriosos",exact:true})).toBeVisible();
 await expect(page.getByRole("group",{name:"Categoria do ranking"})).toHaveCount(0);
 const title=await aside.getByRole("heading",{name:"Love Letter",exact:true}).boundingBox();
 const tags=await info.getByLabel("Informações do jogo").boundingBox();
 expect(tags!.y).toBeGreaterThan(title!.y);
 upcoming={...upcoming,averageDurationSeconds:null};
 await page.reload();
 await expect(info.getByText("2 / 6",{exact:true})).toBeVisible();
 await expect(info.getByText("21 min.",{exact:true})).toHaveCount(0);
});

test("admin salva a duração padrão do jogo em minutos", async ({page}) => {
 await page.goto(`/admin/jogos/${id}`);
 await page.getByLabel("Duração padrão (minutos)").fill("35");
 await page.getByRole("button",{name:"Salvar jogo",exact:true}).click();
 await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
 await expect(page).toHaveURL(`/admin/jogos/${id}`);
 expect(game.fallbackDurationMinutes).toBe(35);
});

test("admin substitui a capa excluída da biblioteca com o editor aberto", async ({ page }) => {
  const original = { id, name: "Capa antiga.webp", width: 400, height: 400, title: "", description: "",
    url: `/api/v1/media/${id}.webp`, bytes: 10, createdAt: new Date().toISOString() };
  const replacement = { ...original, id: matchId, name: "Capa nova.png", url: `/api/v1/media/${matchId}.webp` };
  game.imageUrl = original.url;
  let items = [original];
  await page.route("**/api/v1/media/*.webp", route => route.fulfill({ path: "public/games/dixit/card.png", contentType: "image/png" }));
  await page.route(/\/api\/v1\/admin\/media(?:[/?]|$)/, route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith("/folders")) return route.fulfill({ json: [] });
    if (pathname.endsWith("/usages")) return route.fulfill({ json: [{ id, labels: ["Capa · Flip 7"], preservedForDixit: false, usedInDixitDeck: false }] });
    if (pathname.endsWith("/bulk-delete")) {
      items = [];
      game = { ...game, imageUrl: null, version: game.version + 1 };
      return route.fulfill({ json: { ok: true } });
    }
    if (route.request().method() === "POST") {
      items = [replacement];
      return route.fulfill({ json: replacement });
    }
    return route.fulfill({ json: { items, hasMore: false } });
  });
  await page.goto(`/admin/jogos/${id}`);
  await page.locator("#game-editor").getByLabel("Descrição", { exact: true }).fill("Descrição editada junto com a capa.");
  await page.getByRole("button", { name: "Remover imagem", exact: true }).click();
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Selecionar imagem" });
  await picker.getByRole("checkbox", { name: "Selecionar Capa antiga.webp" }).click();
  await picker.getByRole("button", { name: "Excluir imagem", exact: true }).click();
  await picker.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page.getByText("Exclusão concluída.", { exact: true })).toBeVisible();
  await picker.getByLabel("Enviar imagens", { exact: true }).setInputFiles({
    name: replacement.name, mimeType: "image/png", buffer: await readFile("public/games/dixit/card.png"),
  });
  await picker.getByRole("button", { name: "Usar imagem" }).click();
  await page.getByRole("button", { name: "Salvar jogo", exact: true }).click();
  await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
  expect(game).toMatchObject({ imageUrl: replacement.url, description: "Descrição editada junto com a capa.", version: 3 });
});

test("a remoção da capa não encobre uma edição concorrente do jogo", async ({ page }) => {
  game.imageUrl = `/api/v1/media/${id}.webp`;
  await page.goto(`/admin/jogos/${id}`);
  const description = page.locator("#game-editor").getByLabel("Descrição", { exact: true });
  await description.fill("Rascunho local");
  await page.getByRole("button", { name: "Remover imagem", exact: true }).click();
  game = { ...game, imageUrl: null, description: "Alteração concorrente", version: 3 };
  await page.getByRole("button", { name: "Salvar jogo", exact: true }).click();
  await expect(page.getByText("O jogo foi alterado. Recarregue antes de salvar.", { exact: true })).toBeVisible();
  await expect(description).toHaveValue("Rascunho local");
  expect(game).toMatchObject({ description: "Alteração concorrente", version: 3 });
});

test("altera o slug de jogo existente e preserva o motor e suas configurações", async ({page}) => {
  game.moduleId="flip7";
  await page.goto(`/admin/jogos/${id}`);
  await page.getByLabel("Endereço do jogo",{exact:true}).fill("Sete Cartas");
  await page.getByRole("button",{name:"Salvar jogo",exact:true}).click();
  await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`/admin/jogos/${id}`);
  await expect(page.getByLabel("Endereço do jogo", { exact: true })).toHaveValue("sete-cartas");
  expect(game.slug).toBe("sete-cartas");
  expect(game.moduleId).toBe("flip7");
  await page.goto("/jogos/sete-cartas");
  await expect(page.getByRole("heading",{name:"Flip 7",exact:true}).first()).toBeVisible();
  await expect(page.getByLabel("Informações do jogo")).toContainText("2 / 12");
});

test("exclui jogo do catálogo com confirmação e permite cancelar", async ({page}) => {
  upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",slug:"roleta",name:"Roleta"};
  await page.goto(`/admin/jogos/${upcoming.id}`);
  await page.getByRole("button",{name:"Excluir jogo",exact:true}).click();
  const dialog=page.getByRole("dialog");
  await expect(dialog).toContainText("histórico de partidas");
  await dialog.getByRole("button",{name:"Cancelar",exact:true}).click();
  expect(upcoming).not.toBeNull();
  await page.getByRole("button",{name:"Excluir jogo",exact:true}).click();
  await dialog.getByRole("button",{name:"Excluir jogo",exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/jogos$/);
  expect(upcoming).toBeNull();
  await expect(page.getByRole("list",{name:"Jogos",exact:true}).getByRole("listitem")).toHaveCount(1);
});

test("Cacheta mostra somente a mão local e mantém organização fora do turno",async({page})=>{
  const driver=gameDriver("cacheta"),options=gameDefinitions.cacheta.defaults;
  upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",moduleId:"cacheta",slug:"cacheta",name:"Cacheta"};
  const state=driver.create({setup:Array.from({length:5},(_,i)=>({name:"Pessoa "+i,kind:i?"normal":"human"})),options},"Ana");
  const view=driver.projectFor(state,0);
  loveRoom=gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"cacheta",rulesVersion:1,version:2,capacity:5,
    options,hostId:id,participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],
    development:true,bots:4,onlyBots:false,status:"playing",state:{...view,turn:1}});
  await page.goto("/jogos/cacheta?partida=ABCDEF654321&teste=1");
  const table=page.getByTestId("cacheta-table");
  const cards=table.locator("[data-cacheta-card]");
  await expect(cards).toHaveCount(9);
  await expect(table.locator("[data-table-seat]")).toHaveCount(4);
  const first=await cards.first().getAttribute("data-cacheta-card");
  await cards.first().press("Alt+ArrowRight");
  await expect(cards.nth(1)).toHaveAttribute("data-cacheta-card",first!);
  await cards.nth(1).click();
  await expect(cards.nth(1)).toHaveAttribute("aria-pressed","true");
  await cards.nth(1).dragTo(cards.nth(3));
  await expect(cards.nth(3)).toHaveAttribute("data-cacheta-card",first!);
  await expect(cards.nth(3)).toHaveAttribute("aria-pressed","true");
  await expect(page.locator("[data-ct-ghost]")).toHaveCount(0);
});

test("Cacheta recalcula a marcação dos jogos ao reorganizar a mão",async({page})=>{
  const driver=gameDriver("cacheta"),options=gameDefinitions.cacheta.defaults;
  upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",moduleId:"cacheta",slug:"cacheta",name:"Cacheta"};
  const state=driver.create({setup:Array.from({length:5},(_,i)=>({name:"Pessoa "+i,kind:i?"normal":"human"})),options},"Ana") as {vira:number;players:{hand:number[]}[]};
  state.vira=51;
  state.players[0].hand=[4,5,6,49,19,32,40,42,48];
  const view=driver.projectFor(state,0);
  loveRoom=gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"cacheta",rulesVersion:1,version:2,capacity:5,
    options,hostId:id,participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],
    development:true,bots:4,onlyBots:false,status:"playing",state:{...view,turn:1}});
  await page.goto("/jogos/cacheta?partida=ABCDEF654321&teste=1");
  const table=page.getByTestId("cacheta-table");
  const marker=(id:number)=>table.locator(`[data-slot-card="${id}"] [data-group="0"]`);
  await expect(marker(4)).toHaveCount(1);
  await expect(marker(5)).toHaveCount(1);
  await expect(marker(6)).toHaveCount(1);
  await expect(marker(19)).toHaveCount(0);
  await table.locator('[data-cacheta-card="49"]').press("Alt+ArrowLeft");
  await expect(marker(4)).toHaveCount(0);
  await expect(marker(5)).toHaveCount(0);
  await expect(marker(6)).toHaveCount(1);
  await expect(marker(19)).toHaveCount(1);
  await expect(marker(32)).toHaveCount(1);
});

test("Cacheta mantém a altura da barra de ações na disputa pelo descarte",async({page})=>{
  const driver=gameDriver("cacheta"),options={...gameDefinitions.cacheta.defaults,announce:"off" as const};
  upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",moduleId:"cacheta",slug:"cacheta",name:"Cacheta"};
  const state=driver.create({setup:Array.from({length:5},(_,i)=>({name:"Pessoa "+i,kind:i?"normal":"human"})),options},"Ana") as {phase:string;deadline:number};
  state.deadline=0;
  const open=async()=>{
    loveRoom=gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"cacheta",rulesVersion:1,version:2,capacity:5,
      options,hostId:id,participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],
      development:true,bots:4,onlyBots:false,status:"playing",state:{...driver.projectFor(state,0),turn:0}});
    await page.goto("/jogos/cacheta?partida=ABCDEF654321&teste=1");
    const panel=page.getByTestId("cacheta-table").locator("[data-game-action-panel]");
    await expect(panel.getByRole("status")).toBeVisible();
    return panel;
  };
  const withActions=await open();
  await expect(withActions.getByRole("status")).toHaveText("Sua vez de comprar");
  const withActionsHeight=(await withActions.boundingBox())!.height;
  state.phase="claim";
  const claim=await open();
  await expect(claim.getByRole("status")).toHaveText("Disputa pelo descarte");
  expect((await claim.boundingBox())!.height).toBe(withActionsHeight);
});

test("Cacheta explica cada opção da sala em um popover acessível por vez",async({page})=>{
  upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",moduleId:"cacheta",slug:"cacheta",name:"Cacheta"};
  await page.goto("/jogos/cacheta");
  await page.getByRole("button",{name:"Criar sala",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Configurar sala"});
  const info=(label:string)=>dialog.getByRole("button",{name:`Informação sobre ${label}`,exact:true});
  const triggers=dialog.getByRole("button",{name:/^Informação sobre /});
  await expect(triggers).toHaveCount(16);
  expect(await triggers.evaluateAll(elements=>elements.every(element=>{
    const control=element.previousElementSibling;
    const row=element.parentElement;
    if(!control||!row)return false;
    const rect=element.getBoundingClientRect();
    return rect.left>=control.getBoundingClientRect().right
      && Math.abs(rect.right-row.getBoundingClientRect().right)<1;
  }))).toBe(true);
  const lives=info("Vidas");
  await expect(lives).toBeVisible();
  await lives.focus();
  await expect(lives).toBeFocused();
  await page.keyboard.press("Enter");
  const popover=page.getByRole("tooltip");
  await expect(popover).toHaveCount(1);
  await expect(popover).toBeVisible();
  await expect(popover).toBeInViewport();
  expect(await popover.evaluate(element=>{
    const rect=element.getBoundingClientRect();
    const top=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
    return top!==null&&element.contains(top);
  })).toBe(true);
  await expect(popover).toContainText("Vidas iniciais");
  await expect(lives).toHaveAttribute("aria-expanded","true");
  await popover.click();
  await expect(popover).toHaveCount(1);
  await expect(dialog).toBeVisible();
  await info("Curinga").focus();
  await page.keyboard.press("Enter");
  await expect(popover).toHaveCount(1);
  await expect(popover).toContainText("carta seguinte do mesmo naipe");
  await expect(lives).toHaveAttribute("aria-expanded","false");
  await expect(info("Curinga")).toHaveAttribute("aria-expanded","true");
  await info("Curinga").click();
  await expect(popover).toHaveCount(0);
  await lives.click();
  await expect(popover).toHaveCount(1);
  await info("Ás").click();
  await expect(popover).toHaveCount(1);
  await expect(popover).toContainText("Onde o Ás pode entrar");
  await expect(lives).toHaveAttribute("aria-expanded","false");
  await expect(info("Ás")).toHaveAttribute("aria-expanded","true");
  await dialog.getByRole("heading",{name:"Configurar sala"}).click();
  await expect(popover).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await info("Ás").click();
  await expect(popover).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(info("Ás")).toBeFocused();
});

test("Cacheta mostra vidas e regras em dois badges no cartão da sala",async({page})=>{
  upcoming={...game,id:matchId,moduleId:"cacheta",slug:"cacheta",name:"Cacheta"};
  loveRoom=lobbySchema.parse({
    id:matchId,code:"ABCDEF654321",game:"cacheta",rulesVersion:1,version:1,status:"lobby",
    state:null,capacity:5,hostId:id,beta:true,bots:0,onlyBots:false,
    participants:[{userId:id,username:"Ana",displayName:"Ana",avatarUrl:null,seat:0}],
    options:{...gameDefinitions.cacheta.defaults,lives:"5",claim:"all",natural:true,takeVira:true},
  });

  await page.goto("/jogos/cacheta");
  const settings=page.locator('p[title="Sala de Ana"] + div');
  await expect(settings.locator('[data-slot="badge"],[data-slot="button"]')).toHaveCount(2);

  const lives=settings.getByText("5 vidas",{exact:true});
  await expect(lives).toBeVisible();
  expect(await lives.evaluate(element=>element.closest("button")!==null)).toBe(false);

  const trigger=settings.getByRole("button",{name:"+4 regras"});
  await expect(trigger).toBeVisible();
  await trigger.click();
  const dialog=page.getByRole("dialog",{name:"Regras da sala"});
  await expect(dialog.getByRole("listitem")).toHaveText([
    "Curinga: Mesmo naipe",
    "Furar fila: Todos",
    "Permitir curinga como carta natural",
    "Comprar a vira na primeira vez",
  ]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("Cacheta abre sala oficial com entrada em Croins e ranking de vitórias",async({page})=>{
  upcoming={...game,id:matchId,moduleId:"cacheta",slug:"cacheta",name:"Cacheta"};
  sessionRole="user";
  const code="ABCDEF654321";
  let creation:Record<string,unknown>|undefined;
  createRequest=input=>{
    creation=input;
    loveRoom=lobbySchema.parse({
      game:"cacheta",options:input.options,capacity:input.capacity,entryAmount:input.entryAmount,
      id:matchId,code,rulesVersion:1,version:1,status:"lobby",state:null,hostId:id,onlineUserIds:[id],
      participants:[{userId:id,username:"Ana",displayName:"Ana",avatarUrl:null,seat:0}],
      confirmedUserIds:input.entryAmount?[id]:[],
    });
    return loveRoom;
  };
  await page.goto("/jogos/cacheta");
  await expect(page.getByText("Beta",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("list",{name:"Ranking de vitórias em Cacheta"})).toBeVisible();
  await page.getByRole("button",{name:"Criar sala",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Configurar sala"});
  await expect(dialog.getByRole("group",{name:"Modalidade"})).toHaveCount(0);
  await expect(dialog.getByText("Este jogo ainda é beta. As partidas são gratuitas e não contam para os rankings oficiais.",{exact:true})).toHaveCount(0);
  const betting=dialog.getByRole("switch",{name:"Jogar apostando"});
  await expect(dialog.getByRole("group",{name:"Aposta da partida"})).toBeVisible();
  await expect(betting).not.toBeChecked();
  await betting.check();
  await dialog.getByRole("button",{name:"Criar sala",exact:true}).click();
  await expect(page).toHaveURL(`/jogos/cacheta?partida=${code}`);
  expect(creation).toMatchObject({game:"cacheta",entryAmount:5,bots:0,onlyBots:false});
  expect(creation).not.toHaveProperty("development");
  await expect(page.getByText("Beta",{exact:true})).toHaveCount(0);
});

for (const width of [390, 1280]) test(`Sextou marca, confirma e paga uma mesa em ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const driver = gameDriver("sextou"), options = gameDefinitions.sextou.defaults;
  upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5f", moduleId: "sextou", slug: "sextou", name: "Sextou" };
  const state = driver.create({ setup: Array.from({ length: 10 }, (_, index) => ({ name: `Pessoa ${index}`, kind: index ? "normal" : "human" })), options }, "Ana");
  const view = sextouViewSchema.parse(driver.projectFor(state, 0));
  const hand = [7, 12, 55, 60, 67, 69, 71, 88, 93, 104], rows = [[10], [20, 21], [30], [40, 41, 42, 43, 44]];
  const room = (state: SextouView, version: number) => gameRoomSchema.parse({ id: matchId, code: "ABCDEF654321", game: "sextou", rulesVersion: 1, version, capacity: 10,
    options, hostId: id, participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    development: false, beta: true, bots: 0, onlyBots: false, status: "playing", state });
  loveRoom = room({ ...view, hand, rows }, 2);
  await page.goto("/jogos/sextou?partida=ABCDEF654321");
  const table = page.getByTestId("sextou-table"), cards = table.getByRole("list", { name: "Sua mão" });
  await expect(cards.getByRole("button")).toHaveCount(10);
  await expect(table.getByRole("list", { name: "Mesas" }).getByRole("listitem")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await cards.getByRole("button", { name: "Carta 55, 7 contas" }).click();
  await expect(cards.getByRole("button", { name: "Carta 55, 7 contas" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Jogar 55/ }).click();
  await expect.poll(() => gameCommands).toContainEqual({ type: "sextou-choose", seat: 0, round: 1, turn: 1, card: 55, confirm: true });
  await table.getByRole("button", { name: "Esconder mão" }).click();
  await expect(cards.getByRole("button")).toHaveCount(0);
  await expect(cards.getByRole("img", { name: "Carta escondida" })).toHaveCount(10);

  loveRoom = room({ ...view, phase: "pay", hand: hand.slice(1), rows, active: 0,
    plays: [{ seat: 0, card: 7, row: null, paid: 0, low: true }, { seat: 1, card: 50, row: null, paid: 0, low: false }] }, 3);
  await page.reload();
  await table.getByRole("button", { name: "Pagar a mesa 2, 4 contas" }).click();
  await expect.poll(() => gameCommands).toContainEqual({ type: "sextou-pay", seat: 0, round: 1, turn: 1, row: 1 });
});

function prepareSolo(){
 upcoming={...game,id:"93089d02-0b34-4b78-9d3e-f2679c190b5e",moduleId:"solo",slug:"solo",name:"Solo"};
 const red={id:"red5",kind:"number",number:5,color:"red"};
 const wild={id:"wild",kind:"wild",number:null,color:null};
 loveRoom=gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"solo",rulesVersion:1,version:2,capacity:3,options:{mode:"single",brutal:false},hostId:id,participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],development:true,bots:2,onlyBots:false,status:"playing",state:{game:"solo",mode:"single",round:1,turn:1,direction:1,phase:"playing",activeColor:"red",deckCount:80,discard:[{...red,id:"top"}],penalty:0,penaltyKind:null,pendingCall:null,drawn:false,winners:[],log:["Rodada 1."],players:[{name:"Ana",kind:"human",hand:[red,wild],handCount:2,points:0},...[1,2].map(n=>({name:`Bot ${n}`,kind:"normal",hand:null,handCount:8,points:0}))],legalActions:[{type:"solo-play",seat:0,cardId:"red5",solo:false},{type:"solo-play",seat:0,cardId:"red5",solo:true}]}});
}

test("Solo reabre o resultado pela barra inferior da mesa", async ({ page }) => {
  prepareSolo();
  if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
  const state = loveRoom.state;
  const initial = gameRoomSchema.parse({
    ...loveRoom, options: { mode: "points100", brutal: false },
    state: { ...state, mode: "points100", round: 3, players: state.players.map((p, seat) => ({ ...p, points: [20, 95, 45][seat] })) },
  });
  loveRoom = initial;
  await page.goto("/jogos/solo?partida=ABCDEF654321");
  const table = page.getByTestId("solo-table-scene");
  const result = page.getByRole("dialog", { name: "Resultado da partida" });
  const button = table.locator("[data-game-actions]").getByRole("button", { name: "Ver resultado", exact: true });
  await expect(table).toBeVisible();
  const ana = table.getByRole("group", { name: "Jogador Ana", exact: true });
  const bot1 = table.getByRole("group", { name: "Jogador Bot 1", exact: true });
  const bot2 = table.getByRole("group", { name: "Jogador Bot 2", exact: true });
  const score = ana.getByTitle("20 pontos de penalidade", { exact: true });
  await expect(score).toHaveClass(/text-tertiary/);
  await expect(score).toHaveText("20 pontos de penalidade");
  await expect(score.locator("svg")).toHaveCount(0);
  await expect(ana.getByTitle("2 cartas", { exact: true }).locator("svg")).toBeVisible();
  await expect(bot1.getByTitle("95 pontos de penalidade", { exact: true })).toBeVisible();
  await expect(bot1.getByTitle("8 cartas", { exact: true }).locator("svg")).toBeVisible();
  await expect(table.getByRole("img", { name: "Limite da partida: 100 pontos" })).toHaveText("100");
  await expect(button).toHaveCount(0);
  await expect.poll(() => roomWatches.some(watch => watch.code === initial.code)).toBe(true);

  loveRoom = gameRoomSchema.parse({
    ...initial, status: "finished", version: 3,
    state: {
      ...initial.state, phase: "over", turn: 2, winners: [0], legalActions: [],
      players: state.players.map((player, seat) => ({
        ...player, points: [25, 104, 45][seat], handCount: seat === 2 ? 0 : 1,
        hand: seat === 2 ? [] : [{ id: `last-${seat}`, kind: "number", color: "red", number: seat === 0 ? 5 : 9 }],
      })),
    },
  });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(result).toBeVisible();
  const standings = result.getByRole("list", { name: "Classificação final" });
  await expect(standings.getByRole("listitem").first()).toContainText("Ana");
  await expect(standings.getByRole("img", { name: "-104 pontos no total", exact: true })).toBeVisible();
  await expect(standings.getByRole("img", { name: "-9 na última rodada", exact: true })).toBeVisible();
  await expect(standings.getByRole("listitem").filter({ hasText: "Bot 2" })
    .getByRole("img", { name: "0 na última rodada", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(result).toBeHidden();
  await expect(ana.getByTitle("1 carta", { exact: true })).toHaveText("SOLO");
  await expect(bot2.getByTitle("0 cartas", { exact: true })).toHaveText("0 cartas");
  await expect(button).toBeFocused();
  await expect(page.getByRole("button", { name: "Ver resultado", exact: true })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(result).toBeVisible();
});

for (const limit of [3, 4] as const) {
  test(`Solo mostra rodadas concluídas de um total de ${limit}`, async ({ page }) => {
    prepareSolo();
    if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
    const mode = `rounds${limit}` as const;
    const room = { ...loveRoom, options: { mode, brutal: false }, state: { ...loveRoom.state, mode } };
    loveRoom = gameRoomSchema.parse(room);
    await page.goto(`/jogos/solo?partida=${room.code}`);
    const progress = (completed: number) => page.getByRole("img", { name: `${completed} de ${limit} rodadas concluídas` });
    await expect(progress(0)).toHaveText(`0/${limit}`);
    await expect.poll(() => roomWatches.some(watch => watch.code === room.code)).toBe(true);

    loveRoom = gameRoomSchema.parse({
      ...room, version: room.version + 1,
      state: { ...room.state, phase: "summary", winners: [1], legalActions: [] },
    });
    sockets.emit("room", { room: loveRoom, frames: [], reset: false });
    await expect(progress(1)).toHaveText(`1/${limit}`);

    loveRoom = gameRoomSchema.parse({ ...room, version: room.version + 2, state: { ...room.state, round: 2 } });
    sockets.emit("room", { room: loveRoom, frames: [], reset: false });
    await expect(page.getByTestId("solo-table-scene").locator("[data-game-actions]")).toContainText("Vez de");
    await expect(progress(1)).toHaveText(`1/${limit}`);
  });
}

test("Solo em desenvolvimento permite intervenção e anúncio fora da vez sem expor mãos",async({page})=>{
 prepareSolo();
 await page.goto("/jogos/solo?partida=ABCDEF654321");
 const table=page.getByTestId("solo-table-scene");await expect(table).toBeVisible();
 await expect(table.locator("[data-game-actions]").getByRole("status")).toHaveText("Vez de B Bot 1");
 await page.getByRole("button",{name:"Anunciar Solo!",exact:true}).click();
 const card=table.getByRole("button",{name:"Intervir com 5 vermelho",exact:true});await card.focus();await card.press("Enter");
 await expect.poll(()=>gameCommands[0]).toEqual({type:"solo-play",seat:0,cardId:"red5",solo:true});
 await expect(table.getByRole("button",{name:"Comprar",exact:true})).toHaveCount(0);
 await expect(table.getByRole("button",{name:/Jogar .*Bot/})).toHaveCount(0);
 await page.reload();await expect(table).toBeVisible();
});

test("Solo mantém a mão disponível ao abrir a partida e enquanto outro jogador compra", async ({ page }) => {
 prepareSolo();
 const room = loveRoom;
 if (!room || room.status === "lobby") throw new Error("Solo ausente");
 const state = room.state;
 if (!("game" in state) || state.game !== "solo") throw new Error("Solo ausente");
 state.move = { kind: "deal", seat: 0 };
 state.players[1].handCount = 7;
 await page.goto(`/jogos/solo?partida=${room.code}`);
 const table = page.getByTestId("solo-table-scene");
 const hand = table.getByLabel("Sua mão", { exact: true });
 const playable = hand.getByRole("button", { name: "Intervir com 5 vermelho", exact: true });
 const unavailable = hand.getByRole("button", { name: "Escolher cor", exact: true });
 await expect(playable).toBeEnabled();
 await expect(playable).toHaveCSS("opacity", "1");
 await expect(unavailable).toBeEnabled();
 await expect.poll(() => roomWatches.some(watch => watch.code === room.code)).toBe(true);
 await expect(table).not.toHaveAttribute("data-table-animating", "");
 await unavailable.click();
 await expect(page.getByText("Esta carta não pode ser jogada agora.", { exact: true })).toBeVisible();
 expect(gameCommands).toHaveLength(0);

 await playable.evaluate(button => {
  button.addEventListener("click", () => {
   const board = button.closest("[data-testid=solo-table-scene]")!;
   button.setAttribute("data-clicked-during-move", String(board.hasAttribute("data-table-animating")));
  }, { once: true });
 });

 state.players[1].handCount = 11;
 state.move = { kind: "draw", seat: 1 };
 state.log.push("Bot 1 comprou quatro cartas.");
 room.version++;
 sockets.emit("room", { room, frames: [], reset: true });
 await expect(table).toHaveAttribute("data-table-animating", "");
 await playable.click();
 await expect(playable).toHaveAttribute("data-clicked-during-move", "true");
 await expect(playable).toHaveCSS("opacity", "1");
 await expect.poll(() => gameCommands).toEqual([{ type: "solo-play", seat: 0, cardId: "red5", solo: false }]);
});

test("Solo alterna a arte de inversão pela direção resultante sem criar outro tipo de carta", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw Error("Solo ausente");
 const state = loveRoom.state;
 const reverse = { id: "reverse-hand", kind: "reverse" as const, color: "red" as const, number: null };
 state.players[0].hand = [reverse, state.players[0].hand![0]];
 state.direction = 1;
 await page.goto(`/jogos/solo?partida=${loveRoom.code}`);
 const table = page.getByTestId("solo-table-scene");
 const hand = table.getByLabel("Sua mão", { exact: true });
 await expect(hand.locator('[data-solo-art="reverse-ccw.png"]')).toHaveCount(1);
 const directionIndicator = table.locator("[data-solo-direction]");
 const arrows = directionIndicator.locator("[data-solo-direction-arrow]");
 await expect(arrows).toHaveCount(4);
 await expect(directionIndicator).toHaveAttribute("data-solo-direction", "1");
 await expect(directionIndicator).toHaveCSS("pointer-events", "none");
 const surface = (await table.locator("[data-table-surface]").boundingBox())!;
 for (const [index, arrow] of (await arrows.all()).entries()) {
  await expect(arrow).toBeVisible();
  await expect(arrow).toHaveAttribute("src", "/games/solo/arrow.svg");
  const box = (await arrow.boundingBox())!;
  expect(box.x + box.width / 2 > surface.x + surface.width / 2).toBe(index === 1 || index === 2);
  expect(box.y + box.height / 2 > surface.y + surface.height / 2).toBe(index >= 2);
 }
 await expect.poll(() => roomWatches.length).toBeGreaterThan(0);
 const history = page.getByRole("complementary", { name: "Histórico da partida" });
 for (const direction of [-1, 1] as const) {
  const played = { ...reverse, id: `played-${direction}` };
  state.direction = direction;
  state.discard.push(played);
  state.log.push("Bot 1 jogou Inverter vermelho.");
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: loveRoom!.version + 1, state });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(hand.locator(`[data-solo-art="reverse-${direction === 1 ? "ccw" : "cw"}.png"]`)).toHaveCount(1);
  await expect(directionIndicator).toHaveAttribute("data-solo-direction", String(direction));
  expect(await arrows.evaluateAll(elements => elements.map(element => (element as HTMLElement).style.transform))).toEqual(
   [0, 90, 180, 270].map(rotation => direction === 1 ? `rotate(${rotation}deg)` : `rotate(${rotation - 90}deg) scaleX(-1)`),
  );
  await expect(table.locator(`[data-table-anchor="discard"] [data-table-card="${played.id}"] [data-solo-art]`)).toHaveAttribute("data-solo-art", `reverse-${direction === 1 ? "cw" : "ccw"}.png`);
 }
 await expect(history.locator('[data-solo-art="reverse-ccw.png"]')).toHaveCount(1);
 await expect(history.locator('[data-solo-art="reverse-cw.png"]')).toHaveCount(1);
});

test("Solo mostra os indicadores à esquerda do baralho", async ({ page }) => {
 prepareSolo();
 const room = loveRoom;
 if (!room || room.status === "lobby" || !("game" in room.state) || room.state.game !== "solo") throw new Error("Solo ausente");
 const state = room.state;
 await page.goto(`/jogos/solo?partida=${room.code}`);
 const surface = page.getByTestId("solo-table-scene").locator("[data-table-surface]");
 const indicators = surface.getByRole("group", { name: "Indicadores do Solo" });
 const badge = indicators.locator('[data-slot="badge"]');
 await expect(indicators.getByRole("img", { name: "Cor ativa: Vermelho", exact: true })).toBeVisible();
 await expect(indicators.getByRole("img", { name: "Sentido horário", exact: true })).toBeVisible();
 await expect(badge).toHaveCount(0);
 await expect.poll(() => roomWatches.some(watch => watch.code === room.code)).toBe(true);

 loveRoom = gameRoomSchema.parse({ ...room, version: room.version + 1,
  state: { ...state, direction: -1, activeColor: "blue", penalty: 8, penaltyKind: "draw4" },
 });
 sockets.emit("room", { room: loveRoom, frames: [], reset: true });
 await expect(indicators.getByRole("img", { name: "Cor ativa: Azul", exact: true })).toBeVisible();
 await expect(indicators.getByRole("img", { name: "Sentido anti-horário", exact: true })).toBeVisible();
 await expect(badge).toHaveText("+8");
 await expect(indicators).toHaveText("+8");
 const indicatorBox = (await indicators.boundingBox())!;
 const surfaceBox = (await surface.boundingBox())!;
 const deckBox = (await surface.locator("[data-table-deck]").boundingBox())!;
 expect(indicatorBox.x).toBeGreaterThan(surfaceBox.x);
 expect(indicatorBox.x + indicatorBox.width).toBeLessThan(deckBox.x);
});

for (const purchase of ["number", "wild", "invalid"] as const) {
 test(`Solo oferece a jogada da carta comprada na barra de ações (${purchase})`, async ({ page }) => {
  prepareSolo();
  if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
  const state = loveRoom.state;
  const drawn: SoloCard = purchase === "wild"
   ? { id: "drawn", kind: "wild", number: null, color: null }
   : { id: "drawn", kind: "number", number: 7, color: purchase === "invalid" ? "blue" : "red" };
  const playDrawn = { type: "solo-play", seat: 0, cardId: drawn.id, solo: false } as const;
  const commands: SoloAction[] = purchase === "number" ? [playDrawn] : purchase === "wild"
   ? (["red", "yellow", "green", "blue"] as const).map(color => ({ ...playDrawn, color })) : [];
  state.turn = 0;
  state.drawn = true;
  state.drawnCardId = drawn.id;
  state.players[0].hand!.push(drawn);
  state.players[0].handCount++;
  state.legalActions = [{ type: "solo-pass", seat: 0 }, { type: "solo-play", seat: 0, cardId: "red5", solo: false }, ...commands];

  await page.goto(`/jogos/solo?partida=${loveRoom.code}`);
  const actions = page.getByTestId("solo-table-scene").locator("[data-game-actions]");
  const play = actions.getByRole("button", { name: "Jogar carta", exact: true });
  const pass = actions.getByRole("button", { name: "Passar", exact: true });
  await expect(pass).toBeVisible();
  await expect(pass).toHaveAttribute("aria-keyshortcuts", "Enter");
  if (purchase === "invalid") {
   await expect(play).toHaveCount(0);
   await page.keyboard.press("Enter");
   await expect.poll(() => gameCommands[0]).toEqual({ type: "solo-pass", seat: 0 });
   return;
  }
  await play.click();
  if (purchase === "wild") {
   await expect(actions).toContainText("Escolha a cor");
   await actions.getByRole("button", { name: "Escolher azul", exact: true }).click();
  }
  await expect.poll(() => gameCommands[0]).toEqual(purchase === "wild" ? { ...playDrawn, color: "blue" } : playDrawn);
 });
}

test("Solo usa números nas cores e permite comprar com Enter durante a escolha", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw Error("Solo ausente");
 const state = loveRoom.state;
 state.turn = 0;
 const colors = ["red", "yellow", "green", "blue"] as const;
 state.legalActions = [{ type: "solo-draw", seat: 0 }, ...colors.map(color => ({ type: "solo-play" as const, seat: 0, cardId: "wild", color, solo: false }))];
 for (const [index, color] of colors.entries()) {
  await page.goto("/jogos/solo?partida=ABCDEF654321");
  const table = page.getByTestId("solo-table-scene");
  const wild = table.getByRole("button", { name: "Jogar Escolher cor", exact: true });
  const choices = table.getByRole("button", { name: /^Escolher (vermelho|roxo|verde|azul)$/ });
  // A primeira projeção do socket pode limpar a seleção feita durante a conexão.
  await expect(async () => {
   if (await wild.getAttribute("aria-pressed") !== "true") await wild.click();
   await expect(choices).toHaveText(["1", "2", "3", "4"]);
  }).toPass();
  if (index === 0) {
   await wild.focus();
   await wild.press("Space");
   await expect(choices).toHaveCount(0);
   await wild.press("Space");
   await expect(choices).toHaveText(["1", "2", "3", "4"]);
  }
  await expect(table.getByRole("button", { name: "Comprar", exact: true })).toHaveAttribute("aria-keyshortcuts", "Enter");
  await page.keyboard.press(String(index + 1));
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "solo-play", seat: 0, cardId: "wild", color, solo: false });
 }
 await page.goto("/jogos/solo?partida=ABCDEF654321");
 const focusedCard = page.getByRole("button", { name: "Jogar Escolher cor", exact: true });
 await expect(async () => {
  if (await focusedCard.getAttribute("aria-pressed") !== "true") await focusedCard.click();
  await expect(page.getByRole("button", { name: "Escolher azul", exact: true })).toBeVisible();
 }).toPass();
 await focusedCard.focus();
 await expect(focusedCard).toHaveAttribute("aria-pressed", "true");
 const commandCount = gameCommands.length;
 await page.keyboard.press("Enter");
 await expect.poll(() => gameCommands.slice(commandCount)).toEqual([{ type: "solo-draw", seat: 0 }]);
 await expect(focusedCard).toHaveAttribute("aria-pressed", "false");
});

test("Solo escolhe cor, mostra penalidade e usa descarte central",async({page})=>{
 prepareSolo();if(!loveRoom || loveRoom.status==="lobby" || !("game" in loveRoom.state) || loveRoom.state.game!=="solo")throw Error("Solo ausente");
 const state=loveRoom.state;state.turn=0;state.penalty=4;state.penaltyKind="draw4";
 state.legalActions=[{type:"solo-draw",seat:0},...(["red","yellow","green","blue"] as const).map(color=>({type:"solo-play" as const,seat:0,cardId:"wild",color,solo:false}))];
 await page.goto("/jogos/solo?partida=ABCDEF654321");
 const table=page.getByTestId("solo-table-scene");await expect(table).toHaveAttribute("data-discard-count","1");
 await expect(table.getByRole("button",{name:"Comprar 4",exact:true})).toBeVisible();
 const wild=table.getByRole("button",{name:"Jogar Escolher cor",exact:true});
 const cardArt = wild.locator('[data-solo-art="color.png"]');
 await expect(cardArt).toBeVisible();
 await expect(cardArt).toHaveAttribute("draggable", "false");
 const deck = table.locator("[data-table-deck]");
 await expect(deck).toHaveText("80");
 await expect(deck.locator("[data-table-deck-count]")).toHaveCSS("bottom", "0px");
 await expect(deck).toHaveAccessibleName("Comprar 4 cartas");
 const deckArt = deck.locator('img[src="/games/solo/card.png"]');
 await expect(deckArt).toBeVisible();
 await expect(deckArt).toHaveAttribute("draggable", "false");
 await expect(deckArt).toHaveCSS("object-fit", "cover");
 await expect(deckArt).toHaveCSS("scale", "1.32");
 await expect(deck).toHaveCSS("user-select", "none");
 const opponentArt = table.getByRole("img", { name: "Carta oculta", exact: true }).first().locator('img[src="/games/solo/card.png"]');
 await expect(opponentArt).toBeVisible();
 await expect(opponentArt).toHaveCSS("object-fit", "cover");
 const face = wild.locator("[data-table-hand-face]");
 const rest = (await face.boundingBox())!;
 if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
  const pointer = { x: rest.x + rest.width / 2, y: rest.y + rest.height - 3 };
  await page.mouse.move(pointer.x, pointer.y);
  await expect.poll(async () => rest.y - (await face.boundingBox())!.y).toBeGreaterThan(rest.height / 7);
  expect((await wild.boundingBox())!.y).toBeCloseTo(rest.y, 0);
  await expect(wild).toHaveAttribute("aria-pressed", "false");
  expect(await wild.evaluate((card, { x, y }) => card.contains(document.elementFromPoint(x, y)), pointer)).toBe(true);
  await page.mouse.move(0, 0);
  await expect.poll(async () => Math.abs((await face.boundingBox())!.y - rest.y)).toBeLessThan(1);
 }
 await wild.focus();await wild.press("Space");
 await expect(wild).toHaveAttribute("aria-pressed", "true");
 await expect(wild).toHaveCSS("border-top-width", "0px");
 await expect(wild).toHaveCSS("z-index", "auto");
 await expect.poll(async () => rest.y - (await face.boundingBox())!.y).toBeGreaterThan(rest.height / 7);
 const liftFitsHand = await face.evaluate(art => art.getBoundingClientRect().top >= art.closest("[data-table-live-hand]")!.getBoundingClientRect().top);
 expect(liftFitsHand).toBe(true);
 await table.getByRole("button",{name:"Cancelar escolha",exact:true}).click();
 await expect(wild).toHaveAttribute("aria-pressed", "false");
 await expect.poll(async () => Math.abs((await face.boundingBox())!.y - rest.y)).toBeLessThan(1);
 await wild.focus();await wild.press("Space");
 await table.getByRole("button",{name:"Escolher azul",exact:true}).click();
 await expect.poll(()=>gameCommands[0]).toEqual({type:"solo-play",seat:0,cardId:"wild",color:"blue",solo:false});
});
test("Solo exibe miniaturas das cartas jogadas no histórico", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw Error("Solo ausente");
 loveRoom.state.log = [
  "Bot 1 jogou 6 vermelho.",
  "Bot 1 jogou Trocar mãos verde em Ana.",
  "Ana jogou Comprar quatro (azul).",
  "Bot 1 jogou Rodízio.",
  "Ana comprou 4 cartas de penalidade.",
 ];
 await page.goto("/jogos/solo?partida=ABCDEF654321");

 const history = page.getByRole("complementary", { name: "Histórico da partida" });
 const rows = history.getByRole("listitem");
 await expect(rows).toHaveCount(5);
 const purchase = rows.first();
 await expect(purchase).toContainText("Ana comprou 4 cartas de penalidade.");
 await expect(purchase.getByRole("img")).toHaveCount(0);
 for (const [index, [message, label, art]] of [
  ["Bot 1 jogou", "Rodízio", "rotate.png"],
  ["Ana jogou", "Comprar quatro", "more4.png"],
  ["Bot 1 jogou", "Trocar mãos verde", "change.png"],
  ["Bot 1 jogou", "6 vermelho", "6.png"],
 ].entries()) {
  const row = rows.nth(index + 1);
  await expect(row.locator(":scope > span")).toHaveText(message);
  const thumbnail = row.getByRole("img", { name: label, exact: true });
  await expect(thumbnail.locator(`[data-solo-art="${art}"]`)).toBeAttached();
  await expect(thumbnail).toHaveCSS("width", "36px");
  await expect(thumbnail).toHaveCSS("height", "56px");
 }
});

test("Solo sinaliza uma carta com badge na mesa e na lista de jogadores", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw Error("Solo ausente");
 const state = loveRoom.state;
 const room = loveRoom;
 state.players[0].hand = state.players[0].hand!.slice(0, 1);
 state.players[0].handCount = 1;
 state.players[1].handCount = 1;
 state.players[1].name = "Jogador com nome completo comprido";
 state.players[2].handCount = 2;
 await page.goto(`/jogos/solo?partida=${room.code}`);
 const table = page.getByTestId("solo-table-scene");
 const players = page.getByLabel("Jogadores da mesa", { exact: true });
 for (const container of [table, players]) {
  await expect(container.getByText("SOLO", { exact: true })).toHaveCount(2);
  for (const badge of await container.getByText("SOLO", { exact: true }).all()) {
   await expect(badge).toHaveClass(/bg-secondary/);
   await expect(badge).toHaveAttribute("title", "1 carta");
  }
  const row = container.locator('[data-table-seat="1"], [data-player-seat="1"]');
  const name = row.getByText(state.players[1].name, { exact: true });
  await expect(name).toHaveCSS("white-space", "nowrap");
  await expect(name).toHaveCSS("text-overflow", "clip");
  expect(await name.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const nameBox = (await name.boundingBox())!;
  const badgeBox = (await row.getByText("SOLO", { exact: true }).boundingBox())!;
  expect(badgeBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
  expect(Math.abs(badgeBox.y + badgeBox.height / 2 - nameBox.y - nameBox.height / 2)).toBeLessThan(2);
 }
 for (const seat of [0, 1]) {
  await expect(table.locator(`[data-table-seat="${seat}"] [data-table-card]`)).toHaveClass(/ring-secondary/);
 }
 const localCard = table.locator('[data-table-seat="0"] [data-table-card]');
 const face = localCard.locator("[data-table-hand-face]");
 await expect(localCard).toHaveCSS("box-shadow", "none");
 await expect(face).toHaveCSS("box-shadow", /0px 0px 16px/);
 if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
  const rest = (await face.boundingBox())!;
  const hitbox = (await localCard.boundingBox())!;
  await localCard.hover({ position: { x: hitbox.width / 2, y: hitbox.height - 4 } });
  await expect.poll(async () => rest.y - (await face.boundingBox())!.y).toBeGreaterThan(rest.height / 7);
  await expect(localCard).toHaveCSS("box-shadow", "none");
  await expect(face).toHaveCSS("box-shadow", /0px 0px 16px/);
  expect((await localCard.boundingBox())!.y).toBeCloseTo(hitbox.y, 0);
  await page.mouse.move(0, 0);
 }
 await expect(table.locator('[data-table-seat="2"]')).toContainText("2 cartas");
 await expect.poll(() => roomWatches.some(watch => watch.code === room.code)).toBe(true);
 loveRoom = gameRoomSchema.parse({ ...room, version: room.version + 1, state: { ...state, players: [
  { ...state.players[0], hand: [], handCount: 0 },
  { ...state.players[1], handCount: 2 },
  { ...state.players[2], handCount: 1 },
 ] } });
 sockets.emit("room", { room: loveRoom, frames: [], reset: true });
 for (const container of [table, players]) {
  await expect(container.getByText("SOLO", { exact: true })).toHaveCount(1);
 }
 await expect(table.locator('[data-table-seat="2"]').getByText("SOLO", { exact: true })).toBeVisible();
 await expect(table.locator('[data-table-seat="0"]')).toContainText("0 cartas");
 await expect(table.locator('[data-table-seat="1"]')).toContainText("2 cartas");
 await expect(table.locator('[data-table-seat="1"] .ring-secondary')).toHaveCount(0);
 await expect(table.locator('[data-table-seat="2"] [data-table-card]')).toHaveClass(/ring-secondary/);
});

test("Solo destaca o assento inteiro de quem está na vez", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
 for (const turn of [0, 1]) {
  loveRoom.state.turn = turn;
  await page.goto("/jogos/solo?partida=ABCDEF654321");
  const table = page.getByTestId("solo-table-scene");
  const active = table.locator(`[data-table-seat="${turn}"]`);
  await expect(active).toHaveAttribute("aria-current", "true");
  await expect(active).toHaveClass(/shadow-\[0_0_0_2px_var\(--color-brand\)\]/);
  await expect(table.locator(".ring-brand")).toHaveCount(0);
  {
   const seatBox = (await active.boundingBox())!;
   const cards = active.locator("[data-table-card]");
   const first = (await cards.first().boundingBox())!;
   const last = (await cards.last().boundingBox())!;
   expect(first.x - seatBox.x).toBeLessThanOrEqual(24);
   expect(seatBox.x + seatBox.width - last.x - last.width).toBeLessThanOrEqual(24);
  }
  for (const seat of await table.locator('[data-table-seat]:not([aria-current="true"])').all()) {
   await expect(seat).not.toHaveClass(/shadow-\[/);
  }
 }
});

test("Solo mantém a mesa em pílula, as ações abaixo da mão e os jogadores acima do histórico", async ({ page }) => {
 prepareSolo();
 await page.goto("/jogos/solo?partida=ABCDEF654321");
 const table = page.getByTestId("solo-table-scene");
 const hand = table.getByLabel("Sua mão", { exact: true });
 const actions = table.locator("[data-game-action-panel]");
 const surface = table.locator("[data-table-surface]");
 await expect(surface).toBeVisible();
 const boardBox = (await table.boundingBox())!;
 const surfaceBox = (await surface.boundingBox())!;
 const handBox = (await hand.boundingBox())!;
 const actionsBox = (await actions.boundingBox())!;
 const localCardBox = (await hand.locator("[data-table-card]").first().boundingBox())!;
 const localIdentityBox = (await table.getByRole("group", { name: "Jogador Ana", exact: true }).getByText("Ana", { exact: true }).locator("../..").boundingBox())!;
 const narrow = await page.evaluate(() => matchMedia("(width < 40rem)").matches);
 expect(surfaceBox.width / boardBox.width).toBeCloseTo(0.7, 1);
 expect(localCardBox.y - localIdentityBox.y - localIdentityBox.height).toBeCloseTo(narrow ? 4 : 8, 0);
 expect(actionsBox.y - localCardBox.y - localCardBox.height).toBeCloseTo(narrow ? 8 : 16, 0);
 expect(surfaceBox.y + surfaceBox.height).toBeGreaterThan(handBox.y);
 expect(surfaceBox.y + surfaceBox.height).toBeLessThan(actionsBox.y);
 expect(Math.abs(handBox.x + handBox.width / 2 - surfaceBox.x - surfaceBox.width / 2)).toBeLessThan(2);
 const [left, right] = await table.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem").all();
 const leftBox = (await left.boundingBox())!;
 const rightBox = (await right.boundingBox())!;
 expect(leftBox.x).toBeLessThan(surfaceBox.x + surfaceBox.width / 2);
 expect(rightBox.x).toBeGreaterThan(surfaceBox.x + surfaceBox.width / 2);
 expect(Math.abs(leftBox.y - rightBox.y)).toBeLessThan(2);
 const opponent = table.getByRole("group", { name: "Jogador Bot 1", exact: true });
 await expect(opponent).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
 for (const [seat, name, count, cards] of [
  [opponent, "Bot 1", "8", opponent.getByLabel("Cartas de Bot 1", { exact: true })],
  [table.getByRole("group", { name: "Jogador Ana", exact: true }), "Ana", "2", hand],
 ] as const) {
  const identity = seat.getByText(name, { exact: true }).locator("..");
  const counter = seat.getByText(`${count} cartas`, { exact: true }).locator("..");
  await expect(counter.locator("svg")).toBeVisible();
  await expect(counter.getByText("cartas", { exact: true })).toHaveCSS("position", "absolute");
  const identityBox = (await identity.boundingBox())!;
  const counterBox = (await counter.boundingBox())!;
  const cardsBox = (await cards.boundingBox())!;
  const identityRight = identityBox.x + identityBox.width;
  expect(counterBox.x - identityRight).toBeGreaterThanOrEqual(0);
  expect(counterBox.x - identityRight).toBeLessThanOrEqual(8);
  expect(Math.abs((identityBox.x + counterBox.x + counterBox.width) / 2 - (cardsBox.x + cardsBox.width / 2))).toBeLessThan(2);
 }
 await expect(table.getByRole("button", { name: "Ajustar pilhas", exact: true })).toHaveCount(0);
 const players = page.getByRole("region", { name: "Jogadores da mesa" });
 await expect(players.getByText("Bot 1", { exact: true })).toBeVisible();
 await expect(players.locator('[aria-current="true"]')).toContainText("Bot 1");
 const history = page.getByRole("complementary", { name: "Histórico da partida" });
 expect((await players.boundingBox())!.y).toBeLessThan((await history.boundingBox())!.y);
});

test("Solo usa a mesma sobreposição legível nas mãos reveladas com 2, 3 ou 5 cartas", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
 const state = loveRoom.state;
 loveRoom = gameRoomSchema.parse({
  ...loveRoom,
  status: "finished",
  capacity: 4,
  bots: 3,
  state: {
   ...state,
   phase: "over",
   winners: [0],
   legalActions: [],
   players: [
    { ...state.players[0], hand: [], handCount: 0 },
    ...[2, 3, 5].map((handCount, index) => ({
     name: `Bot ${index + 1}`,
     kind: "normal",
     handCount,
     points: handCount * 5,
     hand: Array.from({ length: handCount }, (_, card) => ({
      id: `bot-${index}-${card}`, kind: "number", number: 5, color: "red",
     })),
    })),
   ],
  },
 });
 await page.goto(`/jogos/solo?partida=${loveRoom!.code}`);
 const table = page.getByTestId("solo-table-scene");
 for (const [index, count] of [2, 3, 5].entries()) {
  const hand = table.getByLabel(`Cartas de Bot ${index + 1}`, { exact: true });
  const cards = hand.locator("[data-table-card]");
  await expect(cards).toHaveCount(count);
  await expect(cards.first()).toBeVisible();
  const boxes = await cards.evaluateAll(elements => elements.map(element => {
   const { x, width } = element.getBoundingClientRect();
   return { x, width };
  }));
  for (let card = 1; card < boxes.length; card++) {
   expect((boxes[card].x - boxes[card - 1].x) / boxes[card - 1].width).toBeCloseTo(0.44, 2);
  }
 }
});

test("Solo mantém a carta anterior no descarte e estabiliza a mão durante a jogada", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
 const room = loveRoom;
 const state = loveRoom.state;
 const dealt = ([
  { id: "blue1", number: 1, color: "blue" },
  { id: "red7", number: 7, color: "red" },
  { id: "red2", number: 2, color: "red" },
  { id: "purple1", number: 1, color: "yellow" },
  { id: "green3", number: 3, color: "green" },
 ] as const).map(card => ({ ...card, kind: "number" as const }));
 state.players[0].hand = dealt;
 state.players[0].handCount = dealt.length;
 state.legalActions = [];
 await page.goto(`/jogos/solo?partida=${room.code}`);
 const scene = page.getByTestId("solo-table-scene");
 const hand = scene.getByLabel("Sua mão", { exact: true });
 const cards = hand.locator("[data-table-card]");
 const discard = scene.locator('[data-table-anchor="discard"]');
 const centered = () => hand.evaluate(el => {
  const { left, right } = el.getBoundingClientRect();
  const boxes = [...el.querySelectorAll("[data-table-card]")].map(card => card.getBoundingClientRect());
  return Math.abs(Math.min(...boxes.map(box => box.left)) + Math.max(...boxes.map(box => box.right)) - left - right) / 2;
 });
 await expect.poll(() => cards.evaluateAll(nodes => nodes.map(node => node.getAttribute("data-table-card"))))
  .toEqual(["red2", "red7", "purple1", "green3", "blue1"]);
 await expect.poll(centered).toBeLessThan(2);
 await expect.poll(() => roomWatches.some(watch => watch.code === room.code)).toBe(true);
 const beforeHand = (await hand.boundingBox())!;
 const beforeCard = (await cards.first().boundingBox())!;

 const discarded = dealt[1];
 state.players[0].hand = dealt.filter(card => card.id !== discarded.id);
 state.players[0].handCount--;
 state.discard.push(discarded);
 state.move = { kind: "play", seat: 0 };
 state.log.push("Ana jogou 7 vermelho.");
 room.version++;
 sockets.emit("room", { room, frames: [], reset: true });

 const incoming = discard.getByRole("img", { name: "7 vermelho", exact: true });
 await expect(incoming).toHaveCSS("opacity", "0");
 await expect(discard.locator(':scope > [aria-hidden="true"] img[data-solo-art="5.png"]')).toBeVisible();
 await expect(scene).not.toHaveAttribute("data-table-animating", "");
 await expect(incoming).toHaveCSS("opacity", "1");
 await expect(cards).toHaveCount(4);
 await expect.poll(centered).toBeLessThan(2);
 const afterHand = (await hand.boundingBox())!;
 const afterCard = (await cards.first().boundingBox())!;
 const lastCard = (await cards.last().boundingBox())!;
 expect(afterHand.width).toBeCloseTo(beforeHand.width, 0);
 expect(afterHand.height).toBeCloseTo(beforeHand.height, 0);
 expect(afterCard.width).toBeCloseTo(beforeCard.width, 0);
 expect(afterCard.height).toBeCloseTo(beforeCard.height, 0);
 expect(afterCard.x - afterHand.x).toBeGreaterThanOrEqual(7);
 expect(afterHand.x + afterHand.width - lastCard.x - lastCard.width).toBeGreaterThanOrEqual(7);
});

for (const count of [2, 6, 10]) {
 test(`Solo encadeia compras, descartes, troca e rodízio por Socket.IO com ${count} jogadores`, async ({ page }) => {
  prepareSolo();
  if (!loveRoom || loveRoom.status === "lobby") throw new Error("Solo ausente");
  const room = loveRoom;
  const random = (upper: number) => upper - 1;
  let state = createSolo(Array.from({ length: count }, (_, seat) => ({
   name: seat === 0 ? "Ana" : `Bot ${seat}`, kind: seat === 0 ? "human" : "normal",
  })), "single", random);
  const deck = soloDeck();
  const take = (kind: SoloCard["kind"], color?: SoloCard["color"], number?: number) => {
   const index = deck.findIndex(card => card.kind === kind && (color === undefined || card.color === color) &&
    (number === undefined || card.number === number));
   if (index < 0) throw new Error("Carta ausente na fixture");
   return deck.splice(index, 1)[0];
  };
  const payer = 2 % count;
  const rotator = (payer + 1) % count;
  const opening = take("number", "red", 5);
  const purchased = take("number", "red", 6);
  const penalty = take("draw4");
  const swap = take("swap", "red");
  const rotate = take("rotate");
  state.players.forEach((player, seat) => {
   player.hand = [];
   if (seat === 1) player.hand.push(penalty);
   if (seat === payer) player.hand.push(swap);
   if (seat === (count === 2 ? payer : rotator)) player.hand.push(rotate);
   while (player.hand.length < 8) player.hand.push(deck.shift()!);
  });
  state = { ...state, deck: [...deck, purchased], discard: [opening], activeColor: "red", turn: 0, direction: 1, move: { kind: "deal", seat: 0 } };
  loveRoom = gameRoomSchema.parse({ ...room, capacity: count, bots: count - 1, state: projectSolo(state, 0) });
  let version = room.version;

  const push = (action: SoloAction, duplicate = false) => {
   state = applySolo(state, action, random);
   loveRoom = gameRoomSchema.parse({ ...room, capacity: count, bots: count - 1, version: ++version, state: projectSolo(state, 0) });
   const sync = { room: loveRoom, frames: [], reset: true };
   sockets.emit("room", sync);
   if (duplicate) sockets.emit("room", sync);
  };

  await page.addInitScript(() => {
   const body = document;
   const log = document.createElement("div");
   log.id = "solo-motion-log";
   log.hidden = true;
   document.addEventListener("DOMContentLoaded", () => document.body.append(log), { once: true });
   const seen = new WeakSet<Element>();
   const moved = new WeakSet<Element>();
   new MutationObserver(records => {
    for (const record of records) {
     for (const node of record.addedNodes) {
      if (!(node instanceof HTMLElement) || seen.has(node)) continue;
      const kind = node.dataset.soloFlight ?? (node.dataset.soloTransfer === undefined ? null : "transfer");
      if (kind) {
       seen.add(node);
       log.dataset[kind] = String(Number(log.dataset[kind] ?? 0) + 1);
      }
     }
     const group = record.target;
     if (!(group instanceof HTMLElement) || group.dataset.soloTransfer === undefined || moved.has(group)) continue;
     const pose = new DOMMatrixReadOnly(getComputedStyle(group).transform);
     if (Math.abs(pose.m41) > 0.01 || Math.abs(pose.m42) > 0.01) {
      moved.add(group);
      log.dataset.starts = `${log.dataset.starts ?? ""} ${Math.round(performance.now())}`;
     }
    }
   }).observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
  });
  await page.goto(`/jogos/solo?partida=${room.code}`);
  const table = page.getByTestId("solo-table-scene");
  const log = page.locator("#solo-motion-log");
  await expect.poll(() => roomWatches.some(watch => watch.code === room.code)).toBe(true);
  await expect(log).toHaveAttribute("data-deal", String(count * 8 + 1));
  await expect(table).not.toHaveAttribute("data-table-animating", "");

  push({ type: "solo-draw", seat: 0 }, true);
  push({ type: "solo-play", seat: 0, cardId: purchased.id, solo: false });
  push({ type: "solo-play", seat: 1, cardId: penalty.id, color: "red", solo: false });
  await expect(log).toHaveAttribute("data-draw", "1");
  await expect(log).toHaveAttribute("data-discard", "2");
  await expect(table).not.toHaveAttribute("data-table-animating", "");

  push({ type: "solo-draw", seat: payer });
  push({ type: "solo-play", seat: payer, cardId: swap.id, target: 1, solo: false });
  push({ type: "solo-play", seat: rotator, cardId: rotate.id, solo: false });
  await expect(log).toHaveAttribute("data-draw", "5");
  await expect(log).toHaveAttribute("data-discard", "4");
  await expect(log).toHaveAttribute("data-transfer", String(2 + count));
  await expect(table).not.toHaveAttribute("data-table-animating", "");
  await expect(table.locator("[data-table-motion-layer] > *")).toHaveCount(0);
  const starts = (await log.getAttribute("data-starts"))!.trim().split(/\s+/).map(Number);
  expect(starts).toHaveLength(count + 2);
  expect(Math.max(...starts.slice(0, 2)) - Math.min(...starts.slice(0, 2))).toBeLessThan(40);
  expect(Math.max(...starts.slice(2)) - Math.min(...starts.slice(2))).toBeLessThan(40);
  await expect(table.getByLabel("Sua mão", { exact: true }).locator("[data-table-card]")).toHaveCount(state.players[0].hand.length);
  const opponentCards = table.locator('[data-table-anchor^="hand:"]:not([data-table-live-hand]) [data-table-card]');
  await expect(opponentCards.locator("img[data-solo-art]")).toHaveCount(0);
 });
}

test("Solo preserva o tamanho e o acesso por teclado numa mão extensa com PNGs transparentes", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
 const state = loveRoom.state;
 state.turn = 0;
 state.players[0].hand = Array.from({ length: 28 }, (_, index) => ({
  id: `hand-${index}`, kind: "number" as const, color: index % 2 ? "blue" as const : "red" as const, number: 5,
 }));
 state.players[0].handCount = 28;
 state.legalActions = state.players[0].hand.map(card => ({ type: "solo-play", seat: 0, cardId: card.id, solo: false }));
 await page.goto("/jogos/solo?partida=ABCDEF654321");
 const hand = page.getByTestId("solo-table-scene").getByLabel("Sua mão", { exact: true });
 await expect(hand.locator('[data-solo-art="5.png"]')).toHaveCount(28);
 await expect(hand.getByRole("button")).toHaveCount(28);
 await expect(hand.locator(".bg-brand img[data-solo-art]")).toHaveCount(14);
 await expect(hand.locator(".bg-secondary img[data-solo-art]")).toHaveCount(14);
 const last = hand.getByRole("button").last();
 expect((await last.boundingBox())!.width).toBeGreaterThanOrEqual(60);
 const first = hand.getByRole("button").first();
 await first.focus();
 await first.press("End");
 await expect(last).toBeFocused();
 await last.press("Enter");
 await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "solo-play", seat: 0, cardId: "hand-27", solo: false });
});

test("Solo: replay pessoal e administrativo usam a mesma mesa e cancelam compras ao buscar outra jogada", async ({ page }) => {
 prepareSolo();
 if (!loveRoom || loveRoom.status === "lobby" || !("game" in loveRoom.state) || loveRoom.state.game !== "solo") throw new Error("Solo ausente");
 const room = loveRoom;
 const source = loveRoom.state;
 const initial = { ...source, legalActions: [], players: source.players.map(player => ({ ...player, hand: null })) };
 const drawn = {
  ...initial, turn: 0, deckCount: initial.deckCount - 3, move: { kind: "draw" as const, seat: 0 },
  players: initial.players.map((player, seat) => seat === 0 ? { ...player, handCount: 5 } : player),
  log: [...initial.log, "Ana comprou três cartas."],
 };
 const last = { ...drawn, phase: "over" as const, winners: [0], log: [...drawn.log, "Partida encerrada."] };
 const gameId = upcoming!.id;
 archivedReplay = gameReplaySchema.parse({
  match: { ...historyMatch, gameId, game: "solo", code: room.code, options: room.options, development: true, frameCount: 3 },
  finalState: last,
  frames: [initial, drawn, last].map((state, index) => ({ version: index + 1, action: { type: "step" }, state })),
  offset: 0, hasMore: false,
 });
 loveRoom = gameRoomSchema.parse({ ...room, status: "finished", version: 3, state: last });
 await page.goto(`/jogos/solo?partida=${room.code}`);
 await page.getByRole("dialog", { name: "Resultado da partida" }).getByRole("button", { name: "Rever partida", exact: true }).click();

 async function verifyReplay() {
  const table = page.getByTestId("solo-table-scene");
  const controls = page.getByLabel("Controles de reprodução");
  const player = table.locator('[data-table-seat="0"]');
  await expect(player.getByLabel("2 cartas", { exact: true })).toBeVisible();
  await expect(player.getByRole("img", { name: "5 vermelho", exact: true })).toHaveCount(0);
  await controls.getByLabel("Velocidade da reprodução").selectOption("2000");
  await controls.getByRole("button", { name: "Próxima jogada", exact: true }).click();
  await expect(table).toHaveAttribute("data-table-animating", "");
  await controls.getByRole("button", { name: "Final", exact: true }).click();
  await expect(table).not.toHaveAttribute("data-table-animating", "");
  await expect(table.locator("[data-table-motion-layer] > *")).toHaveCount(0);
  await expect(player.getByLabel("5 cartas", { exact: true })).toBeVisible();
  await controls.getByRole("button", { name: "Início", exact: true }).click();
  await expect(player.getByLabel("2 cartas", { exact: true })).toBeVisible();
 }

 await verifyReplay();
 await page.goto(`/admin/jogos/${gameId}/partidas/${matchId}`);
 await verifyReplay();
 expect(gameCommands).toEqual([]);
});

for (const [moduleId, name] of [["coup", "Coup"], ["solo", "Solo"], ["skull", "Skull"], ["love-letter", "Love Letter"]] as const) {
  test(`${name}: conta comum cria uma sala Casual gratuita`, async ({ page }) => {
    upcoming = { ...game, moduleId, slug: moduleId, name };
    sessionRole = "user";
    let creation: Record<string, unknown> | undefined;
    createRequest = input => {
      creation = input;
      loveRoom = lobbySchema.parse({
        game: moduleId, casual: input.casual, entryAmount: input.entryAmount, capacity: input.capacity, options: input.options,
        id: matchId, code: "ABCDEF654321", rulesVersion: 1, version: 1,
        status: "lobby", state: null, hostId: id,
        participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
      });
      return loveRoom;
    };
    await page.goto(`/jogos/${moduleId}`);
    const betaNotice = "Este jogo ainda é beta. As partidas são gratuitas e não contam para os rankings oficiais.";
    await expect(page.getByText(betaNotice, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Criar sala", exact: true }).click();
    const dialog = page.getByRole("dialog");
    if (moduleId === "solo" || moduleId === "skull") {
      await expect(dialog.getByRole("group", { name: "Modalidade", exact: true })).toHaveCount(0);
      await expect(dialog.getByText(betaNotice, { exact: true })).toBeVisible();
    } else {
      await expect(dialog.getByRole("radio", { name: "Competitivo", exact: true })).toBeChecked();
      await dialog.getByRole("radio", { name: "Casual", exact: true }).check();
    }
    await expect(dialog.getByRole("switch", { name: "Jogar apostando" })).toHaveCount(0);
    if (moduleId === "coup" || moduleId === "love-letter") {
      await dialog.getByRole("button", { name: "Aumentar número de jogadores" }).click();
      await expect(dialog.getByLabel("Número de jogadores", { exact: true })).toHaveText("3");
    }
    await dialog.getByRole("button", { name: "Criar sala", exact: true }).click();
    await expect(page).toHaveURL(`/jogos/${moduleId}?partida=ABCDEF654321`);
    expect(creation).toMatchObject({ game: moduleId, casual: true, entryAmount: 0 });
    if (moduleId === "coup" || moduleId === "love-letter") expect(creation?.capacity).toBe(3);
    await expect(page.getByRole("button", { name: "Adicionar participante", exact: true })).toBeVisible();
  });
}

test("Solo Casual troca a mão privada antes de jogar com a vaga local", async ({ page }) => {
  prepareSolo();
  sessionRole = "user";
  const room = gameMatchSchema.parse(loveRoom);
  const state = soloViewSchema.parse(room.state);
  const [ana, guest, bot] = state.players;
  loveRoom = gameMatchSchema.parse({
    ...room, development: false, casual: true, bots: 0, controlledSeats: [0, 1], projectedSeat: 1,
    participants: [...room.participants, {
      userId: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Lia", displayName: "Lia", avatarUrl: null,
      seat: 1, localControllerId: id,
    }],
    state: {
      ...state, players: [{ ...ana, hand: null }, { ...guest, name: "Lia", kind: "human", hand: ana.hand, handCount: 2 }, bot],
      legalActions: [{ type: "solo-draw", seat: 1 }],
    },
  });
  await page.goto("/jogos/solo?partida=ABCDEF654321");
  await expect(page.getByRole("status")).toContainText("Vez de Lia");
  const table = page.getByTestId("solo-table-scene");
  await expect(table).toHaveCount(0);
  await page.getByRole("button", { name: "Mostrar minha mão" }).click();
  await expect(table).toBeVisible();
  await table.getByRole("button", { name: "Comprar", exact: true }).click();
  await expect.poll(() => gameCommands[0]).toEqual({ type: "solo-draw", seat: 1 });
});

for (const moduleId of ["dixit", "secret-hitler"] as const) {
  test(`${socialSettings[moduleId].title}: reabre o resultado pela barra da mesa`, async ({ page }) => {
    const name = socialSettings[moduleId].title;
    const { minPlayers, defaults: options } = gameDefinitions[moduleId];
    const driver = moduleId === "dixit" ? gameDriverForVersion(moduleId, 1)! : gameDriver(moduleId);
    const code = "ABCDEF654321";
    const setup = Array.from({ length: minPlayers }, (_, seat) => ({
      name: seat === 0 ? "Ana" : `Bot ${seat}`,
      kind: "human" as const,
    }));
    const initial = driver.create({ setup, options }, "Ana");
    upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", moduleId, slug: moduleId, name };
    loveRoom = gameRoomSchema.parse({
      id: matchId, code, game: moduleId, rulesVersion: driver.rulesVersion, version: 2,
      capacity: setup.length, options, hostId: id, development: true, status: "finished",
      participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
      state: { ...socialViewSchema.parse(driver.projectFor(initial, 0)), phase: "over", winners: [0], choices: [] },
    });
    await page.goto(`/jogos/${moduleId}?partida=${code}`);
    const result = page.getByRole("dialog", { name: "Resultado da partida" });
    const board = page.getByTestId(`${moduleId}-table`);
    const showResult = board.locator("[data-game-actions]").getByRole("button", { name: "Ver resultado", exact: true });
    if (moduleId === "dixit") await showResult.click();
    await expect(result).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(result).toBeHidden();
    await showResult.click();
    await expect(result).toBeVisible();
  });
}

for (const moduleId of socialIds.filter(id => id !== "skull")) {
  test(`${socialSettings[moduleId].title}: mesa social usa a lateral do Flip 7 e confirma ações`, async ({ page, isMobile }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const name = socialSettings[moduleId].title;
    const definition = gameDefinitions[moduleId];
    const driver = moduleId === "dixit" ? gameDriverForVersion(moduleId, 1)! : gameDriver(moduleId);
    upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", moduleId, slug: moduleId, name };
    const code = "ABCDEF654321";
    const options = definition.defaults;
    const setup = Array.from({ length: definition.minPlayers }, (_, index) => ({
      name: index === 0 ? "Ana" : `Bot ${index}`,
      kind: "human" as const,
    }));
    let state = driver.create({ setup, options }, "Ana");
    const seat = driver.decision(state)!.seat;
    for (const index of setup.keys()) if (index !== seat) state = driver.replace(state, index);
    const projection = socialViewSchema.parse(driver.projectFor(state, seat));
    projection.log.push("Ana entrou na mesa.");
    if (moduleId === "coup") projection.log.push(
      "Ana declarou Extorsão contra Bot 1.",
      "Bot 1 bloqueou como Embaixador.",
      "Reivindicação comprovada: Embaixador.",
      "Ana declarou a ação Imposto.",
      "Bot 1 bloqueou como Duque.",
      "Reivindicação comprovada: Capitão.",
      "Ana revelou Assassino.",
      "Bot 1 revelou Condessa.",
      "Bot 1 declarou a ação Renda.",
      "Bot 1 bloqueou a ação de Ana (Ajuda externa) com Duque.",
      "Ana desafiou o bloqueio de Bot 1 e contestou o papel: Duque.",
      "Bot 1 deixou passar o bloqueio de Ana por tempo esgotado.",
      "Ana deixou passar a ação de Bot 1 (Imposto) por tempo esgotado.",
      "Ana permitiu a ação de Bot 1 (Roubar).",
    );
    loveRoom = gameRoomSchema.parse({
      id: matchId, code, game: moduleId, rulesVersion: driver.rulesVersion, version: 2,
      capacity: setup.length, options, hostId: id, development: true, status: "playing", bots: setup.length - 1,
      participants: [{ userId: id, username: "Admin", displayName: setup[seat].name, avatarUrl: null, seat }],
      state: projection,
    });
    await page.goto(`/jogos/${moduleId}?partida=${code}`);
    const board = page.getByTestId(`${moduleId}-table`);
    const players = page.getByLabel("Jogadores da mesa", { exact: true });
    const history = page.getByRole("complementary", { name: "Histórico da partida" });
    await expect(players.getByRole("listitem")).toHaveCount(setup.length);
    if (moduleId !== "coup") await expect(players.getByText("você", { exact: true })).toBeVisible();
    await expect(history).toContainText("Ana entrou na mesa.");
    if (moduleId === "coup") {
      const cards = history.getByRole("img");
      const expectedCards = [
        ["Bot 1 bloqueou a Ajuda externa de Ana com", "Duque", "duque.webp"],
        ["Bot 1 perdeu uma influência", "Condessa", "condessa.webp"],
        ["Ana perdeu uma influência", "Assassino", "assassino.webp"],
        ["A influência mostrada no desafio foi trocada", "Capitão", "capitao.webp"],
        ["Bot 1 bloqueou com", "Duque", "duque.webp"],
        ["Ana cobrou Imposto como", "Duque", "duque.webp"],
        ["A influência mostrada no desafio foi trocada", "Embaixador", "embaixador.webp"],
        ["Bot 1 bloqueou com", "Embaixador", "embaixador.webp"],
        ["Ana tentou roubar de Bot 1 como", "Capitão", "capitao.webp"],
      ];
      const income = history.getByRole("listitem").filter({ hasText: "Bot 1 pediu Renda." });
      await expect(income).toBeVisible();
      await expect(income.getByRole("img")).toHaveCount(0);
      const blockChallenge = history.getByRole("listitem").filter({ hasText: "Ana duvidou do bloqueio de Bot 1." });
      await expect(blockChallenge).toBeVisible();
      await expect(blockChallenge.getByRole("img")).toHaveCount(0);
      await expect(history).toContainText("Bot 1 deixou o bloqueio de Ana passar por falta de tempo.");
      await expect(history).toContainText("Ana deixou o imposto de Bot 1 passar por falta de tempo.");
      await expect(history).toContainText("Ana permitiu o roubo de Bot 1.");
      const reveal = history.getByRole("listitem").filter({ hasText: "Ana perdeu uma influência" });
      await expect(reveal.getByRole("link", { name: "Ana", exact: true }).locator('[data-slot="avatar"]')).toBeVisible();
      await expect(cards).toHaveCount(expectedCards.length);
      for (const [index, [message, role, filename]] of expectedCards.entries()) {
        const row = history.getByRole("listitem").filter({
          hasText: message,
          has: page.getByRole("img", { name: role, exact: true }),
        });
        await expect(row).not.toContainText(role);
        await expect(row.getByRole("img")).toHaveAttribute("src", `/games/coup/${filename}`);
        await expect(cards.nth(index)).toHaveAccessibleName(role);
      }
    }
    const [boardBox, playersBox, historyBox] = await Promise.all([board.boundingBox(), players.boundingBox(), history.boundingBox()]);
    expect(playersBox!.x).toBeGreaterThan(boardBox!.x + boardBox!.width);
    expect(historyBox!.x).toBe(playersBox!.x);
    expect(historyBox!.y).toBeGreaterThan(playersBox!.y);
    await openMatchOptions(page);
    await page.getByRole("button", { name: "Esconder barra lateral", exact: true }).click();
    await closeMatchOptions(page);
    const layout = page.locator("[data-game-table-layout]");
    const table = layout.locator("[data-game-table-content]");
    const edge = await page.evaluate(() => document.documentElement.clientWidth);
    const left = (panel: Locator) => panel.evaluate(element => Math.round(element.getBoundingClientRect().left));
    const hiddenLeft = Math.round(edge - 24);
    const openLeft = Math.round(historyBox!.x);
    const tableWidth = (await layout.boundingBox())!.width;
    await expect.poll(async () => (await table.boundingBox())!.width).toBeCloseTo(tableWidth, 0);
    await expect.poll(() => left(players)).toBe(hiddenLeft);
    await expect.poll(() => left(history)).toBe(hiddenLeft);

    const reveal = async (panel: Locator) => {
      const box = (await panel.boundingBox())!;
      if (isMobile) await page.touchscreen.tap(edge - 12, box.y + 12);
      else await page.mouse.move(edge - 12, box.y + 12);
    };
    await reveal(players);
    await expect.poll(() => left(players)).toBe(openLeft);
    await expect.poll(() => left(history)).toBe(hiddenLeft);
    await reveal(history);
    await expect.poll(() => left(history)).toBe(openLeft);
    await expect.poll(() => left(players)).toBe(hiddenLeft);
    expect((await table.boundingBox())!.width).toBe(tableWidth);
    if (isMobile) await page.getByRole("banner").tap({ position: { x: 1, y: 1 } });
    else await page.mouse.move(historyBox!.x - 20, historyBox!.y + 12);
    await expect.poll(() => left(history)).toBe(hiddenLeft);
    await openMatchOptions(page);
    await page.getByRole("button", { name: "Mostrar barra lateral", exact: true }).click();
    await expect(players).toBeVisible();
    await expect(history).toBeVisible();
    if (moduleId === "coup") {
      const rules = page.getByRole("button", { name: "Como jogar", exact: true });
      await expect(rules).toHaveText("Como jogar");
      await rules.click();
      const rulesDialog = page.getByRole("dialog", { name: "Como jogar Coup" });
      await expect(rulesDialog).toBeVisible();
      await rulesDialog.getByRole("button", { name: "Fechar", exact: true }).click();
    }
    await closeMatchOptions(page);

    const choices = board.getByRole("form", { name: "Ações da partida" });
    const ownHand = board.getByRole("region", { name: "Sua mão" });
    let expectedKey = projection.choices[0].key;
    let text: string | undefined;
    if (moduleId === "dixit") {
      const card = choices.getByRole("button", { name: /Contar com esta imagem/ }).first();
      await expect(card).toBeDisabled();
      text = "Entre dois mundos";
      await choices.getByLabel("Sua pista").fill(text);
      await expect(card.getByRole("img", { name: /ilustração indisponível/ })).toBeVisible();
      await card.click();
    } else if (moduleId === "coup") {
      const seats = board.getByRole("list", { name: "Assentos da mesa" });
      await expect(seats.getByRole("img", { name: "Oculta", exact: true })).toHaveCount(2);
      const deck = board.getByRole("img", { name: "Baralho", exact: true });
      const deckArt = deck.locator("img");
      const firstCard = ownHand.locator("[data-coup-hidden]").first();
      const faceArt = firstCard.locator("img").first();
      await expect(deckArt).toHaveAttribute("src", "/games/coup/card.webp");
      await expect(faceArt).toHaveAttribute("src", /^\/games\/coup\/(assassino|capitao|condessa|duque|embaixador)\.webp$/);
      for (const art of [deckArt, faceArt]) {
        await expect.poll(() => art.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      }
      for (const card of [deck, firstCard, seats.getByRole("img", { name: "Oculta", exact: true }).first()]) {
        await expect(card).toHaveCSS("overflow", "hidden");
        await expect(card).not.toHaveCSS("border-radius", "0px");
        const radius = await card.evaluate(element => getComputedStyle(element).borderRadius);
        const faces = card.locator("[data-coup-flip] > span");
        await expect(faces).toHaveCount(card === firstCard ? 2 : 1);
        for (const face of await faces.all()) {
          await expect(face).toHaveCSS("border-radius", radius);
          expect(await face.evaluate(element => getComputedStyle(element, "::after").borderTopWidth)).toBe("1px");
        }
      }
      await expect(deck).toHaveText(/11$/);
      await expect(firstCard).toBeVisible();
      const roleActions: Record<string, string> = { Duque: "tax", Capitão: "steal", Embaixador: "exchange", Assassino: "kill" };
      const available = new Set(projection.choices.map(choice => choice.key.split("@", 1)[0].split(":")[0]));
      await expect(ownHand.getByRole("button")).toHaveCount(projection.coup!.ownHand.filter(card => available.has(roleActions[coupCardRole(card)] ?? "")).length);
      const guide = board.getByRole("region", { name: "Ações do turno" });
      const bar = board.locator("[data-game-actions]");
      await expect(guide.getByRole("listitem")).toHaveCount(7);
      const badges = guide.locator('[data-slot="badge"]');
      await expect(badges.getByText("Condessa", { exact: true })).toBeVisible();
      await expect(guide.getByRole("button", { name: /^Renda/ })).toBeEnabled();
      await expect(guide.getByRole("button", { name: /^Golpe/ })).toBeDisabled();
      await expect(bar).toHaveCSS("position", "fixed");
      await guide.getByRole("button", { name: /^Roubar/ }).click();
      await expect(bar.getByRole("group", { name: "Alvos disponíveis" })).toHaveCount(0);
      expectedKey = "steal:1";
    } else {
      await choices.getByRole("button", { name: projection.choices[0].label, exact: true }).first().click();
    }
    await expect.poll(() => gameCommands[0]).toEqual({
      type: "social-choice", game: moduleId, seat, key: expectedKey, ...(text ? { text } : {}),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const [mobileBoard, mobilePlayers] = await Promise.all([board.boundingBox(), players.boundingBox()]);
    expect(mobilePlayers!.y).toBeGreaterThanOrEqual(mobileBoard!.y + mobileBoard!.height);
    expect(mobilePlayers!.x).toBeCloseTo(mobileBoard!.x, -1);

    if (moduleId === "coup") {
      const bar = board.locator("[data-game-actions]");
      await expect(bar.getByRole("link", { name: "Ver ações" })).toBeVisible();
      const move = (seat: number, key: string) => {
        const choice = socialViewSchema.parse(driver.projectFor(state, seat)).choices.find(choice => choice.key.split("@", 1)[0] === key);
        state = driver.apply(state, { type: "social-choice", game: moduleId, seat, key: choice!.key });
      };
      move(0, "income");
      move(1, "tax");
      const challenge = socialViewSchema.parse(driver.projectFor(state, seat));
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 4, state: challenge });
      await page.reload();
      await expect(bar.getByRole("status")).toHaveText("B Bot 1 quer cobrar imposto.");
      await expect(bar.getByRole("timer", { name: "Tempo restante" })).toBeVisible();
      await expect(bar.getByRole("button", { name: /^Eu duvido/ }).locator('[data-slot="badge"]')).toHaveText("Duque");
      await expect(board.getByRole("region", { name: "Ações do turno" }).getByRole("listitem")).toHaveCount(7);
      await bar.getByRole("button", { name: "Eu permito", exact: true }).click();
      await expect.poll(() => gameCommands[1]).toEqual({ type: "social-choice", game: "coup", seat, key: challenge.choices.find(choice => choice.key.startsWith("pass@"))!.key });
      move(0, "pass");
      for (let turn = 0; turn < 2; turn++) {
        move(0, "income");
        move(1, "income");
      }
      move(0, "income");
      move(1, "coup:0");
      const loss = socialViewSchema.parse(driver.projectFor(state, seat));
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 8, state: loss });
      await page.reload();
      await expect(bar.getByRole("status")).toHaveText("Qual carta você vai perder?");
      await ownHand.getByRole("button").nth(1).click();
      await expect.poll(() => gameCommands[2]).toEqual({ type: "social-choice", game: "coup", seat, key: "card:1" });

      state = driver.replace(driver.create({ setup, options }, "Ana"), 1);
      move(0, "income");
      move(1, "steal:0");
      const block = socialViewSchema.parse(driver.projectFor(state, seat));
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 9, state: block });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      const status = bar.getByRole("status");
      const captain = bar.getByRole("button", { name: /Eu bloqueio com Capitão/ });
      const ambassador = bar.getByRole("button", { name: /Eu bloqueio com Embaixador/ });
      await expect(status).toHaveText("B Bot 1 quer roubar de você.");
      await expect(status.locator('[data-slot="avatar-fallback"]')).toBeVisible();
      const opponent = board.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem")
        .filter({ has: page.getByText("Bot 1", { exact: true }) });
      const declaration = opponent.getByText("Eu vou roubar de Ana", { exact: true });
      await expect(declaration).toBeVisible();
      expect((await declaration.boundingBox())!.y).toBeLessThan((await opponent.getByText("Bot 1", { exact: true }).boundingBox())!.y);
      await expect(bar.getByRole("button", { name: "Eu permito", exact: true })).toBeEnabled();
      await expect(bar.getByRole("button", { name: "Eu duvido que você tenha um Capitão!", exact: true })).toBeEnabled();
      await expect(captain).toBeEnabled();
      await expect(ambassador).toBeEnabled();
      await expect(captain.locator('[data-slot="badge"]')).toHaveClass(/\bbg-secondary\b/);
      await expect(ambassador.locator('[data-slot="badge"]')).toHaveClass(/\bbg-tertiary\b/);
      const [statusBox, ambassadorBox] = await Promise.all([status.boundingBox(), ambassador.boundingBox()]);
      expect(statusBox!.x + statusBox!.width).toBeLessThan(ambassadorBox!.x);
      expect(statusBox!.y + statusBox!.height / 2).toBeCloseTo(ambassadorBox!.y + ambassadorBox!.height / 2);
      await page.setViewportSize({ width: 390, height: 844 });
      await ambassador.click();
      await expect.poll(() => gameCommands[3]).toEqual({ type: "social-choice", game: "coup", seat, key: block.choices.find(choice => choice.key.startsWith("block:Embaixador@"))!.key });
      move(0, "block:Embaixador");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 10, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: false });
      const blocked = ownHand.getByText("Eu bloqueio com");
      await expect(blocked).toBeVisible();
      await expect(blocked.locator('[data-slot="badge"]')).toHaveClass(/\bbg-tertiary\b/);
      await expect(ownHand.getByText("Eu permito", { exact: true })).toHaveCount(0);
      move(1, "pass");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 11, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: false });
      const acceptance = opponent.getByText("Eu aceito o bloqueio", { exact: true });
      await expect(status).toHaveText("Sua vez. Qual é a jogada?");
      await expect(acceptance).toBeVisible();
      await expect(acceptance).toHaveCount(0);
      await expect(declaration).toHaveCount(0);
      await expect(blocked).toHaveCount(0);
      await expect(history).toContainText("Bot 1 permitiu o bloqueio de Ana.");
      await expect(history).toContainText("O bloqueio de Ana contra Bot 1 valeu.");
      const defense = history.getByRole("listitem").filter({ hasText: "Ana se defendeu de Bot 1 com" });
      await expect(defense.getByRole("img", { name: "Embaixador", exact: true })).toBeVisible();

      move(0, "income");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 12, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: false });
      const income = ownHand.getByText("Eu pego 1 moeda", { exact: true });
      await expect(income).toBeVisible();
      await expect(income).toHaveCount(0);
      await page.reload();
      await expect(status).toHaveText("Vez de B Bot 1");
      await expect(status.locator('[data-slot="avatar-fallback"]')).toBeVisible();
      await expect(income).toHaveCount(0);

      state = driver.parse({ ...(state as object), hands: [
        [{ role: "Condessa", variant: 4 }, "Capitão"], [{ role: "Duque", variant: 2 }, "Assassino"],
      ] });
      move(1, "tax");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 13, options: { ...loveRoom!.options, variantCards: true }, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: true });
      await expect(bar.getByRole("button", { name: /^Eu duvido/ })).toBeEnabled();
      const ownVariant = ownHand.locator("[data-coup-hidden]").first().locator("img").first();
      await expect(ownVariant).toHaveAttribute("src", "/games/coup/condessa-4.webp");
      await expect(opponent.locator('img[src*="duque-2"]')).toHaveCount(0);
      await expect(history.getByRole("listitem").filter({ hasText: "Bot 1 cobrou Imposto como" }).getByRole("img", { name: "Duque", exact: true })).toHaveAttribute("src", "/games/coup/duque-none.webp");
      move(0, "challenge");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 14, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: true });
      await expect(status).toHaveText("Bot 1 precisa responder ao desafio.");
      const actionChallenge = history.getByRole("listitem").filter({ hasText: "Ana duvidou da ação de Bot 1." });
      await expect(actionChallenge).toBeVisible();
      await expect(actionChallenge.getByRole("img")).toHaveCount(0);
      const doubt = ownHand.getByText("Eu duvido que você tenha um Duque!", { exact: true });
      await expect(doubt).toBeVisible();
      await expect(doubt.locator('[data-slot="badge"]')).toHaveClass(/\bbg-quaternary\b/);
      move(1, "prove:0");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 15, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: true });
      const proof = board.locator("[data-coup-proof]");
      await expect(proof).toBeVisible();
      await expect(proof.locator("img").first()).toHaveAttribute("src", "/games/coup/duque-2.webp");
      await expect(proof).toBeHidden();
      await expect(opponent.getByRole("img", { name: "Oculta", exact: true })).toHaveCount(2);
      const proofEntry = history.getByRole("listitem").filter({ hasText: /^Bot 1 venceu o desafio de Ana e trocou a carta$/ });
      await expect(proofEntry.getByRole("img", { name: "Duque", exact: true })).toHaveAttribute("src", "/games/coup/duque-2.webp");

      for (const pair of [ownHand.getByRole("button"), opponent.getByRole("img", { name: "Oculta", exact: true })]) {
        await expect(pair).toHaveCount(2);
        const [first, second] = await Promise.all([pair.first().boundingBox(), pair.last().boundingBox()]);
        expect(second!.x).toBeGreaterThan(first!.x);
        expect(second!.x).toBeLessThan(first!.x + first!.width);
      }
      await expect(bar.getByRole("button", { name: "Eu perco Condessa" })).toBeEnabled();
      await ownHand.getByRole("button", { name: "Condessa", exact: true }).click();
      await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "social-choice", game: "coup", seat, key: "card:0" });
      move(0, "card:0");
      loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 16, state: driver.projectFor(state, seat) });
      sockets.emit("room", { room: loveRoom, frames: [], reset: false });
      await expect(history.getByRole("listitem").filter({ hasText: "Ana perdeu uma influência" }).getByRole("img", { name: "Condessa", exact: true })).toHaveAttribute("src", "/games/coup/condessa-4.webp");
      const lost = ownHand.getByRole("img", { name: "Condessa · Influência perdida", exact: true });
      const remaining = ownHand.getByRole("button", { name: "Capitão · Roubar", exact: true });
      const lossMarker = lost.locator("[data-coup-loss-marker]");
      await expect(lossMarker).toHaveCSS("opacity", "1");
      const lostArt = lost.locator("img").first();
      await expect(lostArt).toHaveAttribute("src", "/games/coup/condessa-4.webp");
      await expect(lostArt).toHaveCSS("filter", "none");
      await expect(remaining).toBeEnabled();
      await expect.poll(async () => {
        const [active, revealed] = await Promise.all([remaining.boundingBox(), lost.boundingBox()]);
        return active && revealed ? revealed.x - (active.x + active.width) : 0;
      }).toBeGreaterThanOrEqual(7);
      await page.reload();
      await expect(lossMarker).toBeVisible();
      await expect(lostArt).toHaveCSS("filter", "none");
    }
  });
}

test("Coup: histórico preserva variantes reveladas e usa arte neutra nas declarações", async ({ page }) => {
  const driver = gameDriver("coup");
  const setup = [{ name: "Ana", kind: "human" as const }, { name: "Bot 1", kind: "human" as const }];
  upcoming = { ...game, moduleId: "coup", slug: "coup", name: "Coup" };
  for (const variantCards of [false, true]) {
    const options = { ...gameDefinitions.coup.defaults, variantCards };
    const state = socialViewSchema.parse(driver.projectFor(driver.create({ setup, options }, "Ana"), 0));
    state.log = [
      "Ana declarou a ação Imposto.",
      `Bot 1 perdeu uma influência: Capitão · variante ${variantCards ? 4 : 1}.`,
      `Ana venceu o desafio de Bot 1 e trocou a carta que mostrou: Duque · variante ${variantCards ? 2 : 1}.`,
    ];
    loveRoom = gameRoomSchema.parse({
      id: matchId, code: "ABCDEF654321", game: "coup", rulesVersion: driver.rulesVersion, version: 2,
      capacity: 2, options, hostId: id, development: true, status: "playing", bots: 1,
      participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }], state,
    });
    await page.goto("/jogos/coup?partida=ABCDEF654321");
    const history = page.getByRole("complementary", { name: "Histórico da partida" });
    for (const [message, role, art] of [
      ["Ana cobrou Imposto como", "Duque", variantCards ? "duque-none" : "duque"],
      ["Bot 1 perdeu uma influência", "Capitão", variantCards ? "capitao-4" : "capitao"],
      ["Ana venceu o desafio de Bot 1 e trocou a carta", "Duque", variantCards ? "duque-2" : "duque"],
    ]) {
      const image = history.getByRole("listitem").filter({ hasText: message }).getByRole("img", { name: role, exact: true });
      await expect(image).toHaveAttribute("src", `/games/coup/${art}.webp`);
      await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    await expect(history).not.toContainText("variante");
  }
});

test("Coup: exibe descrições completas e preserva o painel reduzido", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto"].map(name => ({ name, kind: "human" as const }));
  const state = driver.create({ setup, options }, "Ana");
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: 2, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(state, 0),
  });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const table = page.getByRole("region", { name: "Mesa de influências" });
  const guide = table.getByRole("region", { name: "Ações do turno" });
  const title = guide.getByRole("heading", { name: "Ações do turno", exact: true });
  const seats = table.getByRole("list", { name: "Assentos da mesa" });
  const steal = guide.getByRole("button", { name: "Roubar", exact: true });
  const icon = steal.locator("svg");
  const hotkey = steal.locator("kbd");
  const description = steal.getByText(/Roube até 2 moedas/);
  const coup = guide.getByRole("button", { name: "Golpe", exact: true });
  const coupDescription = coup.getByText(/Pague 7 moedas/);
  if (isMobile) {
    await expect(guide.getByRole("button", { name: "Reduzir ações do turno" })).toBeHidden();
    for (const actionDescription of [description, coupDescription]) {
      await actionDescription.scrollIntoViewIfNeeded();
      await expect(actionDescription).toBeInViewport({ ratio: 1 });
    }
    return;
  }

  const bar = table.locator("[data-game-actions]");
  const felt = table.locator("[data-coup-play-area]");
  // A barra fixa acompanha o meio da mesa, não o meio da tela.
  const barGapToFelt = async () => {
    const [barBox, feltBox] = await Promise.all([bar.locator("[data-game-action-panel]").boundingBox(), felt.boundingBox()]);
    return Math.abs(barBox!.x + barBox!.width / 2 - feltBox!.x - feltBox!.width / 2);
  };
  await expect.poll(barGapToFelt).toBeLessThan(2);
  await expect(description).toBeInViewport({ ratio: 1 });
  await expect(hotkey).toHaveText("R");
  await expect(hotkey).toBeInViewport();
  const fullCard = (await steal.boundingBox())!;
  const iconPosition = await icon.boundingBox();
  const titlePosition = (await title.boundingBox())!;
  const rows = await guide.getByRole("listitem").all();
  const rowPositions = () => Promise.all(rows.map(async row => {
    const { y, height } = (await row.boundingBox())!;
    return { y, height };
  }));
  const fullRows = await rowPositions();
  const originalTable = await seats.getByRole("listitem").first().boundingBox();
  await guide.getByRole("button", { name: "Reduzir ações do turno" }).click();
  const toggle = guide.getByRole("button", { name: "Expandir ações do turno" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(title).toBeInViewport();
  expect(await title.boundingBox()).toEqual(titlePosition);
  const togglePosition = (await toggle.boundingBox())!;
  expect(togglePosition.x + togglePosition.width).toBeLessThan(titlePosition.x);
  await expect(description).not.toBeInViewport();
  await expect(hotkey).not.toBeInViewport();
  expect((await steal.boundingBox())!.width).toBeLessThan(fullCard.width);
  expect(await icon.boundingBox()).toEqual(iconPosition);
  expect(await rowPositions()).toEqual(fullRows);
  const widerTable = await seats.getByRole("listitem").first().boundingBox();
  expect(widerTable!.width).toBeGreaterThan(originalTable!.width);
  await expect.poll(barGapToFelt).toBeLessThan(2);

  await steal.hover();
  await expect(description).toBeInViewport({ ratio: 1 });
  await expect(steal.getByText("Embaixador", { exact: true })).toBeInViewport();
  await expect(hotkey).toBeInViewport();
  await expect(coupDescription).not.toBeInViewport();
  const revealed = (await steal.boundingBox())!;
  expect(revealed).toEqual(fullCard);
  expect(await icon.boundingBox()).toEqual(iconPosition);
  expect(await rowPositions()).toEqual(fullRows);
  await page.mouse.move(revealed.x + revealed.width - 8, revealed.y + revealed.height / 2);
  await expect(description).toBeInViewport({ ratio: 1 });
  expect(await seats.getByRole("listitem").first().boundingBox()).toEqual(widerTable);

  await expect(coup).toBeDisabled();
  await coup.hover();
  await expect(coupDescription).toBeInViewport({ ratio: 1 });
  await expect(description).not.toBeInViewport();
  await toggle.hover();
  await expect(coupDescription).not.toBeInViewport();
  await toggle.focus();
  await page.keyboard.press("Tab");
  const income = guide.getByRole("button", { name: "Renda", exact: true });
  await expect(income).toBeFocused();
  await expect(income.getByText(/Pegue 1 moeda/)).toBeInViewport();
  await toggle.click();
  await expect(description).toBeInViewport({ ratio: 1 });
  await expect(coupDescription).toBeInViewport({ ratio: 1 });
});

test("Coup: mantém barra lateral e ações do turno ocultas ao recarregar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto"].map(name => ({ name, kind: "human" as const }));
  const state = driver.create({ setup, options }, "Ana");
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: 2, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(state, 0),
  });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByRole("region", { name: "Mesa de influências" });
  const guide = board.getByRole("region", { name: "Ações do turno" });
  const optionsMenu = page.getByRole("menu", { name: "Opções da partida", exact: true });
  const sidebarToggle = (label: string) => optionsMenu.getByRole("button", { name: label, exact: true });
  await expect(guide.getByRole("button", { name: "Reduzir ações do turno" })).toHaveAttribute("aria-expanded", "true");
  await guide.getByRole("button", { name: "Reduzir ações do turno" }).click();
  await expect(guide.getByRole("button", { name: "Expandir ações do turno" })).toHaveAttribute("aria-expanded", "false");
  await openMatchOptions(page);
  await sidebarToggle("Esconder barra lateral").click();
  await expect(sidebarToggle("Mostrar barra lateral")).toHaveAttribute("aria-expanded", "false");
  await closeMatchOptions(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("croebet:coup:guide-reduced"))).toBe("true");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("croebet:game-sidebar:pinned"))).toBe("false");

  await page.reload();
  await expect(guide.getByRole("button", { name: "Expandir ações do turno" })).toHaveAttribute("aria-expanded", "false");
  await openMatchOptions(page);
  await expect(sidebarToggle("Mostrar barra lateral")).toHaveAttribute("aria-expanded", "false");
  await sidebarToggle("Mostrar barra lateral").click();
  await closeMatchOptions(page);
  await expect(guide.getByRole("button", { name: "Expandir ações do turno" })).toHaveAttribute("aria-expanded", "false");
});

test("Coup: escolhe entre alvos válidos e decide como responder ao desafio", async ({ page }) => {
  await page.route("**/avatar-fixture.svg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="pink"/></svg>',
  }));
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto", "Caio"].map(name => ({ name, kind: "human" as const }));
  let state = driver.parse({
    ...driver.create({ setup, options }, "Ana") as object,
    hands: [["Capitão", "Duque"], ["Condessa", "Assassino"], ["Embaixador", "Duque"]],
  });
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: 3, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(state, 0),
  });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByTestId("coup-table");
  const bar = board.locator("[data-game-actions]");
  const steal = board.getByRole("button", { name: /^Roubar/ });
  const tableSeats = board.getByRole("list", { name: "Assentos da mesa" });
  const sidebar = page.getByRole("region", { name: "Jogadores da mesa" });
  const cancel = bar.getByRole("button", { name: "Cancelar" });
  const activeHand = board.locator('[data-table-seat][aria-current="true"]');
  const activePlayer = sidebar.locator('[data-player-seat][aria-current="true"]');
  const expectTurn = async (seat: number) => {
    await expect(activeHand).toHaveAttribute("data-table-seat", String(seat));
    await expect(activePlayer).toHaveAttribute("data-player-seat", String(seat));
  };
  await steal.click();
  await expect(bar.getByRole("status")).toHaveText(/^Quem vai ser o alvo\? · Roubar/);
  await expect(bar.getByRole("button", { name: /Beto|Caio/ })).toHaveCount(0);
  await expect(sidebar.getByRole("button", { name: /^Escolher Ana/ })).toHaveCount(0);
  await expect(tableSeats.getByRole("button", { name: "Escolher Beto" })).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "Escolher Caio na lista de jogadores" })).toBeVisible();
  await cancel.click();
  await expect(tableSeats.getByRole("button", { name: "Escolher Beto" })).toHaveCount(0);
  expect(gameCommands).toHaveLength(0);

  await page.keyboard.press("r");
  await expect(cancel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cancel).toHaveCount(0);
  await steal.click();
  const caioAtTable = tableSeats.getByRole("listitem").filter({ hasText: "Caio" });
  const card = caioAtTable.getByRole("img", { name: "Oculta" }).first();
  await card.scrollIntoViewIfNeeded();
  const cardBox = (await card.boundingBox())!;
  await page.mouse.click(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await expect.poll(() => gameCommands[0]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "steal:2" });

  await page.reload();
  await steal.click();
  await sidebar.getByRole("button", { name: "Escolher Beto na lista de jogadores" }).click();
  await expect.poll(() => gameCommands[1]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "steal:1" });

  await page.reload();
  await bar.getByRole("button", { name: "Configurar barra de ações" }).click();
  const settings = page.getByRole("dialog", { name: "Barra de ações" });
  await settings.getByLabel("Roubar", { exact: true }).press("Shift+KeyR");
  await settings.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.reload();
  await expect(steal).toHaveAttribute("aria-keyshortcuts", "Shift+R");
  await page.keyboard.press("r");
  await expect(cancel).toHaveCount(0);
  await page.keyboard.press("Shift+KeyR");
  await expect(cancel).toBeVisible();
  await page.keyboard.type("cai");
  await expect(caioAtTable.locator("[data-target-preview]")).toHaveAttribute("data-target-preview", "true");
  await expect(sidebar.locator('[data-player-seat="2"]')).toHaveAttribute("data-target-preview", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => gameCommands[2]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "steal:2" });

  const singleTarget = driver.parse({ ...(state as object), coins: [2, 0, 2] });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, state: driver.projectFor(singleTarget, 0) });
  await page.reload();
  await expect(steal).toBeEnabled();
  await page.keyboard.press("Shift+KeyR");
  await expect.poll(() => gameCommands[3]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "steal:2" });
  await expect(cancel).toHaveCount(0);

  const move = (seat: number, key: string) => {
    const choice = socialViewSchema.parse(driver.projectFor(state, seat)).choices.find(choice => choice.key.split("@", 1)[0] === key);
    state = driver.apply(state, { type: "social-choice", game: gameId, seat, key: choice!.key });
  };
  move(0, "steal:2");
  const originalParticipants = loveRoom!.participants;
  const targetProjection = socialViewSchema.parse(driver.projectFor(state, 2));
  const deadline = targetProjection.deadline!;
  loveRoom = gameRoomSchema.parse({
    ...loveRoom, version: 3,
    participants: [{ ...originalParticipants[0], seat: 2, displayName: "Caio" }],
    state: targetProjection,
  });
  await page.clock.setFixedTime(new Date(deadline - 8_000));
  await page.reload();
  const timer = bar.getByRole("timer", { name: "Tempo restante" });
  await expect(timer).toHaveText("0:08");
  await expectTurn(0);
  await expect(bar.getByRole("button", { name: "Eu duvido que você tenha um Capitão!" })).toBeEnabled();
  await expect(bar.getByRole("button", { name: "Eu bloqueio com Embaixador" })).toBeEnabled();
  move(1, "pass");
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 4, state: driver.projectFor(state, 2) });
  await page.clock.setFixedTime(new Date(deadline - 3_000));
  await page.reload();
  await expect(bar.getByRole("button", { name: "Eu duvido que você tenha um Capitão!" })).toBeEnabled();
  await expect(timer).toHaveText("0:03");
  await expectTurn(0);
  // O relógio fixo congela o ticker do GSAP; libere o tempo real antes das animações de prova.
  await page.clock.setSystemTime(Date.now());

  move(2, "challenge");
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 5, participants: originalParticipants, state: driver.projectFor(state, 0) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  const prove = bar.getByRole("button", { name: "Eu mostro Capitão" });
  const hand = board.getByRole("region", { name: "Sua mão" });
  await expect(bar.getByRole("status")).toHaveText("C Caio desafiou você.");
  await expect(bar.getByRole("timer")).toHaveCount(0);
  await hand.getByRole("img", { name: "Capitão", exact: true }).click();
  expect(gameCommands).toHaveLength(4);
  await expect(bar.getByRole("button", { name: "Eu perco Capitão" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Eu perco Duque" })).toBeEnabled();
  await expect(prove).toHaveAttribute("aria-keyshortcuts", "P");
  await page.keyboard.press("p");
  await expect.poll(() => gameCommands[4]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "prove:0" });
  await bar.getByRole("button", { name: "Eu perco Duque" }).click();
  await expect.poll(() => gameCommands[5]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "card:1" });
  await hand.getByRole("button", { name: "Duque", exact: true }).click();
  await expect.poll(() => gameCommands[6]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "card:1" });

  state = driver.parse({ ...state as object, hands: [["Capitão"], ["Condessa", "Assassino"], ["Embaixador", "Duque"]],
    shown: [["Duque"], [], []] });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 6, state: driver.projectFor(state, 0) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(bar.getByRole("status")).toHaveText("Resolvendo o desafio de A Ana.");
  await expect(bar.getByRole("group", { name: "Respostas à jogada" })).toHaveCount(0);
  await hand.getByRole("img", { name: "Capitão", exact: true }).click();
  await page.keyboard.press("p");
  await page.keyboard.press("1");
  expect(gameCommands).toHaveLength(7);

  state = driver.apply(state, driver.automatic(state)!);
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 7, state: driver.projectFor(state, 0) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(page.getByText("Ana venceu o desafio de Caio e trocou a carta", { exact: true })).toBeVisible();
  await expectTurn(0);
  await expect(hand.getByRole("img", { name: "Duque · Influência perdida" })).toHaveCount(1);
  await expect(hand.locator("[data-coup-hidden]")).toHaveCount(1);

  state = driver.parse({ ...driver.create({ setup, options }, "Ana") as object, actor: 1, turn: 1, coins: [1, 7, 2],
    hands: [["Capitão"], ["Condessa", "Assassino"], ["Embaixador", "Duque"]], shown: [["Duque"], [], []] });
  move(1, "coup:0");
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 8, state: driver.projectFor(state, 0) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(bar.getByRole("status")).toHaveText("A Ana vai revelar a última influência.");
  await expectTurn(1);
  await expect(hand.getByRole("button")).toHaveCount(0);
  state = driver.apply(state, driver.automatic(state)!);
  loveRoom = gameRoomSchema.parse({
    ...loveRoom, version: 9, state: driver.projectFor(state, 0),
    participants: [...originalParticipants, { userId: matchId, username: "Caio", displayName: "Caio", avatarUrl: "/avatar-fixture.svg", seat: 2 }],
  });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(hand.getByRole("img", { name: "Capitão · Influência perdida" })).toBeVisible();
  await expect(bar.getByRole("status")).toHaveText("Vez de Caio");
  await expectTurn(2);
  await expect(bar.getByRole("status").locator('[data-slot="avatar-image"]')).toHaveAttribute("src", "/avatar-fixture.svg");
  expect(gameCommands).toHaveLength(7);

  state = driver.parse({ ...driver.create({ setup, options }, "Ana") as object,
    hands: [["Capitão", "Duque"], ["Condessa", "Assassino"], ["Embaixador", "Duque"]] });
  move(0, "steal:2");
  move(2, "block:Embaixador");
  move(1, "challenge");
  move(0, "prove:0");
  move(1, "card:0");
  move(0, "challenge");
  loveRoom = gameRoomSchema.parse({
    ...loveRoom, version: 10,
    participants: [{ ...originalParticipants[0], seat: 2, displayName: "Caio" }],
    state: driver.projectFor(state, 2),
  });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(bar.getByRole("status")).toHaveText("A Ana desafiou você.");
  await expectTurn(0);
  await expect(bar.getByRole("button", { name: "Eu mostro Embaixador" })).toBeEnabled();
  await expect(bar.getByRole("button", { name: "Eu perco Embaixador" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Eu perco Duque" })).toBeEnabled();

  // Duas cópias do papel contestado não podem ser comprovadas automaticamente: isso entregaria a mão.
  state = driver.parse({ ...driver.create({ setup, options }, "Ana") as object,
    hands: [["Embaixador", "Embaixador"], ["Condessa", "Assassino"], ["Duque", "Duque"]] });
  move(0, "exchange");
  move(1, "challenge");
  expect(driver.automatic(state)).toBeNull();
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 11, state: driver.projectFor(state, 0) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(bar.getByRole("status")).toHaveText("B Beto desafiou você.");
  await expect(bar.getByRole("button", { name: "Eu mostro Embaixador" })).toBeEnabled();
  await expect(bar.getByRole("button", { name: "Eu perco Embaixador" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Eu mostro Embaixador" }).click();
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "prove:0" });
});

test("Coup: declara a ação ao clicar na própria influência", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto", "Caio"].map(name => ({ name, kind: "human" as const }));
  const deal = (hands: string[][], extra: Record<string, unknown> = {}) => driver.parse({
    ...driver.create({ setup, options }, "Ana") as object, hands, ...extra,
  });
  let state = deal([["Duque", "Capitão"], ["Condessa", "Assassino"], ["Embaixador", "Duque"]]);
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: 3, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(state, 0),
  });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByTestId("coup-table");
  const bar = board.locator("[data-game-actions]");
  const hand = board.getByRole("region", { name: "Sua mão" });
  const seats = board.getByRole("list", { name: "Assentos da mesa" });
  const duque = hand.getByRole("button", { name: "Duque · Imposto", exact: true });
  const capitao = hand.getByRole("button", { name: "Capitão · Roubar", exact: true });
  const localSeat = hand.getByRole("group", { name: "Jogador Ana" });
  const nextSeat = seats.getByRole("group", { name: "Jogador Beto" });
  await expect(localSeat).toHaveAttribute("aria-current", "true");
  await expect(localSeat).toHaveCSS("box-shadow", /0px 0px 0px 2px/);
  await expect(localSeat.locator('[data-slot="avatar"]')).not.toHaveClass(/\bring-brand\b/);
  await expect(nextSeat).toHaveCSS("box-shadow", "none");
  await expect(duque).toBeEnabled();
  await expect(duque).toHaveAttribute("aria-keyshortcuts", "I");
  await expect(capitao).toHaveAttribute("aria-keyshortcuts", "R");

  const refresh = Promise.withResolvers<void>();
  await page.route(`**/api/v1/matches/${code}`, async route => {
    await refresh.promise;
    await route.fallback();
  }, { times: 1 });
  try {
    await duque.click();
    await expect.poll(() => gameCommands[0]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "tax" });
    await expect(duque).toBeDisabled();
    await expect(duque).toHaveCSS("opacity", "1");
    await expect(capitao).toHaveCSS("opacity", "1");
  } finally {
    refresh.resolve();
  }
  await expect(capitao).toBeEnabled();

  const rest = (await capitao.boundingBox())!;
  await capitao.click();
  await expect(capitao).toHaveAttribute("aria-pressed", "true");
  expect(rest.y - (await capitao.boundingBox())!.y).toBeCloseTo(rest.height / 6, 0);
  await expect(bar.getByRole("status")).toHaveText(/^Quem vai ser o alvo\? · Roubar/);
  expect(gameCommands).toHaveLength(1);
  await seats.getByRole("button", { name: "Escolher Caio" }).click();
  await expect.poll(() => gameCommands[1]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "steal:2" });
  await expect(bar.getByRole("status")).toHaveText("Sua vez. Qual é a jogada?");

  state = deal([["Assassino", "Condessa"], ["Duque", "Capitão"], ["Embaixador", "Duque"]]);
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 3, state: driver.projectFor(state, 0) });
  await page.reload();
  await expect(hand.getByRole("button")).toHaveCount(0);
  await hand.getByRole("img", { name: "Assassino", exact: true }).click();
  await expect(bar.getByRole("status")).toHaveText("Sua vez. Qual é a jogada?");
  expect(gameCommands).toHaveLength(2);

  state = deal([["Assassino", "Condessa"], ["Duque", "Capitão"], ["Embaixador", "Duque"]], { coins: [3, 2, 2] });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 4, state: driver.projectFor(state, 0) });
  await page.reload();
  await hand.getByRole("button", { name: "Assassino · Assassinar", exact: true }).click();
  await expect(bar.getByRole("status")).toHaveText(/^Quem vai ser o alvo\? · Assassinar/);

  state = deal([["Assassino", "Condessa"], ["Duque", "Capitão"], ["Embaixador", "Duque"]], { turn: 1 });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 5, state: driver.projectFor(state, 0) });
  await page.reload();
  await expect(nextSeat).toHaveAttribute("aria-current", "true");
  await expect(nextSeat).toHaveCSS("box-shadow", /0px 0px 0px 2px/);
  await expect(nextSeat.locator('[data-slot="avatar"]')).not.toHaveClass(/\bring-brand\b/);
  await expect(localSeat).toHaveCSS("box-shadow", "none");
});

for (const entryAmount of [0, 5]) test(`Coup público: uma conta comum cria, inicia e retoma a mesa ${entryAmount ? "com Croins" : "gratuita"}`, async ({ page }) => {
  sessionRole = "user";
  const code = "ABCDEF654321";
  const gameId = "coup";
  let creation: Record<string, unknown> | undefined;
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  createRequest = input => {
    creation = input;
    loveRoom = lobbySchema.parse({
      game: gameId, id: matchId, code, rulesVersion: 1,
      version: 1, status: "lobby", state: null, hostId: id, onlineUserIds: [id, matchId],
      participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 },
        { userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, seat: 1 }],
      options: input.options, capacity: input.capacity, development: input.development, bots: input.bots, onlyBots: input.onlyBots,
      entryAmount: input.entryAmount, confirmedUserIds: input.entryAmount ? [id, matchId] : [],
    });
    return loveRoom;
  };
  await page.goto("/jogos");
  const coup = page.getByRole("link", { name: /Coup/ });
  await expect(coup).toBeVisible();
  await coup.click();
  const ranking = page.getByRole("list", { name: "Ranking de vitórias em Coup" });
  const leader = ranking.getByRole("listitem");
  await expect(leader.getByRole("link", { name: "Beto" })).toBeVisible();
  await expect(leader.getByText("2x", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Configurar sala" });
  const betting = dialog.getByRole("switch", { name: "Jogar apostando" });
  await expect(betting).not.toBeChecked();
  if (entryAmount) await betting.check();
  await expect(dialog.getByRole("combobox", { name: "Bots" })).toHaveCount(0);
  await expect(lobbyCapacity(dialog)).toHaveText("2");
  await dialog.getByRole("button", { name: "Criar sala" }).click();
  await expect.poll(() => creation).toMatchObject({ game: gameId, bots: 0, entryAmount });
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  const board = page.getByTestId("coup-table");
  await expect(board).toBeVisible();
  if (entryAmount) await expect(page.getByText("Pote: 10 Croins", { exact: true }).first()).toBeVisible();
  await expect(page).toHaveURL(`/jogos/coup?partida=${code}`);
  await page.reload();
  await expect(board.getByRole("button", { name: "Renda", exact: true })).toBeEnabled();
  await board.getByRole("button", { name: "Renda", exact: true }).click();
  await expect.poll(() => gameCommands.at(-1)).toMatchObject({ type: "social-choice", game: gameId, key: "income" });
});

test("Coup: cria sala pública com cartas variantes e tempo de reação configurado", async ({ page }) => {
  const gameId = "coup";
  const code = "ABCDEF654321";
  let creation: Record<string, unknown> | undefined;
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  createRequest = input => {
    creation = input;
    loveRoom = lobbySchema.parse({
      game: gameId, id: matchId, code, rulesVersion: gameDriver(gameId).rulesVersion,
      version: 1, status: "lobby", state: null, hostId: id, participants: [],
      options: input.options, capacity: input.capacity, development: input.development, bots: input.bots, onlyBots: input.onlyBots,
    });
    return loveRoom;
  };
  await page.goto(`/jogos/${gameId}`);
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Configurar sala" });
  const reaction = dialog.getByRole("combobox", { name: "Tempo de reação" });
  await expect(reaction.getByRole("option")).toHaveText(["10 s", "15 s", "20 s", "30 s"]);
  await expect(reaction).toHaveValue("15");
  await reaction.selectOption("30");
  const variants = dialog.getByRole("switch", { name: "Cartas variantes" });
  await expect(variants).not.toBeChecked();
  await variants.click();
  await expect(variants).toBeChecked();
  await setLobbyCapacity(dialog, 10);
  await expect(dialog.getByRole("button", { name: "Aumentar número de jogadores" })).toBeDisabled();
  await expect(dialog.getByRole("combobox", { name: "Bots" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Criar sala" }).click();
  await expect.poll(() => creation).toMatchObject({ game: gameId, capacity: 10, bots: 0, onlyBots: false, options: { reactionSeconds: "30", variantCards: true } });
});

test("Coup: um avanço do teste resolve a janela de reação dos bots", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = Array.from({ length: 10 }, (_, index) => ({ name: `Bot ${index + 1}`, kind: "normal" as const }));
  const initial = driver.create({ setup, options }, "Admin");
  let state = driver.apply(initial, { type: "social-choice", game: gameId, seat: 0, key: "aid" });
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: setup.length, options, hostId: id, development: true, status: "playing",
    bots: setup.length, onlyBots: true, participants: [], state: driver.project(state),
  });
  let steps = 0;
  await page.route(`**/api/v1/matches/${code}/test-playback`, route => route.fulfill({ json: { ok: true } }));
  await page.route(`**/api/v1/matches/${code}/test-step`, async route => {
    expect(route.request().postDataJSON().expectedVersion).toBe(2);
    const action = driver.automatic(state);
    expect(action?.type === "social-choice" && action.key).toBe("bot-reactions");
    state = driver.apply(state, action!);
    loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 3, state: driver.project(state) });
    steps++;
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto(`/jogos/${gameId}?partida=${code}`);
  await expect(page.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem")).toHaveCount(10);
  const status = page.getByTestId("coup-table").locator("[data-game-actions]").getByRole("status");
  await expect(status).toHaveText("B Bot 1 quer pedir ajuda externa. Aguardando respostas.");
  await openMatchOptions(page);
  await page.getByRole("button", { name: "Avançar jogada" }).click();
  await expect(status).toHaveText(/^(Vez de B Bot 2|B Bot (?:[2-9]|10) bloqueou com Duque\. Aguardando respostas\.)$/);
  expect(steps).toBe(1);
});

test("Coup: quem assiste vê um jogador em cada lado da mesa de quatro vagas", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };

  if (!test.info().project.use.isMobile) await page.setViewportSize({ width: 1900, height: 840 });
  const table = page.getByRole("region", { name: "Mesa de influências" });
  const deck = table.locator("[data-coup-deck]");
  const felt = table.locator("[data-coup-surface]");
  const seats = table.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem");

  for (const onlyBots of [true, false]) {
    const setup = Array.from({ length: 4 }, (_, seat) => ({
      name: `Jogador ${seat + 1}`, kind: onlyBots || seat !== 0 ? "normal" as const : "human" as const,
    }));
    const hostId = onlyBots ? id : matchId;
    const state = driver.create({ setup, options }, setup[0].name);
    const projection = socialViewSchema.parse(driver.project(state));
    projection.coup!.pending = { action: "Golpe", actor: 3, target: 1 };
    loveRoom = gameRoomSchema.parse({
      id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
      capacity: setup.length, options, hostId, development: onlyBots, status: "playing",
      bots: onlyBots ? 4 : 3, onlyBots,
      participants: onlyBots ? [] : [{ userId: hostId, username: "Jogador", displayName: setup[0].name, avatarUrl: null, seat: 0 }],
      state: projection,
    });

    await page.goto(`/jogos/${gameId}?partida=${code}`);
    await expect(seats).toHaveCount(4);
    await expect(table.getByRole("region", { name: "Sua mão" })).toHaveCount(0);
    const surface = (await felt.boundingBox())!;
    const deckBox = (await deck.boundingBox())!;
    const centerX = surface.x + surface.width / 2;
    const centerY = surface.y + surface.height / 2;
    const [left, top, right, bottom] = await Promise.all(
      (await seats.all()).map(seat => seat.locator("[data-coup-seat]").boundingBox().then(box => box!)),
    );
    expect(left.x + left.width).toBeLessThan(centerX);
    expect(right.x).toBeGreaterThan(centerX);
    for (const hand of [left, right]) {
      expect(hand.y).toBeLessThan(centerY);
      expect(hand.y + hand.height).toBeGreaterThan(centerY);
    }
    expect(top.y + top.height).toBeLessThan(centerY);
    expect(bottom.y).toBeGreaterThan(centerY);
    expect(top.x).toBeCloseTo(bottom.x, 0);
    if (!test.info().project.use.isMobile) {
      const speech = seats.nth(3).locator('[aria-live="polite"] > div');
      await expect(speech).toContainText("Eu dou um golpe");
      expect((await speech.boundingBox())!.y).toBeGreaterThan(deckBox.y + deckBox.height);
    }

    const playerSetup = [{ ...setup[0], kind: "human" as const }, ...setup.slice(1)];
    const playerState = driver.create({ setup: playerSetup, options }, setup[0].name);
    loveRoom = gameRoomSchema.parse({
      ...loveRoom, hostId: id, development: false, bots: 3, onlyBots: false,
      participants: [{ userId: id, username: "Admin", displayName: setup[0].name, avatarUrl: null, seat: 0 }],
      state: driver.projectFor(playerState, 0),
    });
    await page.goto(`/jogos/${gameId}?partida=${code}`);
    await expect(table.getByRole("region", { name: "Sua mão" })).toBeVisible();
    const playerSurface = (await felt.boundingBox())!;
    const playerDeck = (await deck.boundingBox())!;
    expect(playerSurface.y).toBeCloseTo(surface.y, 0);
    expect(playerSurface.height).toBeCloseTo(surface.height, 0);
    expect(playerDeck.y).toBeCloseTo(deckBox.y, 0);
  }
});

test("Coup: assentos contornam o tesouro e a mão fica acima das ações", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", moduleId: gameId, slug: gameId, name: "Coup" };
  for (const count of [2, 3, 4, 6]) {
    const setup = Array.from({ length: count }, (_, seat) => ({
      name: seat === 0 ? "Ana" : `Jogador com nome longo ${seat}`,
      kind: "human" as const,
    }));
    const state = driver.create({ setup, options }, "Ana");
    loveRoom = gameRoomSchema.parse({
      id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
      capacity: count, options, hostId: id, development: true, status: "playing", bots: 0,
      participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
      state: driver.projectFor(state, 0),
    });
    await page.goto(`/jogos/${gameId}?partida=${code}`);
    const table = page.getByRole("region", { name: "Mesa de influências" });
    const seats = table.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem");
    await expect(seats).toHaveCount(count - 1);

    for (const [width, height] of [[320, 667], [390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const hand = table.getByRole("region", { name: "Sua mão" });
      const [deck, treasury, player, actions, board] = (await Promise.all([
        table.getByRole("img", { name: "Baralho", exact: true }).boundingBox(),
        table.locator("[data-coup-treasury]").boundingBox(),
        hand.boundingBox(),
        table.locator("[data-game-action-panel]").boundingBox(),
        table.boundingBox(),
      ])).map(box => box!);
      expect(player.y + player.height).toBeLessThan(actions.y);
      expect(actions.y - player.y - player.height).toBeLessThan(12);
      expect(deck.y + deck.height).toBeLessThan(player.y);
      expect(treasury.x).toBeGreaterThan(deck.x + deck.width);
      await expect(hand.getByText("Ana", { exact: true })).toBeVisible();

      const surface = (await table.locator("[data-coup-surface]").boundingBox())!;
      const localCards = (await hand.locator("[data-coup-seat]").boundingBox())!;
      expect(surface.y + surface.height).toBeGreaterThan(localCards.y);
      expect(surface.y + surface.height).toBeLessThan(actions.y);
      if (width < 640) {
        expect(surface.height).toBeGreaterThan(surface.width * 1.5);
        expect((await hand.locator("[data-coup-hidden]").first().boundingBox())!.width).toBeGreaterThanOrEqual(56);
        expect((await seats.first().locator("[data-coup-hidden]").first().boundingBox())!.width).toBeGreaterThanOrEqual(38);
        await expect(table.getByRole("img", { name: "Baralho", exact: true })).toHaveText(/^\d+$/);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      } else {
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
      }

      const hands = await Promise.all(setup.map(async ({ name }, index) => {
        const seat = index === 0 ? hand : seats.nth(index - 1);
        const coins = seat.getByText("2 moedas", { exact: true });
        await expect(coins.locator("svg.lucide-coins")).toBeVisible();
        await expect(seat.locator('[data-slot="avatar"]')).toBeVisible();
        const label = (await seat.getByText(name, { exact: true }).boundingBox())!;
        const balance = (await coins.boundingBox())!;
        expect(label.x + label.width).toBeLessThan(balance.x);
        expect(label.y + label.height / 2).toBeCloseTo(balance.y + balance.height / 2, 0);
        const cards = (await seat.locator("[data-coup-seat]").boundingBox())!;
        expect(cards.x).toBeGreaterThanOrEqual(index === 0 ? 0 : board.x);
        expect(cards.x + cards.width).toBeLessThanOrEqual(index === 0 ? width : board.x + board.width);
        return cards;
      }));
      if (count > 2) {
        expect(hands[1].x + hands[1].width / 2).toBeLessThan(deck.x);
        expect(hands[count - 1].x + hands[count - 1].width / 2).toBeGreaterThan(treasury.x + treasury.width);
      }
      if (count === 4 && width === 1440) {
        expect(hands[1].y).toBeLessThan(deck.y);
        expect(hands[3].y).toBeLessThan(deck.y);
      }
      if (count === 6) {
        expect(hands[2].x).toBeGreaterThan(hands[1].x);
        expect(hands[4].x).toBeLessThan(hands[5].x);
      }
      expect(Math.max(...hands.slice(1).map(hand => hand.y + hand.height))).toBeLessThan(player.y);
      for (const [index, hand] of hands.entries()) {
        for (const other of [deck, treasury, ...hands.slice(index + 1)]) {
          const overlaps = hand.x < other.x + other.width && hand.x + hand.width > other.x
            && hand.y < other.y + other.height && hand.y + hand.height > other.y;
          expect(overlaps).toBe(false);
        }
      }
    }
  }
});

test("Coup: mesas de 7 a 10 pessoas preservam a mão local e permitem escolher o décimo alvo", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  const localWidths = new Map<string, number>();
  for (const count of [6, 7, 8, 9, 10]) {
    const setup = Array.from({ length: count }, (_, seat) => ({
      name: seat === 0 ? "Ana" : `Jogador ${seat + 1}`,
      kind: "human" as const,
    }));
    const state = driver.create({ setup, options }, "Ana");
    loveRoom = gameRoomSchema.parse({
      id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
      capacity: count, options, hostId: id, development: true, status: "playing", bots: 0,
      participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
      state: driver.projectFor(state, 0),
    });
    await page.goto(`/jogos/${gameId}?partida=${code}`);
    const seats = page.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem");
    const sidebar = page.getByRole("region", { name: "Jogadores da mesa" });
    await expect(seats).toHaveCount(count - 1);
    await expect(sidebar.getByRole("listitem")).toHaveCount(count);
    for (const [width, height] of [[320, 667], [390, 844], [1440, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const table = page.getByRole("region", { name: "Mesa de influências" });
      const hand = table.getByRole("region", { name: "Sua mão" });
      const localWidth = (await hand.locator("[data-coup-hidden]").first().boundingBox())!.width;
      if (count === 6) {
        localWidths.set(`${width}x${height}`, localWidth);
        continue;
      }
      expect(localWidth).toBeCloseTo(localWidths.get(`${width}x${height}`)!, 0);
      if (width < 640) {
        const surface = (await table.locator("[data-coup-surface]").boundingBox())!;
        expect(surface.height).toBeGreaterThan(surface.width * 1.5);
        expect(localWidth).toBeGreaterThanOrEqual(56);
        expect((await seats.first().locator("[data-coup-hidden]").first().boundingBox())!.width).toBeGreaterThanOrEqual(38);
      }
      const boxes = await Promise.all([
        ...(await seats.all()), hand, table.locator("[data-coup-deck]"), table.locator("[data-coup-treasury]"),
      ].map(locator => locator.boundingBox()));
      for (const [index, box] of boxes.entries()) {
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
        for (const other of boxes.slice(index + 1)) {
          expect(box!.x < other!.x + other!.width && box!.x + box!.width > other!.x
            && box!.y < other!.y + other!.height && box!.y + box!.height > other!.y).toBe(false);
        }
      }
      const overflow = await page.evaluate(() => ({
        horizontal: document.documentElement.scrollWidth - innerWidth,
        vertical: document.documentElement.scrollHeight - innerHeight,
      }));
      expect(overflow.horizontal).toBeLessThanOrEqual(1);
      if (width === 1440) {
        expect(overflow.vertical).toBeLessThanOrEqual(1);
        const center = (index: number) => boxes[index]!.x + boxes[index]!.width / 2;
        const leftTop = count <= 8 ? 2 : 3;
        const rightTop = count % 2 === 0 ? leftTop + 2 : leftTop + 1;
        expect(center(leftTop)).toBeGreaterThan(center(1));
        expect(center(rightTop)).toBeLessThan(center(count - 3));
        expect(center(0)).toBeGreaterThan(center(1));
        expect(center(count - 2)).toBeLessThan(center(count - 3));
        const opponentWidth = (await seats.first().locator("[data-coup-hidden]").first().boundingBox())!.width;
        expect(opponentWidth).toBeGreaterThanOrEqual(52);
      }
    }
  }

  const board = page.getByTestId("coup-table");
  const steal = board.getByRole("button", { name: /^Roubar/ });
  const tableTarget = board.getByRole("button", { name: "Escolher Jogador 10", exact: true });
  const sidebarTarget = page.getByRole("button", { name: "Escolher Jogador 10 na lista de jogadores" });
  for (const [index, confirm] of [
    () => tableTarget.click(),
    () => sidebarTarget.click(),
    async () => {
      await page.keyboard.type("10");
      await expect(board.locator("[data-target-query]")).toHaveText("#10 · J Jogador 10");
      await page.keyboard.press("Enter");
    },
  ].entries()) {
    await steal.click();
    await confirm();
    await expect.poll(() => gameCommands[index]).toEqual({ type: "social-choice", game: gameId, seat: 0, key: "steal:9" });
    await page.reload();
  }
});

test("Coup: balões de ação das mesas cheias mostram a frase completa", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const count = 8;
  const setup = Array.from({ length: count }, (_, seat) => ({
    name: seat === 0 ? "Ana" : `Bot ${seat}`,
    kind: "human" as const,
  }));
  const state = driver.create({ setup, options }, "Ana");
  const projection = socialViewSchema.parse(driver.projectFor(state, 0));
  projection.coup!.pending = { action: "Imposto", actor: 0, role: "Duque" };
  projection.coup!.lastPlay = {
    action: "Imposto", actor: 0, role: "Duque",
    reactions: [{ seat: 1, kind: "challenge" }, { seat: 4, kind: "challenge" }, { seat: 7, kind: "accept" }],
  };
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: count, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: projection,
  });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const table = page.getByRole("region", { name: "Mesa de influências" });
  const seats = table.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem");
  await expect(seats).toHaveCount(count - 1);
  const challenge = seats.nth(0).locator('[aria-live="polite"] > div');
  const declaration = table.getByRole("region", { name: "Sua mão" }).locator('[aria-live="polite"] > div');
  await expect(challenge).toContainText("Eu duvido que você tenha um Duque!");
  await expect(declaration).toContainText("Eu cobro imposto");
  const textIsWhole = async (locator: Locator) => locator.evaluate(node => ({
    scrollWidth: node.scrollWidth, clientWidth: node.clientWidth,
    scrollHeight: node.scrollHeight, clientHeight: node.clientHeight,
    left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right,
    top: node.getBoundingClientRect().top,
  }));
  for (const [width, height] of [[1440, 900], [1061, 617], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const locator of [challenge, declaration]) {
      const box = await textIsWhole(locator);
      // A frase e o papel reivindicado quebram a linha em vez de serem cortados.
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
      expect(box.scrollHeight).toBeLessThanOrEqual(box.clientHeight + 1);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width + 1);
    }
    // A fileira superior precisa de espaço acima para o balão não ficar sob o cabeçalho.
    if (width < 640) {
      const header = (await page.locator("header").first().boundingBox())!;
      expect((await textIsWhole(challenge)).top).toBeGreaterThanOrEqual(header.y + header.height - 1);
    }
  }
  await expect(challenge.getByText("Duque", { exact: true })).toBeVisible();
});

test("Coup: receber renda e pagar assassinato movimentam moedas do tesouro", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = [{ name: "Ana", kind: "human" as const }, { name: "Beto", kind: "human" as const }];
  let state = driver.parse({ ...driver.create({ setup, options }, "Ana") as object, coins: [2, 3] });
  upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: 2, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(state, 0),
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByRole("region", { name: "Mesa de influências" });
  const layer = board.locator("[data-coup-motion-layer]");
  const hand = board.getByRole("region", { name: "Sua mão" });
  const opponent = board.getByRole("list", { name: "Assentos da mesa" }).getByRole("listitem");
  const players = page.getByRole("region", { name: "Jogadores da mesa" });
  const ownRow = players.getByRole("listitem").filter({ hasText: "Ana" });
  const opponentRow = players.getByRole("listitem").filter({ hasText: "Beto" });
  const avatar = '[data-slot="avatar"]';
  const turnRing = /\bring-brand\b/;
  await expect(hand.locator(avatar)).toHaveClass(turnRing);
  await expect(ownRow.locator(avatar)).toHaveClass(turnRing);
  await expect(opponent.locator(avatar)).not.toHaveClass(turnRing);
  await expect(ownRow.getByText("2 moedas", { exact: true })).toHaveClass(/\btext-quaternary\b/);
  await expect(opponentRow.getByText("3 moedas", { exact: true })).toBeVisible();
  await expect(players).not.toContainText(/ocultas|reveladas|você/);
  await expect(hand.getByText("2 moedas", { exact: true })).toBeVisible();
  await expect.poll(() => roomWatches.some(watch => watch.code === code)).toBe(true);
  await layer.evaluate(element => {
    const observer = new MutationObserver(records => {
      const added = records.reduce((count, record) => count + record.addedNodes.length, 0);
      element.setAttribute("data-observed-coins", String(Number(element.getAttribute("data-observed-coins")) + added));
    });
    observer.observe(element, { childList: true });
  });
  function move(seat: number, key: string) {
    state = driver.apply(state, { type: "social-choice", game: gameId, seat, key });
    loveRoom = gameRoomSchema.parse({ ...loveRoom, version: loveRoom!.version + 1, state: driver.projectFor(state, 0) });
    sockets.emit("room", { room: loveRoom, frames: [], reset: false });
  }

  move(0, "income");
  await expect(hand.getByText("3 moedas", { exact: true })).toBeVisible();
  await expect(ownRow.getByText("3 moedas", { exact: true })).toBeVisible();
  await expect(hand.locator(avatar)).not.toHaveClass(turnRing);
  await expect(opponent.locator(avatar)).toHaveClass(turnRing);
  await expect(opponentRow.locator(avatar)).toHaveClass(turnRing);
  await expect(layer).toHaveAttribute("data-observed-coins", "1");
  await expect(layer.locator("img")).toHaveCount(0);

  move(1, "kill:0");
  await expect(opponent.getByText("0 moedas", { exact: true })).toBeVisible();
  await expect(opponentRow.getByText("0 moedas", { exact: true })).toBeVisible();
  await expect(layer).toHaveAttribute("data-observed-coins", "4");
  await expect(layer.locator("img")).toHaveCount(0);
});

test("Coup: disponibiliza a reação fora da fila durante a animação e ao reconectar", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto", "Caio", "Duda"].map(name => ({ name, kind: "human" as const }));
  let state = driver.parse({ ...driver.create({ setup, options }, "Ana") as object, coins: [2, 3, 2, 2] });
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 2,
    capacity: 4, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Duda", avatarUrl: null, seat: 3 }],
    state: driver.projectFor(state, 3),
  });
  const move = (seat: number, key: string) => {
    state = driver.apply(state, { type: "social-choice", game: gameId, seat, key });
    loveRoom = gameRoomSchema.parse({ ...loveRoom, version: loveRoom!.version + 1, state: driver.projectFor(state, 3) });
    sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  };
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByRole("region", { name: "Mesa de influências" });
  const response = "Eu duvido que você tenha um Assassino!";
  const challenge = board.getByRole("button", { name: response });
  await expect.poll(() => roomWatches.some(watch => watch.code === code)).toBe(true);
  await board.evaluate((element, label) => {
    const observer = new MutationObserver(() => {
      const enabled = Array.from(element.querySelectorAll("button")).some(button =>
        button.getAttribute("aria-label") === label && !button.disabled);
      if (!enabled) return;
      element.setAttribute("data-reaction-while-animating", String(element.hasAttribute("data-coup-animating")));
      observer.disconnect();
    });
    observer.observe(element, { attributes: true, childList: true, subtree: true });
  }, response);
  move(0, "income");
  await expect(board).toHaveAttribute("data-coup-animating", "");
  move(1, "kill:3");
  await expect(challenge).toBeEnabled();
  await expect(board).toHaveAttribute("data-reaction-while-animating", "true");

  const previousWatches = roomWatches.length;
  for (const socket of sockets.sockets.sockets.values()) socket.conn.close();
  move(2, "pass@2/claim");
  await expect.poll(() => roomWatches.length).toBeGreaterThan(previousWatches);
  await expect(challenge).toBeEnabled();
  await challenge.click();
  await expect.poll(() => gameCommands).toEqual([
    { type: "social-choice", game: gameId, seat: 3, key: "challenge@2/claim" },
  ]);
});

test("Coup: devolve as duas cartas da troca ao baralho com animação", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto"].map(name => ({ name, kind: "human" as const }));
  const initial = driver.parse({ ...driver.create({ setup, options }, "Ana") as object,
    hands: [["Assassino", "Embaixador"], ["Duque", "Capitão"]], deck: ["Condessa", "Capitão", "Duque"] });
  const claim = driver.apply(initial, { type: "social-choice", game: gameId, seat: 0, key: "exchange" });
  let state = driver.apply(claim, { type: "social-choice", game: gameId, seat: 1, key: "pass@1/claim" });
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 4,
    capacity: 2, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(state, 0),
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByRole("region", { name: "Mesa de influências" });
  const hand = board.getByRole("region", { name: "Sua mão" });
  const returning = board.locator("[data-coup-returning]");
  await expect.poll(() => roomWatches.some(watch => watch.code === code)).toBe(true);

  // As cartas da Troca formam um único grupo na mão, como as duas influências normais.
  const grouped = () => hand.locator("[data-coup-hidden]").evaluateAll(cards => {
    const boxes = cards.map(card => card.getBoundingClientRect());
    return boxes.length > 1 && boxes.every((box, index) => index === 0 || box.left < boxes[index - 1].left + boxes[index - 1].width);
  });
  await expect(hand.locator("[data-coup-hidden]")).toHaveCount(4);
  await expect.poll(grouped).toBe(true);

  for (const [role, art, slot, remaining] of [
    ["Assassino", "assassino", 0, 3],
    ["Duque", "duque", 2, 2],
  ] as const) {
    await hand.getByRole("button", { name: role, exact: true }).click();
    await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "social-choice", game: gameId, seat: 0, key: `card:${slot}` });
    state = driver.apply(state, { type: "social-choice", game: gameId, seat: 0, key: `card:${slot}` });
    loveRoom = gameRoomSchema.parse({ ...loveRoom, version: loveRoom!.version + 1, state: driver.projectFor(state, 0) });
    sockets.emit("room", { room: loveRoom, frames: [], reset: false });
    await expect(returning).toBeVisible();
    await expect(returning.locator("img").first()).toHaveAttribute("src", `/games/coup/${art}.webp`);
    await expect(board).toHaveAttribute("data-coup-animating", "");
    await expect(returning).toHaveCount(0);
    await expect(hand.locator("[data-coup-hidden]")).toHaveCount(remaining);
    await expect.poll(grouped).toBe(true);
  }
  await expect(board.locator("[data-game-actions]").getByRole("status")).toHaveText("Vez de B Beto");
});

test("Coup: agrupa as cartas da troca do adversário ao vivo e no replay, separadas da influência perdida", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto"].map(name => ({ name, kind: "human" as const }));
  const initial = driver.parse({ ...driver.create({ setup, options }, "Ana") as object,
    hands: [["Embaixador"], ["Duque", "Capitão"]], shown: [["Assassino"], []], deck: ["Condessa", "Capitão", "Duque"] });
  const claim = driver.apply(initial, { type: "social-choice", game: gameId, seat: 0, key: "exchange" });
  const exchange = driver.apply(claim, { type: "social-choice", game: gameId, seat: 1, key: "pass@1/claim" });
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 4,
    capacity: 2, options, hostId: id, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Beto", avatarUrl: null, seat: 1 }],
    state: driver.projectFor(exchange, 1),
  });
  const url = `/jogos/${gameId}?partida=${code}`;
  const hand = page.getByRole("region", { name: "Mesa de influências" }).locator('[data-coup-seat="0"]');
  const checkHand = async () => {
    await expect(hand.getByRole("img", { name: "Oculta", exact: true })).toHaveCount(3);
    await expect(hand.getByRole("img", { name: "Assassino · Influência perdida" })).toBeVisible();
    await expect.poll(() => hand.locator(":scope > [data-coup-hidden], :scope > [data-coup-revealed]").evaluateAll(cards => {
      const boxes = cards.map(card => card.getBoundingClientRect());
      return boxes.slice(1).map((box, index) => box.left - boxes[index].right < 0);
    })).toEqual([true, true, false]);
  };

  await page.goto(url);
  await expect(page.getByRole("region", { name: "Sua mão" })).toBeVisible();
  await checkHand();

  archivedReplay = gameReplaySchema.parse({
    match: { ...historyMatch, game: gameId, code, options, rulesVersion: driver.rulesVersion, frameCount: 1 },
    frames: [{ version: 4, action: { type: "step" }, state: driver.project(exchange) }],
    offset: 0, hasMore: false,
  });
  loveRoom = null;
  await page.goto(url);
  await expect(page.getByLabel("Controles de reprodução")).toBeVisible();
  await checkHand();
});

test("Coup: termina a animação de prova e a perda antes de abrir o resultado", async ({ page }) => {
  const gameId = "coup";
  const driver = gameDriver(gameId);
  const options = gameDefinitions[gameId].defaults;
  const code = "ABCDEF654321";
  const setup = ["Ana", "Beto"].map(name => ({ name, kind: "human" as const }));
  const initial = driver.parse({ ...driver.create({ setup, options }, "Ana") as object,
    hands: [["Capitão"], ["Duque"]], shown: [["Assassino"], ["Condessa"]] });
  const stealing = driver.apply(initial, { type: "social-choice", game: gameId, seat: 0, key: "steal:1" });
  const challenged = driver.apply(stealing, { type: "social-choice", game: gameId, seat: 1, key: "challenge@1/claim" });
  const proved = driver.apply(challenged, driver.automatic(challenged)!);
  const finished = driver.apply(proved, driver.automatic(proved)!);
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Coup" };
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: gameId, rulesVersion: driver.rulesVersion, version: 4,
    capacity: 2, options, hostId: id, development: true, status: "playing", bots: 0,
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state: driver.projectFor(challenged, 0),
  });
  const opened = loveRoom;
  const proofRoom = gameRoomSchema.parse({ ...opened, version: 5, state: driver.projectFor(proved, 0) });
  const finalRoom = gameRoomSchema.parse({ ...opened, version: 6, status: "finished", state: driver.projectFor(finished, 0) });
  function emit(room: typeof opened) {
    loveRoom = room;
    sockets.emit("room", { room, frames: [], reset: true });
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/jogos/${gameId}?partida=${code}`);
  const board = page.getByRole("region", { name: "Mesa de influências" });
  const proof = board.locator("[data-coup-proof]");
  const lost = board.getByRole("img", { name: "Duque · Influência perdida", exact: true });
  const result = page.getByRole("dialog");
  const resultButton = board.locator("[data-game-actions]").getByRole("button", { name: "Ver resultado", exact: true });
  await expect.poll(() => roomWatches.some(watch => watch.code === code)).toBe(true);
  emit(proofRoom);
  await expect(proof).toBeVisible();
  emit(proofRoom);
  emit(finalRoom);
  await expect(proof).toBeVisible();
  await expect(lost).toHaveCount(0);
  await expect(result).toHaveCount(0);
  await expect(proof).toBeHidden();
  await expect(lost).toBeVisible();
  await expect(board).toHaveAttribute("data-coup-animating", "");
  await expect(result).toHaveCount(0);
  await expect(resultButton).toHaveCount(0);
  await expect(result).toBeVisible();
  const standings = result.getByRole("list", { name: "Classificação final" });
  await expect(standings).toBeVisible();
  await expect(standings.getByRole("listitem")).toHaveCount(2);
  await expect(standings.getByRole("listitem").nth(0)).toContainText("1º");
  await expect(standings.getByRole("listitem").nth(0)).toContainText("Ana");
  await expect(standings.getByRole("listitem").nth(1)).toContainText("2º");
  await expect(result.getByText("pts", { exact: true })).toHaveCount(0);
  await expect(board).not.toHaveAttribute("data-coup-animating", "");
  await page.keyboard.press("Escape");
  await expect(result).toBeHidden();
  await expect(resultButton).toBeFocused();
  const status = board.locator("[data-game-actions]").getByRole("status");
  const winner = status.getByText("Ana", { exact: true });
  await expect(winner).toBeVisible();
  await expect(status.locator('[data-slot="avatar"]')).toBeVisible();
  const nameTop = await winner.evaluate(name => {
    const range = document.createRange();
    range.selectNodeContents(name);
    return range.getBoundingClientRect().top;
  });
  const messageTop = await status.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element.lastChild!);
    return range.getBoundingClientRect().top;
  });
  expect(Math.abs(nameTop - messageTop)).toBeLessThanOrEqual(0.5);
  await resultButton.click();
  await expect(result).toBeVisible();

  const watchesBeforeReload = roomWatches.length;
  await page.emulateMedia({ reducedMotion: "reduce" });
  loveRoom = opened;
  await page.reload();
  await expect(board).toBeVisible();
  await expect.poll(() => roomWatches.length).toBeGreaterThan(watchesBeforeReload);
  emit(finalRoom);
  await expect(result).toBeVisible();
  await expect(board).not.toHaveAttribute("data-coup-animating", "");
});

test("Dixit: seleção e zoom no celular, duas cartas concorrentes e votos revelados apenas na apuração", async ({ page }) => {
  const driver = gameDriver("dixit");
  const options = gameDefinitions.dixit.defaults;
  const code = "ABCDEF654321";
  const deck = {
    version: 1,
    cards: Array.from({ length: 26 }, (_, index) => ({
      mediaId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      alt: `Cena ${index + 1}`,
    })),
  };
  const players = ["Lia", "Ana", "Rui"];
  const setup = players.map(name => ({ name, kind: "human" as const }));
  let state = driver.create({ setup, options, content: deck }, "Lia");
  upcoming = { ...game, id: matchId, slug: "dixit", moduleId: "dixit", name: "Dixit" };
  const update = (version: number, seat = 1) => {
    loveRoom = gameRoomSchema.parse({
      id: matchId, code, game: "dixit", rulesVersion: driver.rulesVersion, version,
      capacity: 3, options, hostId: id, development: true, status: driver.finished(state) ? "finished" : "playing",
      participants: [{ userId: id, username: "Admin", displayName: players[seat], avatarUrl: null, seat }],
      state: driver.projectFor(state, seat),
    });
  };
  const select = (seat: number, key: string, text?: string) => {
    state = driver.apply(state, { type: "social-choice", game: "dixit", seat, key, ...(text && { text }) });
  };
  const scene = `/jogos/dixit?partida=${code}`;
  await page.route("**/api/v1/media/*.webp", route => route.fulfill({ path: "public/games/dixit/card.png", contentType: "image/png" }));
  update(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(scene);
  const board = page.getByTestId("dixit-table");
  const sidebar = page.locator("[data-game-table-aside]");
  const scoreboard = sidebar.getByRole("region", { name: "Placar", exact: true });
  const header = board.getByLabel("Dica do narrador", { exact: true });
  const actions = board.locator("[data-game-actions]");
  const hand = board.getByRole("list", { name: "Sua mão", exact: true });
  const waiting = board.getByRole("status");
  const flights = board.locator("[data-dixit-flight]");
  const flight = (id: string) => board.locator(`[data-dixit-flight="${id}"]`);
  const sendUpdate = () => sockets.emit("room", { room: loveRoom, frames: [], reset: false });
  await expect(waiting.getByText("Lia", { exact: true })).toBeVisible();
  await expect(waiting.getByText("está preparando a pista", { exact: true })).toBeVisible();
  await expect(header).toHaveCount(0);
  await expect(board.getByRole("img", { name: "Verso do baralho" })).toHaveCount(0);
  await expect(hand).toHaveCount(0);
  const expandHand = board.getByRole("button", { name: "Expandir sua mão", exact: true });
  await expect(expandHand).toHaveAttribute("aria-expanded", "false");
  await expandHand.click();
  await expect(flights.first()).toBeAttached();
  await expect(hand.getByRole("listitem")).toHaveCount(7);
  await expect(hand).toBeInViewport();
  await expect(flights).toHaveCount(0);
  const collapseHand = board.getByRole("button", { name: "Recolher sua mão", exact: true });
  await expect(collapseHand).toHaveAttribute("aria-expanded", "true");
  await collapseHand.click();
  await expect(flights.first()).toBeAttached();
  await expect(hand).toHaveCount(0);
  await expect(flights).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expandHand.click();
  await expect(hand.getByRole("listitem")).toHaveCount(7);
  await expect(flights).toHaveCount(0);
  await collapseHand.click();
  await expect(hand).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  update(1, 0);
  await page.setViewportSize({ width: 1644, height: 833 });
  await page.reload();
  await expect(actions.getByRole("status")).toHaveText("Escolha uma carta para dar a pista");
  const first = hand.getByRole("listitem").nth(0);
  const second = hand.getByRole("listitem").nth(1);
  const chooseFirst = first.getByRole("button", { name: /^Selecionar: Carta 1/ });
  const firstCard = (await chooseFirst.boundingBox())!;
  const lastCard = (await hand.getByRole("button", { name: /^Selecionar: Carta 7/ }).boundingBox())!;
  const tableArea = (await board.getByRole("form", { name: "Ações da partida" }).boundingBox())!;
  expect(Math.abs((firstCard.x + lastCard.x + lastCard.width) / 2 - (tableArea.x + tableArea.width / 2))).toBeLessThan(2);
  expect(Math.abs(firstCard.y + firstCard.height / 2 - 833 / 2)).toBeLessThan(40);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(hand.getByRole("textbox", { name: "Sua pista" })).toHaveCount(0);
  await chooseFirst.click();
  const confirmClue = first.getByRole("button", { name: "Confirmar pista", exact: true });
  await expect(confirmClue).toBeDisabled();
  const clueInput = first.getByRole("textbox", { name: "Sua pista" });
  await expect(clueInput).toBeFocused();
  await expect(clueInput).toBeInViewport();
  await expect(clueInput).toHaveClass(/(?:^|\s)bg-contrast\/6(?:\s|$)/);
  await expect(clueInput).toHaveCSS("text-align", "center");
  await expect(actions.getByRole("textbox")).toHaveCount(0);
  await clueInput.fill("Maré de papel");
  await confirmClue.click();
  const storytellerView = socialViewSchema.parse(driver.projectFor(state, 0));
  const clue = storytellerView.choices[0].key;
  const clueImage = `/api/v1/media/${storytellerView.dixit!.hand[0].mediaId}.webp`;
  await expect.poll(() => gameCommands[0]).toEqual({ type: "social-choice", game: "dixit", seat: 0, key: clue, text: "Maré de papel" });
  select(0, clue, "Maré de papel");
  update(2, 0);
  sendUpdate();
  await expect(flight("pile:0").locator("img")).toHaveAttribute("src", clueImage);
  await expect(flights).toHaveCount(0);
  await page.setViewportSize({ width: 1644, height: 833 });
  const storytellerRow = scoreboard.locator('[data-player-seat="0"]');
  const confirmed = storytellerRow.getByRole("img", { name: "Cartas enviadas" });
  await expect(confirmed).toBeVisible();
  await expect(confirmed).toHaveClass(/\bbg-tertiary\b/);
  await expect(scoreboard.getByText("Você", { exact: true })).toHaveCount(0);
  const initialProgress = storytellerRow.getByRole("progressbar", { name: "Progresso de Lia" });
  await expect(initialProgress).toHaveAttribute("aria-valuemin", "0");
  await expect(initialProgress).toHaveAttribute("aria-valuemax", "30");
  await expect(initialProgress).toHaveAttribute("aria-valuenow", "0");
  await expect(board.locator("[data-dixit-hand-dock]")).toHaveCount(0);
  await expect(board.getByRole("group", { name: "Uma carta enviada" }).locator("img")).toHaveAttribute("src", clueImage);
  const profileLink = header.getByRole("link", { name: "Lia", exact: true });
  await expect(profileLink).toHaveAttribute("href", "/perfil/Admin");
  if (!test.info().project.use.hasTouch) {
    await profileLink.hover();
    await expect(page.locator('[data-slot="hover-card-content"]')).toBeVisible();
  }
  update(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(header.getByText("Lia", { exact: true })).toBeVisible();
  await expect(header.getByText("Maré de papel", { exact: true })).toBeVisible();
  await expect(actions.getByRole("status")).toHaveText("Escolha duas cartas para a pista");
  await expect(board.locator("[data-dixit-hand-dock]")).toHaveCount(0);
  await expect(hand.getByRole("listitem")).toHaveCount(7);
  const handWidth = (await first.boundingBox())!.width;
  await expect(hand.getByRole("img").first()).toHaveJSProperty("complete", true);
  await expect.poll(() => hand.getByRole("img").first().evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const zoom = hand.getByRole("button", { name: "Ampliar carta 1", exact: true });
  await zoom.click();
  const preview = page.getByRole("dialog", { name: "Carta 1" });
  const previewImage = preview.getByRole("img");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(preview.getByRole("heading", { name: "Carta 1" })).toHaveClass("sr-only");
  await expect(previewImage).toHaveAttribute("src", (await chooseFirst.locator("img").getAttribute("src"))!);
  await expect.poll(async () => (await previewImage.boundingBox())?.width).toBeGreaterThan(handWidth * 2);
  await expect(previewImage).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(zoom).toBeFocused();
  await zoom.click();
  await preview.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect(chooseFirst).toHaveAttribute("aria-pressed", "false");
  const confirmPair = second.getByRole("button", { name: "Confirmar cartas", exact: true });
  const chooseSecond = second.getByRole("button", { name: /^Selecionar: Carta 2/ });
  await chooseFirst.click();
  await expect(actions.getByRole("status")).toHaveText("Escolha mais uma carta para a pista");
  await expect(hand.getByRole("button", { name: "Confirmar cartas", exact: true })).toHaveCount(0);
  await chooseSecond.click();
  await expect(confirmPair).toBeEnabled();
  await second.getByRole("button", { name: "Cancelar seleção da carta 2" }).click();
  await expect(chooseSecond).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => gameCommands.length).toBe(1);
  await chooseSecond.click();
  const secondImage = await chooseSecond.locator("img").getAttribute("src");
  await confirmPair.click();
  const pair = socialViewSchema.parse(driver.projectFor(state, 1)).choices[0].key;
  await expect.poll(() => gameCommands[1]).toEqual({ type: "social-choice", game: "dixit", seat: 1, key: pair });
  select(1, pair);
  update(3);
  sendUpdate();
  await expect(flight("pile:2").locator(`img[src="${secondImage}"]`)).toBeAttached();
  await expect(flight("pile:2").locator('img[src="/games/dixit/card.png"]')).toBeAttached();
  await expect(flights).toHaveCount(0);
  await expect(board.locator("[data-dixit-hand-dock]")).toHaveCSS("position", "fixed");
  await expect.poll(async () => (await first.boundingBox())?.width).toBeLessThan(handWidth);
  const submitted = board.getByRole("group", { name: "3 cartas enviadas" }).locator("img");
  await expect(submitted).toHaveCount(3);
  await expect(submitted.first()).toHaveAttribute("src", "/games/dixit/card.png");
  update(3, 0);
  await page.reload();
  await expect(board.locator("[data-dixit-hand-dock]")).toHaveCount(0);
  await expect(submitted.first()).toHaveAttribute("src", clueImage);
  await expect(submitted.nth(1)).toHaveAttribute("src", "/games/dixit/card.png");
  update(3);
  await page.reload();
  await expect(hand).toBeInViewport();
  select(2, socialViewSchema.parse(driver.projectFor(state, 2)).choices[0].key);
  update(4);
  sendUpdate();
  await expect(board.locator('[data-dixit-flight^="hand:"]').first()).toBeAttached();
  const turningCard = board.locator('[data-dixit-flight^="gallery:"]', {
    has: page.locator('img[src="/games/dixit/card.png"]'),
  }).first();
  await expect(turningCard).toHaveCSS("overflow", "visible");
  await expect(turningCard.locator("img")).toHaveCount(2);
  await expect(flights).toHaveCount(0);
  await expect(hand).toHaveCount(0);

  const cards = board.getByRole("list", { name: "Galeria da rodada" });
  await expect(cards.getByRole("listitem")).toHaveCount(5);
  await expect(cards.getByText("Sua carta")).toHaveCount(2);
  await expect(cards.getByText("Carta da pista")).toHaveCount(0);
  const answer = socialViewSchema.parse(driver.projectFor(state, 0)).dixit!.gallery.findIndex(card => card.own);
  const vote = `vote:1:${answer}`;
  const answerCard = cards.getByRole("listitem").nth(answer);
  await answerCard.getByRole("button", { name: new RegExp(`^Selecionar voto: Carta ${answer + 1}`) }).click();
  await answerCard.getByRole("button", { name: "Confirmar voto", exact: true }).click();
  await expect.poll(() => gameCommands[2]).toEqual({ type: "social-choice", game: "dixit", seat: 1, key: vote });
  select(1, vote);
  select(2, socialViewSchema.parse(driver.projectFor(state, 2)).choices.find(choice => choice.key !== vote)!.key);
  update(6);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.reload();
  await expect(hand).toHaveCount(0);
  await expect(cards.getByText("Carta da pista")).toBeVisible();
  await cards.getByRole("button", { name: "Ampliar carta 1", exact: true }).click();
  await expect(preview).toBeVisible();
  await preview.click({ position: { x: 8, y: 200 } });
  await expect(preview).toHaveCount(0);
  const voters = answerCard.getByRole("list", { name: "Votos recebidos" });
  await expect(voters.getByText("Ana", { exact: true })).toBeVisible();
  await expect(voters.locator('[data-slot="avatar"]')).toBeVisible();
  await expect(voters).toHaveCSS("position", "absolute");
  const anaGain = { name: "Pontos de Ana nesta rodada", exact: true };
  await expect(cards.getByRole("group", anaGain)).toHaveCount(1);
  await expect(cards.getByRole("group", anaGain)).toHaveText("+3+1");
  await expect(scoreboard).toHaveClass(/\bbg-surface\b/);
  await expect(sidebar.getByRole("complementary", { name: "Histórico da partida" })).toHaveClass(/\bbg-surface\b/);
  await expect(scoreboard.getByRole("listitem")).toHaveCount(3);
  await expect(scoreboard.getByRole("group", anaGain)).toHaveText("+3+1");
  await expect(scoreboard.getByLabel("4 pontos no total")).toBeVisible();
  await expect(scoreboard.getByRole("progressbar", { name: "Progresso de Ana" })).toHaveAttribute("aria-valuenow", "4");
  await expect(page.getByRole("dialog", { name: "Placar" })).toHaveCount(0);

  update(6, 0);
  await page.reload();
  const continueRound = actions.getByRole("button", { name: "Continuar", exact: true });
  await expect(continueRound).toHaveClass(/(?:^|\s)bg-contrast\/6(?:\s|$)/);
  await continueRound.click();
  await expect(cards).toHaveCount(0);
  await expect(waiting).toContainText("Ana");
  await expect(waiting).toContainText("está preparando a pista");
  await expect(expandHand).toHaveAttribute("aria-expanded", "false");
  await expect(expandHand).toBeInViewport();
  await expect(hand).toHaveCount(0);
  await expandHand.click();
  await expect(hand.getByRole("listitem")).toHaveCount(6);
  await expect(hand).toBeInViewport();
  await collapseHand.click();
  await expect(hand).toHaveCount(0);
  await expect.poll(() => gameCommands.length).toBe(3);

  update(6);
  await page.reload();
  await expect(cards.getByText("Carta da pista")).toBeVisible();
  const giveClue = actions.getByRole("button", { name: "Dar pista", exact: true });
  await expect(giveClue).toHaveClass(/(?:^|\s)bg-brand(?:\s|$)/);
  await giveClue.click();
  await expect(board.locator('[data-dixit-flight^="hand:"]').first()).toBeAttached();
  await expect(hand.getByRole("listitem")).toHaveCount(7);
  await expect(flights).toHaveCount(0);
  await chooseFirst.click();
  await expect(clueInput).toHaveValue("");
  await clueInput.fill("A próxima maré");
  await confirmClue.click();
  const nextClue = socialViewSchema.parse(driver.projectFor(state, 1)).choices[0].key;
  await expect.poll(() => gameCommands[3]).toEqual({ type: "social-choice", game: "dixit", seat: 1, key: nextClue, text: "A próxima maré" });
  select(1, nextClue, "A próxima maré");
  update(7, 0);
  await page.reload();
  await expect(header.getByText("A próxima maré", { exact: true })).toBeVisible();
  await expect(actions.getByRole("status")).toHaveText("Escolha duas cartas para a pista");

  for (const seat of [0, 2]) select(seat, socialViewSchema.parse(driver.projectFor(state, seat)).choices[0].key);
  const finalAnswer = socialViewSchema.parse(driver.projectFor(state, 1)).dixit!.gallery.findIndex(card => card.own);
  select(0, `vote:2:${finalAnswer}`);
  await page.clock.install();
  await expect.poll(() => roomWatches.some(watch => watch.code === code && watch.afterVersion === 7)).toBe(true);
  select(2, `vote:2:${finalAnswer}`);
  update(11, 0);
  sendUpdate();

  const result = page.getByRole("dialog", { name: "Resultado da partida" });
  const showResult = actions.getByRole("button", { name: "Ver resultado", exact: true });
  await expect(showResult).toBeVisible();
  await expect(result).toBeHidden();
  await showResult.click();
  await expect(result).toBeVisible();
  await page.keyboard.press("Escape");
  await page.clock.fastForward(2_000);
  await expect(result).toBeHidden();

  await page.reload();
  await expect(showResult).toBeVisible();
  await expect(result).toBeHidden();
  await page.clock.fastForward(2_000);
  await expect(result).toBeVisible();
});


for (const finalRound of [false, true]) test(`Dixit: acompanha três votos na mesma carta e conta os pontos da apuração ${finalRound ? "antes do modal final" : "ao vivo"}`, async ({ page }) => {
  const driver = gameDriver("dixit");
  const options = gameDefinitions.dixit.defaults;
  const code = "ABCDEF654321";
  const players = ["Lia", "Ana", "Rui", "Bia", "Leo"];
  const deck = {
    version: 1,
    cards: Array.from({ length: 44 }, (_, index) => ({
      mediaId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      alt: `Cena ${index + 1}`,
    })),
  };
  let state = driver.create({ setup: players.map(name => ({ name, kind: "human" })), options, content: deck }, "Lia");
  const projected = (seat: number) => socialViewSchema.parse(driver.projectFor(state, seat));
  const select = (seat: number, key: string, text?: string) => {
    state = driver.apply(state, { type: "social-choice", game: "dixit", seat, key, ...(text && { text }) });
  };
  select(0, projected(0).choices[0].key, "Maré de papel");
  for (const seat of [1, 2, 3, 4]) select(seat, projected(seat).choices[0].key);
  const answer = projected(0).dixit!.gallery.findIndex(card => card.own);
  const target = projected(1).dixit!.gallery.findIndex(card => card.own);
  select(1, `vote:1:${answer}`);
  for (const seat of [2, 3]) select(seat, `vote:1:${target}`);
  if (finalRound) state = driver.parse({ ...state as object, deck: [] });
  upcoming = { ...game, id: matchId, slug: "dixit", moduleId: "dixit", name: "Dixit" };
  const before = gameRoomSchema.parse({
    id: matchId, code, game: "dixit", rulesVersion: driver.rulesVersion, version: 9, capacity: 5, options,
    hostId: id, development: true, status: "playing",
    participants: [{ userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 1 }],
    state: projected(1),
  });
  loveRoom = before;
  await page.route("**/api/v1/media/*.webp", route => route.fulfill({ path: "public/games/dixit/card.png", contentType: "image/png" }));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/jogos/dixit?partida=${code}`);
  const gallery = page.getByRole("list", { name: "Galeria da rodada" });
  const card = gallery.locator(":scope > li").nth(target);
  const next = page.getByRole("button", { name: "Dar pista", exact: true });
  const progress = page.getByRole("progressbar", { name: "Progresso de Ana" });
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await expect(card.getByRole("list", { name: "Votos recebidos" })).toHaveCount(0);
  await expect.poll(() => roomWatches.some(watch => watch.code === code)).toBe(true);
  await page.locator("[data-game-table-layout]").evaluate((layout, index) => {
    const steps: { authors: number; clue: boolean; count: number; voters: string[]; gain: string; score: number; history: boolean }[] = [];
    const gallery = layout.querySelector('[aria-label="Galeria da rodada"]')!;
    const card = gallery.children[index];
    const observer = new MutationObserver(() => {
      const authors = gallery.querySelectorAll("[data-dixit-author]").length;
      const clue = gallery.textContent?.includes("Carta da pista") ?? false;
      const count = Number(card.querySelector('[aria-label$="voto recebido"], [aria-label$="votos recebidos"]')?.textContent ?? 0);
      const voters = Array.from(card.querySelectorAll('[aria-label="Votos recebidos"] > li'), row => row.lastElementChild?.textContent ?? "");
      const gain = card.querySelector('[aria-label="Pontos de Ana nesta rodada"]')?.textContent ?? "";
      const score = Number(layout.querySelector('[aria-label="Progresso de Ana"]')?.getAttribute("aria-valuenow"));
      const history = /acerto\(s\)/.test(layout.querySelector('[aria-label="Histórico da partida"]')?.textContent ?? "");
      const previous = steps.at(-1);
      if (previous?.authors === authors && previous.clue === clue && previous.count === count && previous.gain === gain &&
          previous.score === score && previous.history === history) return;
      steps.push({ authors, clue, count, voters, gain, score, history });
      if (score === 6) {
        layout.setAttribute("data-reveal-steps", JSON.stringify(steps));
        observer.disconnect();
      }
    });
    observer.observe(layout, { childList: true, characterData: true, attributes: true, subtree: true });
  }, target);

  select(4, `vote:1:${target}`);
  const after = gameRoomSchema.parse({ ...before, version: 10, status: driver.finished(state) ? "finished" : "playing", state: projected(1) });
  loveRoom = after;
  sockets.emit("room", { room: loveRoom, frames: [], reset: false });
  const result = page.getByRole("dialog", { name: "Resultado da partida" });
  if (finalRound) await expect(result).toHaveCount(0);
  else await expect(next).toBeVisible();
  const layout = page.locator("[data-game-table-layout]");
  await expect(layout).toHaveAttribute("data-reveal-steps", /.+/);
  const steps: { authors: number; clue: boolean; count: number; voters: string[]; gain: string; score: number; history: boolean }[] =
    JSON.parse((await layout.getAttribute("data-reveal-steps"))!);
  expect([...new Set(steps.filter(step => step.authors > 0).map(step => step.authors))]).toEqual([1, 2, 3, 4, 5]);
  expect(steps.find(step => step.clue)).toMatchObject({ authors: 5, count: 0, score: 0 });
  expect([...new Set(steps.filter(step => step.count > 0).map(step => step.count))]).toEqual([1, 2, 3]);
  expect([...new Set(steps.filter(step => step.score > 0).map(step => step.score))]).toEqual([1, 2, 3, 4, 5, 6]);
  for (const step of steps) {
    expect(step.voters).toEqual(players.slice(2, 2 + step.count));
    if (step.count > 0) expect(step.clue).toBe(true);
    if (step.count < 3) expect(step).toMatchObject({ history: false, gain: "", score: 0 });
  }
  expect(steps.find(step => step.count === 3)).toMatchObject({ history: false, gain: "", score: 0 });
  expect(steps.find(step => step.gain)).toMatchObject({ count: 3, score: 0, gain: "+3+3" });
  expect(steps.at(-1)?.history).toBe(true);
  await expect(card.getByRole("group", { name: "Pontos de Ana nesta rodada" })).toHaveText("+3+3");
  if (finalRound) {
    await expect(page.getByRole("button", { name: "Ver resultado", exact: true })).toBeVisible();
    await expect(result).toHaveCount(0);
    await expect(result).toBeVisible();
    return;
  }

  loveRoom = before;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await expect.poll(() => roomWatches.filter(watch => watch.code === code).length).toBeGreaterThan(1);
  loveRoom = after;
  sockets.emit("room", { room: loveRoom, frames: [], reset: false });
  await expect(progress).toHaveAttribute("aria-valuenow", "6");
  await expect(card.getByRole("group", { name: "3 votos recebidos" })).toBeVisible();
  await expect(card.getByRole("list", { name: "Votos recebidos" }).getByRole("listitem")).toHaveCount(3);
});

test("Dixit: configuração da sala acompanha a capacidade do baralho publicado", async ({ page }) => {
  const gameId = "dixit";
  upcoming = { ...game, moduleId: gameId, slug: gameId, name: "Dixit" };
  dixitPlayerLimit = 4;
  let creation: Record<string, unknown> | undefined;
  createRequest = input => {
    creation = input;
    return lobbySchema.parse({
      game: gameId, id: matchId, code: "ABCDEF654321", rulesVersion: gameDriver(gameId).rulesVersion,
      version: 1, status: "lobby", state: null, hostId: id, participants: [],
      options: input.options, capacity: input.capacity, development: input.development, bots: input.bots, onlyBots: input.onlyBots,
    });
  };
  await page.goto("/jogos/dixit");
  await page.getByRole("button", { name: /^(Criar sala|Jogar)$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Configurar sala" });
  await expect(lobbyCapacity(dialog)).toHaveText("3");
  await setLobbyCapacity(dialog, 4);
  dixitPlayerLimit = 3;
  sockets.emit("lobbies", { items: [], joined: [], owned: null, active: null, dixitPlayerLimit });
  await expect(lobbyCapacity(dialog)).toHaveText("3");
  await expect(dialog.getByRole("button", { name: "Aumentar número de jogadores" })).toBeDisabled();
  await expect(dialog.getByRole("combobox", { name: "Bots" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Criar sala" }).click();
  await expect.poll(() => creation).toMatchObject({ game: gameId, capacity: 3, bots: 0, onlyBots: false });
});

test("Dixit: admin corrige imagens excluídas, adiciona mídia em lote e salva o baralho", async ({ page }) => {
  upcoming = { ...game, id: matchId, slug: "dixit", moduleId: "dixit", name: "Dixit" };
  dixitDraft = {
    revision: 2, publishedVersion: 99, publishedRevision: 1, publishedCount: 26,
    cards: Array.from({ length: 26 }, (_, index) => ({
      mediaId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      alt: `Cena ${index + 1}`, name: `Imagem ${index + 1}.png`, width: 533, height: 800, available: index >= 2,
    })),
  };
  const originalId = dixitDraft.cards[0].mediaId;
  dixitMedia = Array.from({ length: 3 }, (_, index) => {
    const mediaId = `00000000-0000-4000-8000-00000000010${index}`;
    return { id: mediaId, name: `Nova carta ${index + 1}.png`, width: 1024, height: 1536, title: "", description: "",
      url: `/api/v1/media/${mediaId}.webp`, bytes: 10, createdAt: new Date().toISOString() };
  });
  await page.route("**/api/v1/media/*.webp", route => route.fulfill({ path: "public/games/dixit/card.png", contentType: "image/png" }));
  await page.goto(`/admin/jogos/${matchId}`);
  const save = page.getByRole("button", { name: "Salvar baralho", exact: true });
  await expect(save).toBeDisabled();
  await expect(page.getByText("26 cartas em uso · Mesas de 3 pessoas", { exact: true })).toBeVisible();
  await expect(page.getByText("Edição pendente", { exact: false })).toBeVisible();
  const deck = page.getByRole("region", { name: "Baralho" });
  const cards = deck.getByRole("listitem");
  await expect(cards.nth(2).getByRole("img", { name: "Imagem 3.png" })).toBeVisible();
  await expect(deck.getByText(/recomendado 2:3/)).toHaveCount(0);
  await expect(deck.getByRole("textbox")).toHaveCount(0);
  await expect(cards.nth(0)).toContainText("Imagem excluída");
  await cards.nth(0).getByRole("button", { name: "Substituir imagem" }).click();
  const replacement = page.getByRole("dialog", { name: "Substituir imagem da carta" });
  await replacement.getByRole("checkbox", { name: "Selecionar Nova carta 3.png", exact: true }).click();
  await replacement.getByRole("button", { name: "Usar imagem", exact: true }).click();
  await expect(deck.getByText(/serão corrigidas em partidas em andamento e replays/)).toBeVisible();
  await expect(cards.nth(0).getByRole("img", { name: "Nova carta 3.png" })).toBeVisible();
  await expect(save).toBeDisabled();
  await cards.nth(1).getByRole("button", { name: "Remover carta" }).click();
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "Adicionar cartas", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Selecionar cartas" });
  for (const media of dixitMedia.slice(0, 2)) await dialog.getByRole("checkbox", { name: `Selecionar ${media.name}`, exact: true }).click();
  const selection = dialog.getByRole("group", { name: "Seleção de mídia" });
  await expect(selection).toContainText("2 imagens selecionadas");
  await expect(dialog.getByRole("complementary", { name: "Detalhes da mídia" })).toBeHidden();
  await selection.getByRole("button", { name: "Ações da seleção" }).click();
  await page.getByRole("menuitem", { name: "Adicionar ao baralho", exact: true }).click();
  const addedCard = deck.getByRole("img", { name: "Nova carta 1.png" });
  await expect(addedCard).toBeVisible();
  await page.getByLabel("Nome do jogo", { exact: true }).fill("Dixit da comunidade");
  await page.getByRole("button", { name: "Salvar jogo", exact: true }).click();
  await expect(page.getByText("Jogo salvo.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`/admin/jogos/${matchId}`);
  await expect(addedCard).toBeVisible();
  const saving = page.waitForRequest(request => request.method() === "PUT" && request.url().endsWith("/dixit-deck"));
  await save.click();
  expect((await saving).postDataJSON()).toMatchObject({ replacements: [{ previousId: originalId, mediaId: dixitMedia[2].id }] });
  await expect(page.getByText("Baralho salvo.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(addedCard).toBeVisible();
  await expect(page.getByText("27 cartas em uso · Mesas de 3 pessoas", { exact: true })).toBeVisible();
  await expect(page.getByText("Imagem excluída", { exact: true })).toHaveCount(0);
  await expect(save).toBeDisabled();
});


test("Catálogo e painel distinguem Beta, Dev e Em breve", async ({ page }) => {
  for (const [moduleId, label] of [["dixit", "Beta"], ["adedonha", "Beta"], ["spyfall", "Dev"], ["novo-jogo", "Em breve"]]) {
    upcoming = { ...game, id: matchId, moduleId, slug: moduleId, name: "Jogo do catálogo" };
    await page.goto("/jogos");
    await expect(page.locator(`a[href="/jogos/${moduleId}"]`).getByText(label, { exact: true })).toBeVisible();
    await page.goto("/admin/jogos");
    await expect(page.getByRole("link", { name: "Jogo do catálogo", exact: true }).getByText(label, { exact: true })).toBeVisible();
  }
});

test("Stop exibe as categorias configuradas para a sala no lobby", async ({ page }) => {
  const categories = ["Nome", "Animal", "Instrumento musical", "Profissão"];
  upcoming = { ...game, id: matchId, moduleId: "adedonha", slug: "stop", name: "Stop" };
  loveRoom = lobbySchema.parse({
    id: matchId, code: "ABCDEF654321", game: "adedonha", rulesVersion: 1, version: 1, status: "lobby",
    state: null, capacity: 3, hostId: id, beta: false, bots: 0, onlyBots: false,
    participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
    options: { ...gameDefinitions.adedonha.defaults, categories },
  });

  await page.goto("/jogos/stop");
  const trigger = page.getByRole("button", { name: "4 categorias" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Categorias da sala" });
  await expect(dialog.getByRole("listitem")).toHaveText(categories);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("Stop abre sala oficial com entrada em Croins", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "adedonha", slug: "stop", name: "Stop" };
  sessionRole = "user";
  const code = "ABCDEF654321";
  createRequest = input => {
    expect(input).toMatchObject({ game: "adedonha", entryAmount: 0 });
    loveRoom = lobbySchema.parse({ game: input.game, options: input.options, capacity: input.capacity, beta: false,
      id: matchId, code, rulesVersion: 1, version: 1,
      status: "lobby", state: null, hostId: id, onlineUserIds: [id],
      participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
    });
    return loveRoom;
  };

  await page.goto("/jogos/stop");
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("group", { name: "Modalidade" })).toHaveCount(0);
  await expect(dialog.getByRole("switch", { name: /bot/i })).toHaveCount(0);
  await expect(dialog.getByRole("group", { name: "Aposta da partida" })).toBeVisible();
  await dialog.getByRole("button", { name: "Criar sala", exact: true }).click();
  await expect(page).toHaveURL(`/jogos/stop?partida=${code}`);
  await expect(page.getByText("Beta", { exact: true })).toHaveCount(0);
});

test("Stop permite gerenciar categorias em modal e notifica o host sobre sugestões", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "adedonha", slug: "stop", name: "Stop" };
  sessionRole = "user";
  const code = "ABCDEF654321";
  let savedCategories: string[] = [];
  createRequest = input => {
    savedCategories = (input.options as { categories: string[] }).categories;
    loveRoom = lobbySchema.parse({ game: input.game, options: input.options, capacity: input.capacity, beta: false,
      id: matchId, code, rulesVersion: 1, version: 1,
      status: "lobby", state: null, hostId: id, onlineUserIds: [id],
      participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
    });
    return loveRoom;
  };

  await page.goto("/jogos/stop");
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const configDialog = page.getByRole("dialog", { name: "Configurar sala" });
  await expect(configDialog.getByPlaceholder("Nova categoria")).toHaveCount(0);
  await configDialog.getByRole("button", { name: "Editar categorias" }).click();

  const categoriesDialog = page.getByRole("dialog", { name: "Categorias" });
  await categoriesDialog.getByRole("textbox", { name: "Nova categoria" }).fill("Cor");
  await categoriesDialog.getByRole("button", { name: "Adicionar" }).click();
  await categoriesDialog.getByRole("textbox", { name: "Nova categoria" }).fill("côr");
  await categoriesDialog.getByRole("button", { name: "Adicionar" }).click();
  await expect(categoriesDialog.getByText("Esse item já está na lista.")).toBeVisible();
  await categoriesDialog.getByRole("button", { name: "Editar Cor" }).click();
  await categoriesDialog.getByRole("textbox", { name: "Editar nome de Cor" }).fill("Cores");
  await categoriesDialog.getByRole("button", { name: "Confirmar edição" }).click();
  await categoriesDialog.getByRole("button", { name: "Remover Objeto" }).click();
  await categoriesDialog.getByRole("button", { name: "Mover Cores para cima" }).click();
  await categoriesDialog.getByRole("textbox", { name: "Nome da lista" }).fill("Favoritas");
  await categoriesDialog.getByRole("button", { name: "Salvar lista" }).click();
  await expect(categoriesDialog.getByText('Lista "Favoritas" salva.')).toBeVisible();
  await categoriesDialog.getByRole("button", { name: "Remover Cores" }).click();
  await categoriesDialog.getByRole("button", { name: "Usar lista Favoritas" }).click();
  await categoriesDialog.getByRole("button", { name: "Salvar", exact: true }).click();

  await expect(categoriesDialog).toBeHidden();
  await configDialog.getByRole("button", { name: "Criar sala", exact: true }).click();
  await expect(page).toHaveURL(`/jogos/stop?partida=${code}`);
  expect(savedCategories).toEqual(["Nome", "Animal", "Lugar", "Comida", "Cores", "Filme ou série"]);

  loveRoom = lobbySchema.parse({
    ...loveRoom!,
    version: 2,
    options: { ...loveRoom!.options, ideas: [{ name: "Profissão", by: "Beto" }] },
  });
  personalMatches = {
    items: [{
      code, game: "adedonha", gameName: "Stop", status: "lobby", development: false,
      yourTurn: false, turnKey: null, pendingIdeas: [{ name: "Profissão", by: "Beto" }],
      participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0, bot: false }],
    }],
  };
  sockets.emit("personal-matches", personalMatches);
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });

  const notice = page.getByRole("alert").filter({ hasText: "Profissão" });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Beto sugeriu a categoria Profissão.");
  await notice.getByRole("button", { name: "Aceitar Profissão" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(() => (loveRoom!.options as { categories: string[] }).categories.at(-1)).toBe("Profissão");
});

test("Stop apresenta sorteio, Stop, confirmação e pontos sem expor autoria na avaliação", async ({ page }) => {
  const code = "ABCDEF654321";
  const options = gameDefinitions.adedonha.defaults;
  upcoming = { ...game, id: matchId, moduleId: "adedonha", slug: "stop", name: "Stop" };
  const players = [
    ...["Ana", "Bia"].map(name => ({ name, kind: "human" as const, score: 0, roundScore: null, filled: 0, done: false })),
    { name: "Bot 1", kind: "normal" as const, bot: true as const, score: 0, roundScore: null, filled: 0, done: false },
    { name: "Duda", kind: "human" as const, score: 0, roundScore: null, filled: 0, done: false },
  ];
  const state = adedonhaViewSchema.parse({
    game: "adedonha", phase: "draw", round: 1, rounds: 3, letter: "C", categories: ["Nome", "Animal", "Lugar", "Comida"], category: null,
    players, timer: { deadline: Date.now() + 2500, duration: 2500, serverNow: Date.now() },
    stopper: null, answers: null, words: [], history: [], winners: [], log: [], reveal: null,
  });
  loveRoom = gameRoomSchema.parse({
    id: matchId, code, game: "adedonha", rulesVersion: 1, version: 2, status: "playing",
    capacity: 4, hostId: id, options, beta: true, bots: 0, onlyBots: false,
    participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
    state,
  });
  function update(changes: Partial<AdedonhaView>) {
    loveRoom = gameRoomSchema.parse({ ...loveRoom, version: loveRoom!.version + 1, state: { ...state, ...changes } });
    sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/jogos/stop?partida=${code}`);
  const rolling = page.getByRole("img", { name: "Sorteando a letra" });
  await expect(rolling).toHaveText(/^[A-BD-Z]$/);
  const preview = await rolling.textContent();
  await expect(rolling).not.toHaveText(preview!);
  await expect(page.getByText("A rodada começa em instantes")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Nome" })).toHaveCount(0);
  const defaultFont = await page.locator("body").evaluate(body => getComputedStyle(body).fontFamily);
  const tile = page.getByRole("img", { name: "Letra C" });
  await expect(tile).toHaveText("C");
  await expect(tile).toHaveCSS("font-family", defaultFont);
  const centered = await tile.boundingBox();
  const viewport = page.viewportSize()!;
  const table = await page.locator("[data-game-table-content]").boundingBox();
  expect(Math.abs(centered!.x + centered!.width / 2 - (table!.x + table!.width / 2))).toBeLessThan(2);
  expect(Math.abs(centered!.y + centered!.height / 2 - viewport.height / 2)).toBeLessThan(2);
  const drawnTile = await tile.elementHandle();
  await expect.poll(() => roomWatches.length).toBeGreaterThan(0);
  update({ phase: "answer", answers: ["", "", "", ""],
    timer: { deadline: Date.now() + 65000, duration: 65000, serverNow: Date.now() } });
  const name = page.getByRole("textbox", { name: "Nome" });
  const stop = page.getByRole("button", { name: "Stop!" });
  await expect(name).toBeFocused();
  expect(await tile.evaluate((element, drawn) => element === drawn, drawnTile)).toBe(true);
  await expect.poll(async () => (await tile.boundingBox())!.width).toBeLessThan(centered!.width);
  await expect.poll(async () => {
    const [letter, input] = await Promise.all([tile.boundingBox(), name.boundingBox()]);
    return letter!.y + letter!.height < input!.y;
  }).toBe(true);
  await expect(page.getByRole("timer")).toHaveText(/^\d{2}:\d{2}$/);
  await expect(page.getByRole("progressbar", { name: "Categorias preenchidas por Ana" })).toHaveAttribute("aria-valuenow", "0");
  const botProgress = page.getByRole("progressbar", { name: "Categorias preenchidas por Bot 1" });
  await expect(botProgress).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByText("Bot", { exact: true })).toBeVisible();
  update({ phase: "answer", answers: ["", "", "", ""], players: players.map((player, index) =>
    index === 2 ? { ...player, filled: 1 } : player),
    timer: { deadline: Date.now() + 65000, duration: 65000, serverNow: Date.now() } });
  await expect(botProgress).toHaveAttribute("aria-valuenow", "1");
  await expect(stop).toBeDisabled();
  await expect(stop).toHaveAttribute("aria-keyshortcuts", "Enter");
  const actions = page.locator("[data-game-actions]").filter({ has: stop });
  await expect(actions).toHaveCSS("position", "fixed");
  await expect(actions.getByRole("status")).toHaveCount(0);
  await name.fill("Carlos");
  await name.press("Enter");
  const animal = page.getByRole("textbox", { name: "Animal" });
  await expect(animal).toBeFocused();
  await animal.fill("Cavalo");
  await animal.press("Tab");
  const place = page.getByRole("textbox", { name: "Lugar" });
  await expect(place).toBeFocused();
  await place.fill("Curitiba");
  await page.getByRole("textbox", { name: "Comida" }).fill("Cuscuz");
  await expect(stop).toBeEnabled();
  await name.press("Enter");
  await expect.poll(() => gameCommands).toContainEqual(expect.objectContaining({ type: "adedonha-stop" }));

  update({ phase: "collect", stopper: 0 });
  await expect(page.getByText("Ana deu Stop!")).toBeVisible();
  const words = [{ text: "Carlos", own: true, rejected: false }, { text: "Cugo", own: false, rejected: false }];
  update({ phase: "rate", category: 0, words });
  const choices = page.getByRole("list", { name: "Palavras", exact: true });
  await expect(choices.getByText("Sua palavra")).toBeVisible();
  await expect(choices.getByText("Cugo", { exact: true })).toHaveCSS("font-family", defaultFont);
  await expect(choices.getByText("Bia")).toHaveCount(0);
  await expect(choices.getByText(/a favor|pts/)).toHaveCount(0);
  await expect(choices.getByRole("list", { name: "Votos em ordem de registro" })).toHaveCount(0);
  const ratingActions = page.locator("[data-game-actions]");
  const waiting = ratingActions.getByRole("status");
  await expect(waiting.getByText("Aguardando", { exact: true })).toBeVisible();
  await expect(waiting.getByText("Ana", { exact: true })).toBeVisible();
  await expect(waiting.getByText("Bia", { exact: true })).toBeVisible();
  await expect(waiting.locator('[data-slot="avatar"]')).toHaveCount(3);
  const word = choices.getByRole("button", { name: "Cugo" });
  await word.click();
  await expect(word).toHaveAttribute("aria-pressed", "true");
  await word.press("Space");
  await expect(word).toHaveAttribute("aria-pressed", "false");
  await word.click();
  const confirm = ratingActions.getByRole("button", { name: "Confirmar avaliação" });
  await expect(confirm).toHaveAttribute("aria-keyshortcuts", "Enter");
  await expect(confirm).toBeEnabled();
  await word.press("Enter");
  await expect.poll(() => gameCommands).toContainEqual({ type: "adedonha-rate", round: 1, category: 0, seat: 0, rejected: [1] });
  update({ phase: "rate", category: 0, words: [words[0], { ...words[1], rejected: true }],
    players: [{ ...players[0], done: true }, ...players.slice(1)] });
  await expect(waiting.getByText("Ana", { exact: true })).toHaveCount(0);
  await expect(waiting.getByText("Bia", { exact: true })).toBeVisible();
  await expect(waiting.locator('[data-slot="avatar"]')).toHaveCount(2);
  await expect(confirm).toHaveCount(0);
  await expect(word).toBeDisabled();

  update({ phase: "reveal", category: 0, reveal: { blank: [3], words: [
    { text: "Carlos", authors: [0, 2], favor: 2, against: 0, valid: true, special: false, points: 5,
      votes: [{ seat: 3, rejected: false }, { seat: 1, rejected: false }] },
    { text: "Cugo", authors: [1], favor: 1, against: 1, valid: false, special: false, points: 0,
      votes: [{ seat: 3, rejected: false }, { seat: 0, rejected: true }] },
  ] } });
  await expect(waiting).toHaveCount(0);
  const result = page.getByRole("list", { name: "Resultado da votação" });
  await expect(result.getByText("Carlos", { exact: true })).toHaveCSS("font-family", defaultFont);
  const repeated = result.getByRole("listitem").filter({ hasText: "Carlos" });
  const invalid = result.getByRole("listitem").filter({ hasText: "Cugo" });
  await expect(repeated).toContainText("Ana e Bot 1");
  await expect(repeated).toContainText("+5");
  await expect(repeated.getByRole("list", { name: "Votos em ordem de registro" }).getByText(/ votou /))
    .toHaveText(["Duda votou a favor", "Bia votou a favor"]);
  await expect(repeated).toContainText("Repetida");
  const votes = invalid.getByRole("list", { name: "Votos em ordem de registro" });
  await expect(votes.getByText(/ votou /)).toHaveText(["Duda votou a favor", "Ana votou contra"]);
  await expect(votes.locator('[data-slot="avatar"]')).toHaveCount(2);
  await expect(votes.getByTitle("Duda votou a favor").locator(".lucide-check")).toBeVisible();
  await expect(votes.getByTitle("Ana votou contra").locator(".lucide-x")).toBeVisible();
  await expect(result.getByText(/\d+ a favor · \d+ contra/)).toHaveCount(0);
  await expect(invalid).toContainText("0 pts");
  await expect(invalid).toContainText("Inválida");

  const sidebar = page.getByRole("region", { name: "Classificação da partida" });
  const ranks = sidebar.getByText(/^\d+º$/);
  await expect(ranks).toHaveText(["1º", "1º", "1º", "1º"]);
  const movingRow = sidebar.locator('[data-player-seat="2"]');
  await movingRow.evaluate(row => {
    const observer = new MutationObserver(() => {
      if (row.parentElement?.firstElementChild !== row) return;
      observer.disconnect();
      row.setAttribute("data-test-animation-count", String(row.getAnimations().length));
    });
    observer.observe(row.parentElement!, { childList: true });
  });

  update({ phase: "summary", players: [
    { ...players[0], score: 5, roundScore: 5 }, players[1],
    { ...players[2], score: 10, roundScore: 5 }, players[3],
  ] });
  await expect(ranks).toHaveText(["1º", "2º", "3º", "3º"]);
  await expect(sidebar.getByRole("listitem").nth(0)).toContainText("Bot 1");
  await expect(sidebar.getByRole("listitem").nth(1)).toContainText("Ana");
  await expect(movingRow).toHaveAttribute("data-test-animation-count", /^[1-9]\d*$/);
  const scoreboard = page.getByRole("list", { name: "Placar da rodada" });
  await expect(scoreboard.getByText("+5", { exact: true })).toHaveCount(2);
  await expect(scoreboard).toHaveCSS("max-width", "672px");
  const scores = await scoreboard.boundingBox();
  expect(Math.abs(scores!.x + scores!.width / 2 - (table!.x + table!.width / 2))).toBeLessThan(2);
  const leaders = scoreboard.getByRole("listitem").filter({ has: page.getByText("1º", { exact: true }) });
  await expect(leaders).toHaveCount(2);
  await expect(leaders.filter({ has: page.locator(".bg-quaternary") })).toHaveCount(2);
  await expect(scoreboard.locator(".bg-quaternary")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Estou pronto" })).toHaveAttribute("aria-keyshortcuts", "Enter");
  await page.keyboard.press("Enter");
  await expect.poll(() => gameCommands).toContainEqual({ type: "adedonha-ready", seat: 0, round: 1 });

  await page.emulateMedia({ reducedMotion: "reduce" });
  update({ phase: "draw", round: 2, letter: "M",
    timer: { deadline: Date.now() + 2500, duration: 2500, serverNow: Date.now() } });
  await expect(ranks).toHaveText(["1º", "1º", "1º", "1º"]);
  expect(await sidebar.locator("[data-player-seat]").evaluateAll(rows =>
    rows.flatMap(row => row.getAnimations()).length)).toBe(0);
  const nextTile = page.getByRole("img", { name: "Letra M" });
  await expect(nextTile).toHaveCSS("position", "fixed");
  await expect(nextTile).toHaveText("M");
  update({ phase: "answer", round: 2, letter: "M", answers: ["", "", "", ""] });
  await expect(nextTile).toHaveCSS("position", "static");
  expect(await nextTile.evaluate(element => element.getAnimations().length)).toBe(0);
});

test("Codenames abre uma sala vazia, inicia e reinicia o tabuleiro no mesmo endereço", async ({ page, isMobile }) => {
  sessionRole = "user";
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Codenames" };
  let creation: Record<string, unknown> | undefined;
  createRequest = input => {
    creation = input;
    wordRoom = lobbySchema.parse({ id: matchId, code: "123456789ABC", game: "codenames", rulesVersion: 1,
      status: "lobby", state: null, version: 1, hostId: id, capacity: 12, options: input.options, beta: true,
      participants: [{ userId: id, username: "Admin", displayName: "Admin", avatarUrl: null, seat: 0 }],
    });
    return wordRoom;
  };
  await page.goto("/jogos/codenames");
  const lobby = page.getByRole("region", { name: "Salas e partidas" });
  await lobby.getByRole("button", { name: "Criar sala", exact: true }).click();
  const createDialog = page.getByRole("dialog", { name: "Configurar sala" });
  await createDialog.getByLabel("Nome da sala").fill("Sala do Marco");
  await createDialog.getByRole("button", { name: "Criar sala", exact: true }).click();
  await expect(page).toHaveURL(/partida=123456789ABC$/);
  expect(creation).toMatchObject({ game: "codenames", entryAmount: 0 });
  await expect(page.getByRole("heading", { name: "Sala do Marco" })).toBeVisible();
  await expect(page.locator("[data-word-card]")).toHaveCount(0);
  const red = page.locator("[data-game-table-left-aside]").getByRole("region", { name: "Equipe Vermelha" });
  const blue = page.locator("[data-game-table-aside]").getByRole("region", { name: "Equipe Azul" });
  await expect(page.getByRole("heading", { name: /^Equipe (Azul|Vermelha)$/ })).toHaveCount(0);
  await expect(red.getByRole("button", { name: "Entrar na Equipe Vermelha" })).toBeVisible();
  if (!isMobile) {
    const [left, center, right] = await Promise.all([red.boundingBox(), page.getByLabel("Tempo para palpites").boundingBox(), blue.boundingBox()]);
    expect(left!.x + left!.width).toBeLessThan(center!.x);
    expect(center!.x + center!.width).toBeLessThan(right!.x);
  }
  await blue.getByRole("button", { name: "Entrar na Equipe Azul" }).click();
  await expect(blue.getByRole("link", { name: "Admin" })).toBeVisible();
  await page.getByLabel("Mestres por equipe").selectOption("2");
  const masters = blue.getByRole("region", { name: "Mestres-espiões" });
  await expect(masters.getByText("Vaga disponível", { exact: true })).toBeVisible();
  await masters.getByRole("button", { name: "Assumir vaga" }).click();
  await expect(masters.getByRole("link", { name: "Admin" })).toBeVisible();
  await masters.getByRole("button", { name: "Liberar vaga" }).click();
  await expect(blue.getByRole("region", { name: "Agentes" }).getByRole("link", { name: "Admin" })).toBeVisible();
  await masters.getByRole("button", { name: "Assumir vaga" }).click();
  await expect(masters.getByText("1/2", { exact: true })).toHaveCount(0);
  await expect(page.locator("[data-word-card]")).toHaveCount(0);
  await page.getByLabel("Tempo para palpites").selectOption("60");
  await page.getByRole("button", { name: "Iniciar partida" }).click();
  await expect(page.locator("[data-word-card]")).toHaveCount(25);
  expect(wordState?.guessSeconds).toBe(60);
  expect(wordState?.players[0].team).toBe("secondary");
  expect(wordState?.players[0].master).toBe(true);
  await expect(masters.getByRole("link", { name: "Admin" })).toBeVisible();
  await expect(blue.getByRole("button", { name: "Sair da equipe e assistir" })).toHaveCount(0);
  await expect(red.getByRole("button", { name: "Trocar de equipe para Equipe Vermelha" })).toHaveCount(0);
  await expect(masters.getByRole("button", { name: "Liberar vaga" })).toHaveCount(0);
  const menu = page.getByRole("button", { name: "Opções da partida" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Reiniciar partida", exact: true }).click();
  await expect(page.locator("[data-word-card]")).toHaveCount(0);
  await expect(page.getByLabel("Tempo para palpites")).toHaveValue("60");
  await expect(page).toHaveURL(/partida=123456789ABC$/);
});

test("Codenames deixa entrar em uma sala antes de o host iniciar", async ({ page }) => {
  sessionRole = "user";
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Codenames" };
  wordRoom = lobbySchema.parse({
    id: matchId, code: "123456789ABC", game: "codenames", rulesVersion: 1, status: "lobby", state: null,
    version: 1, hostId: matchId, capacity: 12, options: { mode: "codenames", name: "Sala aberta" }, beta: true,
    participants: [{ userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, seat: 0 }],
  });
  await page.goto("/jogos/codenames");
  await expect(page.getByText("Beta", { exact: true })).toBeVisible();
  await expect(page.getByText("Partidas gratuitas", { exact: false })).toBeVisible();
  await page.getByRole("region", { name: "Salas e partidas" }).getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/partida=123456789ABC$/);
  await expect(page.getByText("Host deve iniciar a partida", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Tempo para palpites")).toHaveCount(0);
  await expect(page.locator("[data-word-card]")).toHaveCount(0);
});

test("Codenames deixa entrar, trocar de equipe e voltar a assistir com a pista já aberta", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Codenames" };
  const participants = [{ userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, seat: 0 }];
  const common = { game: "codenames", rulesVersion: 1, capacity: 12, options: { mode: "codenames", name: "Sala aberta" },
    hostId: matchId, participants, development: true };
  wordState = createBoard(codenamesWords, [{ name: "Beto", team: "secondary" }], 1, () => 0);
  wordState = playBoard(wordState, 0, { game: "codenames", type: "word-master", claim: true }, 1);
  wordState = playBoard(wordState, 0, { game: "codenames", type: "word-clue", turn: 1, clue: { word: "Cozinha", quantity: 2 } }, 1);
  wordRoom = lobbySchema.parse({ ...common, id: matchId, code: "123456789ABC", status: "lobby", state: null, version: 2 });
  wordBoard = gameMatchSchema.parse({ ...common, id: crypto.randomUUID(), code: "ABCDEF123456", status: "playing", state: projectBoard(wordState, null), version: 3 });
  await page.goto("/jogos/codenames?partida=123456789ABC");
  const red = page.getByRole("region", { name: "Equipe Vermelha" });
  const blue = page.getByRole("region", { name: "Equipe Azul" });
  await blue.getByRole("button", { name: "Entrar na Equipe Azul" }).click();
  await expect(blue.getByRole("link", { name: "Admin" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Confirmar / })).toHaveCount(25);
  await expect(page.getByRole("status").filter({ hasText: "Selecione as palavras relacionadas à pista" })).toBeVisible();
  await red.getByRole("button", { name: "Trocar de equipe para Equipe Vermelha" }).click();
  await expect(red.getByRole("link", { name: "Admin" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Confirmar / })).toHaveCount(0);
  await red.getByRole("button", { name: "Sair da equipe e assistir" }).click();
  await expect(blue.getByRole("button", { name: "Entrar na Equipe Azul" })).toBeEnabled();
  await expect(page.locator("[data-codenames-clue-bar]").getByText("Cozinha", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/partida=123456789ABC$/);
});

test("Codenames apresenta pista e permissões de mestre, agente e espectador", async ({ page, isMobile }, testInfo) => {
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Codenames" };
  const people = [
    { userId: id, username: "Admin", displayName: "Mestre", avatarUrl: null, seat: 0 },
    { userId: matchId, username: "Beto", displayName: "Beto", avatarUrl: null, seat: 1 },
    { userId: crypto.randomUUID(), username: "Nina", displayName: "Nina", avatarUrl: null, seat: 2 },
    { userId: crypto.randomUUID(), username: "Ana", displayName: "Ana", avatarUrl: null, seat: 3 },
  ];
  wordState = createBoard(codenamesWords, people.map(person => ({
    name: person.displayName, team: person.seat < 2 ? "secondary" : "brand", master: person.seat === 0 || person.seat === 2,
  })), 1, () => 0);
  const common = { game: "codenames", rulesVersion: 1, capacity: 12, options: { mode: "codenames", name: "Papéis" }, hostId: id, participants: people, development: true };
  wordRoom = lobbySchema.parse({ ...common, id: matchId, code: "123456789ABC", status: "lobby", state: null, version: 2 });
  wordBoard = gameMatchSchema.parse({ ...common, id: crypto.randomUUID(), code: "ABCDEF123456", status: "playing", state: projectBoard(wordState, 0), version: 3 });
  await page.goto("/jogos/codenames?partida=123456789ABC");
  await expect(page.getByRole("status").filter({ hasText: "Envie uma pista para sua equipe" })).toBeVisible();
  const show = (seat: number | null) => {
    wordBoard = gameMatchSchema.parse({ ...wordBoard, status: wordState!.phase === "finished" ? "finished" : "playing",
      state: projectBoard(wordState!, seat), version: wordBoard!.version + 1 });
    sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
  };
  show(1);
  const waitingForClue = page.getByRole("status").filter({ hasText: "deve dar a pista" });
  await expect(waitingForClue.getByText("Mestre", { exact: true })).toBeVisible();
  await expect(waitingForClue.locator("[data-slot=avatar]")).toBeVisible();
  const wordCards = page.locator("[data-word-card]");
  await expect(page.locator('[data-word-card]:enabled')).toHaveCount(0);
  show(0);
  const ownCards = wordCards.and(page.locator('[data-identity="secondary"]'));
  await expect(wordCards.and(page.locator('[data-identity="secondary"]:enabled'))).toHaveCount(9);
  await expect(wordCards.and(page.locator(':not([data-identity="secondary"]):disabled'))).toHaveCount(16);
  const bar = page.locator("[data-codenames-clue-bar]");
  const quantity = bar.getByRole("combobox", { name: "Associações" });
  await expect(quantity).toHaveValue("1");
  const status = page.getByRole("status").filter({ hasText: "Envie uma pista para sua equipe" });
  await expect(status).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(status).not.toHaveCSS("font-family", /bebas.?neue/i);
  expect((await status.boundingBox())!.width).toBeLessThan((await page.getByLabel("Tabuleiro", { exact: true }).boundingBox())!.width);
  await expect(page.getByRole("button", { name: /^Confirmar / })).toHaveCount(0);
  const before = await bar.boundingBox();
  const firstFace = ownCards.first().locator("[data-slot=card]");
  const redFace = page.locator('[data-word-card][data-identity="brand"]').first().locator("[data-slot=card]");
  await expect(redFace).toHaveCSS("background-color", "rgb(254, 79, 63)");
  await expect(redFace).toHaveCSS("background-image", "none");
  const assassinFace = wordCards.and(page.locator('[data-identity="assassin"]')).locator("[data-slot=card]");
  await expect(assassinFace).toBeVisible();
  await expect(assassinFace.locator("svg")).toHaveCount(0);
  await expect(firstFace).toHaveCSS("box-shadow", /\b(?:6|8)px inset\b/);
  if (!isMobile) {
    const restingShadow = await firstFace.evaluate(element => getComputedStyle(element).boxShadow);
    await ownCards.first().hover();
    await expect(firstFace).toHaveCSS("box-shadow", restingShadow);
  }
  await ownCards.first().click();
  await ownCards.nth(1).click();
  await expect(quantity).toHaveValue("2");
  await expect(ownCards.first()).toHaveAttribute("aria-pressed", "true");
  await expect(firstFace).toHaveClass(/\binset-ring-tertiary\b/);
  await ownCards.first().click();
  await expect(ownCards.first()).toHaveAttribute("aria-pressed", "false");
  await expect(quantity).toHaveValue("1");
  await ownCards.nth(1).click();
  await expect(quantity).toHaveValue("0");
  await quantity.selectOption("unlimited");
  await expect(quantity).toHaveValue("unlimited");
  await ownCards.nth(1).click();
  await ownCards.nth(2).click();
  await expect(quantity).toHaveValue("2");
  await page.getByRole("textbox", { name: "Pista", exact: true }).fill("Cozinha");
  await page.getByRole("button", { name: "Enviar pista" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sua equipe está escolhendo" })).toBeVisible();
  await expect(bar.getByText("Cozinha", { exact: true })).toBeVisible();
  await expect(bar.getByLabel("Associações")).toHaveText("2");
  await expect(bar.getByText("Cozinha", { exact: true })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(bar.getByText("Cozinha", { exact: true })).toHaveCSS("font-family", /bebas.?neue/i);
  expect(await bar.getByText("Cozinha", { exact: true }).evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(30);
  await expect(bar.getByLabel("Associações")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(bar.getByText(/\brestantes\b/i)).toHaveCount(0);
  await expect(page.locator('[data-word-card][aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Passar a vez" })).toHaveCount(0);
  expect((await bar.boundingBox())!.height).toBe(before!.height);
  show(1);
  await expect(page.getByRole("status").filter({ hasText: "Selecione as palavras relacionadas" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Confirmar / })).toHaveCount(25);
  wordState = playBoard(wordState!, 1, { game: "codenames", type: "word-signal", turn: 1, cell: 0 }, 1);
  show(1);
  await expect(page.getByRole("status").filter({ hasText: "Confirme sua escolha" })).toBeVisible();
  show(3);
  await expect(page.getByRole("status").filter({ hasText: "A equipe adversária está escolhendo as palavras" })).toBeVisible();
  const markedCard = wordCards.first();
  await expect(markedCard.getByLabel("Beto", { exact: true })).toBeVisible();
  await expect(markedCard).toBeDisabled();
  const guestSeat = wordState!.players.length;
  wordState = changeBoardMember(wordState!, guestSeat, "Visitante");
  wordState = changeBoardMember(wordState, guestSeat, null);
  show(null);
  await expect(page.getByRole("status").filter({ hasText: "Palpites em andamento" })).toBeVisible();
  sockets.emit("match-spectators", { code: wordRoom.code, names: ["Tonho", "Visitante"] });
  const spectators = page.getByText("Espectadores: Tonho, Visitante", { exact: true });
  await expect(spectators).toHaveCount(1);
  await expect(spectators).toHaveClass(/\btext-muted\b/);
  sockets.emit("match-spectators", { code: wordRoom.code, names: [] });
  await expect(spectators).toHaveCount(0);
  await expect(markedCard.getByLabel("Beto", { exact: true })).toBeVisible();
  await expect(markedCard.locator("[data-slot=card]")).not.toHaveClass(/(?:^|\s)inset-ring-tertiary(?:\s|$)/);
  await expect(page.locator('[data-word-card][data-identity="hidden"]')).toHaveCount(25);
  await expect(page.locator('[data-word-card]:enabled')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Confirmar / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Passar a vez" })).toHaveCount(0);
  await expect(bar.getByText("Cozinha", { exact: true })).toBeVisible();
  const history = page.getByRole("complementary", { name: "Histórico da partida" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history.getByText("Cozinha", { exact: true })).toBeVisible();
  await page.locator("[data-word-board]").evaluate(async element => { await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)); });
  await page.screenshot({ path: testInfo.outputPath("codenames-spectator.png"), fullPage: true });
  const neutralCell = wordState.cards.findIndex(card => card.identity === "neutral");
  wordState = playBoard(wordState, 1, { game: "codenames", type: "word-guess", turn: 1, guess: 0, cell: neutralCell }, 1);
  show(null);
  const neutralFace = wordCards.nth(neutralCell).locator("[data-slot=card]");
  await expect(neutralFace).toHaveCSS("background-image", /\/games\/codenames\/civil\.png/);

  const assassinCell = wordState.cards.findIndex(card => card.identity === "assassin");
  wordState = playBoard(wordState, 2, { game: "codenames", type: "word-clue", turn: 2, clue: { word: "Floresta", quantity: 1 } }, 1);
  wordRoom = lobbySchema.parse({ ...wordRoom, hostId: matchId, version: wordRoom!.version + 1 });
  show(null);
  await expect(wordCards.nth(assassinCell)).toHaveAttribute("data-identity", "hidden");
  wordState = playBoard(wordState, 3, { game: "codenames", type: "word-guess", turn: 2, guess: 0, cell: assassinCell }, 1);
  show(null);
  await expect(bar.getByRole("status").filter({ hasText: "Equipe Azul venceu a rodada" })).toBeVisible();
  await expect(wordCards).toHaveCount(25);
  await expect(wordCards.locator("[data-word-label]")).toHaveCount(23);
  await expect(page.locator('[data-word-card][data-identity="hidden"], [data-word-card]:enabled')).toHaveCount(0);
  await expect(wordCards.nth(assassinCell).locator("[data-slot=card]")).toHaveCSS("background-image", /\/games\/codenames\/preto\.png/);
  await expect(wordCards.nth(assassinCell).locator("[data-word-label]")).toHaveCount(0);
  await expect(neutralFace).toHaveCSS("background-image", /\/games\/codenames\/civil\.png/);
  const redUnplayed = page.locator('[data-word-card][data-identity="brand"][data-revealed="false"]').first();
  await expect(redUnplayed.locator("[data-slot=card]")).toHaveCSS("background-image", "none");
  await expect(redUnplayed.locator("[data-slot=card]")).toHaveCSS("background-color", "rgb(254, 79, 63)");
  await expect(redUnplayed.locator("[data-word-label]")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Jogar novamente" })).toHaveCount(0);
  await expect(page.getByLabel("Tempo para palpites")).toHaveCount(0);

  wordRoom = lobbySchema.parse({ ...wordRoom, hostId: id, version: wordRoom.version + 1 });
  await page.reload();
  await expect(wordCards).toHaveCount(25);
  await bar.getByRole("button", { name: "Jogar novamente" }).click();
  await expect(wordCards).toHaveCount(25);
  await expect(bar.getByText("Equipe Azul venceu a rodada")).toHaveCount(0);
  await expect(page.locator('[data-word-card][data-identity="hidden"]')).toHaveCount(25);
  await expect(page).toHaveURL(/partida=123456789ABC$/);
});

test("Codenames sincroniza a sala, confirma uma palavra e abre o banco comunitário", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Codenames" };
  const options = { mode: "codenames", name: "Mesa de palavras" };
  const people = [{ userId: id, username: "Admin", displayName: "Agente", avatarUrl: null, equippedHatUrl: "/croin.png", seat: 0 },
    { userId: matchId, username: "Beto", displayName: "Mestre", avatarUrl: null, seat: 1 },
    { userId: crypto.randomUUID(), username: "Nina", displayName: "Nina", avatarUrl: null, seat: 2 }];
  wordState = createBoard(codenamesWords, people.map(person => ({
    name: person.displayName, team: person.seat === 2 ? "brand" : "secondary", master: person.seat === 2,
  })), 1, () => 0);
  wordState = playBoard(wordState, 1, { game: "codenames", type: "word-master", claim: true }, 1);
  wordState = playBoard(wordState, 1, { game: "codenames", type: "word-clue", turn: 1, clue: { word: "Cozinha", quantity: 2 } }, 1);
  const ownWord = wordState.cards.find(card => card.identity === "secondary")!.word;
  const common = { game: "codenames", rulesVersion: 1, capacity: 12, options, hostId: id, participants: people, beta: true };
  wordRoom = lobbySchema.parse({ ...common, id: matchId, code: "123456789ABC", status: "lobby", state: null, version: 2 });
  wordBoard = gameMatchSchema.parse({ ...common, id: crypto.randomUUID(), code: "ABCDEF123456", status: "playing", state: projectBoard(wordState, 0), version: 3 });
  await page.goto("/jogos/codenames");
  const rooms = page.getByRole("region", { name: "Salas e partidas" });
  await expect(rooms.getByText("Mesa de palavras")).toBeVisible();
  await expect(rooms.getByRole("button", { name: "Encerrar sala", exact: true })).toBeVisible();
  await expect(page.getByText("Em andamento", { exact: true })).toBeVisible();
  await rooms.getByRole("button", { name: "Abrir sala", exact: true }).click();
  const board = page.getByLabel("Tabuleiro", { exact: true });
  const cards = board.locator("[data-word-card]");
  await expect(cards).toHaveCount(25);
  await expect(board).toHaveCSS("container-type", "inline-size");
  await expect(cards.nth(1)).toHaveCSS("animation-delay", "0.013s");
  expect(await cards.first().evaluate(card => (card as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(isMobile ? 32 : 60);
  const red = page.locator("[data-game-table-left-aside]").getByRole("region", { name: "Equipe Vermelha" });
  const blue = page.locator("[data-game-table-aside]").getByRole("region", { name: "Equipe Azul" });
  await expect(red).toBeVisible();
  for (const [team, color] of [[red, "rgb(254, 79, 63)"], [blue, "rgb(66, 192, 227)"]] as const) {
    const agents = team.getByRole("region", { name: "Agentes" });
    const count = team.getByRole("img", { name: /^\d+ palavras restantes$/ });
    const masters = team.getByRole("region", { name: "Mestres-espiões" });
    for (const piece of [agents, count, masters]) await expect(piece).toHaveCSS("background-color", color);
    await expect(count).toHaveText(/^\d+$/);
    await expect(team.getByText("Palavras restantes", { exact: true })).toHaveCount(0);
    const [top, middle, bottom] = await Promise.all([agents.boundingBox(), count.boundingBox(), masters.boundingBox()]);
    expect(top!.y + top!.height).toBeLessThan(middle!.y);
    expect(middle!.y + middle!.height).toBeLessThan(bottom!.y);
  }
  const ambient = page.locator("[data-codenames-ambient]");
  await expect(ambient).toHaveAttribute("data-codenames-ambient", "secondary");
  const assertViewportLayout = async () => {
    const { width, height } = page.viewportSize()!;
    await expect.poll(() => page.evaluate(() => {
      const { scrollHeight, scrollWidth } = document.documentElement;
      return { scrollHeight, scrollWidth };
    })).toEqual({ scrollHeight: height, scrollWidth: width });
    await expect.poll(() => ambient.locator("..").boundingBox()).toEqual({ x: 0, y: 0, width, height });
    await expect(board).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-codenames-clue-bar]")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-game-table-left-aside]")).toBeInViewport();
    await expect(page.locator("[data-game-table-aside]")).toBeInViewport();
  };
  await assertViewportLayout();
  const viewport = page.viewportSize()!;
  await page.setViewportSize(isMobile ? { width: 390, height: 650 } : { width: 1280, height: 600 });
  await assertViewportLayout();
  await page.setViewportSize(viewport);
  await assertViewportLayout();
  for (const [role, name] of [["Agentes", "Agente"], ["Mestres-espiões", "Mestre"]]) {
    const panel = blue.getByRole("region", { name: role });
    const player = panel.getByRole("link", { name });
    await expect(player).toBeVisible();
    const [card, heading, profile] = await Promise.all([panel.boundingBox(), panel.getByRole("heading").boundingBox(), player.boundingBox()]);
    const centerBelowHeading = (heading!.y + heading!.height + card!.y + card!.height) / 2;
    expect(Math.abs(profile!.y + profile!.height / 2 - centerBelowHeading)).toBeLessThanOrEqual(8);
  }
  await expect(blue.getByRole("button", { name: "Sair da equipe e assistir" })).toBeVisible();
  if (!isMobile) {
    const [left, center, right] = await Promise.all([red.boundingBox(), board.boundingBox(), blue.boundingBox()]);
    expect(center!.width).toBeLessThanOrEqual(1056);
    expect(Math.abs(center!.x - (left!.x + left!.width) - (right!.x - (center!.x + center!.width)))).toBeLessThanOrEqual(1);
    const layout = (await page.locator("[data-game-table-layout]").boundingBox())!;
    const leftGap = center!.x - (left!.x + left!.width);
    const rightGap = right!.x - (center!.x + center!.width);
    expect(Math.abs(left!.x - layout.x - leftGap)).toBeLessThanOrEqual(20);
    expect(Math.abs(layout.x + layout.width - (right!.x + right!.width) - rightGap)).toBeLessThanOrEqual(20);
    expect(left!.x + left!.width).toBeLessThan(center!.x);
    expect(center!.x + center!.width).toBeLessThan(right!.x);
    expect(Math.abs(left!.y - center!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(right!.y - center!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(left!.height - right!.height)).toBeLessThanOrEqual(1);
    const bar = await page.locator("[data-codenames-clue-bar]").boundingBox();
    expect(Math.abs(bar!.width - center!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(bar!.y - (center!.y + center!.height) - 12)).toBeLessThanOrEqual(1);
    const [firstRow, lastRow] = await Promise.all([
      board.locator("[data-word-cell]").first().boundingBox(), board.locator("[data-word-cell]").last().boundingBox(),
    ]);
    expect(firstRow!.height).toBeGreaterThan(96);
    expect(Math.abs(firstRow!.height - lastRow!.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(page.viewportSize()!.height - (bar!.y + bar!.height) - 16)).toBeLessThanOrEqual(1);
    await expect(board.locator("[data-word-card]").first().locator("[data-slot=card]")).toBeVisible();
    await page.getByRole("button", { name: "Opções da partida" }).click();
    await page.getByRole("button", { name: "Esconder barra lateral" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(async () => {
      const [panel, grid] = await Promise.all([red.boundingBox(), board.boundingBox()]);
      return Math.abs(panel!.y - grid!.y);
    }).toBeLessThanOrEqual(1);
    await expect(board).toHaveCSS("width", "1056px");
    await page.getByRole("button", { name: "Opções da partida" }).click();
    await page.getByRole("button", { name: "Mostrar barra lateral" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(async () => {
      const [panel, grid] = await Promise.all([red.boundingBox(), board.boundingBox()]);
      return Math.abs(panel!.y - grid!.y);
    }).toBeLessThanOrEqual(1);
  }
  await expect(board.locator('[data-identity="hidden"]')).toHaveCount(25);
  const wordLabel = board.getByRole("button", { name: ownWord, exact: true }).locator("[data-word-label]");
  await expect(wordLabel).toHaveCSS("text-transform", "uppercase");
  await expect(wordLabel).toHaveCSS("font-family", /bebas.?neue/i);
  if (!isMobile) expect(await wordLabel.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThan(24);
  await expect(wordLabel).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(wordLabel).toHaveCSS("color", "rgb(0, 0, 0)");
  const history = page.getByRole("complementary", { name: "Histórico da partida" });
  const historyEntries = history.getByRole("listitem");
  await expect(historyEntries).toHaveCount(1);
  await expect(historyEntries.first().getByRole("link", { name: "Mestre" })).toBeVisible();
  await expect(historyEntries.first().getByText("Cozinha", { exact: true })).toBeVisible();
  await expect(historyEntries.first().getByLabel("Associações")).toHaveText("2");
  await expect(page.getByRole("button", { name: "Passar a vez" })).toBeDisabled();
  const initialCard = await board.getByRole("button", { name: ownWord, exact: true }).locator("..").boundingBox();
  const anotherWord = wordState.cards.find(card => card.word !== ownWord)!.word;
  const anotherCard = board.getByRole("button", { name: anotherWord, exact: true });
  if (!isMobile) {
    const face = anotherCard.locator("[data-slot=card]");
    const restingShadow = await face.evaluate(element => getComputedStyle(element).boxShadow);
    await anotherCard.hover();
    await expect(face).not.toHaveCSS("box-shadow", restingShadow);
  }
  wordSignalReceipts = [];
  await board.getByRole("button", { name: ownWord, exact: true }).click();
  await expect(board.locator("[data-word-card]:enabled")).toHaveCount(25);
  await anotherCard.click();
  await expect(anotherCard).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => wordSignalReceipts?.length).toBe(2);
  await expect(board.locator('[data-revealed="true"]')).toHaveCount(0);
  const marked = board.getByRole("button", { name: ownWord, exact: true });
  await expect(marked).toHaveAttribute("aria-pressed", "true");
  const signal = marked.locator("[data-slot=card] [data-slot=avatar]");
  await expect(signal).toHaveCSS("width", "20px");
  await expect(signal.locator('[data-slot="avatar-hat"]')).toBeVisible();
  await expect(marked.locator("[data-slot=card]")).not.toHaveClass(/(?:^|\s)inset-ring-tertiary(?:\s|$)/);
  await expect(signal).toHaveCSS("box-shadow", "none");
  await marked.evaluate(async element => { await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)); });
  const signalBox = await signal.boundingBox();
  const labelBox = await wordLabel.boundingBox();
  expect(Math.abs(signalBox!.x - labelBox!.x)).toBeLessThanOrEqual(1);
  expect(signalBox!.y + signalBox!.height).toBeLessThan(labelBox!.y);
  const confirmation = page.getByRole("button", { name: `Confirmar ${ownWord}` });
  const confirmBox = await confirmation.boundingBox();
  expect(confirmBox!.y).toBeLessThan(labelBox!.y);
  expect(confirmBox!.x).toBeGreaterThan(signalBox!.x);
  await confirmation.click();
  await expect(board.locator('[data-revealed="true"]')).toHaveCount(1);
  for (const receipt of wordSignalReceipts) receipt();
  wordSignalReceipts = null;
  await expect(anotherCard).toHaveAttribute("aria-pressed", "true");
  await expect(historyEntries).toHaveCount(1);
  const firstGuess = historyEntries.first().getByRole("group", { name: "Cartas viradas" }).locator('[data-revealed-word="secondary"]');
  await expect(firstGuess.getByText(ownWord, { exact: true })).toBeVisible();
  await expect(firstGuess.getByRole("link", { name: "Agente" })).toBeVisible();
  const revealed = board.getByRole("button", { name: `${ownWord} · Equipe Azul` });
  await expect(revealed).toBeVisible();
  const revealedBox = await revealed.locator("..").boundingBox();
  expect(Math.abs(revealedBox!.height - initialCard!.height)).toBeLessThan(1);
  expect(Math.abs(revealedBox!.width - initialCard!.width)).toBeLessThan(1);
  const revealedFace = revealed.locator("[data-slot=card]");
  await expect(revealedFace.locator("svg")).toHaveCount(0);
  await expect(revealedFace).toHaveCSS("animation-duration", "0.42s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(revealedFace).toHaveCSS("animation-name", "none");
  await expect(cards.nth(1)).toHaveCSS("animation-name", "none");
  await expect(revealed.locator("[data-word-label]")).toHaveCount(0);
  await expect(revealedFace).toHaveCSS("background-color", "rgb(66, 192, 227)");
  await expect(revealedFace).toHaveCSS("background-image", /\/games\/codenames\/azul\.png/);
  await expect(revealedFace).toHaveCSS("background-size", "cover");
  await expect(revealedFace).toHaveCSS("background-position", "50% 50%");
  await expect(revealedFace).toHaveCSS("box-shadow", /\b2px inset\b/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const unrevealedLabel = anotherCard.locator("[data-word-label]");
  await expect(unrevealedLabel).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(unrevealedLabel).toHaveCSS("background-color", /^rgba\(0, 0, 0, 0\.32\d*\)$/);
  const secondWord = wordState!.cards.find(card => card.identity === "secondary" && card.word !== ownWord)!.word;
  await page.getByRole("button", { name: `Confirmar ${secondWord}`, exact: true }).click();
  await expect(historyEntries.first().locator("[data-revealed-word]")).toHaveCount(2);
  await expect(historyEntries.first().locator("[data-revealed-word]").last().getByText(secondWord, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Passar a vez" })).toBeEnabled();
  await page.getByRole("button", { name: "Passar a vez" }).click();
  await expect(ambient).toHaveAttribute("data-codenames-ambient", "brand");
  await expect(ambient).toHaveCSS("background-color", "rgb(254, 79, 63)");
  wordState = playBoard(wordState!, 0, { game: "codenames", type: "word-team", team: "brand" }, 1);
  wordState = playBoard(wordState, 2, { game: "codenames", type: "word-clue", turn: 2, clue: { word: "Viagem", quantity: 2 } }, 1);
  wordBoard = gameMatchSchema.parse({ ...wordBoard, version: wordBoard!.version + 1, state: projectBoard(wordState, 0) });
  sockets.emit("room", { room: wordRoom, board: wordBoard, frames: [], reset: true });
  const assassin = wordState.cards.find(card => card.identity === "assassin")!.word;
  await expect(historyEntries).toHaveCount(2);
  await expect(historyEntries.first().getByText("Viagem", { exact: true })).toBeVisible();
  await expect(historyEntries.first().getByRole("group", { name: "Cartas viradas" })).toHaveCount(0);
  await expect(historyEntries.last().getByText("Cozinha", { exact: true })).toBeVisible();
  await expect(historyEntries.last().locator('[data-revealed-word="secondary"]').getByText(ownWord, { exact: true })).toBeVisible();
  await board.getByRole("button", { name: assassin, exact: true }).click();
  await page.getByRole("button", { name: `Confirmar ${assassin}` }).click();
  await expect(page.getByRole("status").filter({ hasText: "Equipe Azul venceu a rodada" })).toBeVisible();
  const result = page.getByRole("dialog", { name: "Resultado da partida" });
  await expect(result).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ver resultado", exact: true })).toBeVisible();
  await expect(result).toHaveCount(0);
  await expect(result).toContainText("Equipe Azul venceu a partida!");
  await page.keyboard.press("Escape");
  await expect(result).toBeHidden();
  await page.getByRole("button", { name: "Jogar novamente", exact: true }).click();
  await expect(board.locator('[data-identity="hidden"]')).toHaveCount(25);
  await expect(page).toHaveURL(/partida=123456789ABC$/);
  if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  await page.goto("/jogos/codenames?aba=palavras");
  await expect(page.getByRole("link", { name: "Palavras" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Girassol", { exact: true })).toBeVisible();
});

test("Spyfall gerencia locais e seleciona a ilustração pela biblioteca de mídia", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "spyfall", slug: "spyfall", name: "Spyfall" };
  spyfallLocations = [];
  dixitMedia = [{ id, name: "Ilustração.webp", width: 400, height: 400, title: "", description: "",
    url: `/api/v1/media/${id}.webp`, bytes: 10, createdAt: new Date().toISOString() }];
  await page.route("**/api/v1/media/*.webp", route => route.fulfill({ path: "public/games/dixit/card.png", contentType: "image/png" }));
  await page.goto(`/admin/jogos/${matchId}`);
  const region = page.getByRole("region", { name: "Locais do Spyfall" });
  await expect(region.getByText("Cadastre e ative pelo menos dois locais para iniciar uma partida.")).toBeVisible();
  await region.getByRole("button", { name: "Cadastrar local" }).click();
  const dialog = page.getByRole("dialog", { name: "Cadastrar local" });
  await expect(dialog.getByRole("button", { name: "Selecionar ícone" })).toHaveCount(0);
  await dialog.getByLabel("Nome", { exact: true }).fill("Aquário novo");
  await expect(dialog.getByLabel("Categoria", { exact: true })).toHaveCount(0);
  await dialog.getByLabel("Identidades (uma por linha)").fill("bióloga\nvisitante");
  await dialog.getByRole("button", { name: "Selecionar imagem" }).click();
  const picker = page.getByRole("dialog", { name: "Selecionar imagem" });
  await picker.getByRole("checkbox", { name: "Selecionar Ilustração.webp" }).click();
  await picker.getByRole("button", { name: "Usar imagem" }).click();
  await expect(dialog.getByText("Aquário novo", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Salvar local" }).click();
  const row = region.getByRole("button", { name: "Editar Aquário novo" });
  await expect(row).toBeVisible();
  await row.click();
  const editor = page.getByRole("dialog", { name: "Editar local" });
  await expect(editor.getByLabel("Identidades (uma por linha)")).toHaveValue("bióloga\nvisitante");
  await editor.getByRole("switch", { name: "Local ativo" }).uncheck();
  await editor.getByRole("button", { name: "Salvar local" }).click();
  await expect(row).toContainText("Inativo");
  await row.click();
  await editor.getByRole("button", { name: "Excluir local" }).click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(row).toHaveCount(0);
});

test("Spyfall valida JSON e preserva locais ao importar e reimportar uma exportação", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "spyfall", slug: "spyfall", name: "Spyfall" };
  spyfallLocations = [{ id, version: 1, name: "Biblioteca", identities: ["Guia"], active: false, imageUrl: null }];
  await page.goto(`/admin/jogos/${matchId}`);
  const region = page.getByRole("region", { name: "Locais do Spyfall" });
  const dialog = page.getByRole("dialog", { name: "Importar locais do Spyfall" });
  const importButton = dialog.getByRole("button", { name: "Importar locais" });
  await region.getByRole("button", { name: "Importar JSON" }).click();
  await dialog.getByLabel("Arquivo JSON").setInputFiles({
    name: "invalid.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify([
      { name: "Local válido", identities: ["Guia"] },
      { name: "Local inválido", identities: [] },
    ])),
  });
  await importButton.click();
  await expect(dialog.getByRole("alert")).toContainText("Local 2 (identities)");
  await expect(region.getByRole("button", { name: "Editar Local válido", includeHidden: true })).toHaveCount(0);

  await dialog.getByLabel("Arquivo JSON").setInputFiles({
    name: "locations.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify([
      { name: " biblioteca ", identities: ["Visitante"] },
      { name: "Observatório", identities: ["Visitante", "Astrônoma"] },
    ])),
  });
  await importButton.click();
  const summary = page.getByRole("dialog", { name: "Resultado da importação" });
  await expect(summary.getByRole("status")).toContainText("Importados (1) · Observatório");
  await expect(summary.getByRole("status")).toContainText("Ignorados (1) · biblioteca");
  await summary.getByRole("button", { name: "Concluir" }).click();
  await expect(region.getByRole("button", { name: "Editar Observatório" })).toBeVisible();

  const downloadEvent = page.waitForEvent("download");
  await region.getByRole("button", { name: "Exportar JSON" }).click();
  const download = await downloadEvent;
  const exported = (await download.path())!;
  expect(JSON.parse(await readFile(exported, "utf8"))).toEqual([
    { name: "Biblioteca", identities: ["Guia"], active: false, imageUrl: null },
    { name: "Observatório", identities: ["Visitante", "Astrônoma"], active: true, imageUrl: null },
  ]);
  await region.getByRole("button", { name: "Importar JSON" }).click();
  await dialog.getByLabel("Arquivo JSON").setInputFiles(exported);
  await importButton.click();
  await expect(summary.getByRole("status")).toContainText("Importados (0)");
  await expect(summary.getByRole("status")).toContainText("Ignorados (2)");
});

test("Spyfall exibe pontuação e vitórias independentes no lobby, sem filtro de período", async ({ page }) => {
  upcoming = { ...game, moduleId: "spyfall", slug: "spyfall", name: "Spyfall" };
  await page.goto("/jogos/spyfall");
  const ranking = page.getByRole("region", { name: "Ranking", exact: true });
  const categories = ranking.getByRole("group", { name: "Categoria do ranking" });
  await expect(categories.getByRole("button")).toHaveCount(2);
  await expect(categories.getByRole("button", { name: "Pontuação" })).toHaveAttribute("aria-pressed", "true");
  const points = ranking.getByRole("list", { name: "Ranking de pontuação em Spyfall" });
  await expect(points.getByRole("listitem")).toHaveText("1Beto8");
  await categories.getByRole("button", { name: "Vitórias" }).click();
  const wins = ranking.getByRole("list", { name: "Ranking de vitórias em Spyfall" });
  await expect(wins.getByRole("listitem")).toHaveText("1Admin3");
  await expect(ranking.getByRole("navigation")).toHaveCount(0);
});

test("Spyfall em sala mista protege cartas, restaura descartes privados e redistribui na mesma URL", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1720, height: 920 });
  const driver = gameDriver("spyfall");
  const options = gameDefinitions.spyfall.defaults;
  const code = "ABCDEF654321";
  const participants = [
    { userId: id, username: "Admin", displayName: "Ana", avatarUrl: null, seat: 0 },
    { userId: "93089d02-0b34-4b78-9d3e-f2679c190b61", username: "", displayName: "Bia local", avatarUrl: null, seat: 1, localControllerId: id },
    { userId: "93089d02-0b34-4b78-9d3e-f2679c190b62", username: "", displayName: "Caio local", avatarUrl: null, seat: 2, localControllerId: id },
    { userId: "93089d02-0b34-4b78-9d3e-f2679c190b63", username: "Davi", displayName: "Davi", avatarUrl: null, seat: 3 },
  ];
  upcoming = { ...game, moduleId: "spyfall", slug: "spyfall", name: "Spyfall" };
  await page.route("**/api/v1/media/*.webp", route => route.fulfill({ path: "public/games/dixit/card.png", contentType: "image/png" }));
  let state = driver.create({ setup: participants.map(person => ({ kind: "human", name: person.displayName })),
    options, content: spyfallMatchLocations }, "Ana");
  (state as { roles: (string | null)[] }).roles = ["guia", null, "visitante", "recepcionista"];
  let version = 0;
  const publish = (status: "playing" | "finished" = "playing") => {
    const view = driver.project(state);
    if (!("clock" in view)) throw Error("Spyfall projection expected");
    loveRoom = gameRoomSchema.parse({ id: matchId, code, game: "spyfall", rulesVersion: driver.rulesVersion, version: ++version,
      capacity: 4, options, hostId: id, development: true, status, participants,
      state: { ...view, ...(status === "playing" && { localSeats: [1, 2], localVoted: view.ballot ? [1] : [] }) } });
    sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  };
  let reads = 0;
  await page.route("**/api/v1/matches/ABCDEF654321/local-identity", route => {
    reads++;
    const { seat } = route.request().postDataJSON();
    const view = driver.projectFor(state, seat);
    if (!("clock" in view)) throw Error("Spyfall projection expected");
    return route.fulfill({ json: { identity: view.identity, voted: view.voted } });
  });
  publish();
  await page.goto(`/jogos/spyfall?partida=${code}`);
  const board = page.getByTestId("spyfall-table");
  const actor = board.getByRole("combobox", { name: "Jogador neste aparelho" });
  await expect(board.getByRole("timer", { name: "Tempo restante" })).toHaveText("08:00");
  await expect(page.getByRole("banner")).toContainText("Dev");
  await expect(page.getByRole("banner")).not.toContainText("8 min");
  await actor.selectOption("1");
  await expect(page.getByRole("button", { name: "Adivinhar local" })).toHaveCount(0);
  await board.getByRole("button", { name: "Revelar carta" }).click();
  await expect(board.getByText("Espião", { exact: true })).toBeVisible();
  await board.getByRole("button", { name: "Ocultar carta" }).click();
  await expect(board.getByText("Espião", { exact: true })).toHaveCount(0);
  await board.getByRole("button", { name: "Revelar carta" }).click();
  await expect(board.getByText("Espião", { exact: true })).toBeVisible();
  expect(reads).toBe(2);

  const location = board.getByRole("button", { name: "Aquário", exact: true });
  await expect(board.getByRole("heading", { name: "Locais", exact: true })).toBeVisible();
  await expect(location).toHaveText("Aquário");
  await expect(location.locator("svg")).toHaveCount(0);
  await expect(location.locator(`[style*="${spyfallMatchLocations[0].imageUrl}"]`)).toHaveCount(1);
  if (!isMobile) {
    const first = await board.getByRole("listitem").first().boundingBox();
    const last = await board.getByRole("listitem").last().boundingBox();
    const actions = await page.locator("[data-game-actions]").boundingBox();
    expect(first!.height).toBeCloseTo(last!.height, 0);
    expect(last!.y + last!.height).toBeGreaterThan(810);
    expect(last!.y + last!.height).toBeLessThanOrEqual(actions!.y);
  }
  await location.click();
  await expect(location).toHaveAttribute("aria-pressed", "true");
  await expect(location).toHaveAttribute("data-discarded", "true");
  await actor.selectOption("2");
  await expect(location).toHaveAttribute("aria-pressed", "false");
  await board.getByRole("button", { name: "Revelar carta" }).click();
  const agent = driver.projectFor(state, 2);
  if (!("clock" in agent) || agent.identity?.spy !== false) throw Error("Agent expected");
  const artwork = agent.locationCards!.find(card => agent.identity?.spy === false && card.name === agent.identity.location)!.imageUrl;
  const privateCard = board.getByTestId("spyfall-private-card");
  const thumbnail = privateCard.locator(`[style*="${artwork}"]`);
  await expect(thumbnail).toBeVisible();
  const imageBox = (await thumbnail.boundingBox())!;
  const roleBox = (await privateCard.getByText("visitante", { exact: true }).boundingBox())!;
  expect(imageBox.width).toBe(imageBox.height);
  expect(imageBox.x + imageBox.width).toBeLessThanOrEqual(roleBox.x);
  await actor.selectOption("1");
  await expect(location).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await actor.selectOption("2");
  await expect(location).toHaveAttribute("aria-pressed", "false");
  await actor.selectOption("1");
  await expect(location).toHaveAttribute("aria-pressed", "true");
  await location.click();
  await expect(location).toHaveAttribute("aria-pressed", "false");
  expect(gameCommands).toEqual([]);

  await page.getByRole("button", { name: "Iniciar cronômetro" }).click();
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "spyfall-control", control: "start-timer" });
  state = driver.apply(state, { type: "spyfall-control", control: "start-timer" });
  publish();
  await page.getByRole("button", { name: "Acusar jogador" }).click();
  const accusation = page.getByRole("dialog", { name: "Acusar jogador" });
  await accusation.getByLabel("Suspeito").selectOption("3");
  await accusation.getByRole("button", { name: "Confirmar" }).click();
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "spyfall-accuse", seat: 1, target: 3 });
  state = driver.apply(state, { type: "spyfall-accuse", seat: 1, target: 3 });
  publish();
  await actor.selectOption("2");
  const ballot = page.getByRole("group", { name: "Votação" });
  await expect(ballot).toContainText("Davi é espião?");
  await expect(ballot).toContainText("1 de 3 votos");
  await ballot.getByRole("button", { name: "Não", exact: true }).click();
  const ballotId = (state as { ballot: { id: string } }).ballot.id;
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "spyfall-vote", seat: 2, ballot: ballotId, yes: false });
  state = driver.apply(state, { type: "spyfall-vote", seat: 2, ballot: ballotId, yes: false });
  publish();
  await actor.selectOption("0");
  await ballot.getByRole("button", { name: "Não", exact: true }).click();
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "spyfall-vote", seat: 0, ballot: ballotId, yes: false });
  state = driver.apply(state, { type: "spyfall-vote", seat: 0, ballot: ballotId, yes: false });
  publish();
  await expect(ballot).toHaveCount(0);

  await page.reload();
  await expect(actor).toBeVisible();
  await expect(board.getByText("Espião", { exact: true })).toHaveCount(0);
  await actor.selectOption("0");
  await location.click();
  await expect(location).toHaveAttribute("aria-pressed", "true");
  await actor.selectOption("1");
  await location.click();
  await expect(location).toHaveAttribute("data-discarded", "true");
  await board.getByRole("button", { name: "Revelar carta" }).click();
  const beginGuess = page.getByRole("button", { name: "Adivinhar local" });
  await beginGuess.click();
  const confirmation = page.getByRole("dialog", { name: "Adivinhar local" });
  await expect(confirmation).toContainText("você não poderá desistir");
  await expect(confirmation.getByRole("combobox")).toHaveCount(0);
  await confirmation.getByRole("button", { name: "Voltar" }).click();
  await expect(location).toHaveAttribute("data-discarded", "true");
  await beginGuess.click();
  await confirmation.getByRole("button", { name: "Revelar identidade" }).click();
  const revealSpy = { type: "spyfall-reveal-spy", seat: 1 } as const;
  await expect.poll(() => gameCommands.at(-1)).toEqual(revealSpy);
  state = driver.apply(state, revealSpy);
  publish();

  await expect(board.getByRole("status")).toContainText("Bia local se revelou como espião e está tentando adivinhar o local");
  await expect(page.getByRole("button", { name: /Acusar jogador|Adivinhar local|Pausar|Retomar/ })).toHaveCount(0);
  const confirmGuess = page.locator("[data-game-actions]").getByRole("button", { name: "Confirmar palpite" });
  await expect(confirmGuess).toBeDisabled();
  await expect(location).not.toHaveAttribute("data-discarded", "true");
  await location.click();
  await expect(location).toHaveAttribute("aria-pressed", "true");
  await expect(confirmGuess).toBeEnabled();

  const timer = board.getByRole("timer", { name: "Tempo restante" });
  const frozen = await timer.textContent();
  await page.reload();
  await actor.selectOption("0");
  await expect(board.getByRole("status")).toContainText("Aguarde a confirmação do palpite.");
  await expect(timer).toHaveText(frozen!);
  await expect(location).toHaveCount(0);
  await expect(confirmGuess).toHaveCount(0);
  await actor.selectOption("1");
  await expect(confirmGuess).toBeDisabled();
  const correctLocation = (state as { location: number }).location;
  await board.getByRole("button", { name: spyfallMatchLocations[correctLocation].name, exact: true }).click();
  await confirmGuess.click();
  const guess = { type: "spyfall-guess", seat: 1, location: correctLocation } as const;
  await expect.poll(() => gameCommands.at(-1)).toEqual(guess);
  state = driver.apply(state, guess);
  publish("finished");
  const result = page.getByRole("dialog", { name: "Vitória dos espiões" });
  await expect(board.getByText("Um espião acertou o local.", { exact: true })).toBeVisible();
  await expect(result).toHaveCount(0);
  await expect(result.locator("[data-spyfall-secret-location]")).toHaveCSS("background-image", new RegExp(artwork!));
  const winner = result.getByRole("listitem").first();
  await expect(winner).toContainText("Bia local");
  await expect(winner.getByRole("img", { name: "Vencedor" })).toBeVisible();
  await expect(winner.getByText("4 pontos", { exact: true })).toBeAttached();
  await result.getByRole("button", { name: "Jogar novamente" }).click();
  await expect(result).toHaveCount(0);
  await expect(board.getByRole("timer", { name: "Tempo restante" })).toHaveText("08:00");
  await expect(location).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(new RegExp(code));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  let canceled = 0;
  await page.route(`**/api/v1/matches/${code}/end-test`, route => {
    const { expectedVersion } = route.request().postDataJSON();
    expect(expectedVersion).toBe(loveRoom?.version);
    canceled++;
    loveRoom = null;
    return route.fulfill({ json: { ok: true } });
  });
  const exit = page.getByRole("button", { name: "Encerrar teste", exact: true });
  const leave = page.getByRole("dialog", { name: "Encerrar partida de teste?" });
  await expect(leave).toHaveCount(0);
  await exit.click();
  await expect(leave).toBeVisible();
  await expect(leave.getByRole("button", { name: "Abandonar sozinho" })).toHaveCount(0);
  await leave.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(leave).toHaveCount(0);
  await expect(exit).toBeFocused();
  await exit.click();
  await leave.getByRole("button", { name: "Voltar ao lobby" }).click();
  await expect(page).toHaveURL("/jogos/spyfall");
  expect(canceled).toBe(0);

  await page.goto(`/jogos/spyfall?partida=${code}`);
  await exit.click();
  await leave.getByRole("button", { name: "Cancelar partida", exact: true }).click();
  await expect.poll(() => canceled).toBe(1);
  const cancelled = page.getByRole("dialog", { name: "Partida cancelada" });
  await expect(cancelled).toBeVisible();
  await expect(page).toHaveURL(`/jogos/spyfall?partida=${code}`);
  await expect(leave).toHaveCount(0);
  await expect(cancelled.getByRole("button", { name: "Jogar novamente" })).toHaveCount(0);
  await cancelled.getByRole("button", { name: "Voltar ao lobby" }).click();
  await expect(page).toHaveURL("/jogos/spyfall");
});

test("HEXISLAND reserva a criação de salas ao modo dev", async ({ page }) => {
  upcoming = { ...game, id: matchId, slug: "hexisland", moduleId: "hexisland", name: "HEXISLAND" };
  sessionRole = "user";
  await page.goto("/jogos/hexisland");
  await expect(page.getByText("Dev", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar sala", exact: true })).toHaveCount(0);
  await page.goto("/jogos/hexisland");
  await expect(page.getByRole("button", { name: "Criar sala", exact: true })).toHaveCount(0);

  sessionRole = "developer";
  await page.goto("/jogos/hexisland");
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Casual", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Bots", exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("switch", { name: "Somente bots", exact: true })).toHaveCount(0);
});

test("HEXISLAND adiciona e edita bots pelo + do lobby Dev", async ({ page }) => {
  upcoming = { ...game, id: matchId, slug: "hexisland", moduleId: "hexisland", name: "HEXISLAND" };
  sessionRole = "developer";
  const code = "ABCDEF654321";
  const botId = "93089d02-0b34-4b78-9d3e-f2679c190b5d";
  createRequest = input => {
    expect(input).toMatchObject({ game: "hexisland", bots: 0, onlyBots: false });
    loveRoom = lobbySchema.parse({
      game: input.game, options: input.options, capacity: input.capacity,
      id: matchId, code, rulesVersion: 1, version: 1, status: "lobby", state: null,
      development: true, hostId: id, onlineUserIds: [id],
      participants: [{ userId: id, username: "Ana", displayName: "Ana", avatarUrl: null, seat: 0 }],
    });
    return loveRoom;
  };
  await page.route(`**/api/v1/matches/${code}/casual-seat`, async route => {
    const lobby = lobbySchema.parse(loveRoom);
    const { change, expectedVersion } = route.request().postDataJSON();
    expect(expectedVersion).toBe(lobby.version);
    const humans = lobby.participants.filter(person => !person.bot);
    const participants = change.type === "remove" ? humans : [...humans, {
      userId: botId, username: "", displayName: change.settings.name, avatarUrl: null, seat: 1, bot: true,
    }];
    loveRoom = lobbySchema.parse({ ...lobby, participants, version: lobby.version + 1 });
    await route.fulfill({ json: loveRoom });
  });
  await page.goto("/jogos/hexisland");
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox", { name: "Bots", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Criar sala", exact: true }).click();
  await expect(page).toHaveURL(`/jogos/hexisland?partida=${code}`);
  await page.getByRole("button", { name: "Adicionar participante", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Convidar online" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Adicionar jogador local" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Adicionar bot" }).click();
  await dialog.getByLabel("Nome do bot").fill("Atlas");
  await dialog.getByRole("button", { name: "Adicionar à sala" }).click();
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Editar Atlas" }).click();
  await dialog.getByLabel("Nome do bot").fill("Nina");
  await dialog.getByRole("button", { name: "Salvar vaga" }).click();
  await page.getByRole("button", { name: "Editar Nina" }).click();
  await dialog.getByRole("button", { name: "Remover vaga" }).click();
  await expect(page.getByRole("button", { name: "Editar Nina" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Adicionar participante", exact: true })).toBeVisible();
  expect(loveRoom).toMatchObject({ development: true, entryAmount: 0, bots: 0 });
});

test("HEXISLAND no modo dev envia a jogada do tabuleiro e retoma o estado confirmado", async ({ page }, testInfo) => {
  const desktop = testInfo.project.name === "desktop";
  if (desktop) await page.setViewportSize({ width: 1600, height: 900 });
  upcoming = { ...game, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", slug: "hexisland", moduleId: "hexisland", name: "HEXISLAND" };
  const options = { mode: "hexisland" };
  const state = parseHexislandMatch(hexislandDriver.create({
    options, setup: [{ name: "Ana", kind: "human" }, { name: "Beto", kind: "human" }],
  }, "Ana"));
  const seat = state.game.turn;
  state.log = ["Partida iniciada.", { type: "card", player: seat, card: null }];
  loveRoom = gameRoomSchema.parse({
    id: matchId, code: "ABCDEF654321", game: "hexisland", rulesVersion: 1, version: 2, capacity: 2, options,
    hostId: id, participants: [{ userId: id, username: "Admin", displayName: state.game.players[seat].name, avatarUrl: null, seat }],
    development: true, status: "playing", state: hexislandDriver.projectFor(state, seat),
  });
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(method, canvas, args) {
        const blocked = sessionStorage.getItem("hexisland-test-block-webgl") === "true";
        return blocked && String(args[0]).startsWith("webgl") ? null : Reflect.apply(method, canvas, args);
      },
    });
  });
  const terrainImage = page.waitForResponse(response => response.url().endsWith("/games/hexisland/forest.webp"));
  await page.goto("/jogos/hexisland?partida=ABCDEF654321");
  expect((await terrainImage).ok()).toBe(true);
  const table = page.locator("[data-game-table-layout]");
  const board = table.locator("svg[data-board-root]");
  const actionBar = table.locator("[data-game-actions]");
  const controls = page.locator("[data-match-controls]");
  await expect(controls.getByRole("button", { name: "Opções da partida" })).toBeVisible();
  await expect(table.locator("[data-game-title]")).toHaveCount(0);
  const leftAside = table.locator("[data-game-table-left-aside]");
  const rightAside = table.locator("[data-game-table-aside]");
  const history = rightAside.getByRole("complementary", { name: "Histórico da partida" });
  await expect(history.getByText("Partida iniciada.", { exact: true })).toBeVisible();
  await expect(history.getByRole("img", { name: "Carta de desenvolvimento" })).toBeVisible();
  const dicePanel = leftAside.getByRole("region", { name: "Dados" });
  const hand = table.locator("[data-game-table-content]").getByLabel("Sua mão", { exact: true });
  await expect(leftAside.getByLabel("Banco de recursos")).toBeVisible();
  await expect(rightAside.getByLabel("Jogadores da mesa", { exact: true })).toBeVisible();
  await expect(hand).toBeVisible();
  await expect(leftAside.getByRole("heading", { name: "Suas cartas" })).toBeVisible();
  await expect(actionBar.getByRole("status")).toContainText("Escolha um vértice livre");
  await expect(board.locator("[data-terrain]")).toHaveCount(19);
  for (const [terrain, file, count] of [["wood", "forest", 4], ["brick", "hills", 3], ["sheep", "pasture", 4], ["wheat", "fields", 4], ["ore", "mountains", 3], ["desert", "desert", 1]] as const) {
    await expect(board.locator(`[data-terrain="${terrain}"] image[href="/games/hexisland/${file}.webp"]`)).toHaveCount(count);
  }
  const clipId = await board.locator("clipPath").getAttribute("id");
  await expect(board.locator(`image[clip-path="url(#${clipId})"]`)).toHaveCount(19);
  const terrainBorders = board.locator('path[stroke="#F4DFA6"]');
  await expect(terrainBorders).toHaveAttribute("stroke-width", "6");
  await expect(terrainBorders).toHaveAttribute("vector-effect", "non-scaling-stroke");
  const bordersPath = (await terrainBorders.getAttribute("d"))!;
  expect(bordersPath.match(/L/g)).toHaveLength(Object.keys(state.game.board.edges).length);
  expect(bordersPath.match(/A8 8/g)).toHaveLength(19 * 6);
  await expect(board.locator("clipPath path")).toHaveAttribute("d", /A8 8/);
  await expect(board.locator("[data-terrain] path[stroke], [data-terrain] polygon[stroke]")).toHaveCount(0);
  await expect(board.locator("[data-production-token] foreignObject .backdrop-blur-md")).toHaveCount(18);
  if (desktop) {
    await expect(dicePanel.getByText("Aguardando a rolagem")).toBeVisible();
    await expect.poll(async () => {
      const surface = await board.boundingBox();
      const resources = await hand.boundingBox();
      const dock = await actionBar.boundingBox();
      if (!surface || !resources || !dock) return false;
      const gap = dock.y - resources.y - resources.height;
      return resources.y >= surface.y + surface.height - 1 && gap >= -1 && gap <= 32;
    }).toBe(true);
  }
  await expect(actionBar.getByRole("button", { name: "Rolar dados" })).toHaveCount(0);
  await openMatchOptions(page);
  const show3D = page.getByRole("button", { name: "Usar tabuleiro 3D", exact: true });
  if (await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  })) {
    await show3D.click();
    await expect(table.locator("[data-board-3d] canvas")).toBeVisible();
    await expect(page.getByText("O navegador não conseguiu abrir o tabuleiro 3D. A mesa voltou ao 2D.")).toHaveCount(0);
    await openMatchOptions(page);
    await page.getByRole("button", { name: "Usar tabuleiro 2D", exact: true }).click();
    await expect(table.locator("svg[data-board-root]")).toBeVisible();
  }
  await page.evaluate(() => sessionStorage.setItem("hexisland-test-block-webgl", "true"));
  await openMatchOptions(page);
  await show3D.click();
  const unavailable = page.getByText("O navegador não conseguiu abrir o tabuleiro 3D. A mesa voltou ao 2D.");
  await expect(unavailable).toBeVisible();
  await expect(table.locator("svg[data-board-root]")).toBeVisible();
  await openMatchOptions(page);
  await show3D.click();
  await expect(unavailable).toHaveCount(1);
  await closeMatchOptions(page);
  const firstVertex = page.getByRole("button", { name: "Construir povoado aqui", exact: true }).first();
  await expect(firstVertex).toBeVisible();
  const vertex = await firstVertex.getAttribute("data-pick");
  if (desktop) {
    await firstVertex.focus();
    await firstVertex.press("Enter");
  } else {
    await firstVertex.tap();
  }
  await expect.poll(() => gameCommands).toEqual([{ type: "hexisland-move", move: { type: "buildSettlement", vertex } }]);
  const next = parseHexislandMatch(hexislandDriver.apply(state, { type: "hexisland-resolved", seat, move: { type: "buildSettlement", vertex: vertex! } }));
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 3, state: hexislandDriver.projectFor(next, seat) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(page.locator("[data-building]")).toHaveCount(1);
  const built = history.getByRole("listitem").filter({ has: page.getByRole("img", { name: "Povoado", exact: true }) });
  await expect(built.getByText("construiu", { exact: true })).toBeVisible();
  await expect(built.getByText(state.game.players[seat].name, { exact: true })).toHaveAttribute("style", /color-mix/);
  await expect(built.locator('[data-slot="avatar"]')).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-building]")).toHaveCount(1);
  const firstRoad = page.getByRole("button", { name: "Construir estrada aqui", exact: true }).first();
  await firstRoad.focus();
  await expect(firstRoad).toBeFocused();
  const edge = (await firstRoad.getAttribute("data-pick"))!;
  await firstRoad.press("Space");
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "hexisland-move", move: { type: "buildRoad", edge } });
  const withRoad = parseHexislandMatch(hexislandDriver.apply(next, { type: "hexisland-resolved", seat, move: { type: "buildRoad", edge } }));
  const hexProducing = Object.values(withRoad.game.board.hexes).find(tile => tile.token === 5)!;
  const producingVertex = Object.values(withRoad.game.board.vertices).find(candidate => candidate.hexes.includes(hexProducing.id))!;
  const rolling = {
    ...withRoad, game: {
      ...withRoad.game, privateSeed: 321, turn: seat, phase: { type: "roll" as const },
      buildings: { ...withRoad.game.buildings, [producingVertex.id]: { owner: String(seat), kind: "city" as const } },
    },
  };
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 4, state: hexislandDriver.projectFor(rolling, seat) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(board.locator('[data-board-motion="road"]')).toHaveCount(1);
  await expect(history.getByRole("img", { name: "Estrada" })).toBeVisible();
  const roll = page.getByRole("button", { name: "Rolar dados", exact: true });
  if (desktop) {
    await expect(dicePanel.getByRole("button", { name: "Rolar dados" })).toBeVisible();
    await openMatchOptions(page);
    await page.getByRole("button", { name: "Esconder barra lateral", exact: true }).click();
    await closeMatchOptions(page);
    await expect(actionBar.getByRole("button", { name: "Rolar dados" })).toBeVisible();
    await openMatchOptions(page);
    await page.getByRole("button", { name: "Mostrar barra lateral", exact: true }).click();
    await closeMatchOptions(page);
  } else {
    await expect(actionBar.getByRole("button", { name: "Rolar dados" })).toBeVisible();
  }
  await roll.click();
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "hexisland-move", move: { type: "rollDice" } });
  const rolled = parseHexislandMatch(hexislandDriver.apply(rolling, { type: "hexisland-resolved", seat, move: { type: "rollDice" } }));
  const [first, second] = rolled.game.dice!;
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 5, state: hexislandDriver.projectFor(rolled, seat) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  if (desktop) {
    await expect(dicePanel.getByRole("img", { name: `Dados: ${first} e ${second}` })).toBeVisible();
    await expect(dicePanel.getByText(String(first + second), { exact: true })).toBeVisible();
    await expect(dicePanel.getByText(`Rolagem de ${rolled.game.players[seat].name}`)).toBeVisible();
  } else {
    await expect(actionBar.getByRole("img", { name: `Dados: ${first} + ${second} = ${first + second}` })).toBeVisible();
  }
  const rollEntry = history.getByRole("listitem").filter({ hasText: "rolou" });
  await expect(rollEntry.getByRole("img", { name: `dado ${first}`, exact: true })).toBeVisible();
  await expect(rollEntry.getByRole("img", { name: `dado ${second}`, exact: true })).toBeVisible();
  const production = history.getByRole("listitem").filter({ hasText: "recebeu" });
  await expect(production.getByRole("img", { name: /: [2-9]$/ }).first()).toBeVisible();

  const resources = { wood: 5, brick: 2, sheep: 0, wheat: 0, ore: 1 };
  const discarding = parseHexislandMatch({
    ...rolled, discardWindow: 6,
    game: {
      ...rolled.game, dice: [3, 4], phase: { type: "discard", pending: { [String(seat)]: 4 } },
      players: rolled.game.players.map((player, index) => index === seat ? { ...player, resources } : player),
    },
  });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 6, state: hexislandDriver.projectFor(discarding, seat) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  const discard = page.getByRole("dialog", { name: "Descartar 4 cartas" });
  const available = discard.getByRole("region", { name: "Recursos disponíveis" });
  await expect(available.getByRole("listitem")).toHaveText(["Madeira5", "Tijolo2", "Lã0", "Trigo0", "Minério1"]);
  await expect(discard.getByRole("button", { name: "mais Lã" })).toBeDisabled();
  const submitDiscard = discard.getByRole("button", { name: "Descartar", exact: true });
  await expect(submitDiscard).toBeDisabled();
  for (let index = 0; index < 4; index++) {
    await discard.getByRole("button", { name: "mais Madeira" }).click();
  }
  await expect(available.getByRole("listitem").first()).toHaveText("Madeira5");
  await submitDiscard.click();
  const move = { type: "discard" as const, resources: { wood: 4, brick: 0, sheep: 0, wheat: 0, ore: 0 } };
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "hexisland-move", move, window: 6 });
  const robberTurn = hexislandDriver.apply(discarding, { type: "hexisland-resolved", seat, move });
  loveRoom = gameRoomSchema.parse({ ...loveRoom, version: 7, state: hexislandDriver.projectFor(robberTurn, seat) });
  sockets.emit("room", { room: loveRoom, frames: [], reset: true });
  await expect(discard).toHaveCount(0);
  const robberTarget = board.getByRole("button", { name: /^Mover o ladrão para/ }).first();
  const hex = (await robberTarget.getAttribute("data-pick"))!;
  await robberTarget.click();
  await expect.poll(() => gameCommands.at(-1)).toEqual({ type: "hexisland-move", move: { type: "moveRobber", hex } });
  const moved = hexislandDriver.apply(robberTurn, { type: "hexisland-resolved", seat, move: { type: "moveRobber", hex } });
  const publicView = hexislandDriver.project(moved);
  archivedReplay = gameReplaySchema.parse({
    match: { ...historyMatch, game: "hexisland", gameId: upcoming.id, code: loveRoom.code, options, development: true, frameCount: 1 },
    finalState: null,
    frames: [{ version: 8, action: { type: "step" }, state: publicView }],
    offset: 0, hasMore: false,
  });
  await page.route("**/games/hexisland/forest.webp", route => route.fulfill({ status: 404 }));
  const missingImage = page.waitForResponse(response => response.url().endsWith("/games/hexisland/forest.webp") && response.status() === 404);
  await page.goto(`/admin/jogos/${upcoming.id}/partidas/${matchId}`);
  await missingImage;
  const replayBoard = page.locator("svg[data-board-root]");
  await expect(replayBoard.locator('[data-terrain="wood"] path[fill="#375114"]')).toHaveCount(4);
  await expect(replayBoard.locator("[data-pick]")).toHaveCount(0);
  await expect(replayBoard.locator('[data-board-motion="robber"]')).toHaveAttribute("data-hex-id", hex);
  await expect(page.getByRole("img", { name: "Ladrão", exact: true })).toBeVisible();
});


test("Love Letter mantém histórico contínuo com marcadores de rodada e resultados públicos", async ({ page }, testInfo) => {
 prepareLoveTable();
 if (!loveRoom || loveRoom.status === "lobby" || !("privateInfo" in loveRoom.state)) throw new Error("Fixture Love Letter ausente");
 loveRoom.state.round=2;
 loveRoom.state.history=[{type:"round",round:1},{type:"play",round:1,actor:0,card:1,target:1,guess:9,result:"eliminated",eliminated:1},
  {type:"summary",round:1,winners:[0],winnerCards:[{seat:0,value:9}],reason:"highest-card",awards:loveRoom.state.players.map((p,seat)=>({seat,tokens:seat<=1?1:0,gained:seat<=1?1:0,spy:seat===1})),matchWinners:[]},
  {type:"round",round:2},{type:"play",round:2,actor:0,card:5,target:4,discarded:2,result:"replaced"},{type:"play",round:2,actor:4,card:0,result:"discarded"},
  {type:"play",round:2,actor:3,card:1,target:1,guess:2,result:"miss"},
  {type:"play",round:2,actor:2,card:2,target:3,result:"inspected"}];
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 const history=page.getByRole("complementary",{name:"Histórico da partida"});
 await expect(history.locator("details, summary")).toHaveCount(0);
 await expect(history.getByRole("listitem").filter({hasText:/^Rodada \d+$/})).toHaveText(["Rodada 2","Rodada 1"]);
 const roundMarker=history.locator("[data-history-separator]").first();
 const separator=await roundMarker.locator("p").evaluate(element=>{
  const row=element.getBoundingClientRect();
  const label=element.querySelector("span")!.getBoundingClientRect();
  return {centered:Math.abs((row.left+row.right-label.left-label.right)/2)<1,
   leftLine:parseFloat(getComputedStyle(element,"::before").width)>0,
   rightLine:parseFloat(getComputedStyle(element,"::after").width)>0};
 });
 expect(separator).toEqual({centered:true,leftLine:true,rightLine:true});
 await expect(roundMarker).toHaveCSS("border-bottom-width","0px");
 const discard=history.getByRole("listitem").filter({hasText:"Bot 4 descartou Padre"}).last();
 await expect(discard).toBeVisible();
 await expect(discard.locator('[data-slot="avatar"]')).toHaveText("B");
 await expect(discard.getByRole("img",{name:"2 · Padre",exact:true})).toBeVisible();
 await expect(discard.locator("xpath=following-sibling::li[1]")).toContainText("Ana jogou Príncipe em Bot 4");
 const prince=history.getByRole("listitem").filter({hasText:"Ana jogou Príncipe em Bot 4"}).last();
 await expect(prince).not.toContainText("descartou");
 await expect(prince.getByRole("img",{name:"5 · Príncipe",exact:true})).toBeVisible();
 await expect(history.getByText("Palpite: Padre",{exact:true})).toBeVisible();
 const response=history.getByRole("listitem").filter({hasText:"Bot 1 não era o Padre."}).last();
 await expect(response).toBeVisible();
 await expect(response.locator('[data-slot="avatar"]')).toHaveText("B");
 await expect(response.getByRole("img")).toHaveCount(0);
 const guard=history.getByRole("listitem").filter({hasText:"Bot 3 jogou Guarda em Bot 1"}).last();
 await expect(guard).not.toContainText("Não sou");
 await expect(guard).not.toContainText("Errou");
 await expect(response.locator("xpath=following-sibling::li[1]")).toContainText("Bot 3 jogou Guarda em Bot 1");
 await expect(history.getByRole("listitem").filter({hasText:"Bot 4 jogou Espiã"}).last()).toHaveText("BBot 4 jogou Espiã");
 await expect(history).not.toContainText("Carta descartada");
 await expect(history).not.toContainText("o alvo continua na rodada");
 await expect(history).not.toContainText("Consultou a carta do alvo");
 await expect(history.getByText("Bot 2 jogou Padre em Bot 3",{exact:true})).toBeVisible();

 await expect(history.getByText("Ana ganhou a rodada")).toBeVisible();
 const winner=history.getByRole("listitem").filter({hasText:"Ana ganhou a rodada"}).last();
 await expect(winner.locator('[data-slot="avatar"]')).toHaveText("A");
 await expect(winner.getByRole("img",{name:"9 · Princesa",exact:true})).toBeVisible();
 const spy=history.getByRole("listitem").filter({hasText:"Bot 1 ganhou uma ficha pela Espiã"}).last();
 await expect(spy).toBeVisible();
 await expect(spy.locator('[data-slot="avatar"]')).toHaveText("B");
 await expect(spy.getByRole("img",{name:"0 · Espiã",exact:true})).toBeVisible();
 await expect(winner).not.toContainText("Espiã");
 await expect(history).not.toContainText("Placar:");
 await expect(history).not.toContainText("Maior carta");
 await expect(history).not.toContainText("+1 ficha");
 await expect(history.getByText("Palpite: Princesa")).toBeVisible();
 const play=history.getByRole("listitem").filter({hasText:"Ana jogou Guarda em Bot 1"}).last();
 await expect(play.getByRole("img",{name:"1 · Guarda",exact:true})).toBeVisible();
 await expect(play.locator('[data-slot="avatar"]')).toHaveCount(1);
 await expect(play.getByRole("link",{name:"Ana",exact:true}).last()).toBeVisible();
 await page.screenshot({path:testInfo.outputPath("love-history.png"),fullPage:true});
 const hit=history.getByRole("listitem").filter({hasText:"Bot 1 era a Princesa."}).last();
 await expect(hit).toBeVisible();
 await expect(hit.getByRole("img",{name:"9 · Princesa",exact:true})).toBeVisible();
 await expect(hit).not.toContainText("Acertou");
 await expect(hit.locator('[data-slot="avatar"]')).toHaveText("B");
 await expect(hit.locator("xpath=following-sibling::li[1]")).toContainText("Ana jogou Guarda em Bot 1");
 await expect(play).not.toContainText("Acertou");
 await expect(history).not.toContainText("Bot 2: 4 (ao jogar Padre).");
 await expect(history.getByText("Bot 2 jogou Padre em Bot 3",{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});


test("Love Letter libera a decisão confirmada sem pausa extra de apresentação", async ({ page }) => {
 prepareLoveTable();
 if (!loveRoom || loveRoom.status === "lobby" || !("privateInfo" in loveRoom.state)) throw Error("Fixture Love Letter ausente");
 loveRoom.state.turn = 1;
 loveRoom.state.legalActions = [];
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect(page.getByTestId("love-table-scene")).toBeVisible();
 await expect.poll(() => sockets.sockets.sockets.size).toBeGreaterThan(0);
 loveRoom.version++;
 loveRoom.state.turn = 0;
 loveRoom.state.legalActions = [{ type: "play", card: 4 }];
 sockets.emit("room", { room: loveRoom, frames: [], reset: false });
 const card = page.getByRole("button", { name: "Jogar 4 · Criado", exact: true });
 await expect(card).toBeEnabled({ timeout: 1800 });
 await card.click();
 await expect.poll(() => gameCommands).toEqual([{ type: "play", card: 4 }]);
});


for (const mode of ["classic", "modern"] as const) test(`Love Letter: cartas fora da rodada à esquerda no modo ${mode}`, async ({ page }, testInfo) => {
 prepareLoveTable();
 if (!loveRoom || loveRoom.status === "lobby") throw Error("Fixture Love Letter ausente");
 const engine = createLove([{ name: "Ana", kind: "human" }, { name: "Bot 1", kind: "normal" }], mode);
 loveRoom = gameRoomSchema.parse({ ...loveRoom, capacity: 2, bots: 1, options: { mode, brutal: false }, state: projectLove(engine, 0) });
 await page.goto(`/jogos/love-letter?partida=${loveRoom.code}`);
 const table = page.getByTestId("love-table-scene");

   const localCards = table.getByLabel("Cartas fora da rodada", { exact: true }).locator('[data-table-card-face]').locator("..");
   await expect(localCards.first()).toHaveCSS("overflow", "visible");
   await expect(localCards.first().locator("[data-table-card-face] > span").first()).toHaveCSS("overflow", "hidden");
   await expect(localCards.first().locator("[data-table-card-face] > span > span").first()).toHaveCSS("overflow", "visible");

   const removed = table.getByLabel("Cartas fora da rodada", { exact: true });
   const cards = removed.locator("[data-table-card-face]");
   await expect(cards).toHaveCount(3);
   const opponent = table.locator('[data-table-anchor="hand:1"] [data-table-card-face]').first();
   const deck = table.locator('[data-table-anchor="deck"]');
   await expect.poll(async () => {
    const a = (await cards.first().boundingBox())!;
    const b = (await opponent.boundingBox())!;
    return Math.abs(a.width - b.width) + Math.abs(a.height - b.height);
   }).toBeLessThan(2);
   const bounds = (await removed.boundingBox())!;
   const deckBounds = (await deck.boundingBox())!;
   expect(bounds.x).toBeGreaterThanOrEqual(0);
   expect(bounds.x + bounds.width).toBeLessThan(deckBounds.x);

 await page.screenshot({ path: testInfo.outputPath("removed-cards.png") });
});


for (const withFrames of [false, true]) test(`Love Letter aguarda a animação final e mais 1,5 segundo antes do resultado ${withFrames ? "com frames públicos" : "com snapshot"}`, async ({ page }) => {
 prepareLoveTable();
 await page.emulateMedia({ reducedMotion: "no-preference" });
 await page.goto("/jogos/love-letter?partida=ABCDEF654321");
 await expect.poll(() => roomWatches.some(watch => watch.code === loveRoom!.code)).toBe(true);
 const table = page.getByTestId("love-table-scene");
 const initial = loveRoom!.state as LoveView;
 const coins = page.getByRole("img", { name: "1 de 3 fichas para vencer", exact: true });
 await expect(coins).toBeVisible();
 const offsets = await coins.locator("[data-love-token]").evaluateAll(elements => elements.map(element => element.getBoundingClientRect()));
 expect(offsets[1].left).toBeLessThan(offsets[0].right);
 loveRoom = gameRoomSchema.parse({ ...loveRoom!, status: "finished", version: loveRoom!.version + 1,
  state: { ...initial, phase: "over", winners: [0], legalActions: [], players: initial.players.map((player, seat) => seat === 0 ? { ...player, tokens: 3 } : player) } });
 sockets.emit("room", { room: loveRoom, reset: false, frames: withFrames ? [
  { version: loveRoom.version, action: { type: "step" }, state: { ...loveRoom.state, legalActions: [], privateInfo: [], players: (loveRoom.state as LoveView).players.map(player => ({ ...player, hand: null })) } },
 ] : [] });
 const result = page.getByRole("dialog", { name: "Resultado da partida" });
 await expect(table).toHaveAttribute("data-table-animating", "");
 await expect(result).toHaveCount(0);
 await expect(table).not.toHaveAttribute("data-table-animating", "");
 await page.waitForTimeout(1000);
 await expect(result).toHaveCount(0);
 await expect(result).toBeVisible({ timeout: 2500 });
 await page.keyboard.press("Escape");
 const reopen = table.locator("[data-game-actions]").getByRole("button", { name: "Ver resultado", exact: true });
 await expect(reopen).toBeVisible();
 await reopen.click();
 await expect(result).toBeVisible();
});

test("Skull: o histórico Dev legado mantém replay e bloqueia revanche", async ({page}) => {
 const driver = gameDriver("skull"), options = gameDefinitions.skull.defaults;
 const code = "ABCDEF654321";
 const max = gameDefinitions.skull.maxPlayers(options);
 upcoming = {...game,moduleId:"skull",slug:"skull",name:"Skull"};
 function finish(count: number, played: boolean) {
  const setup = Array.from({ length: count }, (_, seat) => ({ name: `Bot ${seat+1}`, kind: played && seat===0 ? "human" as const : "normal" as const }));
  const projection = socialViewSchema.parse(driver.project(driver.create({setup,options},"Ana")));
  const state = socialViewSchema.parse({ ...projection, phase:"over", winners:[0] });
  loveRoom = gameMatchSchema.parse({id:matchId,code,game:"skull",rulesVersion:1,version:3,status:"finished",beta:true,
    development:true,options,capacity:count,hostId:id,bots:count-Number(played),onlyBots:!played,
    participants:played ? [{userId:id,username:"Ana",displayName:"Ana",avatarUrl:null,seat:0}] : [],state});
  archivedReplay = gameReplaySchema.parse({
    match:{...historyMatch,code,game:"skull",development:true,options,frameCount:1,
      players:state.players.map((player,seat)=>({seat,userId:null,name:player.name,score:player.score,winner:seat===0,bot:true}))},
    finalState:state,frames:[{version:1,action:{type:"start"},state:projection}],offset:0,hasMore:false,
  });
 }
 const url = `/jogos/skull?partida=${code}`;
 const result = page.getByRole("dialog", {name:"Resultado da partida"});
 const rematch = result.getByRole("button", {name:"Propor revanche", exact:true});
 const replay = result.getByRole("button", {name:"Rever partida", exact:true});
 finish(4, false);
 await page.goto(url);
 await expect(rematch).toBeDisabled();
 await expect(replay).toBeEnabled();

 finish(max, true);
 await page.reload();
 await expect(rematch).toBeDisabled();
 await expect(replay).toBeEnabled();

 finish(max, false);
 await page.reload();
 await expect(rematch).toBeVisible();
 await expect(rematch).toBeDisabled();
 await replay.click();
 await expect(page.getByRole("slider", {name:"Ir para jogada", exact:true})).toBeVisible();
 await page.getByRole("button", {name:"Voltar ao resultado", exact:true}).click();
 await expect(result).toBeVisible();
 await expect(rematch).toBeDisabled();
});

for (const count of [3, 4, 5, 6]) test(`Skull: mesa de ${count} jogadores separa mão e pilhas e envia escolhas autorizadas`, async ({page,isMobile},testInfo) => {
 if(!isMobile)await page.setViewportSize({width:1366,height:768});
 const driver = gameDriver("skull"), options = gameDefinitions.skull.defaults;
 const setup = Array.from({length:count},(_,i)=>({name:i ? `Bot ${i}` : "Ana",kind:"human" as const}));
 let state = driver.parse({...driver.create({setup,options},"Ana") as object, starter:0,turn:0});
 upcoming = {...game,moduleId:"skull",slug:"skull",name:"Skull"};
 const code="ABCDEF654321";
 const room = () => gameRoomSchema.parse({id:matchId,code,game:"skull",rulesVersion:1,version:2,capacity:count,options,hostId:id,development:true,status:"playing",bots:0,
  participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],state:driver.projectFor(state,0)});
 loveRoom=room();
 await page.goto(`/jogos/skull?partida=${code}`);
 const table=page.getByTestId("skull-table");
 await expect(table.getByLabel("0 discos na mesa", {exact:true})).toHaveText("0");
 await expect(table.getByRole("timer")).toHaveCount(0);
 await expect(page.getByText("30 s",{exact:true})).toHaveCount(0);
 await expect(table.getByRole("group",{name:/Jogador /})).toHaveCount(count);
 if(count===6&&!isMobile){
  const box=async (name:string)=>(await table.getByRole("group",{name:`Jogador ${name}`,exact:true}).boundingBox())!;
  const [left,topLeft,topMid,topRight,right]=await Promise.all([box("Bot 1"),box("Bot 2"),box("Bot 3"),box("Bot 4"),box("Bot 5")]);
  const center=(b:{x:number;width:number})=>b.x+b.width/2;
  expect(center(topLeft)-center(left)).toBeGreaterThan(100);
  expect(center(right)-center(topRight)).toBeGreaterThan(100);
  expect(topLeft.x+topLeft.width).toBeLessThan(topMid.x);
  expect(topMid.x+topMid.width).toBeLessThan(topRight.x);
 }

 await expect(table.locator('[data-skull-mat="light"]')).toHaveCount(count);
 await expect(table.locator("[data-skull-empty-pile]")).toHaveCount(count);
 await expect(table.locator("[data-skull-mat] svg")).toHaveCount(0);
 for(const empty of await table.locator("[data-skull-empty-pile]").all())await expect(empty).toHaveCSS("border-top-style","dashed");
 for(const mat of await table.locator("[data-skull-mat]").all()){
  const shape=await mat.evaluate(element=>({width:element.getBoundingClientRect().width,height:element.getBoundingClientRect().height,radius:parseFloat(getComputedStyle(element).borderTopLeftRadius),padding:parseFloat(getComputedStyle(element).paddingLeft)}));
  expect(shape.width).toBeCloseTo(shape.height,0);
  expect(shape.padding).toBe(16);
  expect(shape.radius).toBeLessThan(shape.width/4);
 }

 await expect(table.locator('[data-skull-mat][aria-current="true"]')).toHaveCount(1);
 await expect(table.getByRole("group",{name:"Jogador Ana",exact:true})).not.toHaveClass(/shadow-/);
 await expect(table.getByRole("group",{name:"Tabuleiro de Ana: 0 de 2 desafios",exact:true})).toHaveClass(/ring-brand/);
 const sidebar=page.getByLabel("Jogadores da mesa",{exact:true});
 await expect(sidebar.getByRole("listitem")).toHaveCount(count);
 await expect(sidebar.getByText(/Você|desafios/)).toHaveCount(0);
 await expect(sidebar.getByRole("img",{name:"0 de 2 fichas para vencer",exact:true})).toHaveCount(count);
 await expect(sidebar.locator("svg.lucide-disc")).toHaveCount(count);
 await expect(table.locator("[data-love-token]")).toHaveCount(0);
 const hand=table.getByLabel("Sua mão",{exact:true});
 for (const [name, file] of [["Flor", "flower"], ["Caveira", "skull"]]) {
  const image = hand.getByRole("img", { name, exact: true }).first().locator(`img[src="/games/skull/${file}.webp"]`);
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
 }
 await expect(table.getByText(/^(Flores|Caveira|\d+ cartas)$/)).toHaveCount(0);
 await expect(hand).toBeInViewport({ratio:1});
 for(const card of await hand.getByRole("button").all())await expect(card).toBeInViewport({ratio:1});
 const size=await hand.getByRole("img",{name:"Caveira",exact:true}).boundingBox();
 expect(size!.width).toBeGreaterThanOrEqual(isMobile?60:80);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollHeight-window.innerHeight)).toBeLessThanOrEqual(2);
 const flowerBox=(await hand.getByRole("img",{name:"Flor",exact:true}).first().boundingBox())!;
 const skullBox=(await hand.getByRole("img",{name:"Caveira",exact:true}).boundingBox())!;
 const pileBox=(await table.getByRole("button",{name:"Revelar pilha de Ana",exact:true}).boundingBox())!;
 expect(flowerBox.x).toBeLessThan(pileBox.x);expect(skullBox.x).toBeGreaterThan(pileBox.x);
 const surface=(await table.locator("[data-skull-surface]").boundingBox())!;
 expect(surface.y+surface.height).toBeGreaterThan(skullBox.y+skullBox.height);
 await page.screenshot({path:testInfo.outputPath("skull.png")});

 await expect(table.getByLabel("Sua mão",{exact:true}).getByRole("img",{name:"Caveira",exact:true})).toHaveCount(1);
 await expect(table.getByLabel("Sua mão",{exact:true}).getByRole("img",{name:"Flor",exact:true})).toHaveCount(3);
 await table.getByRole("group",{name:"Ações do Skull",exact:true}).getByRole("button",{name:"Jogar caveira",exact:true}).click();
 await expect.poll(()=>gameCommands.length).toBe(1);
 expect(gameCommands[0]).toMatchObject({game:"skull",seat:0,key:expect.stringMatching(/^place:skull@/)});
 const move=(prefix:string)=>{const view=socialViewSchema.parse(driver.projectFor(state,socialViewSchema.parse(driver.project(state)).turn));const choice=view.choices.find(c=>c.key.startsWith(prefix))!;state=driver.apply(state,{type:"social-choice",game:"skull",seat:view.turn,key:choice.key});};
 for(let i=0;i<count;i++)move("place:flower@");
 loveRoom=room();gameCommands=[];
 await page.reload();
 await expect(hand).toBeInViewport({ratio:1});
 const closedDiscs = table.locator("[data-skull-mat] [data-skull-disc] img");
 await expect(closedDiscs).toHaveCount(count);
 for (const image of await closedDiscs.all()) {
  await expect(image).toHaveAttribute("src", "/games/skull/back.webp");
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
 }
 const actions=table.getByRole("group",{name:"Ações do Skull",exact:true});
 for(const button of await actions.getByRole("button").all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await expect(table.getByRole("combobox")).toHaveCount(0);
 await expect(actions.getByRole("button",{name:"Desafiar 1",exact:true})).toHaveText("1");
 await expect(actions.getByRole("button",{name:`Desafiar ${count}`,exact:true})).toHaveText(String(count));
 await actions.getByRole("button",{name:`Desafiar ${count}`,exact:true}).click();
 await expect.poll(()=>gameCommands.length).toBe(1);
 expect(gameCommands[0]).toMatchObject({game:"skull",seat:0,key:expect.stringMatching(new RegExp(`^bid:${count}@`))});
 const localBox=(await table.getByRole("group",{name:"Jogador Ana",exact:true}).boundingBox())!;
 for(const player of await table.getByRole("group",{name:/Jogador Bot/}).all()){
  const box=(await player.boundingBox())!;
  expect(box.y+box.height).toBeLessThanOrEqual(localBox.y+2);
 }
 await page.screenshot({path:testInfo.outputPath("skull-placing.png")});
 move("bid:1@");move("bid:2@");
 for(let i=2;i<count;i++)move("pass@");
 loveRoom=room();await page.reload();
 await expect(sidebar.getByText("Passou",{exact:true})).toHaveCount(count-2);
 await expect(table.locator('[data-skull-bid="passed"]').first()).toHaveText("X");
 const auctionState=state;
 move("pass@");loveRoom=room();await page.reload();
 await expect(table.getByRole("group",{name:"Jogador Ana",exact:true}).locator('[data-skull-bid="passed"]')).toHaveText("1");
 await expect(table.getByRole("group",{name:"Jogador Ana",exact:true}).locator('[data-skull-bid="passed"]')).toHaveClass(/line-through/);
 state=auctionState;
 move(`bid:${count}@`);
 loveRoom=room();gameCommands=[];
 await page.reload();
 await expect(table.getByRole("group",{name:"Jogador Ana",exact:true}).locator("[data-skull-bid]")).toHaveText(String(count));
 await expect(table.getByRole("button",{name:"Revelar pilha de Ana",exact:true}).locator("[data-skull-stack-count]")).toHaveCount(0);
 await expect(table.locator("[data-skull-stack-count]")).toHaveCount(0);
 const pileTooltip = table.getByLabel("Pilha de Bot 1", {exact:true});
 await pileTooltip.focus();
 await expect(page.getByRole("tooltip")).toHaveText("1 disco");
 await page.keyboard.press("Escape");
 await expect(page.getByRole("tooltip")).toHaveCount(0);
 if (!isMobile) {
   await pileTooltip.hover();
   await expect(page.getByRole("tooltip")).toHaveText("1 disco");
   await page.mouse.move(0, 0);
 }
 const leaderBubble=table.getByRole("group",{name:"Jogador Ana",exact:true}).locator('[aria-live="polite"]');
 await expect(leaderBubble).toHaveText(String(count));
 await expect(leaderBubble).toBeInViewport({ratio:1});
 await expect(leaderBubble).toHaveAttribute("data-speech-side","top");
 const leaderPanel=leaderBubble.locator(":scope > div");
 expect((await leaderPanel.boundingBox())!.height).toBeGreaterThanOrEqual(40);
 await expect(leaderPanel).toHaveCSS("margin-bottom","8px");
 for(const mat of await table.locator("[data-skull-mat]").all()){
  const bubble=mat.locator("[data-speech-side]");
  if(!await bubble.count())continue;
  const board=(await mat.boundingBox())!, box=(await bubble.boundingBox())!;
  const side=await bubble.getAttribute("data-speech-side");
  if(side==="bottom")expect(box.y).toBeGreaterThanOrEqual(board.y+board.height-2);
  if(side==="right")expect(box.x).toBeGreaterThanOrEqual(board.x+board.width-2);
  if(side==="left")expect(box.x+box.width).toBeLessThanOrEqual(board.x+2);
 }
 await expect(table.getByText(/^Lance /)).toHaveCount(0);
 for(const bubble of await table.locator('[aria-live="polite"]').all())await expect(bubble).toBeInViewport({ratio:1});
 await expect(sidebar.getByText("Passou",{exact:true})).toHaveCount(0);
 await expect(table.locator('[data-skull-bid="leading"]')).toHaveCount(1);
 await expect(table.locator('[data-skull-bid="leading"]')).toHaveCSS("color", "rgb(255, 255, 255)");
 const previousTheme = await page.locator("html").getAttribute("data-theme");
 await page.evaluate(() => document.documentElement.dataset.theme = "light");
 await expect(table.locator('[data-skull-bid="leading"]')).toHaveCSS("color", "rgb(255, 255, 255)");
 await page.evaluate(theme => {
   if (theme === null) delete document.documentElement.dataset.theme;
   else document.documentElement.dataset.theme = theme;
 }, previousTheme);
 await expect(table.locator('[data-skull-bid="leading"]').locator("..")).toHaveClass(/bg-brand/);
 await expect(table.locator('[data-skull-bid="previous"]').first()).not.toHaveClass(/text-brand/);
 await expect(table.locator('[data-skull-bid="passed"]').first()).not.toHaveClass(/text-brand/);
 await expect(table.getByText(/^Rodada /)).toHaveCount(0);
 await expect(table.getByText(/^Lance:/)).toHaveCount(0);
 await expect(table.getByRole("button",{name:"Revelar pilha de Bot 1",exact:true})).toHaveCSS("opacity","1");
 await expect(table.getByRole("button",{name:"Revelar pilha de Ana",exact:true})).toBeEnabled();
 await expect(table.getByRole("button",{name:"Revelar pilha de Bot 1",exact:true})).toBeDisabled();
 await table.getByRole("button",{name:"Revelar pilha de Ana",exact:true}).click();
 await expect.poll(()=>gameCommands.length).toBe(1);
 expect(gameCommands[0]).toMatchObject({game:"skull",seat:0,key:expect.stringMatching(/^reveal:0@/)});
 move("reveal:0@");loveRoom=room();gameCommands=[];
 await page.reload();
 await expect(table.getByRole("button",{name:"Revelar pilha de Bot 1",exact:true})).toBeEnabled();
 await table.getByRole("button",{name:"Revelar pilha de Bot 1",exact:true}).click();
 await expect.poll(()=>gameCommands.length).toBe(1);
 expect(gameCommands[0]).toMatchObject({key:expect.stringMatching(/^reveal:1@/)});
 move("reveal:1@");loveRoom=room();gameCommands=[];
 await page.reload();
 const revealed=table.getByRole("list",{name:"Discos revelados",exact:true});
 await expect(revealed.getByRole("listitem")).toHaveCount(2);
 await expect(revealed.getByRole("listitem",{name:"Flor de Ana",exact:true})).toBeVisible();
 await expect(revealed.getByRole("listitem",{name:"Flor de Bot 1",exact:true})).toBeVisible();
 for(const player of await table.getByRole("group",{name:/Jogador /}).all()){
  await expect(player.getByLabel(/Discos revelados/)).toHaveCount(0);
 }
 for(let target=2;target<count;target++)move(`reveal:${target}@`);
 loveRoom=room();await page.reload();
 await expect(revealed.getByRole("listitem")).toHaveCount(count);
 await expect(table.getByRole("group",{name:"Tabuleiro de Ana: 1 de 2 desafios",exact:true})).toHaveAttribute("data-skull-mat","dark");
 await expect(table.locator('[data-skull-mat="dark"]')).toHaveCount(1);
 await expect(table.locator('[data-skull-mat="dark"] [data-skull-empty-pile]')).toHaveCount(1);
 await expect(table.locator('[data-skull-mat="dark"] svg')).toHaveCount(0);
 await expect(sidebar.getByRole("img",{name:"1 de 2 fichas para vencer",exact:true})).toHaveCount(1);
 await expect(revealed).toBeInViewport({ratio:1});
 const centerSurface=(await table.locator("[data-skull-surface]").boundingBox())!;
 const revealedBox=(await revealed.boundingBox())!;
 expect(Math.abs(revealedBox.x+revealedBox.width/2-centerSurface.x-centerSurface.width/2)).toBeLessThanOrEqual(2);
 expect(Math.abs(revealedBox.y+revealedBox.height/2-centerSurface.y-centerSurface.height/2)).toBeLessThanOrEqual(20);
 const cards=await revealed.getByRole("listitem").all();
 const cardBox=(await cards[0].getByRole("img").boundingBox())!;
 expect(cardBox.width).toBeGreaterThanOrEqual(isMobile?56:90);
 const nextBox=(await cards[1].getByRole("img").boundingBox())!;
 if(Math.abs(cardBox.y-nextBox.y)<2)expect(nextBox.x-cardBox.x).toBeGreaterThanOrEqual(cardBox.width*0.75);
 await expect(table.getByRole("button",{name:"Próxima rodada",exact:true})).toHaveCount(0);
 await expect(table.getByRole("status")).toHaveText("Desafio encerrado. Próxima rodada em instantes.");
 await page.screenshot({path:testInfo.outputPath("skull-revealed.png")});
 state=driver.apply(state,driver.automatic(state)!);loveRoom=room();await page.reload();
 await expect(revealed).toHaveCount(0);
 const emptyMats=await table.locator("[data-skull-motion-mat]").evaluateAll(elements=>elements.map(element=>{
  const {x,y,width,height}=element.getBoundingClientRect();return {seat:element.getAttribute("data-skull-motion-mat"),x,y,width,height};
 }));
 for(let i=0;i<count;i++)move("place:flower@");
 move("place:flower@");
 for(let depth=2;depth<=4;depth++){
  loveRoom=room();await page.reload();
  const stackButton=table.getByRole("button",{name:"Revelar pilha de Ana",exact:true});
  const stackCards=stackButton.getByRole("img",{name:"Disco fechado",exact:true});
  await expect(stackCards).toHaveCount(depth);
  const base=(await stackCards.nth(0).boundingBox())!;
  const border=await stackButton.evaluate(element=>{const style=getComputedStyle(element);return parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);});
  expect((await stackButton.boundingBox())!.height).toBeCloseTo(base.height+border,0);
  for(let i=1;i<depth;i++){
   const card=(await stackCards.nth(i).boundingBox())!;
   expect(base.y-card.y).toBeCloseTo(i*8,0);
  }
  for(const initial of emptyMats){
   const current=(await table.locator(`[data-skull-motion-mat="${initial.seat}"]`).boundingBox())!;
   for(const key of ["x","y","width","height"] as const)expect(current[key]).toBeCloseTo(initial[key],0);
  }
  if(depth<4){
   for(let i=1;i<count;i++)move("place:flower@");
   move(depth===3?"place:skull@":"place:flower@");
  }
 }
});

test("Skull: animações de colocar, revelar, pontuar e recolher usam a camada compartilhada", async ({page},testInfo)=>{
 const driver=gameDriver("skull"),options=gameDefinitions.skull.defaults;
 let state=driver.parse({...driver.create({setup:["Ana","Bot 1","Bot 2"].map(name=>({name,kind:"human"})),options},"Ana") as object,starter:0,turn:0});
 let version=2;
 upcoming={...game,moduleId:"skull",slug:"skull",name:"Skull"};
 const room=()=>gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"skull",rulesVersion:1,version,capacity:3,options,hostId:id,development:true,status:socialViewSchema.parse(driver.project(state)).phase==="over"?"finished":"playing",bots:0,
  participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],state:driver.projectFor(state,0)});
 loveRoom=room();
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.addInitScript(() => {
  const data = new WeakSet<ArrayBuffer>();
  const buffers = new WeakSet<AudioBuffer>();
  const fetchAudio = window.fetch;
  window.fetch = async (...args) => {
   const response = await fetchAudio(...args);
   if (String(args[0]).endsWith("/card-slide-1.ogg")) {
    const read = response.arrayBuffer.bind(response);
    response.arrayBuffer = async () => { const bytes = await read(); data.add(bytes); return bytes; };
   }
   return response;
  };
  const decode = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = async function (bytes) {
   const buffer = await decode.call(this, bytes);
   if (data.has(bytes)) {
    buffers.add(buffer);
    document.documentElement.dataset.skullCardPlays = "0";
   }
   return buffer;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
   const html = document.documentElement;
   if (this.buffer && buffers.has(this.buffer)) html.dataset.skullCardPlays = String(Number(html.dataset.skullCardPlays) + 1);
   return start.apply(this, args);
  };
 });
 await page.goto("/jogos/skull?partida=ABCDEF654321");
 const table=page.getByTestId("skull-table"),layer=table.locator("[data-table-motion-layer]");
 await expect(table.getByRole("group",{name:"Ações do Skull",exact:true}).getByRole("button",{name:"Jogar flor",exact:true})).toBeEnabled();
 const surface=table.locator("[data-skull-surface]"),actions=table.locator("[data-skull-actions]");
 const cardAudio=page.locator("html");
 await table.click({position:{x:5,y:5}});
 await expect(cardAudio).toHaveAttribute("data-skull-card-plays","0");
 const initialSurface=(await surface.boundingBox())!;
 const initialActions=(await actions.boundingBox())!;
 expect(initialActions.height).toBe(64);
 const stableLayout=async()=>{
  const currentSurface=(await surface.boundingBox())!,currentActions=(await actions.boundingBox())!;
  expect(currentActions.height).toBe(initialActions.height);
  expect(Math.abs(currentSurface.y-initialSurface.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(currentSurface.height-initialSurface.height)).toBeLessThanOrEqual(1);
  const panel=(await actions.locator("[data-game-action-panel]").boundingBox())!;
  expect(panel.y).toBeGreaterThanOrEqual(currentActions.y);
  expect(panel.y+panel.height).toBeLessThanOrEqual(currentActions.y+currentActions.height);
 };
 const push=(prefix:string)=>{
  const turn=socialViewSchema.parse(driver.project(state)).turn;
  const choice=socialViewSchema.parse(driver.projectFor(state,turn)).choices.find(c=>c.key.startsWith(prefix))!;
  state=driver.apply(state,{type:"social-choice",game:"skull",seat:turn,key:choice.key});version++;
  loveRoom=room();sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 };
 const animated=async()=>{
  await expect(table).toHaveAttribute("data-table-animating","");
  await expect.poll(()=>layer.locator(":scope > *").count()).toBeGreaterThan(0);
  await expect(table).not.toHaveAttribute("data-table-animating","");
  await expect(layer.locator(":scope > *")).toHaveCount(0);
  await stableLayout();
 };
 await expect(table).not.toHaveAttribute("data-table-animating","");
 await stableLayout();
 push("place:flower@");
 await expect(table).toHaveAttribute("data-table-animating","");
 await expect(table.getByRole("group",{name:"Ações do Skull",exact:true}).getByRole("button")).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath("skull-disc-flight.png")});
 await expect(table).not.toHaveAttribute("data-table-animating","");
 await expect(cardAudio).toHaveAttribute("data-skull-card-plays","1");
 push("place:flower@");
 await expect.poll(() => layer.locator(":scope > *").evaluateAll(pieces => pieces.some(piece => {
  const opacity = Number(getComputedStyle(piece).opacity);
  return opacity > 0 && opacity < 0.9;
 })), {intervals:[16,32,64],timeout:1000}).toBe(true);
 await expect(table).not.toHaveAttribute("data-table-animating","");
 await expect(table.locator('[data-skull-piece="stack:1:0"] [data-skull-disc]')).toHaveCSS("opacity","1");
 await expect(cardAudio).toHaveAttribute("data-skull-card-plays","2");
 push("place:flower@");await animated();
 push("bid:3@");
 await expect(table.locator('[data-skull-bid="leading"]')).toHaveText("3");
 await stableLayout();
 push("reveal:0@");
 await expect(table).toHaveAttribute("data-table-animating","");
 await expect.poll(()=>layer.locator("[data-table-card-face]").count()).toBeGreaterThan(0);
 await expect(table.getByRole("button",{name:"Revelar pilha de Bot 1",exact:true})).toBeDisabled();
 await expect(table).not.toHaveAttribute("data-table-animating","");
 push("reveal:1@");await animated();
 push("reveal:2@");await animated();
 await expect(table.locator('[data-skull-motion-mat="0"]')).toHaveAttribute("data-skull-mat","dark");
 await expect(table.locator('[data-skull-motion-mat="0"]')).toHaveCSS("transform","none");
 state=driver.apply(state,driver.automatic(state)!);version++;
 loveRoom=room();sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 await animated();
 await expect(table.getByLabel("Sua mão",{exact:true}).getByRole("img",{name:"Flor",exact:true})).toHaveCount(3);
 await expect(table.getByRole("list",{name:"Discos revelados",exact:true})).toHaveCount(0);
 await page.emulateMedia({reducedMotion:"reduce"});
 const playsBeforeReducedMotion=Number(await cardAudio.getAttribute("data-skull-card-plays"));
 push("place:flower@");
 await expect(cardAudio).toHaveAttribute("data-skull-card-plays",String(playsBeforeReducedMotion+1));
 await expect(table.getByLabel("Sua mão",{exact:true}).getByRole("img",{name:"Flor",exact:true})).toHaveCount(2);
 await expect(table).not.toHaveAttribute("data-table-animating","");
 await expect(layer.locator(":scope > *")).toHaveCount(0);
 await page.emulateMedia({reducedMotion:"no-preference"});
 push("place:flower@");
 await expect(table).toHaveAttribute("data-table-animating","");
 await page.emulateMedia({reducedMotion:"reduce"});
 await expect(table).not.toHaveAttribute("data-table-animating","");
 await expect(layer.locator(":scope > *")).toHaveCount(0);
 await page.emulateMedia({reducedMotion:"no-preference"});
 push("place:flower@");await animated();
 push("bid:3@");
 await expect(table.locator('[data-skull-bid="leading"]')).toHaveText("3");
 push("reveal:0@");await animated();
 push("reveal:1@");await animated();
 push("reveal:2@");
 const result = page.getByRole("dialog", {name:"Resultado da partida"});
 await expect(table).toHaveAttribute("data-table-animating","");
 await expect(result).toHaveCount(0);
 await expect(table).not.toHaveAttribute("data-table-animating","");
 await expect(actions.getByRole("button",{name:"Ver resultado"})).toBeVisible();
 await page.waitForTimeout(800);
 await expect(result).toHaveCount(0);
 await expect(result).toContainText("Ana");
});

test("Skull: própria pilha revela em sequência com um clique, bloqueia ações e preserva estado ao reconectar", async ({page})=>{
 const driver=gameDriver("skull"),options=gameDefinitions.skull.defaults;
 let state=driver.parse({...driver.create({setup:["Ana","Bot 1","Bot 2"].map(name=>({name,kind:"human"})),options},"Ana") as object,starter:0,turn:0});
 let version=2;
 upcoming={...game,moduleId:"skull",slug:"skull",name:"Skull"};
 const move=(prefix:string)=>{
  const turn=socialViewSchema.parse(driver.project(state)).turn;
  const choice=socialViewSchema.parse(driver.projectFor(state,turn)).choices.find(c=>c.key.startsWith(prefix))!;
  state=driver.apply(state,{type:"social-choice",game:"skull",seat:turn,key:choice.key});version++;
 };
 const room=()=>gameRoomSchema.parse({id:matchId,code:"ABCDEF654321",game:"skull",rulesVersion:1,version,capacity:3,options,hostId:id,development:true,status:"playing",bots:0,
  participants:[{userId:id,username:"Admin",displayName:"Ana",avatarUrl:null,seat:0}],state:driver.projectFor(state,0)});
 // Ana builds [flower, skull, flower] (top is flower, middle is skull, bottom is flower).
 move("place:flower@");move("place:flower@");move("place:flower@");
 move("place:skull@");move("place:flower@");move("place:flower@");
 move("place:flower@");move("bid:1@");move("pass@");move("bid:4@");move("pass@");
 gameCommands=[];loveRoom=room();
 await page.goto("/jogos/skull?partida=ABCDEF654321");
 const table=page.getByTestId("skull-table");
 const ownPile=table.getByRole("button",{name:"Revelar pilha de Ana",exact:true});
 const opponentPile=table.getByRole("button",{name:"Revelar pilha de Bot 1",exact:true});
 await expect(ownPile).toBeEnabled();
 await expect(opponentPile).toBeDisabled();
 // Rapid double click sends only a single command.
 await ownPile.dblclick();
 await expect.poll(()=>gameCommands.length).toBe(1);
 expect(gameCommands[0]).toMatchObject({game:"skull",seat:0,key:expect.stringMatching(/^reveal:0@/)});
 expect(gameCommands.length).toBe(1);
 // Server applies first reveal and enters auto-reveal sequence.
 move("reveal:0@");loveRoom=room();sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 await expect(table.getByRole("status")).toContainText("Revelando a pilha de Ana…");
 await expect(ownPile).toBeDisabled();
 await expect(opponentPile).toBeDisabled();
 // Reloading mid-sequence preserves locked revealing state and already revealed disc.
 await page.reload();
 await expect(table.getByRole("status")).toContainText("Revelando a pilha de Ana…");
 await expect(table.getByRole("list",{name:"Discos revelados",exact:true}).getByRole("listitem")).toHaveCount(1);
 await expect(ownPile).toBeDisabled();
 await expect(opponentPile).toBeDisabled();
 // Next server tick reveals the middle skull and stops immediately.
 state=driver.apply(state,driver.automatic(state)!);version++;
 loveRoom=room();sockets.emit("room",{room:loveRoom,frames:[],reset:true});
 await expect(table.getByRole("list",{name:"Discos revelados",exact:true}).getByRole("listitem")).toHaveCount(2);
 await expect(table.getByRole("status")).toContainText("Escolha seu disco perdido em segredo");
 await expect(ownPile).toBeDisabled();
 await expect(opponentPile).toBeDisabled();
});


test("Banco de palavras usa modal, busca e scroll incremental", async ({ page, isMobile }) => {
  upcoming = { ...game, moduleId: "codenames", slug: "codenames", name: "Solo" };
  const offsets: number[] = [];
  await page.route("**/api/v1/games/codenames/words?*", async route => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get("offset"));
    offsets.push(offset);
    if (params.get("mine") === "1") await new Promise(resolve => setTimeout(resolve, 500));
    const searching = !!params.get("q");
    const words = searching ? [{ id: matchId, word: "Girassol", active: true }] :
      Array.from({ length: offset ? 1 : 60 }, (_, index) => ({
        id: `00000000-0000-4000-8000-${String(offset + index).padStart(12, "0")}`,
        word: `Palavra ${String.fromCharCode(65 + Math.floor((offset + index) / 26), 65 + (offset + index) % 26)}`, active: true,
      }));
    await route.fulfill({ json: { words, totals: { words: searching ? 1 : 61, suggestions: 7, mine: 2 }, suggestions: [], more: !searching && offset === 0,
      moreSuggestions: false, settings: { minimumVotes: 5, approvalPercent: 70 } } });
  });
  await page.goto("/jogos/codenames?aba=palavras");
  const bank = page.getByRole("list", { name: "Palavras do banco" });
  await expect(bank.getByText("Palavra AA", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Aprovadas", exact: true })).toContainText("61");
  await expect(page.getByRole("button", { name: "Sugestões", exact: true })).toContainText("7");
  await expect(page.getByRole("button", { name: "Minhas sugestões", exact: true })).toContainText("2");
  await bank.getByText("Palavra CH", { exact: true }).scrollIntoViewIfNeeded();
  await expect(bank.getByText("Palavra CI", { exact: true })).toBeVisible();
  await expect(bank.getByRole("listitem")).toHaveCount(61);
  expect(offsets).toContain(60);
  await page.getByRole("button", { name: "Sugerir palavra", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Sugerir palavra" });
  await expect(modal.getByLabel("Nova palavra")).toBeVisible();
  await modal.getByLabel("Nova palavra").fill("Teste");
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Buscar palavras" }).fill("Girassol");
  await expect(bank.getByRole("listitem")).toHaveCount(1);
  await expect(bank.getByText("Girassol", { exact: true })).toBeVisible();
  await bank.getByRole("button", { name: "Ações de Girassol", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(1);
  await page.getByRole("menuitem", { name: "Sugerir remoção", exact: true }).click();
  const removal = page.getByRole("dialog", { name: "Sugerir a remoção de “Girassol”?" });
  await expect(removal.getByRole("button", { name: "Confirmar", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(removal).toHaveCount(0);
  await page.getByRole("button", { name: "Minhas sugestões", exact: true }).click();
  await expect(page.getByRole("button", { name: "Aprovadas", exact: true })).toContainText("1");
  await expect(page.getByRole("button", { name: "Sugestões", exact: true })).toContainText("7");
  await expect(page.getByRole("button", { name: "Minhas sugestões", exact: true })).toContainText("2");
  await expect(page.locator('[data-slot="empty-state"]').filter({ hasText: "Nenhuma sugestão encontrada." })).toBeVisible();
  if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});


test("Sugestões de palavras mostram proporção dos votos nas duas abas", async ({ page }) => {
  upcoming = { ...game, moduleId: "codenames", slug: "codenames", name: "Solo" };
  let vote = 0;
  await page.route("**/api/v1/games/codenames/suggestions/*/vote", async route => {
    vote = route.request().postDataJSON().vote;
    await route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/v1/games/codenames/words?*", route => route.fulfill({ json: {
    words: [], more: false, moreSuggestions: false, settings: { minimumVotes: 5, approvalPercent: 70 },
    suggestions: [
      { id, word: "Abacate", kind: "add", status: "pending", author: "Teste", authorName: "Tonho", authorAvatarUrl: null, createdAt: "2026-01-01T00:00:00.000Z", positive: 8, negative: 2, vote, mine: true },
      { id: matchId, word: "Apanhar", kind: "remove", status: "pending", author: "Teste", createdAt: "2026-01-01T00:00:00.000Z", positive: 0, negative: 0, vote: 0, mine: true },
    ],
  } }));
  await page.goto("/jogos/codenames?aba=palavras");
  for (const tab of ["Sugestões", "Minhas sugestões"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    const list = page.getByRole("list", { name: "Sugestões da comunidade" });
    const card = list.getByRole("listitem").filter({ hasText: "Abacate" });
    await expect(card.getByText("Adição", { exact: true })).toBeVisible();
    const meter = card.getByRole("meter");
    await expect(meter).toHaveAttribute("aria-valuenow", "80");
    await expect(meter).toHaveAttribute("aria-valuetext", "8 a favor e 2 contra");
    await expect(meter.locator("span").first()).toHaveAttribute("style", "width: 80%;");
    await expect(card.getByRole("button", { name: "A favor de Abacate · 8 votos" })).toBeEnabled();
    await expect(card.getByRole("button", { name: "Contra Abacate · 2 votos" })).toBeEnabled();
    await expect(card.getByText("Tonho", { exact: true })).toBeVisible();
    await expect(card.locator('[data-slot="avatar"]')).toHaveCount(1);
    await expect(card).not.toContainText("Sua sugestão");
    await expect(card).not.toContainText("2026");
    const yes = card.getByRole("button", { name: "A favor de Abacate · 8 votos" });
    const no = card.getByRole("button", { name: "Contra Abacate · 2 votos" });
    // Clear any vote retained from the previous tab before checking the neutral state.
    if (vote === -1) await no.click();
    await expect(yes).toHaveClass(/bg-tertiary/);
    await expect(no).toHaveClass(/bg-brand/);
    await yes.click();
    await expect(yes).toHaveAttribute("aria-pressed", "true");
    await expect(no).toHaveClass(/bg-contrast\/12/);
    await no.click();
    await expect(no).toHaveAttribute("aria-pressed", "true");
    await expect(yes).toHaveClass(/bg-contrast\/12/);
    await expect(no).toHaveClass(/bg-brand/);
    const empty = list.getByRole("listitem").filter({ hasText: "Apanhar" });
    await expect(empty.getByText("Remoção", { exact: true })).toBeVisible();
    await expect(empty.getByRole("meter")).toHaveAttribute("aria-valuetext", "Nenhum voto");
    await expect(empty.getByRole("meter").locator("span")).toHaveCount(0);
  }
});

test("Admin de palavras edita inline e usa dialogs e filtro de status", async ({ page, isMobile }) => {
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Solo" };
  let word = "Girassol";
  let active = true;
  let imported = false;
  let minimumVotes = 5;
  await page.route("**/api/v1/admin/codenames/words**", async route => {
    if (route.request().method() === "PUT") {
      const input = route.request().postDataJSON();
      if (input.type === "edit") { word = input.word; active = input.active; }
      if (input.type === "import") imported = true;
      if (input.type === "settings") minimumVotes = input.settings.minimumVotes;
      await route.fulfill({ json: { ok: true } });
      return;
    }
    const status = new URL(route.request().url()).searchParams.get("status");
    await route.fulfill({ json: {
      words: (status === "inactive" && active) || (status === "active" && !active) ? [] : [{ id, word, active }],
      suggestions: [], more: false, moreSuggestions: false, settings: { minimumVotes, approvalPercent: 70 },
    } });
  });
  await page.goto(`/admin/jogos/${matchId}`);
  const region = page.getByRole("region", { name: "Gerenciar palavras do Codenames" });
  await region.getByRole("button", { name: "Ações de Girassol" }).click();
  await page.getByRole("menuitem", { name: "Editar", exact: true }).click();
  const editor = region.getByRole("textbox", { name: "Editar Girassol" });
  await expect(editor).toBeFocused();
  await editor.fill("Cancelada");
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  expect(word).toBe("Girassol");
  await region.getByRole("button", { name: "Ações de Girassol" }).click();
  await page.getByRole("menuitem", { name: "Editar", exact: true }).click();
  await editor.fill("Abacate");
  await editor.press("Enter");
  await expect(region.getByRole("button", { name: "Ações de Abacate" })).toBeVisible();
  await region.getByRole("button", { name: "Ações de Abacate" }).click();
  await page.getByRole("menuitem", { name: "Desativar", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(region.getByText("Abacate", { exact: true })).toHaveClass(/line-through/);
  await region.getByLabel("Filtrar por status").selectOption("active");
  await expect(region.locator('[data-slot="empty-state"]')).toBeVisible();
  await region.getByLabel("Filtrar por status").selectOption("inactive");
  await region.getByRole("button", { name: "Ações de Abacate" }).click();
  await page.getByRole("menuitem", { name: "Ativar", exact: true }).click();
  await expect(region.locator('[data-slot="empty-state"]')).toBeVisible();
  await region.getByRole("button", { name: "Importar", exact: true }).click();
  const importer = page.getByRole("dialog", { name: "Importar palavras" });
  await importer.getByLabel("Importar palavras").fill("Abacaxi\nMorango");
  await importer.getByRole("button", { name: "Importar palavras", exact: true }).click();
  await expect(importer).toHaveCount(0);
  expect(imported).toBe(true);
  await region.getByRole("button", { name: "Critérios", exact: true }).click();
  const criteria = page.getByRole("dialog", { name: "Critérios de aprovação" });
  await criteria.getByLabel("Votos mínimos").fill("3");
  await criteria.getByRole("button", { name: "Salvar critérios" }).click();
  await expect(criteria).toHaveCount(0);
  expect(minimumVotes).toBe(3);
  await region.getByRole("button", { name: "Sugestões", exact: true }).click();
  await expect(region.getByLabel("Filtrar por status")).toHaveValue("all");
  await region.getByLabel("Filtrar por status").selectOption("pending");
  await expect(region.locator('[data-slot="empty-state"]')).toBeVisible();
  if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});


test("Admin de palavras carrega mais somente pelo botão", async ({ page }) => {
  upcoming = { ...game, id: matchId, moduleId: "codenames", slug: "codenames", name: "Solo" };
  const offsets: number[] = [];
  await page.addInitScript(() => {
    const NativeObserver = window.IntersectionObserver;
    (window as Window & { wordBankObservations?: number }).wordBankObservations = 0;
    window.IntersectionObserver = class extends NativeObserver {
      observe(target: Element) {
        if (target.closest('[aria-label="Gerenciar palavras do Codenames"]')) {
          const state = window as Window & { wordBankObservations?: number };
          state.wordBankObservations = (state.wordBankObservations ?? 0) + 1;
        }
        super.observe(target);
      }
    };
  });
  await page.route("**/api/v1/admin/codenames/words?*", async route => {
    const offset = Number(new URL(route.request().url()).searchParams.get("offset"));
    offsets.push(offset);
    await route.fulfill({ json: {
      words: Array.from({ length: offset ? 1 : 30 }, (_, index) => ({
        id: `00000000-0000-4000-8000-${String(offset + index).padStart(12, "0")}`,
        word: `Palavra ${String.fromCharCode(65 + Math.floor((offset + index) / 26), 65 + (offset + index) % 26)}`,
        active: true,
      })),
      suggestions: [], more: offset === 0, moreSuggestions: false,
      settings: { minimumVotes: 5, approvalPercent: 70 },
    } });
  });
  await page.goto(`/admin/jogos/${matchId}`);
  const region = page.getByRole("region", { name: "Gerenciar palavras do Codenames" });
  const words = region.getByRole("list", { name: "Palavras do banco" });
  await expect(words.getByRole("listitem")).toHaveCount(30);
  const more = region.getByRole("button", { name: "Carregar mais", exact: true });
  await more.scrollIntoViewIfNeeded();
  await expect(more).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { wordBankObservations?: number }).wordBankObservations)).toBe(0);
  expect(offsets).toEqual([0]);
  await more.click();
  await expect(words.getByRole("listitem")).toHaveCount(31);
  expect(offsets).toEqual([0, 30]);
  await expect(more).toHaveCount(0);
});
