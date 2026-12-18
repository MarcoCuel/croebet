"use client";

import { useEffect, useRef, useState } from "react";
import { rankingSchema } from "@croebet/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ProfileLink } from "@/features/profile/profile-link";
import { Trophy, TrendingDown } from "lucide-react";
import type { Ranking } from "@croebet/shared";
import { Heading } from "@/components/shared/heading";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AvatarFallback } from "@/components/ui/avatar";
import { UserAvatar } from "@/features/profile/user-avatar";
import { AccountAvatarImage } from "@/features/auth/account-avatar-image";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";

export const rankingTitles = { wins: "Mais vitoriosos", richest: "Mais ricos", losers: "Maiores perdedores" } as const;
type GlobalRankingCategory = keyof typeof rankingTitles;
const empty = {
  wins: ["Niguém ganhou ainda", "Isso é uma loucura!"],
  richest: ["Não existe gente", "também não sei como isso é possível"],
  losers: ["Ninguém perdeu ainda", "Muuuito suspeito!"],
};
const format = new Intl.NumberFormat("pt-BR");
function Amount({ item, category }: { item: Ranking["items"][number]; category: GlobalRankingCategory }) {
  return <>{format.format(item.value)}<span className="ml-1 text-sm font-normal">{category === "wins" ? item.value === 1 ? "vitória" : "vitórias" : category === "losers" ? item.value === 1 ? "derrota" : "derrotas" : "Croins"}</span></>;
}
export function RankingCard({ data: initialData, category, retry, period, monthHref, allHref }: { data: Ranking | null; category: GlobalRankingCategory; retry: string; period: "month" | "all"; monthHref: string; allHref: string }) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const scrollArea = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const title = rankingTitles[category];
  const listItems = data?.items.slice(3) ?? [];
  async function loadMore() {
    if (!data?.hasMore || pending.current) return;
    pending.current = true;
    setLoading(true);
    setFailed(false);
    const request = new AbortController();
    controller.current = request;
    try {
      const query = new URLSearchParams({ category, period, page: String(data.page + 1), limit: "10" });
      const response = await fetch(`/api/v1/rankings?${query}`, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]), cache: "no-store" });
      if (!response.ok) throw new Error("Ranking unavailable");
      const next = rankingSchema.parse(await response.json());
      if (!request.signal.aborted) setData({ ...next, items: [...data.items, ...next.items.filter(item => !data.items.some(current => current.userId === item.userId))] });
    } catch {
      if (!request.signal.aborted) setFailed(true);
    } finally {
      pending.current = false;
      if (!request.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!data?.hasMore || loading || failed || !sentinel.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void loadMore();
    }, { root: scrollArea.current });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  });
  return <Card asChild className="@container flex h-[calc(100dvh-var(--header-height)-1rem)] min-h-0 flex-col overflow-hidden bg-contrast/6 p-0 pb-4 rounded-xl"><section aria-labelledby={`ranking-${category}`}>
    <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 p-6">
      <Heading id={`ranking-${category}`} className="text-2xl font-medium leading-none @min-[26rem]:text-ranking-title">{title.split(" ").map(word => <span key={word} className="block">{word}</span>)}</Heading>
      {category !== "richest" && <nav aria-label={`Período de ${title}`} className="flex shrink-0 gap-2">{([['month','Este mês',monthHref],['all','Geral',allHref]] as const).map(([key,label,href]) => <Button key={key} asChild variant={key===period ? "secondary" : "ghost"} size="sm" className="min-h-9 px-2 text-sm font-medium @min-[26rem]:px-3"><Link href={href} aria-current={key===period ? "page" : undefined}>{label}</Link></Button>)}</nav>}
    </div>
    <div className="flex min-h-0 flex-1 flex-col px-4">
      {!data ? <EmptyState title="O placar ficou indisponível." description="Tente novamente para consultar a classificação." action={<Button asChild variant="secondary"><Link href={retry} onClick={event => { event.preventDefault(); router.refresh(); }}>Tentar novamente</Link></Button>} /> : <>
        {!data.items.length ? <EmptyState title={empty[category][0]} description={empty[category][1]} icon={category === "losers" ? <TrendingDown className="size-6" /> : <Trophy className="size-6" />} /> : <>
          {<ol role="list" aria-label={`Pódio de ${title}`} className="-mx-2 grid shrink-0 gap-1 grid-cols-3 items-end pt-4 px-4">
            {data.items.slice(0,3).map((item,index) => <li key={item.userId} value={item.position} className={cn("min-w-0 text-center", index === 0 ? "col-start-2 row-start-1" : index === 1 ? "col-start-1 row-start-1" : "col-start-3 row-start-1")}>
              <ProfileLink profile={{ ...item, name: item.displayName }} aria-label={`Posição ${item.position} ${item.displayName}`} aria-describedby={`ranking-value-${category}-${item.userId}`} className="flex min-w-0 flex-col items-center gap-4">
                <span className="relative shrink-0">
                  <UserAvatar username={item.username} className={cn("inset-shadow-primary-button",index === 0 ? "size-14" : "size-12")} aria-hidden="true"><AccountAvatarImage name={item.username} src={item.avatarUrl} /><AvatarFallback className="bg-contrast/6 text-sm">{item.displayName.slice(0,2).toUpperCase()}</AvatarFallback></UserAvatar>
                  {index === 0 && <Image src="/host.svg" width={25} height={24} className="absolute -top-4 -left-4 h-10 w-auto" alt="" aria-hidden="true" />}
                </span>
                <div className="w-full min-w-0 text-sm leading-none">
                  <span data-profile-name className="mx-auto block w-fit max-w-full truncate font-medium" title={item.displayName}>{item.displayName}{item.userId===data.own?.userId && <span className="ml-1 text-xs text-brand">Você</span>}</span>
                  <span id={`ranking-value-${category}-${item.userId}`} className="mt-2 block text-muted tabular-nums"><Amount item={item} category={category} /></span>
                </div>
                <span aria-hidden="true" className={cn("grid w-full place-items-center-top p-4 font-medium leading-none text-4xl text-white bg-linear-to-b from-contrast/12 to-contrast/0 rounded-t-lg",index === 0 ? "h-36" : index === 1 ? "h-28" : "h-22")}>{item.position}</span>
              </ProfileLink>
            </li>)}
          </ol>}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-contrast/6">
          <div ref={scrollArea} role="region" aria-label={`Posições de ${title}`} tabIndex={0} data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl">
          {listItems.length > 0 && <ol role="list" aria-label={`Classificação de ${title}`} start={4} className="divide-y divide-contrast/6">
            {listItems.map(item => <li key={item.userId} value={item.position} className="flex items-center gap-4 px-4 py-2 @min-[26rem]:gap-4">
              <span className="min-w-2.5 shrink-0 text-center text-sm font-medium text-muted tabular-nums" aria-hidden="true">{item.position}</span>
              <ProfileLink profile={{ ...item, name: item.displayName }} className="flex min-w-0 flex-1 items-center gap-3 @min-[26rem]:gap-4"><UserAvatar username={item.username} className="size-10 shrink-0 inset-shadow-primary-button" aria-hidden="true"><AccountAvatarImage name={item.username} src={item.avatarUrl} /><AvatarFallback className="bg-contrast/6 text-xs">{item.displayName.slice(0,2).toUpperCase()}</AvatarFallback></UserAvatar><span data-profile-name className="min-w-0 truncate text-sm font-medium" title={item.displayName}>{item.displayName}{item.userId===data.own?.userId && <span className="ml-2 text-xs text-brand">Você</span>}</span></ProfileLink>
              <span className="shrink-0 text-right text-sm tabular-nums"><Amount item={item} category={category} /></span>
            </li>)}
          </ol>}
        {data.hasMore && <div ref={sentinel} className="mt-4 text-center text-sm text-muted" aria-live="polite">
          {failed ? <><p>Não foi possível carregar mais posições.</p><Button variant="secondary" size="sm" onClick={() => void loadMore()}>Tentar novamente</Button></> : <span role="status">{loading ? "Carregando mais posições…" : "Role para carregar mais posições"}</span>}
        </div>}
          </div>
        {data.own && !data.items.some(item => item.userId===data.own?.userId) && <p className="shrink-0 border-t border-contrast/6 p-4 text-sm text-muted">Sua posição: <span className="font-semibold text-foreground">{data.own.position}º</span><span className="float-right"><Amount item={data.own} category={category} /></span></p>}
          </div>
        </>}
      </>}
    </div>
  </section></Card>;
}
