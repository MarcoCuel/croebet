import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { getOwnAchievements, getOwnEmblems } from "@/features/achievements/server-achievements";
import { AchievementsView } from "@/features/achievements/achievements-view";
import { AchievementsUnavailable } from "@/features/achievements/achievements-unavailable";
import { EmblemCollection } from "@/features/achievements/emblem-collection";

export const metadata: Metadata = { title: "Conquistas · Croebet" };
export default async function Conquistas({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const emblems = (await searchParams).aba === "emblemas";
  const achievements = emblems ? null : await getOwnAchievements();
  const collection = emblems ? await getOwnEmblems() : null;
  if ((achievements ?? collection)?.status === "unauthenticated") redirect("/");
  return <PageShell>
    <nav aria-label="Conquistas e emblemas" className="mb-4 flex gap-2">
      <Button asChild variant={emblems ? "ghost" : "secondary"} size="sm"><Link href="/conquistas" aria-current={!emblems ? "page" : undefined}>Conquistas</Link></Button>
      <Button asChild variant={emblems ? "secondary" : "ghost"} size="sm"><Link href="/conquistas?aba=emblemas" aria-current={emblems ? "page" : undefined}>Emblemas</Link></Button>
    </nav>
    {achievements?.status === "ok" ? <AchievementsView data={achievements.data} />
      : collection?.status === "ok" ? <EmblemCollection data={collection.data} />
      : <AchievementsUnavailable emblems={emblems} />}
  </PageShell>;
}
