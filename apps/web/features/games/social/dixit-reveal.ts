import { useLayoutEffect, useState } from "react";
import { gsap } from "gsap";
import type { DixitTable, SocialView } from "@croebet/shared";

function revealPlan(table: DixitTable) {
  const authors = table.gallery.map((_, index) => 35 + index * 70);
  const clue = (authors.at(-1) ?? 0) + 155;
  const firstVote = clue + 150;
  const votes = table.gallery.map(card => (card.voters ?? []).map((_, index) => firstVote + index * 130));
  const lastVote = Math.max(firstVote, ...votes.flat());
  const awards = lastVote + 155;
  const scores = table.gains.map(({ base, bonus }) => {
    const points = base + bonus;
    const step = Math.min(68, 272 / Math.max(1, points - 1));
    return Array.from({ length: points }, (_, index) => awards + 55 + index * step);
  });
  const rank = Math.max(awards + 155, ...scores.flat().map(time => time + 125));
  const end = rank + 180;
  const steps = [...new Set([...authors, clue, ...votes.flat(), awards, ...scores.flat(), rank, end])].sort((a, b) => a - b);
  return { authors, clue, votes, awards, scores, rank, end, steps };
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
