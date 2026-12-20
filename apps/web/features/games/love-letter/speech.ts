import type { LoveView } from "@croebet/shared";
import { classic, modern } from "./card-names.ts";

export type LoveSpeech = { seat: number; text: string };

/** Dialogue uses public actions and eliminations only, never private hands or inspection values. */
export function loveSpeech(previous: LoveView, view: LoveView): LoveSpeech[] {
  if (previous.round !== view.round || previous.mode !== view.mode) return [];
  const inspection = previous.inspection;
  if (inspection?.kind === "baron" && !view.inspection) {
    const seats = [inspection.actor, inspection.target];
    const loser = seats.find(seat => !previous.players[seat].out && view.players[seat].out);
    return seats.map(seat => ({ seat, text: loser === undefined ? "Empatamos!" : seat === loser ? "Perdi!" : "Venci!" }));
  }
  const messages = view.log.slice(previous.log.length);
  const plays = messages.filter(message => view.players.some(player => message.startsWith(`${player.name} jogou `)));
  const message = plays.at(-1);
  if (!message) return [];
  const actors = view.players.flatMap((player, seat) => message.startsWith(`${player.name} jogou `) ? [seat] : []);
  const actor = actors.includes(previous.turn) ? previous.turn : actors.length === 1 ? actors[0] : undefined;
  if (actor === undefined) return [];
  const action = message.slice(view.players[actor].name.length).match(/^ jogou (\d+)(?: em (.*?))?(?: \(palpite: (\d+)\))?\.$/);
  if (!action) return [];
  const card = Number(action[1]);
  const targets = view.players.flatMap((player, seat) => player.name === action[2] ? [seat] : []);
  const target = targets.length === 1 ? targets[0] : undefined;
  const names = view.mode === "classic" ? classic : modern;
  const princess = 9;
  const king = 7;
  const say = (text: string): LoveSpeech[] => [{ seat: actor, text }];
  if (card === princess) return say("Estou fora!");
  if (card === 1 && action[3] !== undefined) {
    const role = names[Number(action[3])];
    if (!role) return [];
    const article = ["Espiã", "Condessa", "Princesa"].includes(role) ? "a" : "o";
    const lines = say(`Você é ${article} ${role}!`);
    if (target !== undefined && plays.length === 1) lines.push({ seat: target, text: !previous.players[target].out && view.players[target].out ? "Acertou!" : `Não sou ${article} ${role}.` });
    return lines;
  }
  if (card === 2 && action[2]) return say("Vou olhar sua carta.");
  if (card === 3 && action[2]) return say("Vamos comparar.");
  if (card === 4) return say("Estou protegido.");
  if (card === 5 && action[2]) {
    const lines = say(target === actor ? "Vou descartar minha carta e comprar outra." : "Descarte sua carta e compre outra.");
    if (target !== undefined && plays.length === 1 && !previous.players[target].out && view.players[target].out && view.players[target].discard.slice(previous.players[target].discard.length).includes(princess)) lines.push({ seat: target, text: "Estou fora!" });
    return lines;
  }
  if (card === king && action[2]) return say("Vamos trocar de cartas.");
  return [];
}
