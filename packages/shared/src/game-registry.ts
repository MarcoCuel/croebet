import { skullOptionsSchema } from "./skull.js";
import { z } from "zod";
import { hexislandActionSchema, hexislandOptionsSchema, hexislandViewSchema } from "./hexisland/model.js";
import type { Action } from "./hexisland/actions.js";
import { coupOptionsSchema, coupReactionSecondsSchema, socialActionSchema, socialOptionsSchema, socialSettings, socialViewSchema, type SocialId } from "./sala-social.js";
import { flip7OptionsSchema, flip7ActionSchema, flip7EventActionSchema, flip7ViewSchema } from "./flip7.js";
import { cachetaOptionsSchema, cachetaActionSchema, cachetaViewSchema, cachetaDefaults } from "./cacheta.js";
import { soloOptionsSchema, soloActionSchema, soloViewSchema } from "./solo.js";
import { loveOptionsSchema, loveActionSchema, loveViewSchema } from "./love-letter.js";
import { adedonhaActionSchema, adedonhaCategoryLimits, adedonhaCategorySchema, adedonhaAnswerSeconds, adedonhaKey, adedonhaMinPlayers, adedonhaOptionsSchema, adedonhaRatingSeconds, adedonhaRounds, adedonhaViewSchema } from "./adedonha.js";
import { sextouActionSchema, sextouEndLabel, sextouEnds, sextouOptionsSchema, sextouPlayerLimit, sextouSeconds, sextouViewSchema } from "./sextou.js";
import { spyfallMaxPlayers, spyfallTableActionSchema, spyfallTableOptionsSchema, spyfallTableViewSchema } from "./spyfall.js";

import { codenamesActionSchema, codenamesOptionsSchema, codenamesViewSchema, type CodenamesAction } from "./codenames.js";

export type SettingField = {
  key: string; label: string; ariaLabel?: string; badgeLabel?:string; badgeVariant?:"default"|"secondary";
  /** `list` edits a set of short texts, such as the categories of a match. */
  type: "select" | "switch" | "list";
  presentation?: "segmented";
  description?: string;
  choices?: {value:string;label:string;shortLabel?:string}[];
  visibleWhen?: {key:string;value:string};
  reset?: Record<string,boolean>;
  /** Values that never change the number of seats stay out of the configuration search. */
  affectsSeats?: false;
  list?: { item: z.ZodType<string>; min: number; max: number; length: number; addLabel: string; key?: (value: string) => string };
};
export type GameMedia = {
  /** Efeito padrão de movimento de carta (compra, troca, roubo). */
  card: boolean;
  /** Aviso de que a decisão atual pertence ao jogador. */
  turn: boolean;
  /** Obrigatório quando algum slot está desligado; nunca silencia sem justificativa. */
  reason?: string;
};
export type GameDefinition = {
  casual?: { only?: boolean; botDifficulty?: boolean; chooseCapacity?: boolean };
  /** People in the lobby can propose an item for a `list` setting; the host decides. */
  ideas?: { label: string; add: (options: unknown, name: string, by: string) => unknown; accept: (options: unknown, name: string) => unknown; dismiss: (options: unknown, name: string) => unknown; read: (options: unknown) => { name: string; by: string }[]; full?: (options: unknown) => boolean };
  options: z.ZodType; action: z.ZodType; view: z.ZodType;
  defaults: Record<string,string|boolean|string[]>;
  developmentOnly: boolean; beta?: boolean; croins: boolean; replay: boolean; kickDuringPlay:boolean; media:GameMedia;
  ranked?: boolean;
  bots?: boolean;
  /** Nobody takes over a seat that leaves the match. */
  leaveEmptiesSeat?: true;
  developmentLobbyBots?: boolean;
  betaLobbyBots?: boolean;
  continuous?: boolean;
  minPlayers: number; maxPlayers: (options:unknown)=>number;
  settings: SettingField[];
};

function socialDefinition(id: SocialId): GameDefinition {
  const settings = socialSettings[id];
  return {
    options: socialOptionsSchema,
    action: socialActionSchema.refine(action => action.game === id),
    view: socialViewSchema.refine(view => view.game === id),
    defaults: { mode: "social", brutal: false },
    developmentOnly: true, croins: false, replay: true, kickDuringPlay: false,
    media: { card: true, turn: true },
    minPlayers: settings.min, maxPlayers: () => settings.max, settings: [],
  };
}

