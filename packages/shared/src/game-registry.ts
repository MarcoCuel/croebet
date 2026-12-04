import { z } from "zod";
import { coupOptionsSchema, coupReactionSecondsSchema, investigationMaxPlayers, investigationOptionsSchema, investigationV2OptionsSchema, socialActionSchema, socialOptionsSchema, socialSettings, socialViewSchema, type SocialId } from "./sala-social.js";
import { flip7OptionsSchema, flip7ActionSchema, flip7EventActionSchema, flip7ViewSchema } from "./flip7.js";
import { soloOptionsSchema, soloActionSchema, soloViewSchema } from "./solo.js";
import { loveOptionsSchema, loveActionSchema, loveViewSchema } from "./love-letter.js";
import { spyfallOptionsSchema, spyfallActionSchema, spyfallViewSchema } from "./spyfall.js";

import { codenamesActionSchema, codenamesOptionsSchema, codenamesViewSchema, type CodenamesAction } from "./codenames.js";

export type SettingField = {
  key: string; label: string; ariaLabel?: string; badgeLabel?:string; badgeVariant?:"default"|"secondary";
  type: "select" | "switch";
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
  options: z.ZodType; action: z.ZodType; view: z.ZodType;
  defaults: Record<string,string|boolean>;
  developmentOnly: boolean; croins: boolean; replay: boolean; kickDuringPlay:boolean; media:GameMedia;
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

const legacySpyfallDefinition: GameDefinition = {
  options:spyfallOptionsSchema,action:spyfallActionSchema,view:spyfallViewSchema,
  defaults:{mode:"standard",phaseSeconds:"60"},developmentOnly:true,croins:false,replay:true,kickDuringPlay:false,
  media:{card:false,turn:true,reason:"As transmissões usam sinais digitais, sem movimentos de carta."},
  minPlayers:3,maxPlayers:(options:unknown)=>spyfallOptionsSchema.parse(options).mode==="standard"?8:12,
  settings:[
    {key:"mode",label:"Modo",type:"select",choices:[{value:"standard",label:"Clássico"},{value:"extended",label:"Expandido"}]},
    {key:"phaseSeconds",label:"Tempo por etapa",type:"select",choices:[{value:"30",label:"30 segundos"},{value:"60",label:"60 segundos"},{value:"90",label:"90 segundos"}]},
  ],
};

const investigationV2Definition: GameDefinition = {
  ...socialDefinition("spyfall"),
  options: investigationV2OptionsSchema,
  defaults: { mode: "investigation", brutal: false },
  maxPlayers: (options: unknown) => investigationMaxPlayers(investigationV2OptionsSchema.parse(options).mode),
  media: { card: false, turn: true, reason: "A investigação registra perguntas e respostas, sem movimentos de carta." },
  settings: [{ key: "mode", label: "Modo", type: "select", choices: [
    { value: "investigation", label: "Clássico" }, { value: "investigation-expanded", label: "Expandido" },
  ] }],
};

// Explicit registration keeps unreviewed catalog entries from executing code.
export const gameDefinitions = {
  flip7: {
    options:flip7OptionsSchema, action:flip7ActionSchema, view:flip7ViewSchema,
    defaults:{mode:"classic",brutal:false}, developmentOnly:false,croins:true,replay:true,kickDuringPlay:true,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:()=>12,
    settings:[
      {key:"mode",label:"Modo",ariaLabel:"Modo do Flip7",type:"select",reset:{brutal:false},choices:[{value:"classic",label:"Clássico"},{value:"vengeance",label:"A vingança nunca é plena",shortLabel:"Vingança"}]},
      {key:"brutal",label:"Modo Brutal",badgeLabel:"Brutal",badgeVariant:"default",type:"switch",visibleWhen:{key:"mode",value:"vengeance"}},
    ],
  },
  "love-letter": {
    options:loveOptionsSchema,action:loveActionSchema,view:loveViewSchema,
    defaults:{mode:"classic",brutal:false},developmentOnly:true,croins:false,replay:true,kickDuringPlay:false,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:(options:unknown)=>loveOptionsSchema.parse(options).mode==="classic"?4:6,
    settings:[{key:"mode",label:"Modo",ariaLabel:"Modo do Love Letter",type:"select",choices:[{value:"classic",label:"Clássico"},{value:"modern",label:"Moderno"}]}],
  },
  solo: {
    options:soloOptionsSchema,action:soloActionSchema,view:soloViewSchema,
    defaults:{mode:"single",brutal:false},developmentOnly:true,croins:false,replay:true,kickDuringPlay:false,media:{card:true,turn:true},
    minPlayers:2,maxPlayers:()=>10,
    settings:[{key:"mode",label:"Duração",type:"select",choices:[{value:"single",label:"Uma rodada"},{value:"rounds3",label:"3 rodadas"},{value:"rounds4",label:"4 rodadas"},{value:"points100",label:"100 pontos"},{value:"points250",label:"250 pontos"},{value:"points500",label:"500 pontos"}]}],
  },
  spyfall: {
    ...socialDefinition("spyfall"),
    bots: false,
    options: investigationOptionsSchema,
    defaults: { mode: "investigation", brutal: false, minutes: "8", rounds: "5", roles: true },
    media: { card: false, turn: true, reason: "A conversa acontece por voz, sem movimentos de carta." },
    maxPlayers: (options: unknown) => investigationMaxPlayers(investigationOptionsSchema.parse(options).mode),
    settings: [{ key: "mode", label: "Modo", type: "select", choices: [
      { value: "investigation", label: "Clássico" }, { value: "investigation-expanded", label: "Expandido · aliados" },
    ] },
      { key: "minutes", label: "Tempo por rodada", type: "select", choices: ["3", "5", "8", "10", "15"].map(value => ({ value, label: `${value} min` })) },
      { key: "rounds", label: "Rodadas", type: "select", choices: ["1", "3", "5", "10"].map(value => ({ value, label: `${value} rodadas` })) },
      { key: "roles", label: "Papéis", type: "switch" },
    ],
  },
  coup: {
    ...socialDefinition("coup"),
    developmentOnly: false,
    options: coupOptionsSchema,
    defaults: coupOptionsSchema.parse({ mode: "social" }),
    settings: [{
      key: "reactionSeconds", label: "Tempo de reação", type: "select",
      choices: coupReactionSecondsSchema.unwrap().options.map(value => ({ value, label: `${value} s` })),
    }],
  },
  codenames: {
    options: codenamesOptionsSchema, action: codenamesActionSchema, view: codenamesViewSchema,
    defaults: { mode: "codenames", name: "Codenames" },
    developmentOnly: true, continuous: true, croins: false, ranked: false, replay: true, kickDuringPlay: false, bots: false,
    media: { card: true, turn: true }, minPlayers: 2, maxPlayers: () => 12, settings: [],
  },
  dixit: socialDefinition("dixit"),
  "secret-hitler": socialDefinition("secret-hitler"),
} satisfies Record<string,GameDefinition>;
export const gameIdSchema=z.enum(Object.keys(gameDefinitions) as [keyof typeof gameDefinitions,...(keyof typeof gameDefinitions)[]]);
export type GameId=z.infer<typeof gameIdSchema>;
export const gameOptionsSchema=z.union([flip7OptionsSchema,loveOptionsSchema,soloOptionsSchema,spyfallOptionsSchema,socialOptionsSchema,coupOptionsSchema,investigationOptionsSchema,codenamesOptionsSchema]);
export const gameActionSchema=z.union([flip7ActionSchema,loveActionSchema,soloActionSchema,spyfallActionSchema,socialActionSchema,codenamesActionSchema]);
export type GameOptions=z.infer<typeof gameOptionsSchema>;
export type GameAction=z.infer<typeof gameActionSchema>;
export type GameEngineAction=GameAction|{type:"step"|"draw"|"stay"|"next"}|{type:"signal-expire"}|{ type: "word-resolved"; seat: number; action: CodenamesAction; at: number; reclaim: number[] }|{ type: "word-timeout"; at: number };
export const gameViewSchema=z.union([flip7ViewSchema,loveViewSchema,soloViewSchema,spyfallViewSchema,socialViewSchema,codenamesViewSchema]);
export const gameEventActionSchema=z.union([flip7EventActionSchema,loveActionSchema,soloActionSchema]);
export type GameView=z.infer<typeof gameViewSchema>;
export function gameDefinitionForVersion(game: GameId, rulesVersion: number): GameDefinition {
  return game === "spyfall" ? rulesVersion === 1 ? legacySpyfallDefinition : rulesVersion === 2 ? investigationV2Definition : gameDefinitions.spyfall : gameDefinitions[game];
}
export function getGameDefinition(slug:string, options?: unknown):GameDefinition|null {
  if (slug === "spyfall" && spyfallOptionsSchema.safeParse(options).success) return legacySpyfallDefinition;
  if (slug === "spyfall" && investigationV2OptionsSchema.safeParse(options).success) return investigationV2Definition;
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
