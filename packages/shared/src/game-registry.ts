import { skullOptionsSchema } from "./skull.js";
import { z } from "zod";
import { hexislandActionSchema, hexislandOptionsSchema, hexislandViewSchema } from "./hexisland/model.js";
import type { Action } from "./hexisland/actions.js";
import { coupOptionsSchema, coupReactionSecondsSchema, socialActionSchema, socialOptionsSchema, socialSettings, socialViewSchema, type SocialId } from "./sala-social.js";
import { flip7OptionsSchema, flip7ActionSchema, flip7EventActionSchema, flip7ViewSchema } from "./flip7.js";
import { soloOptionsSchema, soloActionSchema, soloViewSchema } from "./solo.js";
import { loveOptionsSchema, loveActionSchema, loveViewSchema } from "./love-letter.js";
import { spyfallMaxPlayers, spyfallTableActionSchema, spyfallTableOptionsSchema, spyfallTableViewSchema } from "./spyfall.js";

import { codenamesActionSchema, codenamesOptionsSchema, codenamesViewSchema, type CodenamesAction } from "./codenames.js";

export type SettingField = {
  key: string; label: string; ariaLabel?: string; badgeLabel?:string; badgeVariant?:"default"|"secondary";
  type: "select" | "switch";
  presentation?: "segmented";
  description?: string;
  choices?: {value:string;label:string;shortLabel?:string}[];
  visibleWhen?: {key:string;value:string};
  reset?: Record<string,boolean>;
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
  casual?: { only?: boolean; botDifficulty?: boolean };
  options: z.ZodType; action: z.ZodType; view: z.ZodType;
  defaults: Record<string,string|boolean>;
  developmentOnly: boolean; beta?: boolean; croins: boolean; replay: boolean; kickDuringPlay:boolean; media:GameMedia;
  ranked?: boolean;
  bots?: boolean;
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
    defaults:{mode:"classic",brutal:false},developmentOnly:false,croins:true,replay:true,kickDuringPlay:false,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:(options:unknown)=>loveOptionsSchema.parse(options).mode==="classic"?4:6,
    settings:[{key:"mode",label:"Modo",ariaLabel:"Modo do Love Letter",type:"select",choices:[{value:"classic",label:"Clássico"},{value:"modern",label:"Moderno"}]}],
  },
  solo: {
    options:soloOptionsSchema,action:soloActionSchema,view:soloViewSchema,
    defaults:{mode:"single",brutal:false},developmentOnly:false,beta:true,croins:false,replay:true,kickDuringPlay:false,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:()=>10,
    settings:[{key:"mode",label:"Duração",type:"select",choices:[{value:"single",label:"Uma rodada"},{value:"rounds3",label:"3 rodadas"},{value:"rounds4",label:"4 rodadas"},{value:"points100",label:"100 pontos"},{value:"points250",label:"250 pontos"},{value:"points500",label:"500 pontos"}]}],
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
    defaults: { mode: "hexisland" }, casual: { only: true, botDifficulty: true }, developmentOnly: false, croins: false, ranked: false,
    replay: true, kickDuringPlay: false, media: { card: true, turn: true },
    minPlayers: 2, maxPlayers: () => 4, settings: [],
  },
  skull: { ...socialDefinition("skull"), options: skullOptionsSchema, developmentOnly: false, beta: true, croins: false, ranked: true,
    defaults: skullOptionsSchema.parse({mode:"skull"}),
    settings: [],
  },
  dixit: { ...socialDefinition("dixit"), developmentOnly: false, beta: true },
  "secret-hitler": socialDefinition("secret-hitler"),
} satisfies Record<string,GameDefinition>;
export const gameIdSchema=z.enum(Object.keys(gameDefinitions) as [keyof typeof gameDefinitions,...(keyof typeof gameDefinitions)[]]);
export type GameId=z.infer<typeof gameIdSchema>;
export const gameOptionsSchema=z.union([skullOptionsSchema,flip7OptionsSchema,loveOptionsSchema,soloOptionsSchema,socialOptionsSchema,coupOptionsSchema,codenamesOptionsSchema,spyfallTableOptionsSchema,hexislandOptionsSchema]);
export const gameActionSchema=z.union([flip7ActionSchema,loveActionSchema,soloActionSchema,socialActionSchema,codenamesActionSchema,spyfallTableActionSchema,hexislandActionSchema]);
export type GameOptions=z.infer<typeof gameOptionsSchema>;
export type GameAction=z.infer<typeof gameActionSchema>;
export type GameEngineAction=GameAction|{type:"step"|"draw"|"stay"|"next"|"spyfall-timeout"}|{ type: "word-resolved"; seat: number; action: CodenamesAction; at: number }|{ type: "word-timeout"; at: number }|{ type: "hexisland-resolved"; seat: number; move: Action };
export const gameViewSchema=z.union([flip7ViewSchema,loveViewSchema,soloViewSchema,socialViewSchema,codenamesViewSchema,spyfallTableViewSchema,hexislandViewSchema]);
export const gameEventActionSchema=z.union([flip7EventActionSchema,loveActionSchema,soloActionSchema]);
export type GameView=z.infer<typeof gameViewSchema>;
export function getGameDefinition(slug:string):GameDefinition|null {
  return Object.hasOwn(gameDefinitions,slug)?gameDefinitions[slug as GameId]:null;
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
  return definition.settings.filter(field=>!field.visibleWhen || settingValue(options,field.visibleWhen.key)===field.visibleWhen.value);
}
// Keep the current configuration first; alternatives come from the game's
// declared selectors, including their dependent resets and validation.
function playerConfigurations(definition:GameDefinition,options:unknown):GameOptions[] {
  const configurations=[gameOptionsSchema.parse(definition.options.parse(options))];
  const seen=new Set(configurations.map(value=>JSON.stringify(value)));
  for(let index=0;index<configurations.length;index++){
    const current=configurations[index];
    for(const field of visibleSettings(definition,current)){
      if(field.type!=="select")continue;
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
export function gameSettingBadges(definition:GameDefinition,options:unknown):{label:string;variant:"default"|"secondary"}[] {
  return visibleSettings(definition,options).flatMap(field=>{
    const value=settingValue(options,field.key) ?? definition.defaults[field.key];
    const label=field.type==="switch"?(value?field.badgeLabel ?? field.label:null):field.choices?.find(c=>c.value===value);
    if(!label)return [];
    return [{label:typeof label==="string"?label:label.shortLabel ?? label.label,variant:field.badgeVariant ?? "secondary"}];
  });
}
export function gameSettingLabels(definition:GameDefinition,options:unknown) {
  return gameSettingBadges(definition,options).map(badge=>badge.label);
}

export const legacyGameIdentity={id:"flip7",name:"Flip 7"} as const;
