"use client";
import { randomUUID } from "@/lib/uuid";
import { gameUrl } from "./game-url";
import { useEffect, useState } from "react";
import { Check, Copy, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { commandResultSchema, lobbyPlayersSchema, type Lobby, type LobbyPlayers } from "@croebet/shared";
import { CasualSeatForm } from "./casual-seat-dialog";
import { realtimeRequest } from "./realtime";
import { managementRequest } from "@/features/admin/management-api";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { SearchInput } from "@/components/ui/search-input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export function InvitePlayers({gameSlug,code,open,onOpenChange,allowProfiles=true,allowLocalPlayers=false,casualLobby,difficulty,onLobbyChange}:{allowProfiles?:boolean;allowLocalPlayers?:boolean;casualLobby?:Lobby;difficulty?:boolean;onLobbyChange?:(lobby:Lobby)=>void;gameSlug:string;code:string;open:boolean;onOpenChange:(open:boolean)=>void}) {
  const [kind, setKind] = useState<"online" | "guest" | "bot">("online");
  const [localName,setLocalName]=useState("");
  const [query,setQuery]=useState("");
  const [players,setPlayers]=useState<LobbyPlayers|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const [sending,setSending]=useState<string|null>(null);
  useEffect(()=>{
    if(!open || !allowProfiles || kind!=="online")return;
    let active=true;
    async function load(){
      setLoading(true);
      try{
        const result=await managementRequest(`/matches/${code}/players?q=${encodeURIComponent(query)}`,lobbyPlayersSchema);
        if(active){setPlayers(result);setError("");}
      }catch(e){if(active)setError(e instanceof Error?e.message:"Não foi possível buscar jogadores.");}
      finally{if(active)setLoading(false);}
    }
    const debounce=window.setTimeout(()=>void load(),200);
    const refresh=window.setInterval(()=>void load(),15000);
    return()=>{active=false;window.clearTimeout(debounce);window.clearInterval(refresh);};
  },[code,open,query,allowProfiles,kind]);
  async function invite(userId:string){
    if(sending)return;
    setSending(userId);
    try{
      await realtimeRequest({type:"invite",code,input:{targetUserId:userId}},commandResultSchema);
      setPlayers(current=>current && {...current,items:current.items.map(person=>person.userId===userId?{...person,invited:true}:person)});
      toast.success("Convite enviado.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível enviar o convite.");}
    finally{setSending(null);}
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent aria-describedby={undefined} className="overflow-visible">
      <DialogTitle>{casualLobby ? "Adicionar participante" : "Convidar jogadores"}</DialogTitle>
      <div className="mt-5 space-y-4">
        {casualLobby && <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de participante">
          <Button type="button" variant={kind === "online" ? "secondary" : "ghost"} aria-pressed={kind === "online"} onClick={() => setKind("online")}>Convidar online</Button>
          <Button type="button" variant={kind === "guest" ? "secondary" : "ghost"} aria-pressed={kind === "guest"} onClick={() => setKind("guest")}>Adicionar jogador local</Button>
          <Button type="button" variant={kind === "bot" ? "secondary" : "ghost"} aria-pressed={kind === "bot"} onClick={() => setKind("bot")}>Adicionar bot</Button>
        </div>}
        {casualLobby && kind !== "online" ? <CasualSeatForm key={kind} lobby={casualLobby} kind={kind} difficulty={difficulty}
          onSave={lobby => { onLobbyChange?.(lobby); onOpenChange(false); }} /> : <>
        {allowLocalPlayers && <form className="grid gap-2" onSubmit={async event => {
          event.preventDefault();
          if (sending || !localName.trim()) return;
          setSending("local");
          try {
            await managementRequest(`/matches/${code}/local-player`, commandResultSchema, "POST", { commandId: randomUUID(), name: localName.trim() });
            setLocalName("");
            toast.success("Jogador local adicionado.");
          } catch (reason) {
            toast.error(reason instanceof Error ? reason.message : "Não foi possível adicionar o jogador.");
          } finally { setSending(null); }
        }}>
          <Field>Nome do jogador local<Input maxLength={40} value={localName} onChange={event => setLocalName(event.target.value)} /></Field>
          <Button type="submit" variant="secondary" disabled={!!sending || !localName.trim()} loading={sending === "local"}>Adicionar neste aparelho</Button>
        </form>}
        <Button className="w-full" onClick={async()=>{
          try{await navigator.clipboard.writeText(`${window.location.origin}${gameUrl(gameSlug,{code})}`);toast.success("Link de convite copiado.");}
          catch{toast.error("Não foi possível copiar o link.");}
        }}><Copy className="size-4" aria-hidden="true"/>Copiar link de convite</Button>
        {allowProfiles && <SearchInput aria-label="Encontrar jogadores" placeholder="Buscar por nome ou usuário…" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)}/>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {allowProfiles && !players && !error && <p role="status" className="text-sm text-muted">Buscando jogadores…</p>}
        {allowProfiles && players && <div aria-busy={loading} className="max-h-[min(20rem,55dvh)] space-y-4 overflow-y-auto p-3 -m-3" data-lenis-prevent>
          {[true,false].map(online=>{
            const group=players.items.filter(person=>person.online===online);
            return <details key={String(online)} open>
              <summary className="cursor-pointer text-sm font-medium">{online?"Online":"Offline"} <span className="text-muted">({group.length})</span></summary>
              {group.length===0?<p className="text-sm text-muted text-center p-4 rounded-xl border border-contrast/6 mt-2">Nenhum jogador {online?"online":"offline"} encontrado.</p>:<ul className="mt-2 space-y-1">{group.map(person=><li key={person.userId} className="flex items-center gap-4 py-2">
                <ProfileLink profile={{ ...person, name: person.displayName }} onNavigate={() => onOpenChange(false)} className="flex min-w-0 flex-1 items-center gap-4">
                  <ProfileAvatar profile={{ ...person, name: person.displayName }} size="md" className="shrink-0" />
                  <span className="min-w-0">
                    <span data-profile-name className="block truncate text-sm">{person.displayName}</span>
                    <span className="block truncate text-xs text-muted">@{person.username}</span>
                  </span>
                </ProfileLink>
                <Button size="icon" variant="secondary" aria-label={person.invited?`Convite enviado para ${person.username}`:`Convidar ${person.username}`} disabled={person.invited || sending!==null} loading={sending===person.userId} onClick={()=>void invite(person.userId)}>{person.invited?<Check className="size-4" aria-hidden="true"/>:<UserPlus className="size-4" aria-hidden="true"/>}</Button>
              </li>)}</ul>}
            </details>;
          })}
          {players.hasMore && <p className="text-xs text-muted">Use a busca para encontrar mais jogadores.</p>}
        </div>}
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}