// Explicit registration keeps unreviewed catalog entries from executing code.
export const gameDefinitions = {
  flip7: {
    options:flip7OptionsSchema, action:flip7ActionSchema, view:flip7ViewSchema,
    defaults:{mode:"classic",brutal:false}, casual:{}, developmentOnly:false,croins:true,replay:true,kickDuringPlay:true,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:()=>12,
    settings:[
      {key:"mode",label:"Modo de jogo",ariaLabel:"Modo do Flip7",type:"select",presentation:"segmented",reset:{brutal:false},choices:[{value:"classic",label:"Clássico"},{value:"vengeance",label:"A vingança nunca é plena",shortLabel:"Vingança"}]},
      {key:"brutal",label:"Modo Brutal",description:"Permite pontos negativos e tirar pontos de adversários.",badgeLabel:"Brutal",badgeVariant:"default",type:"switch",visibleWhen:{key:"mode",value:"vengeance"}},
    ],
  },
  "love-letter": {
    options:loveOptionsSchema,action:loveActionSchema,view:loveViewSchema,
    defaults:{mode:"classic",brutal:false},casual:{chooseCapacity:true},developmentOnly:false,croins:true,replay:true,kickDuringPlay:false,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:(options:unknown)=>loveOptionsSchema.parse(options).mode==="classic"?4:6,
    settings:[{key:"mode",label:"Modo",ariaLabel:"Modo do Love Letter",type:"select",choices:[{value:"classic",label:"Clássico"},{value:"modern",label:"Moderno"}]}],
  },
  cacheta: {
    options:cachetaOptionsSchema,action:cachetaActionSchema,view:cachetaViewSchema,defaults:cachetaDefaults,
    developmentOnly:false,beta:false,betaLobbyBots:true,croins:true,ranked:true,replay:true,kickDuringPlay:false,
    media:{card:true,turn:true},minPlayers:2,maxPlayers:()=>5,
    settings:[
      {key:"lives",label:"Vidas",type:"select",choices:["5","7","10"].map(value=>({value,label:value}))},
      {key:"wild",label:"Curinga",type:"select",choices:[{value:"suit",label:"Mesmo naipe"},{value:"color",label:"Mesma cor"},{value:"none",label:"Sem curinga"}]},
      {key:"ace",label:"Ás",type:"select",choices:[{value:"both",label:"Baixo e alto"},{value:"low",label:"Só baixo"},{value:"high",label:"Só alto"}]},
      {key:"timer",label:"Tempo por ação",type:"select",choices:["30","60","90"].map(value=>({value,label:value+" s"}))},
      {key:"announce",label:"Pifado",type:"select",choices:[{value:"free",label:"Pode blefar"},{value:"honest",label:"Sem blefe"},{value:"off",label:"Desativada"}]},
      {key:"reset",label:"Remover pifado",type:"select",choices:[{value:"draw",label:"Na compra"},{value:"discard",label:"No descarte"},{value:"round",label:"Na nova rodada"}]},
      {key:"claim",label:"Furar fila",type:"select",choices:[{value:"off",label:"Desativado"},{value:"announced",label:"Só pifado"},{value:"all",label:"Todos"}]},
      {key:"seconds",label:"Janela para furar",type:"select",choices:["2","4","6"].map(value=>({value,label:value+" s"}))},
      {key:"priority",label:"Disputa do descarte",type:"select",choices:[{value:"ten",label:"10 vence 9"},{value:"seat",label:"Ordem da mesa"},{value:"tie",label:"Empate sem perda"}]},
      {key:"first",label:"Primeiro a jogar",type:"select",choices:[{value:"right",label:"À direita"},{value:"left",label:"À esquerda"}]},
      {key:"direction",label:"Sentido",type:"select",choices:[{value:"cw",label:"Horário"},{value:"ccw",label:"Anti-horário"}]},
      {key:"finish",label:"Batida",type:"select",choices:[{value:"both",label:"9 ou 10"},{value:"nine",label:"Só 9"},{value:"ten",label:"Só 10"}]},
      {key:"ponta",label:"Exigir ponta para bater com 10",type:"switch"},
      {key:"natural",label:"Permitir curinga como carta natural",type:"switch"},
      {key:"fourthSuit",label:"Permitir quarto naipe na trinca",type:"switch"},
      {key:"takeVira",label:"Comprar a vira na primeira vez",type:"switch"},
      {key:"takeDiscard",label:"Comprar do descarte",type:"switch"},
      {key:"recycle",label:"Reciclar o descarte",type:"switch"},
    ],
  },
  solo: {
    options:soloOptionsSchema,action:soloActionSchema,view:soloViewSchema,
    defaults:{mode:"single",brutal:false},casual:{only:true,chooseCapacity:true},developmentOnly:false,beta:true,croins:false,replay:true,kickDuringPlay:false,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:()=>10,
    settings:[{key:"mode",label:"Duração",type:"select",choices:[{value:"single",label:"Uma rodada"},{value:"rounds3",label:"3 rodadas"},{value:"rounds4",label:"4 rodadas"},{value:"points100",label:"100 pontos"},{value:"points250",label:"250 pontos"},{value:"points500",label:"500 pontos"}]}],
  },
  sextou: {
    options: sextouOptionsSchema, action: sextouActionSchema, view: sextouViewSchema,
    defaults: sextouOptionsSchema.parse({ mode: "sextou" }), developmentOnly: false, beta: true, betaLobbyBots: true, croins: false, replay: true, kickDuringPlay: false,
    media: { card: true, turn: true }, minPlayers: 2, maxPlayers: sextouPlayerLimit,
    settings: [
      { key: "end", label: "Fim da partida", type: "select", affectsSeats: false, choices: sextouEnds.map(value => ({ value, label: sextouEndLabel(value) })) },
      { key: "seconds", label: "Tempo por carta", type: "select", affectsSeats: false, choices: sextouSeconds.map(value => ({ value, label: `${value} s`, shortLabel: `${value} s por carta` })) },
      { key: "short", label: "Baralho curto", description: "Para 2 a 4 pessoas. Usa só as cartas que serão distribuídas.", type: "switch" },
    ],
  },
  spyfall: {
    developmentOnly: true, croins: false, replay: true, kickDuringPlay: false, minPlayers: 3,
    bots: false,
    options: spyfallTableOptionsSchema,
    action: spyfallTableActionSchema,
    view: spyfallTableViewSchema,
    defaults: { mode: "investigation", minutes: "8" },
    media: { card: false, turn: false, reason: "A mesa distribui identidades uma vez por partida e a conversa é livre." },
    maxPlayers: (options: unknown) => spyfallMaxPlayers(spyfallTableOptionsSchema.parse(options).mode),
    settings: [
      { key: "mode", label: "Modo", type: "select", choices: [
        { value: "investigation", label: "Clássico · 1 espião", shortLabel: "Clássico" },
        { value: "investigation-expanded", label: "Expandido · 2 espiões a partir de 6 jogadores", shortLabel: "Expandido" },
      ] },
      { key: "minutes", label: "Cronômetro", type: "select", choices: ["3", "5", "8", "10", "15"].map(value => ({ value, label: `${value} min` })) },
    ],
  },
  coup: {
    ...socialDefinition("coup"),
    casual: { chooseCapacity: true },
    developmentOnly: false,
    croins: true,
    options: coupOptionsSchema,
    defaults: coupOptionsSchema.parse({ mode: "social" }),
    settings: [
      { key: "reactionSeconds", label: "Tempo de reação", type: "select",
        choices: coupReactionSecondsSchema.unwrap().options.map(value => ({ value, label: `${value} s` })) },
      { key: "variantCards", label: "Cartas variantes", type: "switch" },
    ],
  },
  codenames: {
    options: codenamesOptionsSchema, action: codenamesActionSchema, view: codenamesViewSchema,
    defaults: { mode: "codenames", name: "Codenames" },
    developmentOnly: false, beta: true, continuous: true, croins: false, ranked: false, replay: true, kickDuringPlay: false, bots: false,
    media: { card: true, turn: true }, minPlayers: 2, maxPlayers: () => 12, settings: [],
  },
  hexisland: {
    options: hexislandOptionsSchema, action: hexislandActionSchema, view: hexislandViewSchema,
    defaults: { mode: "hexisland" }, developmentOnly: true, croins: false, ranked: false,
    replay: true, kickDuringPlay: false, bots: false, developmentLobbyBots: true, media: { card: true, turn: true },
    minPlayers: 2, maxPlayers: () => 4, settings: [],
  },
  skull: { ...socialDefinition("skull"), options: skullOptionsSchema, casual: { only: true, chooseCapacity: true }, developmentOnly: false, beta: true, croins: false, ranked: true,
    defaults: skullOptionsSchema.parse({mode:"skull"}),
    settings: [],
  },
  dixit: { ...socialDefinition("dixit"), developmentOnly: false, beta: true },
  "secret-hitler": socialDefinition("secret-hitler"),
  adedonha: {
    options: adedonhaOptionsSchema, action: adedonhaActionSchema, view: adedonhaViewSchema,
    defaults: { mode: "adedonha" }, developmentOnly: false, beta: false, betaLobbyBots: true, croins: true, replay: true, kickDuringPlay: false, bots: false, leaveEmptiesSeat: true,
    media: { card: false, turn: false, reason: "Todos escrevem e votam ao mesmo tempo, sem cartas nem vez." },
    minPlayers: adedonhaMinPlayers, maxPlayers: () => 12,
    ideas: {
      label: "Sugerir categoria",
      read: options => adedonhaOptionsSchema.parse(options).ideas,
      full: options => adedonhaOptionsSchema.parse(options).categories.length >= adedonhaCategoryLimits.max,
      add: (options, name, by) => {
        const current = adedonhaOptionsSchema.parse(options), idea = adedonhaCategorySchema.parse(name);
        if ([...current.categories, ...current.ideas.map(item => item.name)].some(item => adedonhaKey(item) === adedonhaKey(idea))) return null;
        return current.ideas.length < adedonhaCategoryLimits.ideas ? { ...current, ideas: [...current.ideas, { name: idea, by }] } : null;
      },
      accept: (options, name) => {
        const current = adedonhaOptionsSchema.parse(options);
        return { ...current, categories: [...current.categories, name], ideas: current.ideas.filter(item => item.name !== name) };
      },
      dismiss: (options, name) => {
        const current = adedonhaOptionsSchema.parse(options);
        return { ...current, ideas: current.ideas.filter(item => item.name !== name) };
      },
    },
    settings: [
      { key: "rounds", label: "Rodadas", type: "select", affectsSeats: false,
        choices: adedonhaRounds.map(value => ({ value, label: value === "1" ? "1 rodada" : `${value} rodadas` })) },
      { key: "answerSeconds", label: "Tempo para responder", type: "select", affectsSeats: false,
        choices: adedonhaAnswerSeconds.map(value => ({ value, label: `${value} s` })) },
      { key: "ratingSeconds", label: "Tempo para avaliar", description: "Por categoria.", type: "select", affectsSeats: false,
        choices: adedonhaRatingSeconds.map(value => ({ value, label: `${value} s`, shortLabel: `Avaliação ${value} s` })) },
      { key: "categories", label: "Categorias", type: "list", affectsSeats: false,
        list: { item: adedonhaCategorySchema, ...adedonhaCategoryLimits, addLabel: "Nova categoria", key: adedonhaKey } },
    ],
  },
} satisfies Record<string,GameDefinition>;
export const gameIdSchema=z.enum(Object.keys(gameDefinitions) as [keyof typeof gameDefinitions,...(keyof typeof gameDefinitions)[]]);
export type GameId=z.infer<typeof gameIdSchema>;
export const gameOptionsSchema=z.union([sextouOptionsSchema,cachetaOptionsSchema,adedonhaOptionsSchema,skullOptionsSchema,flip7OptionsSchema,loveOptionsSchema,soloOptionsSchema,socialOptionsSchema,coupOptionsSchema,codenamesOptionsSchema,spyfallTableOptionsSchema,hexislandOptionsSchema]);
export const gameActionSchema=z.union([sextouActionSchema,cachetaActionSchema,adedonhaActionSchema,flip7ActionSchema,loveActionSchema,soloActionSchema,socialActionSchema,codenamesActionSchema,spyfallTableActionSchema,hexislandActionSchema]);
export type GameOptions=z.infer<typeof gameOptionsSchema>;
export type GameAction=z.infer<typeof gameActionSchema>;
export type GameEngineAction=GameAction|{type:"cacheta-advance"}|{type:"step"|"draw"|"stay"|"next"|"spyfall-timeout"|"sextou-timeout"|"sextou-bot-step"|"adedonha-timeout"|"adedonha-bot-step"}|{ type: "word-resolved"; seat: number; action: CodenamesAction; at: number }|{ type: "word-timeout"; at: number }|{ type: "hexisland-resolved"; seat: number; move: Action };
export const gameViewSchema=z.union([sextouViewSchema,cachetaViewSchema,adedonhaViewSchema,flip7ViewSchema,loveViewSchema,soloViewSchema,socialViewSchema,codenamesViewSchema,spyfallTableViewSchema,hexislandViewSchema]);
export const gameEventActionSchema=z.union([flip7EventActionSchema,loveActionSchema,soloActionSchema]);
export type GameView=z.infer<typeof gameViewSchema>;
export function getGameDefinition(slug:string):GameDefinition|null {
  return Object.hasOwn(gameDefinitions,slug)?gameDefinitions[slug as GameId]:null;
}

