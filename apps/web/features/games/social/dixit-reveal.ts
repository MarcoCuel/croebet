import { useLayoutEffect, useState } from "react";
import { gsap } from "gsap";
import type { DixitTable, SocialView } from "@croebet/shared";

function revealPlan(table: DixitTable) {
  const authors = table.gallery.map((_, index) => 35 + index * 36);
  const firstVote = (authors.at(-1) ?? 0) + 80;
  const votes = table.gallery.map(card => (card.voters ?? []).map((_, index) => firstVote + index * 72));
  const base = firstVote + 75;
  const scores = table.gains.map((gain, seat) => {
    const points = Array.from({ length: gain.base }, (_, index) => base + index * 50);
    if (gain.bonus) table.gallery.forEach((card, index) => {
      if (card.author === seat) points.push(...votes[index]);
    });
    // Two cards by the same author can receive a vote at the same time.
    points.sort((a, b) => a - b);
    for (let index = 1; index < points.length; index++) points[index] = Math.max(points[index], points[index - 1] + 42);
    return points;
  });
  const history = Math.max(base, ...votes.flat());
  const rank = Math.max(history + 145, ...scores.flat().map(time => time + 120));
  const end = rank + 165;
  const steps = [...new Set([...authors, ...votes.flat(), ...scores.flat(), base, history, rank, end])].sort((a, b) => a - b);
  return { authors, votes, scores, base, history, rank, end, steps };
}

export type DixitReveal = { plan: ReturnType<typeof revealPlan>; elapsed: number };

export function useDixitReveal(state: SocialView, scope: string, enabled: boolean) {
  const { dixit } = state;
  const phase = dixit && state.phase;
  const round = dixit && state.round;
  const [previous, setPrevious] = useState({ phase, round, scope, enabled });
  const [reveal, setReveal] = useState<DixitReveal | null>(null);
  if (previous.phase !== phase || previous.round !== round || previous.scope !== scope || previous.enabled !== enabled) {
    setPrevious({ phase, round, scope, enabled });
    const scoring = phase === "reveal" || phase === "over";
    const liveVote = enabled && previous.enabled && scope === previous.scope && round === previous.round && previous.phase === "vote";
    setReveal(scoring && liveVote && dixit?.gains.length ? { plan: revealPlan(dixit), elapsed: 0 } : null);
  }

  const plan = reveal?.plan;
  useLayoutEffect(() => {
    if (!plan) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const finish = () => setReveal(current => current?.plan === plan ? null : current);
    if (motion.matches || document.hidden) {
      finish();
      return;
    }
    const timeline = gsap.timeline({ paused: true });
    for (const elapsed of plan.steps) {
      const advance = elapsed === plan.end ? finish : () => setReveal(current => current?.plan === plan ? { plan, elapsed } : current);
      timeline.call(advance, [], elapsed / 1000);
    }
    motion.addEventListener("change", finish);
    document.addEventListener("visibilitychange", finish);
    window.addEventListener("resize", finish);
    timeline.play();
    return () => {
      timeline.kill();
      motion.removeEventListener("change", finish);
      document.removeEventListener("visibilitychange", finish);
      window.removeEventListener("resize", finish);
    };
  }, [plan]);

  return { reveal, finishReveal: () => setReveal(null) };
}
