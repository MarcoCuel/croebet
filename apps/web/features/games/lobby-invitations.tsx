"use client";
import { gameUrl } from "./game-url";
import { useGameAudio } from "./use-game-audio";
import { randomUUID } from "@/lib/uuid";
import { useEffect, useEffectEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, X } from "lucide-react";
import { commandResultSchema, lobbyInvitationDurationMs, lobbyInvitationsSchema, presenceSnapshotSchema, type LobbyInvitations } from "@croebet/shared";
import { changeLobby } from "./match-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session-context";
import { realtimeSocket, retainRealtimeSocket } from "@/lib/realtime";
import { realtimeRequest } from "./realtime";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { GameCover } from "./game-cover";
import { useGameLinks } from "./game-links";

export function useLobbyInvitations() {
  const {userId}=useSession();
  const {play}=useGameAudio("notifications");
  const games = useGameLinks();
  const coverFor = useEffectEvent((gameId: Invite["game"]) =>
    games.find(game => (game.moduleId ?? game.slug) === gameId)?.imageUrl ?? null,
  );
  const [inbox,setInbox]=useState<{userId:string;data:LobbyInvitations}|null>(null);
  useEffect(()=>{
    if(!userId)return;
    const socket=realtimeSocket();
    let active=true;
    const shown = new Map<string, { id: string | number; expiresAt?: string }>();
    function receive(value:unknown){
      const result=lobbyInvitationsSchema.safeParse(value);
      if(!active || !result.success)return;
      const data=result.data;
      setInbox({userId:userId!,data});
      for (const [code, notice] of shown) {
        if (data.items.some(invite => invite.code === code && invite.expiresAt === notice.expiresAt)) continue;
        toast.dismiss(notice.id);
        shown.delete(code);
      }
      for (const invite of data.items) {
        if (shown.has(invite.code)) continue;
        const coverUrl = coverFor(invite.game);
        const id = toast.custom(id => {
          const dismiss = () => toast.dismiss(id);
          return (
            <div role="alert" className="min-w-0 flex-1 overflow-hidden rounded-[inherit]">
              <Invitation invite={invite} coverUrl={coverUrl} onDismiss={dismiss} />
              {invite.expiresAt && <InvitationCountdown expiresAt={invite.expiresAt} onExpire={dismiss} />}
            </div>
          );
        }, { duration: Infinity, className: "p-0!" });
        shown.set(invite.code, { id, expiresAt: invite.expiresAt });
        play("invite");
      }
    }
    async function refresh(){
      if(document.visibilityState!=="visible" || !socket.connected)return;
      try {
        const data = await realtimeRequest({ type: "presence" }, presenceSnapshotSchema);
        receive({ items: data.items });
        if (active) for (const emblem of data.emblems ?? []) toast.success(`Emblema atualizado: ${emblem.name}`);
      }
      catch{/* Keep the last confirmed inbox while reconnecting. */}
    }
    socket.on("invitations",receive).on("connect",refresh);
    const release=retainRealtimeSocket(userId);
    void refresh();
    const timer=window.setInterval(()=>void refresh(),15000);
    document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);socket.off("invitations",receive).off("connect",refresh);for(const {id} of shown.values())toast.dismiss(id);release();};
  },[userId,play]);
  const items=inbox?.userId===userId?inbox.data.items:[];
  return items;
}

type Invite = LobbyInvitations["items"][number];

function InvitationCountdown({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const deadline = Date.parse(expiresAt);
  const [remaining, setRemaining] = useState(() => Math.max(0, deadline - Date.now()));

  useEffect(() => {
    const timer = window.setInterval(() => setRemaining(Math.max(0, deadline - Date.now())), 1000);
    const expiry = window.setTimeout(onExpire, Math.max(0, deadline - Date.now()));
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(expiry);
    };
  }, [deadline, onExpire]);

  const percent = Math.min(100, (remaining / lobbyInvitationDurationMs) * 100);
  return (
    <div
      role="progressbar"
      aria-label="Tempo restante do convite"
      aria-valuenow={Math.round(percent)}
      className="h-1 bg-contrast/6"
    >
      <div className="h-full bg-brand" style={{ width: `${percent}%` }} />
    </div>
  );
}

function Invitation({ invite, coverUrl, onDismiss }: { invite: Invite; coverUrl: string | null; onDismiss?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function respond(accept: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (accept) {
        await changeLobby(invite.code, "join", randomUUID());
        router.push(gameUrl(invite.game, { code: invite.code }));
      } else {
        await realtimeRequest({ type: "decline", code: invite.code }, commandResultSchema);
      }
      onDismiss?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível responder ao convite.");
    } finally {
      setBusy(false);
    }
  }

  const profile = { ...invite, name: invite.username };
  return (
    <div className="relative space-y-3 p-4">
      <div className="flex items-center gap-3">
        <GameCover imageUrl={coverUrl} name={invite.gameName} alt="" className="size-15 shrink-0 rounded-md" iconClassName="size-6" />
        <div className={onDismiss ? "min-w-0 pe-7" : "min-w-0"}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 break-words text-base font-semibold">{invite.gameName}</p>
            {invite.development && <Badge variant="outline" size="sm">Modo dev</Badge>}
          </div>
          <p className="mt-1 break-words text-sm text-muted">
            <ProfileLink profile={profile} onNavigate={onDismiss}>
              <ProfileAvatar profile={profile} className="me-1 inline-flex size-5 align-middle" />
              <span data-profile-name className="align-middle text-foreground">{invite.username}</span>
            </ProfileLink>
            {" "}convidou você.
          </p>
        </div>
      </div>
      {onDismiss && (
        <Button variant="flat" size="icon-sm" className="absolute end-2 top-2" aria-label="Fechar aviso de convite" onClick={onDismiss}>
          <X className="size-4" aria-hidden="true" />
        </Button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void respond(false)}>Recusar</Button>
        <Button variant="tertiary" disabled={busy} onClick={() => void respond(true)}>
          Aceitar <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export function LobbyInvitationItems({ items }: { items: LobbyInvitations["items"] }) {
  const games = useGameLinks();
  return items.map(invite => (
    <Invitation
      key={invite.code}
      invite={invite}
      coverUrl={games.find(game => (game.moduleId ?? game.slug) === invite.game)?.imageUrl ?? null}
    />
  ));
}
