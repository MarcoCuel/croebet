import { z } from "zod";
import { investigationOptionsSchema, spyfallInfiltrators } from "@croebet/shared";
import {
  base,
  initial,
  opt,
  shuffled,
  next,
  log,
  finish,
  high,
  choose,
  type Rules,
} from "./common.ts";
const places = [
  ["Buteco da praça", "garçom", "cliente", "cozinheira"],
  ["Rádio comunitária", "locutora", "operador", "convidado"],
  ["Brechó", "costureira", "cliente", "caixa"],
  ["Rodoviária", "motorista", "viajante", "fiscal"],
  ["Cinema de rua", "projecionista", "bilheteira", "espectador"],
  ["Feira livre", "feirante", "freguês", "carregador"],
  ["Biblioteca", "bibliotecária", "leitor", "estudante"],
  ["Aquário", "bióloga", "mergulhador", "visitante"],
  ["Circo", "acrobata", "músico", "bilheteiro"],
  ["Museu", "curadora", "guia", "visitante"],
  ["Hotel", "recepcionista", "camareira", "hóspede"],
  ["Observatório", "astrônoma", "técnico", "visitante"],
  ["Estádio", "árbitro", "torcedora", "repórter"],
  ["Teatro", "atriz", "figurinista", "contrarregra"],
  ["Padaria", "padeiro", "atendente", "entregadora"],
  ["Escola de samba", "passista", "mestre de bateria", "costureira"],
  ["Estaleiro", "carpinteira", "soldador", "engenheira"],
  ["Parque de diversões", "operador", "visitante", "monitora"],
  ["Aeroporto", "piloto", "comissária", "passageiro"],
  ["Praia", "salva-vidas", "surfista", "ambulante"],
  ["Balsa", "marinheira", "capitão", "passageira"],
  ["Oficina de bicicletas", "mecânica", "ciclista", "atendente"],
  ["Sebo", "livreira", "colecionador", "ilustradora"],
  ["Salão de beleza", "cabeleireira", "cliente", "manicure"],
  ["Planetário", "guia", "professora", "aluna"],
  ["Estúdio de dança", "coreógrafo", "dançarina", "pianista"],
  ["Mercado de flores", "florista", "jardineiro", "entregador"],
  ["Ateliê de cerâmica", "oleira", "aprendiz", "modelo"],
  ["Mirante", "fotógrafa", "guia", "turista"],
  ["Estação de trem", "maquinista", "fiscal", "passageiro"],
];
const schema = base.extend({
  place: z.number(),
  spies: z.array(z.number().int()).min(1).max(2),
  spyCount: z.union([z.literal(1), z.literal(2)]),
  accusers: z.array(z.number().int()),
  roles: z.array(z.string()),
  dealer: z.number(),
  until: z.number(),
  remaining: z.number(),
  accuser: z.number(),
  accused: z.number(),
  called: z.array(z.number()),
  finalCalls: z.array(z.number()),
  votes: z.array(z.number()),
  returnPhase: z.string(),
  minutes: z.number(),
  totalRounds: z.number(),
  useRoles: z.boolean(),
  paused: z.boolean(),
  ballot: z.number().int(),
});
type S = z.infer<typeof schema>;
function round(s: S) {
  s.players.forEach(p => { p.active = true; });
  s.spies = shuffled(s.players.map((_, i) => i)).slice(0, s.spyCount);
  s.accusers = [];
  s.place = shuffled(places.map((_, i) => i))[0];
  s.roles = shuffled(s.players.map((_, i) => places[s.place][1 + (i % 3)]));
  s.phase = "discuss";
  s.turn = s.dealer;
  s.called = [];
  s.finalCalls = [];
  s.paused = false;
  s.remaining = s.minutes * 60000;
  s.until = Date.now() + s.remaining;
  log(s, "Rodada " + s.round + ": identidades distribuídas. Conversem pelo Discord.");
}
function result(
  s: S,
  why: string,
  points: number,
  spyWins: boolean,
) {
  s.remaining = 0;
  s.players.forEach(
    (p, i) =>
      (p.score +=
        s.spies.includes(i)
          ? spyWins
            ? points
            : 0
          : spyWins
            ? 0
            : 1 + s.accusers.filter(seat => seat === i).length),
  );
  log(
    s,
    why +
      (s.spies.length === 1 ? " Espião: " : " Espiões: ") +
      s.spies.map(i => s.players[i].name).join(", ") +
      ". Local: " +
      places[s.place][0] +
      ".",
  );
  if (s.round >= s.totalRounds) {
    finish(s, high(s), "Fim das investigações.");
    return;
  }
  s.phase = "reveal";
  s.turn = s.players[s.dealer].active ? s.dealer : next(s, s.dealer);
}
function final(s: S) {
  s.phase = "final";
  const pending = s.players
    .map((_, i) => (s.dealer + i) % s.players.length)
    .find((i) => s.players[i].active && !s.finalCalls.includes(i));
  if (pending === undefined) return result(s, "A investigação terminou sem identificar todos os espiões.", 2, true);
  s.turn = pending;
}
function accuse(s: S, i: number, t: number) {
  s.ballot++;
  s.returnPhase = s.phase;
  s.remaining = Math.max(0, s.until - Date.now());
  s.accuser = i;
  s.accused = t;
  (s.phase === "final" ? s.finalCalls : s.called).push(i);
  s.votes = s.players.map((p, j) => (j === i ? 1 : j === t || !p.active ? -2 : -1));
  s.phase = "vote";
  s.turn = s.votes.indexOf(-1);
  log(s, s.players[i].name + " acusa " + s.players[t].name + ".");
}
function resume(s: S, phase: string, remaining: number) {
  if (phase === "final") return final(s);
  s.phase = "discuss";
  s.turn = s.players[s.dealer].active ? s.dealer : next(s, s.dealer);
  s.until = Date.now() + remaining;
}
function removeSpy(s: S, seat: number, phase: string, remaining: number, message: string) {
  s.players[seat].active = false;
  if (s.spies.every(spy => !s.players[spy].active)) return result(s, message, 0, false);
  log(s, message + " A investigação continua.");
  resume(s, phase, remaining);
}

