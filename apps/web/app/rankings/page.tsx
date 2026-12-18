import type { Metadata } from "next";
import { PageShell } from "@/components/layout/page-shell";
import { getRanking } from "@/features/rankings/server-rankings";
import { RankingCard } from "@/features/rankings/ranking-card";
import { publicMetadata } from "@/features/seo/metadata";

export async function generateMetadata(): Promise<Metadata> { return publicMetadata("/rankings", "Rankings"); }
const categories = ["wins", "richest", "losers"] as const;
export default async function Rankings({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const params = await searchParams;
  const periods = categories.map(category => category === "richest" || params[`${category}Period`] === "all" ? "all" as const : "month" as const);
  const results = await Promise.all(categories.map((category,index) => getRanking({ category, period: periods[index], page: 1, limit: 10 })));
  const href = (category: typeof categories[number], period?: "month" | "all") => {
    const query = new URLSearchParams();
    categories.forEach((key,index) => { if (key!=="richest") query.set(`${key}Period`, key===category && period ? period : periods[index]); });
    return `/rankings?${query}`;
  };
  return <PageShell>
    <h1 className="sr-only">Rankings</h1>
    <div className="grid items-start gap-4 lg:grid-cols-3">{categories.map((category,index) => <RankingCard key={`${category}-${periods[index]}-${results[index] ? "ready" : "unavailable"}`} category={category} data={results[index]} period={periods[index]} monthHref={href(category,"month")} allHref={href(category,"all")} retry={href(category)} />)}</div>
  </PageShell>;
}