export function lobbySeatOptions(game: string, room: { casual?: boolean; beta?: boolean; development: boolean }) {
  const definition = getGameDefinition(game);
  if (room.casual && definition?.casual)
    return { localPlayers: true, botDifficulty: definition.casual.botDifficulty };
  if ((room.development && definition?.developmentOnly && definition.developmentLobbyBots) ||
      (room.beta && definition?.betaLobbyBots))
    return { localPlayers: false, botDifficulty: false };
  return undefined;
}
/** Standard media applied when a game does not override a slot. */
export const standardGameMedia:GameMedia = { card:true, turn:true };
export function gameMedia(slug:string|null|undefined):GameMedia {
  return (slug ? getGameDefinition(slug)?.media : null) ?? standardGameMedia;
}
export function settingValue(options:unknown,key:string):unknown {
  return options && typeof options==="object"?Reflect.get(options,key):undefined;
}
export function visibleSettings(definition:GameDefinition,options:unknown) {
  const fields=definition.options===cachetaOptionsSchema ? definition.settings.filter(field=>{
    if(field.key==="seconds" || field.key==="priority")return settingValue(options,"claim")!=="off";
    if(field.key==="reset")return settingValue(options,"announce")!=="off";
    if(field.key==="natural")return settingValue(options,"wild")!=="none";
    if(field.key==="ponta")return settingValue(options,"finish")!=="nine";
    return true;
  }) : definition.settings;
  return fields.filter(field=>!field.visibleWhen || settingValue(options,field.visibleWhen.key)===field.visibleWhen.value);
}
// Keep the current configuration first; alternatives come from the game's
// declared selectors, including their dependent resets and validation.
function playerConfigurations(definition:GameDefinition,options:unknown):GameOptions[] {
  const configurations=[gameOptionsSchema.parse(definition.options.parse(options))];
  // Cacheta has a fixed capacity regardless of its independent regional rules.
  if(definition.options===cachetaOptionsSchema)return configurations;
  const seen=new Set(configurations.map(value=>JSON.stringify(value)));
  for(let index=0;index<configurations.length;index++){
    const current=configurations[index];
    for(const field of visibleSettings(definition,current)){
      if(field.type!=="select" || field.affectsSeats===false)continue;
      for(const choice of field.choices ?? []){
        if(settingValue(current,field.key)===choice.value)continue;
        const parsed=definition.options.safeParse({...current,...field.reset,[field.key]:choice.value});
        if(!parsed.success)continue;
        const next=gameOptionsSchema.parse(parsed.data),key=JSON.stringify(next);
        if(!seen.has(key)){seen.add(key);configurations.push(next);}
      }
    }
  }
  return configurations;
}
export function maxGamePlayers(definition:GameDefinition,options:unknown):number {
  return Math.max(...playerConfigurations(definition,options).map(value=>definition.maxPlayers(value)));
}
export function gameOptionsForPlayers(definition:GameDefinition,options:unknown,count:number):GameOptions {
  if(!Number.isInteger(count) || count<definition.minPlayers)throw Error("Quantidade inválida de jogadores.");
  const compatible=playerConfigurations(definition,options).find(value=>count<=definition.maxPlayers(value));
  if(!compatible)throw Error("Quantidade inválida de jogadores.");
  return compatible;
}
export function gameSettingBadges(definition:GameDefinition,options:unknown):{key:string;label:string;variant:"default"|"secondary"}[] {
  return visibleSettings(definition,options).flatMap(field=>{
    const value=settingValue(options,field.key) ?? definition.defaults[field.key];
    if(definition.options===cachetaOptionsSchema){
      if(field.key==="lives")return [{key:field.key,label:String(value)+" vidas",variant:"secondary" as const}];
      if(field.key!=="wild" && value===definition.defaults[field.key])return [];
      if(field.type==="switch" && !value)return [{key:field.key,label:"Sem "+field.label.toLowerCase(),variant:"secondary" as const}];
    }
    if(field.type==="list")return Array.isArray(value)?[{key:field.key,label:`${value.length} ${field.label.toLowerCase()}`,variant:"secondary" as const}]:[];
    const label=field.type==="switch"?(value?field.badgeLabel ?? field.label:null):field.choices?.find(c=>c.value===value);
    if(!label)return [];
    return [{key:field.key,label:typeof label==="string"?label:label.shortLabel ?? label.label,variant:field.badgeVariant ?? "secondary"}];
  });
}
export function gameSettingLabels(definition:GameDefinition,options:unknown) {
  return gameSettingBadges(definition,options).map(badge=>badge.label);
}

export const legacyGameIdentity={id:"flip7",name:"Flip 7"} as const;