export const spyfall: Rules<S> = {
  id: "spyfall",
  schema,
  setup: (p, options) => {
    const { mode, minutes, rounds, roles } = investigationOptionsSchema.parse(options);
    const s: S = {
      ...initial(p),
      minutes: Number(minutes),
      totalRounds: Number(rounds),
      useRoles: roles,
      paused: false,
      ballot: 0,
      place: 0,
      spies: [0],
      spyCount: spyfallInfiltrators(mode === "investigation-expanded" ? "extended" : "standard", p.length),
      accusers: [],
      roles: [],
      dealer: 0,
      until: 0,
      remaining: 0,
      accuser: -1,
      accused: -1,
      called: [],
      finalCalls: [],
      votes: [],
      returnPhase: "discuss",
    };
    round(s);
    return s;
  },
  expired: (s) => s.phase === "discuss" && !s.paused && Date.now() >= s.until,
  screen: (s, i) => ({
    heading: (
      {
        discuss: "Conversa livre no Discord",
        vote: "A mesa concorda com a acusação?",
        final: "Última oportunidade de acusar",
        reveal: "Caso encerrado",
        over: "Resultado das investigações",
      } as Record<string, string>
    )[s.phase],
    board: [
      "Rodada " + s.round + " de " + s.totalRounds,
      ...(s.phase === "vote" ? ["Acusado: " + s.players[s.accused].name] : []),
      ...(["reveal", "over"].includes(s.phase)
        ? ["Local: " + places[s.place][0], "Espiões: " + s.spies.map(seat => s.players[seat].name).join(", ")]
        : []),
    ],
    locations: places.map(p => p[0]),
    privateInfo:
      i === null
        ? []
        : [
            s.spies.includes(i)
              ? "Você é o espião. Descubra o local."
              : places[s.place][0] + (s.useRoles ? " · " + s.roles[i] : ""),
            ...(s.spies.includes(i) && s.spies.length > 1
              ? ["Seu parceiro: " + s.players[s.spies.find(seat => seat !== i)!].name]
              : []),
          ],
    details: s.players.map(p => p.active ? p.score + " pontos" : p.score + " pontos · Espião fora da rodada"),
    deadline: s.phase === "discuss" && !s.paused ? s.until : null,
    investigation: {
      totalRounds: s.totalRounds, remaining: s.remaining, serverNow: Date.now(), paused: s.paused,
      accused: s.phase === "vote" ? s.accused : null,
      submitted: s.phase === "vote" ? s.votes.flatMap((v, seat) => v >= 0 ? [seat] : []) : [],
      eligible: s.phase === "vote" ? s.votes.filter(v => v !== -2).length : 0,
      expanded: s.spyCount === 2,
    },
  }),
  choices: (s, i) => {
    if (s.phase === "over") return [];
    if (s.phase === "reveal") return i === s.turn ? [opt("next", "Próxima investigação")] : [];
    if (!s.players[i].active) return [];
    const target = (prefix: string, label: string) =>
      s.players.flatMap((p, j) =>
        j === i || !p.active ? [] : [opt(prefix + ":" + j, label + p.name)],
      );
    if (s.phase === "vote")
      return s.votes[i] === -1
        ? [opt(`vote:${s.round}:${s.ballot}:yes`, "Concordo"), opt(`vote:${s.round}:${s.ballot}:no`, "Discordo")]
        : [];
    if (s.phase === "final")
      return i === s.turn
        ? [...target("accuse", "Acusar "), opt("pass", "Passar")]
        : [];
    if (s.paused) return [opt("resume", "Retomar")];
    if (Date.now() >= s.until) return [];
    const actions = [opt("pause", "Pausar")];
    if (!s.called.includes(i)) actions.push(...target("accuse", "Acusar "));
    if (s.spies.includes(i)) actions.push(...places.map((p, j) => opt("guess:" + j, "Palpite · " + p[0])));

    return actions;
  },
  move: (s, i, key) => {
    const [k, arg] = key.split(":"),
      t = Number(arg);
    if (k === "timeout") {
      s.remaining = 0;
      log(s, "Tempo encerrado. Começa a acusação final.");
      return final(s);
    }
    if (k === "next") {
      s.round++;
      s.dealer = (s.dealer + 1) % s.players.length;
      return round(s);
    }
    if (k === "guess") {
      if (t === s.place) return result(s, "O espião acertou o local.", 4, true);
      return removeSpy(s, i, s.phase, Math.max(0, s.until - Date.now()), "O palpite de " + s.players[i].name + " estava errado.");
    }
    if (k === "pause") {
      s.remaining = Math.max(0, s.until - Date.now());
      s.paused = true;
      log(s, s.players[i].name + " pausou o relógio.");
      return;
    }
    if (k === "resume") {
      s.until = Date.now() + s.remaining;
      s.paused = false;
      log(s, s.players[i].name + " retomou o relógio.");
      return;
    }
    if (k === "accuse") return accuse(s, i, t);
    if (k === "pass") {
      s.finalCalls.push(i);
      return final(s);
    }
    s.votes[i] = key.endsWith(":yes") ? 1 : 0;
    const pending = s.votes.indexOf(-1);
    if (pending >= 0) {
      s.turn = pending;
      return;
    }
    if (!s.votes.includes(0)) {
      if (!s.spies.includes(s.accused)) return result(s, "A acusação atingiu um inocente.", 4, true);
      s.accusers.push(s.accuser);
      return removeSpy(s, s.accused, s.returnPhase, s.remaining, "Espião identificado: " + s.players[s.accused].name + ".");
    }
    log(s, "A acusação não foi unânime.");
    resume(s, s.returnPhase, s.remaining);
  },
  concurrentAction: action => action.key.startsWith("vote:"),
  decisionKey: s => s.phase === "discuss" ? null : `${s.round}:${s.phase}:${s.ballot}`,
  bot: (opts) => {
    const guesses = opts.filter(o => o.key.startsWith("guess:"));
    const accusations = opts.filter(o => o.key.startsWith("accuse:"));
    const yes = opts.find(o => o.key.endsWith(":yes"));
    const o = yes ?? choose(guesses.length ? guesses : accusations.length ? accusations : opts);
    return { key: o.key };
  },
};
