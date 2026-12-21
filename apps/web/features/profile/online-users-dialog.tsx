"use client";

import { useState, type ReactElement } from "react";
import { UsersRound } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useOnlineUsers } from "./online-users-provider";
import { ProfileAvatar, ProfileLink } from "./profile-link";
import { Badge } from "@/components/ui/badge";

export function OnlineUsersDialog({ count, loading = false, onNavigate, trigger }: {
  count: number | null; loading?: boolean; onNavigate?: () => void; trigger?: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>
      {trigger ?? <Button type="button" variant="ghost" size="sm" aria-label={count === null ? "Usuários online" : `Usuários online (${count})`}
        className="flex min-h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-2 text-sm text-muted hover:bg-contrast/6 hover:text-foreground">
        {loading ? <Skeleton className="h-4 w-16" /> : <>
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-tertiary" />
          <span className="tabular-nums">{count === null ? "Online" : `${count} online`}</span>
        </>}
      </Button>}
    </DialogTrigger>
    <DialogContent className="flex max-h-[min(34rem,calc(100dvh-2rem))] flex-col overflow-visible">
      <DialogDescription className="sr-only">Busque usuários online e abra seus perfis.</DialogDescription>
      {open && <OnlineUsersList count={count} close={() => { setOpen(false); onNavigate?.(); }} />}
    </DialogContent>
  </Dialog>;
}

const visibleAvatarCount = 6;

export function OnlineUsersAvatars({ onNavigate }: { onNavigate?: () => void }) {
  const { items, visitors, unavailable } = useOnlineUsers();
  const count = items ? items.length + visitors : null;
  const remaining = (count ?? 0) - visibleAvatarCount;

  return <OnlineUsersDialog count={count} onNavigate={onNavigate} trigger={
    <Button variant="flat" size="sm" className="min-h-9 rounded-lg px-1.5"
      aria-label={count === null ? "Usuários online" : `Usuários online (${count})`}>
      {items?.length ? <span className="isolate flex items-center -space-x-3" aria-hidden="true">
        {items.slice(0, visibleAvatarCount).map(user =>
          <ProfileAvatar key={user.username} profile={{ ...user, name: user.displayName }} className="size-6 bg-surface ring-2 ring-surface" />
        )}
        {remaining > 0 && <span className="relative grid h-6 min-w-6 place-items-center rounded-full bg-surface ring-2 ring-surface">
          <span className="grid size-full place-items-center rounded-full bg-contrast/10 px-1 text-[0.625rem] tabular-nums">+{remaining}</span>
        </span>}
      </span> : !items && !unavailable ? <Skeleton className="h-6 w-12 rounded-full" /> :
        <span className="flex items-center gap-1.5 tabular-nums" aria-hidden="true">
          <UsersRound className="size-4" />
          {count}
        </span>}
    </Button>
  } />;
}

function OnlineUsersList({ count, close }: { count: number | null; close: () => void }) {
  const { items, visitors, unavailable } = useOnlineUsers();
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase().replace(/^@/, "");
  const results = items?.filter(user => user.username.toLowerCase().includes(search) || user.displayName.toLocaleLowerCase("pt-BR").includes(search));
  const onlineCount = items ? items.length + visitors : count;
  return <>
    <DialogTitle className="mb-4 flex items-center gap-2">
      Usuários online
      {onlineCount !== null && <Badge variant="secondary" size="sm">{onlineCount}</Badge>}
    </DialogTitle>
    {visitors > 0 && (!search || "visitantes".includes(search)) && <p className="mb-3 flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm text-muted"><UsersRound className="size-9 p-2" />{visitors} {visitors === 1 ? "visitante" : "visitantes"}</p>}
    <SearchInput aria-label="Buscar usuários online" placeholder="Buscar por nome de usuário" value={query} onChange={event => setQuery(event.target.value)} />
    {results?.length ? <ul className="mt-3 min-h-0 divide-y divide-contrast/6 overflow-y-auto overscroll-contain" data-lenis-prevent>
      {results.map(user => {
        const profile = { ...user, name: user.displayName };
        return <li key={user.username}>
          <ProfileLink profile={profile} onNavigate={close} className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-contrast/6">
            <ProfileAvatar profile={profile} className="size-9" />
            <span className="grid min-w-0 flex-1 gap-0.5"><span data-profile-name className="w-fit max-w-full truncate text-sm font-medium">{user.displayName}</span><span data-profile-name className="w-fit max-w-full truncate text-xs text-muted">@{user.username}</span></span>
          </ProfileLink>
        </li>;
      })}
    </ul> : <p className="mt-4 py-4 text-center text-sm text-muted" role="status">{unavailable ? "Presença indisponível. Aguardando conexão…" : !results ? "Carregando usuários…" : search ? "Nenhum usuário encontrado." : visitors ? "Nenhuma conta online." : "Nenhum usuário online."}</p>}
  </>;
}
