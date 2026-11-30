"use client";

import Link from "next/link";
import { useState } from "react";
import type { EarnedEmblem } from "@croebet/shared";
import { AdminFilterCount, AdminListHeader } from "@/features/admin/admin-list-header";
import { EmblemArt } from "@/features/achievements/emblem-art";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/search-input";

export type AdminAchievementEntry = Pick<EarnedEmblem, "name" | "imageUrl" | "iconNode" | "color"> & {
  href: string;
  criterion: string;
  status: "active" | "paused" | "archived";
};

const filters = { all: "Todas", active: "Ativas", paused: "Pausadas", archived: "Arquivadas" } as const;
const statuses = { active: "Ativa", paused: "Pausada", archived: "Arquivada" } as const;

function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}

export function AdminAchievements({ items }: { items: AdminAchievementEntry[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<keyof typeof filters>("all");
  const statusItems = items.filter(item => status === "all" ? item.status !== "archived" : item.status === status);
  const query = normalize(search.trim());
  const visible = statusItems.filter(item => normalize(item.name).includes(query));

  return <div className="grid min-w-0 gap-4">
    <h1 className="sr-only">Conquistas</h1>
    <AdminListHeader
      filterLabel="Status das conquistas"
      create={{ href: "/admin/conquistas/nova", label: "Criar conquista" }}
      filters={(Object.entries(filters) as [keyof typeof filters, string][]).map(([value, label]) =>
        <Button key={value} size="sm" variant={status === value ? "secondary" : "ghost"} aria-pressed={status === value}
          onClick={() => setStatus(value)}>{label}{status === value && <AdminFilterCount count={statusItems.length} />}</Button>)}
      search={<SearchInput aria-label="Buscar conquistas no admin" placeholder="Buscar conquistas…"
        value={search} onChange={event => setSearch(event.target.value)} />}
    />
    <Card className="overflow-hidden p-0 sm:p-0">
      {visible.length ? <ul aria-label="Conquistas" className="divide-y divide-contrast/6">
        {visible.map(item => <li key={item.href}>
          <Link href={item.href} className="flex items-center gap-3 p-4 transition-colors hover:bg-contrast/4 focus-visible:bg-contrast/4 focus-visible:outline-none sm:gap-4 sm:p-5">
            <EmblemArt emblem={{ ...item, level: null }} className="size-10 sm:size-12" />
            <div className="min-w-0 flex-1">
              <span className="block font-semibold wrap-anywhere">{item.name}</span>
              <span className="mt-1 block text-xs text-muted">{item.criterion}</span>
            </div>
            <Badge variant={item.status === "active" ? "default" : "secondary"}>{statuses[item.status]}</Badge>
          </Link>
        </li>)}
      </ul> : <EmptyState title="Nenhuma conquista encontrada." />}
    </Card>
  </div>;
}
