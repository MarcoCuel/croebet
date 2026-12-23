import {
  socialActionSchema,
  gameDefinitions,
  socialViewSchema,
  type SocialAction,
  type GameView,
  type GameEngineAction,
  type SocialView,
} from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import { choose, type Rules, type Base } from "./common.ts";
export function socialDriver<S extends Base>(
  rules: Rules<S>,
  rulesVersion = 1,
): MatchDriver<GameView, GameEngineAction> {
  const parse = (raw: unknown) => rules.schema.parse(raw);
  const { concurrentAction } = rules;
  const systemAction = (s: S) => rules.systemAction?.(s);
  const valid = (s: S, a: SocialAction) =>
    a.game === rules.id &&
    (!!s.players[a.seat]?.active || !!rules.canActInactive) &&
    rules
      .choices(s, a.seat)
      .some((o) => o.key === a.key && Boolean(o.input) === Boolean(a.text));
  function project(s: S, seat: number | null): SocialView {
    const v = rules.screen(s, seat);
    return {
      game: rules.id,
      phase: s.phase,
      round: s.round,
      step: s.step,
      turn: s.turn,
      winners: s.winners,
      log: s.log,
      heading: v.heading,
      board: v.board ?? [],
      images: v.images ?? [],
      locations: v.locations ?? [],
      notes: v.privateInfo ?? [],
      hand: v.hand ?? [],
      ...(v.skull && { skull: v.skull }),
      ...(v.dixit && { dixit: v.dixit }),
      ...(v.coup && { coup: v.coup }),
      choices:
        seat !== null && (s.players[seat]?.active || rules.canActInactive) ? rules.choices(s, seat) : [],
      deadline: v.deadline ?? null,
      players: s.players.map((p, i) => ({
        ...p,
        detail: v.details?.[i] ?? p.score + " pontos",
      })),
    };
  }
  const rulesDelay = rules.deferredAutomaticMs;
  const deferredAutomaticMs = typeof rulesDelay === "object"
    ? { minimumMs: rulesDelay.minimumMs, forState: (raw: unknown) => rulesDelay.forState(parse(raw)) }
    : rulesDelay ?? 1000;
  return {
    rulesVersion,
    deferredAutomaticMs,
    snapshotOnly: true,
    ...(concurrentAction && {
      concurrentActions: (action: GameEngineAction) =>
        action.type === "social-choice" && concurrentAction(action),
      decisionFor: (raw: unknown, seat: number) => {
        const s = parse(raw);
        if (s.players[seat]?.kind !== "human" || !rules.choices(s, seat).length) return null;
        const key = rules.decisionKey ? rules.decisionKey(s, seat) : s.round + ":" + s.step;
        return key === null ? null : { seat, key };
      },
    }),
    create: (input) => {
      const definition = gameDefinitions[rules.id];
      const options = definition.options.parse(input.options);
      if (input.setup.length < definition.minPlayers || input.setup.length > definition.maxPlayers(options))
        throw Error("Quantidade de jogadores inválida.");
      return rules.setup(input.setup, options, input);
    },
    parse,
    project: (raw) => project(parse(raw), null),
    projectFor: (raw, seat) => project(parse(raw), seat),
    authorize: (raw, seat, action) => {
      const a = socialActionSchema.safeParse(action);
      return a.success && a.data.seat === seat && valid(parse(raw), a.data);
    },
    apply: (raw, action) => {
      const s = parse(raw),
        a = socialActionSchema.parse(action);
      const systemCommand =
        a.game === rules.id &&
        a.seat === s.turn &&
        !a.text &&
        a.key === systemAction(s);
      if (!systemCommand && !valid(s, a)) throw Error("ILLEGAL_ACTION");
      rules.move(s, a.seat, a.key, a.text ?? "");
      s.step++;
      return s;
    },
    automatic: (raw) => {
      const s = parse(raw);
      if (s.phase === "over") return null;
      const key = systemAction(s);
      if (key) return { type: "social-choice", game: rules.id, seat: s.turn, key };
      const seat = rules.botSeat ? rules.botSeat(s) : s.turn;
      if (seat < 0) return null;
      const a = { type: "social-choice" as const, game: rules.id, seat };
      if (s.players[seat].kind === "human") return null;
      const opts = rules.choices(s, seat);
      if (!opts.length) return null;
      const o = rules.bot?.(opts, s, seat) ?? choose(opts);
      return {
        ...a,
        key: o.key,
        ...("text" in o && o.text ? { text: o.text } : {}),
      };
    },
    finished: (raw) => parse(raw).phase === "over",
    decision: (raw) => {
      const s = parse(raw);
      return s.phase !== "over" && !systemAction(s) && s.players[s.turn].kind === "human"
        ? { seat: s.turn, key: s.round + ":" + s.step }
        : null;
    },
    human: (raw, i) => parse(raw).players[i]?.kind === "human",
    replace: (raw, i) => {
      const s = parse(raw);
      if (!s.players[i]) throw Error("ILLEGAL_ACTION");
      s.players[i].kind = "normal";
      return s;
    },
    eventAction: () => ({ type: "step" }),
    outcome: (raw) => {
      const s = parse(raw);
      return {
        winners: s.winners,
        humanSeats: s.players.flatMap((p, i) =>
          p.kind === "human" ? [i] : [],
        ),
      };
    },
    summarize: (raw) => {
      const s = socialViewSchema.parse(raw);
      return s.players.map((p, i) => ({
        name: p.name,
        score: p.score,
        bot: p.kind !== "human",
        winner: s.winners.includes(i),
        ...(p.placement !== undefined && { placement: p.placement }),
      }));
    },
  };
}
