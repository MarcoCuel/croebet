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
  const entry = (event: Extract<LoveHistoryEvent, { type: "play" }>): GameHistoryEntry => {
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
    if (event.type === "summary") {
      const winners = event.winners.map(seat => {
        const card = event.winnerCards?.find(card => card.seat === seat);
        return { player: profile(seat), message: <p><ProfileLink profile={profile(seat)}>{name(seat)}</ProfileLink> ganhou a rodada</p>,
          card: card ? <LoveCard value={card.value} mode={state.mode} small compact /> : undefined };
      });
      const spies = event.awards.filter(award => award.spy && award.gained > 0).map(({ seat }) => ({
        player: profile(seat), message: <p><ProfileLink profile={profile(seat)}>{name(seat)}</ProfileLink> ganhou uma ficha pela Espiã</p>,
        card: <LoveCard value={0} mode={state.mode} small compact />,
      }));
      return [...winners, ...spies];
    }
    const action = entry(event);
    if (event.discarded !== undefined) {
      const seat = event.target ?? event.actor;
      return [{ player: profile(seat), card: <LoveCard value={event.discarded} mode={state.mode} small compact />,
        message: <div className="space-y-1"><p><ProfileLink profile={profile(seat)}>{name(seat)}</ProfileLink> descartou {names[event.discarded]}</p>
          {event.eliminated !== undefined && <p className="text-xs text-muted">Eliminado</p>}
        </div> }, action];
    }
    if (event.card !== 1 || event.target === undefined || event.guess === undefined || !["miss", "eliminated"].includes(event.result)) return [action];
    const role = names[event.guess];
    const article = ["Espiã", "Condessa", "Princesa"].includes(role) ? "a" : "o";
    const answer = event.result === "miss" ? `não era ${article} ${role}.` : `era ${article} ${role}.`;
    // Latest first: the target's response follows the action in time, above it in the feed.
    return [{ player: profile(event.target), card: event.result === "eliminated" ? <LoveCard value={event.guess} mode={state.mode} small compact /> : undefined, message: <p><ProfileLink profile={profile(event.target)}>{name(event.target)}</ProfileLink> {answer}</p> }, action];
  };
  const rounds = [...new Set(events.map(event => event.round))].reverse();
  const grouped: GameHistoryEntry[] = rounds.map(round => ({ message: <details key={round} open={round === state.round} className="w-full">
    <summary className="cursor-pointer py-1 font-medium">Rodada {round}</summary>
    <div className="pt-3"><GameHistory entries={events.filter((event): event is Exclude<LoveHistoryEvent, { type: "round" }> => event.round === round && event.type !== "round").reverse().flatMap(entries)} /></div>
  </details> }));
  return grouped;
}
