import { randomInt } from "node:crypto";
import { z } from "zod";
import { loveHistoryEventSchema, loveTokenGoal, loveActionSchema, loveViewSchema, loveInspectionSchema, type LoveAction } from "@croebet/shared";
const playerSchema=z.object({name:z.string(),kind:z.enum(["human","normal"]),hand:z.array(z.number().int().min(0).max(9)),discard:z.array(z.number().int()),protected:z.boolean(),out:z.boolean(),tokens:z.number().int(),notes:z.array(z.string())});
const stateSchema=z.object({numbering:z.literal("original").optional(),mode:z.enum(["classic","modern"]),players:z.array(playerSchema).min(2).max(6),deck:z.array(z.number().int()),aside:z.number().int().nullable(),removed:z.array(z.number().int()),round:z.number().int(),turn:z.number().int(),phase:z.enum(["playing","summary","over"]),winners:z.array(z.number().int()),pending:z.boolean(),chancellorReturn:z.object({seat:z.number().int().min(0).max(5),slot:z.number().int().min(0).max(2)}).optional(),inspection:loveInspectionSchema.nullable().default(null),log:z.array(z.string()),history:z.array(loveHistoryEventSchema).default([])});
export type LoveState=z.infer<typeof stateSchema>;
export const parseLove=(input:unknown)=>{
 const s=stateSchema.parse(input);
 if(s.mode==="classic" && !s.numbering){
  const card=(v:number)=>v>=6?v+1:v;
  const text=(v:string)=>v.replace(/: ([6-8]) (?=\()/g,(_,n)=>`: ${card(Number(n))} `);
  s.deck=s.deck.map(card);s.aside=s.aside===null?null:card(s.aside);s.removed=s.removed.map(card);
  for(const p of s.players){p.hand=p.hand.map(card);p.discard=p.discard.map(card);p.notes=p.notes.map(text);}
  if(s.inspection)s.inspection.cards=s.inspection.cards.map(c=>({...c,value:c.value===null?null:card(c.value)}));
  s.log=s.log.map(line=>line.replace(/( jogou |palpite: )([6-8])(?=[ .)]|$)/g,(_,prefix,n)=>`${prefix}${card(Number(n))}`));
  s.history=s.history.map(e=>e.type==="play"?{...e,card:card(e.card),...(e.guess===undefined?{}:{guess:card(e.guess)}),...(e.discarded===undefined?{}:{discarded:card(e.discarded)})}:e.type==="summary"?{...e,winnerCards:e.winnerCards?.map(c=>({...c,value:card(c.value)}))}:e);
 }
 s.numbering="original";return s;
};
const value=(_s:LoveState,role:"king"|"countess"|"princess")=>({king:7,countess:8,princess:9})[role];
export function startRound(s:LoveState){
 const counts=s.mode==="classic"?[0,5,2,2,2,2,0,1,1,1]:[2,6,2,2,2,2,2,1,1,1];
 s.deck=counts.flatMap((n,v)=>Array(n).fill(v) as number[]);
 for(let i=s.deck.length-1;i>0;i--){const j=randomInt(i+1);[s.deck[i],s.deck[j]]=[s.deck[j],s.deck[i]];}
 s.aside=s.deck.pop()!;s.removed=s.players.length===2?s.deck.splice(-3):[];s.pending=false;s.inspection=null;s.phase="playing";
 for(const p of s.players){p.hand=[s.deck.pop()!];p.discard=[];p.out=false;p.protected=false;p.notes=[];}
 s.players[s.turn].hand.push(s.deck.pop()!);s.history.push({type:"round",round:s.round});s.log.push(`Rodada ${s.round}.`);
 return s;
}
export function createLove(setup:{name:string;kind:"human"|"normal"}[],mode:"classic"|"modern"){
 if(setup.length<2 || setup.length>(mode==="classic"?4:6))throw Error("ILLEGAL_ACTION");
 return startRound({numbering:"original",mode,players:setup.map(p=>({...p,hand:[],discard:[],out:false,protected:false,tokens:0,notes:[]})),deck:[],aside:0,removed:[],round:1,turn:randomInt(setup.length),phase:"playing",winners:[],pending:false,inspection:null,log:[],history:[]});
}
function targets(s:LoveState,card:number){return s.players.flatMap((p,i)=>!p.out && !p.protected && (card===5 || i!==s.turn)?[i]:[]);}
export const loveDecisionSeat=(s:LoveState)=>s.inspection?.controller ?? s.turn;
export function legalLove(s:LoveState):LoveAction[]{
 if(s.inspection)return [{type:"continue"}];
 if(s.phase==="over")return [];
 if(s.phase==="summary")return [{type:"next"}];
 const p=s.players[s.turn];
 if(s.pending)return p.hand.map((_,slot)=>({type:"return",slot}));
 const forced=p.hand.includes(value(s,"countess")) && p.hand.some(c=>c===5 || c===value(s,"king"));
 return [...new Set(p.hand)].filter(c=>!forced || c===value(s,"countess")).flatMap((card):LoveAction[]=>{
  if(![1,2,3,5,value(s,"king")].includes(card))return [{type:"play",card}];
  const ts=targets(s,card);if(!ts.length)return [{type:"play",card}];
  return ts.flatMap(target=>card===1?Array.from({length:10},(_,i)=>i).filter(n=>n!==1 && (s.mode!=="classic" || (n!==0 && n!==6))).map(guess=>({type:"play" as const,card,target,guess})):[{type:"play" as const,card,target}]);
 });
}
function eliminate(s:LoveState,i:number){const p=s.players[i];p.out=true;p.discard.push(...p.hand);p.hand=[];s.log.push(`${p.name} saiu da rodada.`);}
function finishTurn(s:LoveState){
 const alive=s.players.flatMap((p,i)=>p.out?[]:[i]);
 if(alive.length===1 || !s.deck.length){
  const before=s.players.map(p=>p.tokens);
  const high=Math.max(...alive.map(i=>s.players[i].hand[0]));let wins=alive.filter(i=>s.players[i].hand[0]===high);
  const tied=wins.length>1;
  if(s.mode==="classic" && wins.length>1){const sum=(i:number)=>s.players[i].discard.reduce((a,b)=>a+b,0);const best=Math.max(...wins.map(sum));wins=wins.filter(i=>sum(i)===best);}
  for(const i of wins)s.players[i].tokens++;
  if(s.mode==="modern"){const spies=alive.filter(i=>s.players[i].discard.includes(0));if(spies.length===1)s.players[spies[0]].tokens++;}
  const goal=loveTokenGoal(s.mode,s.players.length);
  s.winners=wins;s.phase=s.players.some(p=>p.tokens>=goal)?"over":"summary";
  s.log.push(`Rodada vencida por ${wins.map(i=>s.players[i].name).join(", ")}.`);
  if(s.phase==="over")s.winners=s.players.flatMap((p,i)=>p.tokens>=goal?[i]:[]);
  const spies=alive.filter(i=>s.players[i].discard.includes(0));
  s.history.push({type:"summary",round:s.round,winners:wins,winnerCards:wins.map(seat=>({seat,value:s.players[seat].hand[0]})),
   reason:alive.length===1?"last-standing":wins.length>1?"shared":tied && s.mode==="classic"?"discard-tiebreak":"highest-card",
   awards:s.players.map((p,seat)=>({seat,tokens:p.tokens,gained:p.tokens-before[seat],spy:s.mode==="modern" && spies.length===1 && spies[0]===seat})),matchWinners:s.phase==="over"?s.winners:[]});
  return;
 }
 do{s.turn=(s.turn+1)%s.players.length;}while(s.players[s.turn].out);
 s.players[s.turn].protected=false;s.players[s.turn].hand.push(s.deck.pop()!);
}
export function applyLove(initial:LoveState,input:LoveAction){
 const action=loveActionSchema.parse(input);
 if(!legalLove(initial).some(a=>JSON.stringify(a)===JSON.stringify(action)))throw Error("ILLEGAL_ACTION");
 const s=structuredClone(initial),p=s.players[s.turn];
 delete s.chancellorReturn;
 if(action.type==="continue"){
  const inspection=s.inspection!;
  if(inspection.kind==="baron"){
   const a=s.players[inspection.actor].hand[0],b=s.players[inspection.target].hand[0];
   const event=[...s.history].reverse().find(e=>e.type==="play" && e.round===s.round && e.actor===inspection.actor);
   if(event?.type==="play"){event.result=a===b?"tied":"compared";if(a!==b)event.eliminated=a<b?inspection.actor:inspection.target;}
   if(a<b)eliminate(s,inspection.actor);else if(b<a)eliminate(s,inspection.target);
  }
  s.inspection=null;finishTurn(s);return s;
 }
 if(action.type==="next"){s.turn=s.winners[randomInt(s.winners.length)];s.round++;return startRound(s);}
 if(action.type==="return"){
  // Draws pop from the end; index 0 is the bottom of the deck.
  s.deck.unshift(...p.hand.splice(action.slot,1));
  s.chancellorReturn={seat:s.turn,slot:action.slot};
  s.log.push(`${p.name} devolveu uma carta ao baralho.`);
  if(p.hand.length>1)return s;
  s.pending=false;
  const event=[...s.history].reverse().find(e=>e.type==="play" && e.round===s.round && e.actor===s.turn);
  if(event?.type==="play")event.result="returned";
  finishTurn(s);return s;
 }
 const card=action.card;p.hand.splice(p.hand.indexOf(card),1);p.discard.push(card);s.log.push(`${p.name} jogou ${card}${action.target===undefined?"":` em ${s.players[action.target].name}`}${action.guess===undefined?"":` (palpite: ${action.guess})`}.`);
 const event:Extract<import("@croebet/shared").LoveHistoryEvent,{type:"play"}>={type:"play",round:s.round,actor:s.turn,card,...(action.target===undefined?{}:{target:action.target}),...(action.guess===undefined?{}:{guess:action.guess}),result:"discarded"};
 s.history.push(event);
 const t=action.target===undefined?null:s.players[action.target];
 if(card===value(s,"princess")){eliminate(s,s.turn);event.result="eliminated";event.eliminated=s.turn;}
 else if(card===4){p.protected=true;event.result="protected";}
 else if(card===1 && t){event.result="miss";if(t.hand[0]===action.guess){eliminate(s,action.target!);event.result="eliminated";event.eliminated=action.target!;}}
 else if((card===2 || card===3) && t){
  event.result=card===2?"inspected":"pending";
  if(card===2)p.notes.push(`${t.name}: ${t.hand[0]} (ao jogar Padre).`);
  else {p.notes.push(`${t.name}: ${t.hand[0]} (comparação).`);t.notes.push(`${p.name}: ${p.hand[0]} (comparação).`);}
  s.inspection={deadline:Date.now()+30000,kind:card===2?"priest":"baron",actor:s.turn,target:action.target!,
   controller:p.kind==="human" || card===2 || t.kind!=="human"?s.turn:action.target!,
   cards:(card===2?[action.target!]:[s.turn,action.target!]).map(seat=>({seat,value:s.players[seat].hand[0]}))};
  return s;
 }
 else if(card===5 && t){const discarded=t.hand.pop()!;event.discarded=discarded;event.result="replaced";t.discard.push(discarded);if(discarded===value(s,"princess")){eliminate(s,action.target!);event.eliminated=action.target!;event.result="eliminated";}else {const drawn=s.deck.pop();t.hand=[drawn??s.aside!];if(drawn===undefined)s.aside=null;}}
 else if(card===value(s,"king") && t){[p.hand,t.hand]=[t.hand,p.hand];event.result="swapped";}
 else if(s.mode==="modern" && card===6 && s.deck.length){p.hand.push(...s.deck.splice(-Math.min(2,s.deck.length)));s.pending=true;event.result="pending";return s;}
 if([1,2,3,5,value(s,"king")].includes(card) && !t)event.result="no-target";
 finishTurn(s);return s;
}
export function projectLove(s:LoveState,seat:number|null){
 return loveViewSchema.parse({mode:s.mode,round:s.round,turn:s.turn,phase:s.phase,deckCount:s.deck.length,removed:s.removed,winners:s.winners,log:s.log,history:s.history,pending:s.pending,
 players:s.players.map((p,i)=>({name:p.name,kind:p.kind,discard:p.discard,protected:p.protected,out:p.out,tokens:p.tokens,hand:seat===i || s.phase!=="playing"?p.hand:null,handCount:p.hand.length})),inspection:s.inspection?{...s.inspection,cards:s.inspection.cards.map(card=>({...card,value:seat===s.inspection!.actor || (s.inspection!.kind==="baron" && seat===s.inspection!.target)?card.value:null}))}:null,
 ...(s.chancellorReturn?.seat===seat && {returnSlot:s.chancellorReturn.slot}),
 privateInfo:seat===null?[]:s.players[seat].notes,legalActions:seat===loveDecisionSeat(s)?legalLove(s):[]});
}
/** Bot receives the same projection as a human; no deck or opponent hand access. */
export function botLove(s:LoveState){
 const view=projectLove(s,loveDecisionSeat(s));
 const princess=value(s,"princess");
 const safe=view.legalActions.filter(action=>action.type!=="play" || action.card!==princess);
 const actions=safe.length?safe:view.legalActions;
 return actions[randomInt(actions.length)];
}
export function automateLove(initial:LoveState){let s=initial;for(let i=0;i<1000;i++){if(s.phase==="over" || (s.phase==="playing" && s.players[loveDecisionSeat(s)].kind==="human"))return s;s=applyLove(s,s.phase==="summary"?{type:"next"}:botLove(s));}throw Error("AUTOMATION_LIMIT");}
