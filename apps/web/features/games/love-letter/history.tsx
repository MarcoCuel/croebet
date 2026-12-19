import type { LoveHistoryEvent, LoveView, MatchParticipant } from "@croebet/shared";
import { GameHistory, type GameHistoryEntry } from "../game-history";
import { ProfileLink } from "@/features/profile/profile-link";
import { playerProfile } from "../player-name";
import { classic, modern, LoveCard } from "./love-card";

/** Only public events from the API are rendered here; never derive effects from hands. */
export function loveHistory(state: LoveView, participants: MatchParticipant[]): GameHistoryEntry[] {
  const names = state.mode === "classic" ? classic : modern;
  const name = (seat: number) => state.players[seat]?.name ?? "Jogador";
  const profile = (seat: number) => playerProfile(participants, seat, name(seat));
  const events = state.history ?? [];
  const entry = (event: Exclude<LoveHistoryEvent, { type: "round" }>): GameHistoryEntry => {
    if (event.type === "summary") {
      const reasons = { "last-standing": "Último jogador na rodada", "highest-card": "Maior carta na mão", "discard-tiebreak": "Desempate pela soma dos descartes", shared: "Vitória compartilhada" };
      return { message: <div className="space-y-1"><p className="font-medium">{event.winners.map(name).join(", ")} {event.winners.length === 1 ? "venceu" : "venceram"} a rodada</p><p className="text-xs text-muted">{reasons[event.reason]}</p>
        {event.awards.filter(award => award.gained > 0).map(award => <p key={award.seat} className="text-xs">{name(award.seat)}: +{award.gained} {award.gained === 1 ? "ficha" : "fichas"}{award.spy ? " (inclui bônus da Espiã)" : ""}</p>)}
        <p className="text-xs text-muted">Placar: {event.awards.map(award => `${name(award.seat)} ${award.tokens}`).join(" · ")}</p>
        {event.matchWinners.length > 0 && <p className="font-medium">{event.matchWinners.map(name).join(", ")} · vitória na partida</p>}
      </div> };
    }
    const results = {
      pending: "Resolvendo…", miss: "Errou", eliminated: event.card === 1 ? "Acertou" : "",
      protected: "Protegido", inspected: "", compared: "", tied: "Empate",
      replaced: "", swapped: "Mãos trocadas", returned: "", discarded: "", "no-target": "Sem alvo",
    };
    const outcome = (event.card === 1 && event.target !== undefined && event.guess !== undefined && ["miss", "eliminated"].includes(event.result)) || event.discarded !== undefined ? "" : [results[event.result], event.eliminated === undefined ? "" : `${name(event.eliminated)} eliminado`].filter(Boolean).join(" · ");
    return { player: profile(event.actor), card: <LoveCard value={event.card} mode={state.mode} small compact />,
      message: <div className="space-y-1"><p className="font-medium"><ProfileLink profile={profile(event.actor)}>{name(event.actor)}</ProfileLink> jogou {names[event.card]}{event.target === undefined ? "" : ` em ${name(event.target)}`}</p>
        {event.guess !== undefined && <p className="text-xs">Palpite: {names[event.guess]}</p>}
        {outcome && event.result !== "miss" && <p className="text-xs text-muted">{outcome}</p>}
      </div> };

  };
  const entries = (event: Exclude<LoveHistoryEvent, { type: "round" }>): GameHistoryEntry[] => {
    const action = entry(event);
    if (event.type === "play" && event.discarded !== undefined) {
      const seat = event.target ?? event.actor;
      return [{ player: profile(seat), card: <LoveCard value={event.discarded} mode={state.mode} small compact />,
        message: <div className="space-y-1"><p><ProfileLink profile={profile(seat)}>{name(seat)}</ProfileLink> descartou {names[event.discarded]}</p>
          {event.eliminated !== undefined && <p className="text-xs text-muted">Eliminado</p>}
        </div> }, action];
    }
    if (event.type !== "play" || event.card !== 1 || event.target === undefined || event.guess === undefined || !["miss", "eliminated"].includes(event.result)) return [action];
    const answer = event.result === "miss" ? `Não sou ${names[event.guess]}.` : "Acertou!";
    // Latest first: the target's response follows the action in time, above it in the feed.
    return [{ player: profile(event.target), message: <p><ProfileLink profile={profile(event.target)}>{name(event.target)}</ProfileLink>: {answer}</p> }, action];
  };
  const rounds = [...new Set(events.map(event => event.round))].reverse();
  const grouped: GameHistoryEntry[] = rounds.map(round => ({ message: <details key={round} open={round === state.round} className="w-full">
    <summary className="cursor-pointer py-1 font-medium">Rodada {round}</summary>
    <div className="pt-3"><GameHistory entries={events.filter((event): event is Exclude<LoveHistoryEvent, { type: "round" }> => event.round === round && event.type !== "round").reverse().flatMap(entries)} /></div>
  </details> }));
  return grouped;
}
