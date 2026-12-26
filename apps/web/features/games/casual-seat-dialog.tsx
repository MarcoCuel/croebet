"use client";

import { useRef, useState } from "react";
import { botDifficultyLabels, botDifficultySchema, lobbySchema, type BotDifficulty, type CasualSeatCommand, type Lobby, type MatchParticipant } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { managementRequest } from "@/features/admin/management-api";
import { randomUUID } from "@/lib/uuid";

const suggestedBotNames = ["Nina", "Atlas", "Lua", "Lino", "Íris", "Sol", "Rubi", "Cora", "Téo", "Ari", "Bento", "Flora"];

type SeatFormProps = {
  lobby: Lobby;
  kind: "bot" | "guest";
  difficulty?: boolean;
  player?: MatchParticipant;
  onSave: (lobby: Lobby) => void;
};

export function CasualSeatForm({ lobby, kind, difficulty, player, onSave }: SeatFormProps) {

  const [name, setName] = useState(() => player?.displayName ?? (kind === "bot"
    ? suggestedBotNames.find(candidate => !lobby.participants.some(person => person.displayName.toLowerCase() === candidate.toLowerCase())) ?? ""
    : ""));
  const [level, setLevel] = useState<BotDifficulty>(player?.difficulty ?? "medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<CasualSeatCommand | null>(null);

  async function save(change: CasualSeatCommand["change"]) {
    if (busy) return;
    setBusy(true);
    setError("");
    if (!pending.current || pending.current.expectedVersion !== lobby.version || JSON.stringify(pending.current.change) !== JSON.stringify(change))
      pending.current = { commandId: randomUUID(), expectedVersion: lobby.version, change };
    try {
      const next = await managementRequest(`/matches/${lobby.code}/casual-seat`, lobbySchema, "POST", pending.current);
      pending.current = null;
      onSave(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível alterar a vaga.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="grid gap-4" onSubmit={event => {
    event.preventDefault();
    const settings = kind === "bot" ? { kind, name, ...(difficulty ? { difficulty: level } : {}) } : { kind, name };
    void save(player ? { type: "edit", participantId: player.userId, settings } : { type: "add", settings });
  }}>
    <Field>{kind === "bot" ? "Nome do bot" : "Nome do jogador local"}
      <Input required value={name} maxLength={40} disabled={busy} onChange={event => setName(event.target.value)} />
    </Field>
    {kind === "bot" && difficulty && <Field>Dificuldade
      <Select value={level} disabled={busy} onChange={event => setLevel(botDifficultySchema.parse(event.target.value))}>
        {botDifficultySchema.options.map(option => <option key={option} value={option}>{botDifficultyLabels[option]}</option>)}
      </Select>
    </Field>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" loading={busy} disabled={busy || !name.trim()}>{player ? "Salvar vaga" : "Adicionar à sala"}</Button>
      {player && <Button type="button" variant="secondary" disabled={busy} onClick={() => void save({ type: "remove", participantId: player.userId })}>Remover vaga</Button>}
    </div>
  </form>;
}

export function CasualSeatDialog({ onClose, ...props }: Omit<SeatFormProps, "kind"> & { player: MatchParticipant; onClose: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{props.player.bot ? "Editar bot" : "Editar jogador local"}</DialogTitle>
      <div className="mt-5"><CasualSeatForm {...props} kind={props.player.bot ? "bot" : "guest"} /></div>
    </DialogContent>
  </Dialog>;
}
