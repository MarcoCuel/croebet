import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { getOwnAchievements, getOwnEmblems } from "@/features/achievements/server-achievements";
import { AchievementsView } from "@/features/achievements/achievements-view";
import { AchievementsUnavailable } from "@/features/achievements/achievements-unavailable";
import { EmblemCollection } from "@/features/achievements/emblem-collection";

export const metadata: Metadata = { title: "Conquistas · Croebet" };

export default async function Conquistas() {
  const [achievements, collection] = await Promise.all([getOwnAchievements(), getOwnEmblems()]);
  if (achievements.status === "unauthenticated" || collection.status === "unauthenticated") redirect("/");

  return <PageShell className="max-w-5xl">
    <h1 className="sr-only">Conquistas</h1>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section id="colecao" aria-labelledby="collection-title" className="grid min-w-0 scroll-mt-(--header-height) gap-3">
        <h2 id="collection-title" className="font-semibold">Minha coleção</h2>
        {collection.status === "ok" ? <EmblemCollection data={collection.data} /> : <AchievementsUnavailable emblems />}
      </section>
      <section aria-labelledby="achievement-progress-title" className="grid min-w-0 gap-3">
        <h2 id="achievement-progress-title" className="font-semibold">Progresso</h2>
        {achievements.status === "ok" ? <AchievementsView data={achievements.data} /> : <AchievementsUnavailable />}
      </section>
    </div>
  </PageShell>;
}
