"use client";

import Link from "next/link";
import { useState } from "react";
import type { AchievementDefinition, Emblem } from "@croebet/shared";
import { AdminListHeader } from "@/features/admin/admin-list-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function AdminEmblems({ items, achievements }: { items: Emblem[]; achievements: AchievementDefinition[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const entries = [
    ...items.map(item => ({ ...item, href: `/admin/conquistas/emblemas/${item.id}`, criteria: [
      ...(item.couponId ? ["Cupom"] : []), ...(item.presenceWindow ? ["Presença"] : []), "Manual",
    ].join(" · ") })),
    ...achievements.map(item => ({ ...item, href: `/admin/conquistas/${item.id}`, criteria: `Conquista · ${item.levels.length} níveis` })),
  ].filter(item => (status === "all" || item.active === (status === "active")) && item.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  return <div className="grid gap-4">
    <AdminListHeader filterLabel="Status dos emblemas" filters={([["all", "Todos"], ["active", "Ativos"], ["paused", "Pausados"]] as const).map(([value, label]) =>
      <Button key={value} size="sm" variant={status === value ? "secondary" : "ghost"} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</Button>
    )} create={{ href: "/admin/conquistas/emblemas/novo", label: "Criar emblema" }}
      search={<SearchInput aria-label="Buscar emblemas" placeholder="Buscar emblemas…" value={search} onChange={event => setSearch(event.target.value)} />} />
    <Card className="overflow-hidden p-0 sm:p-0">{entries.length ? <ul className="divide-y divide-contrast/6" aria-label="Emblemas">
      {entries.map(item => <li key={item.href}><Link href={item.href} className="flex items-center justify-between gap-4 p-5 hover:bg-contrast/4">
        <span><span className="block font-semibold">{item.name}</span><span className="mt-1 block text-xs text-muted">{item.criteria}</span></span>
        <Badge variant={item.active ? "default" : "secondary"}>{item.active ? "Ativo" : "Pausado"}</Badge>
      </Link></li>)}
    </ul> : <EmptyState title="Nenhum emblema encontrado." />}</Card>
  </div>;
}
