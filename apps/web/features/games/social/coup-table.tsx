import { useId, useState } from "react";
import { ArrowLeftRight, Banknote, Coins, Crown, Gift, HandCoins, Skull, Swords } from "lucide-react";
import { coupActionLabels, type Choice, type SocialView } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import type { GameTableProps } from "../game-module";
import { playerProfile } from "../player-name";

const roleStyles: Partial<Record<string, { badge: string; card: string }>> = {
  Duque: { badge: "bg-quaternary", card: "border-quaternary/50 bg-quaternary/12" },
  Embaixador: { badge: "bg-tertiary", card: "border-tertiary/50 bg-tertiary/12" },
  Capitão: { badge: "bg-secondary", card: "border-secondary/50 bg-secondary/12" },
  Condessa: { badge: "bg-brand", card: "border-brand/50 bg-brand/12" },
  Assassino: { badge: "bg-contrast/12 ", card: "border-contrast/20 bg-contrast/8" },
};

function RoleBadge({ role }: { role: string }) {
  return <Badge size="sm" className={roleStyles[role]?.badge}>{role}</Badge>;
}

const turnActions = [
  { id: "income", icon: Banknote, role: undefined, description: "Receba 1 moeda. Não pode ser bloqueada." },
  { id: "aid", icon: Gift, role: undefined, description: <>Receba 2 moedas. O <RoleBadge role="Duque" /> pode bloquear.</> },
  { id: "coup", icon: Swords, role: undefined, description: "Pague 7 moedas e escolha quem vai perder uma influência. Obrigatório com 10 moedas ou mais. Não pode ser bloqueado." },
  { id: "tax", icon: Crown, role: "Duque", description: "Receba 3 moedas. Não pode ser bloqueado." },
  { id: "steal", icon: HandCoins, role: "Capitão", description: <>Roube até 2 moedas de outro jogador. <RoleBadge role="Capitão" /> ou <RoleBadge role="Embaixador" /> podem bloquear.</> },
  { id: "exchange", icon: ArrowLeftRight, role: "Embaixador", description: "Pegue 2 cartas do baralho e devolva 2. Não pode ser bloqueada." },
  { id: "kill", icon: Skull, role: "Assassino", description: <>Pague 3 moedas e escolha quem vai perder uma influência. A <RoleBadge role="Condessa" /> pode bloquear.</> },
] as const;

const legacyActionLabels = new Map([
  ["Tributo", coupActionLabels.tax],
  ["Extorsão", coupActionLabels.steal],
  ["Troca", coupActionLabels.exchange],
  ["Assassinato", coupActionLabels.kill],
]);

export function formatCoupHistory(message: string, player: string) {
  const prefix = `${player} declarou `;
  if (!message.startsWith(prefix)) return message;
  const action = /^(\S+?)(?= contra |\.$)/.exec(message.slice(prefix.length))?.[0];
  const label = action && legacyActionLabels.get(action);
  return action && label
    ? `${prefix}a ação ${label}${message.slice(prefix.length + action.length)}`
    : message;
}

const cardShape = "grid aspect-[3/4] w-16 shrink-0 place-items-center rounded-lg border px-0.5 text-center text-[0.6875rem] font-semibold sm:w-20 sm:text-xs";
const neutralCard = "border-contrast/10 bg-contrast/6";

function InfluenceCard({ label, hidden, revealed }: { label: string; hidden?: boolean; revealed?: boolean }) {
  return (
    <span className={cn(cardShape, roleStyles[label]?.card ?? neutralCard, (hidden || revealed) && "text-muted", revealed && "border-dashed")}>
      {revealed && <span className="sr-only">Revelada </span>}
      {label}
    </span>
  );
}

function CoinCount({ coins }: { coins: number }) {
  return <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted">
    <Coins className="size-3" aria-hidden="true" />{coins} {coins === 1 ? "moeda" : "moedas"}
  </span>;
}

export function CoupTable({ state, court, participants, ownSeat, playing, busy, play }: {
  state: SocialView;
  court: NonNullable<SocialView["coup"]>;
  participants: Parameters<typeof playerProfile>[0];
  ownSeat?: number;
  playing: boolean;
  busy: boolean;
  play?: GameTableProps["play"];
}) {
  const guideId = useId();
  const [targetPrompt, setTargetPrompt] = useState<{ step: number; action: string }>();
  const ownPlayer = ownSeat === undefined ? undefined : court.seats[ownSeat];
  const choices = playing && play && ownSeat !== undefined ? state.choices : [];
  const onTurn = state.phase === "action" && choices.length > 0;
  const action = onTurn && targetPrompt?.step === state.step ? turnActions.find(entry => entry.id === targetPrompt.action) : undefined;
  const targets = action ? choices.filter(choice => choice.key.startsWith(action.id + ":")) : [];
  const responses = state.phase === "action" ? [] : choices.filter(choice => !choice.key.startsWith("card:"));
  const pending = court.pending;
  const choose = (choice: Choice) => {
    if (play && ownSeat !== undefined && !busy) {
      void play({ type: "social-choice", game: "coup", seat: ownSeat, key: choice.key });
    }
  };
  const turnName = state.players[state.turn].name;
  const waiting = {
    action: `É a vez de ${turnName}`,
    loss: `${turnName} está escolhendo uma influência para revelar`,
    exchange: `${turnName} está escolhendo uma carta para devolver`,
  } as Record<string, string>;
  const status = playing && !choices.length
    ? waiting[state.phase] ?? `Aguardando resposta de ${turnName}`
    : action && targets.length
      ? `Escolha o alvo para a ação ${coupActionLabels[action.id]}`
      : onTurn
        ? "Sua vez · escolha uma ação"
        : state.phase === "exchange" && choices.length
          ? "Escolha uma carta para devolver à corte"
          : state.heading;
  const pendingLabel = pending && (legacyActionLabels.get(pending.action) ?? pending.action);
  const context = pending?.block
    ? `${state.players[pending.block.seat].name} bloqueou a ação ${pendingLabel} como ${pending.block.role}.`
    : pending
      ? `${state.players[pending.actor].name} declarou a ação ${pendingLabel}${pending.target === undefined ? "" : " contra " + state.players[pending.target].name}${pending.role ? " como " + pending.role : ""}.`
      : undefined;

  return (
    <div className={cn("@container/coup grid min-w-0 gap-4", playing && "pb-48 sm:pb-40")}>
      <div className="grid min-w-0 items-start gap-4 @[47rem]/coup:grid-cols-[17rem_minmax(0,1fr)]">
        <Card asChild>
          <section aria-label="Mesa de influências" className="grid min-w-0 gap-5 @[47rem]/coup:col-start-2 @[47rem]/coup:row-start-1">
            <ul aria-label="Influências dos adversários" className="flex flex-wrap justify-center gap-2">
              {court.seats.map(({ coins, hiddenCount, revealed }, seat) => {
                if (seat === ownSeat) return null;
                const player = state.players[seat];
                const current = playing && state.turn === seat;
                const profile = playerProfile(participants, seat, player.name);
                return (
                  <li key={seat} aria-current={current || undefined}
                    className={cn("grid w-36 justify-items-center gap-2 rounded-xl border border-transparent px-1 py-2 sm:w-44",
                      current && "border-brand/40 bg-brand/6")}>
                    <div className="flex min-w-0 max-w-full items-center gap-2">
                      <ProfileAvatar profile={profile} className={cn("size-7 shrink-0", !player.active && "opacity-50")} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium" title={player.name}>{player.name}</p>
                        <CoinCount coins={coins} />
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-center gap-1">
                      {Array.from({ length: hiddenCount }, (_, index) => <InfluenceCard key={index} label="Oculta" hidden />)}
                      {revealed.map((role, index) => <InfluenceCard key={`revealed-${index}`} label={role} revealed />)}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="grid justify-items-center gap-1.5 py-4">
              <InfluenceCard label="Baralho" hidden />
              <span className="text-xs tabular-nums text-muted">{court.deckCount} {court.deckCount === 1 ? "carta" : "cartas"}</span>
            </div>
            {ownPlayer && (
              <section aria-label="Sua mão" className="grid justify-items-center gap-2 border-t border-contrast/6 pt-4">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h2 className="text-sm font-medium">Sua mão</h2>
                  <CoinCount coins={ownPlayer.coins} />
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {court.ownHand.map((role, index) => {
                    const choice = choices.find(option => option.key === `card:${index}`);
                    return choice ? (
                      <Button key={index} variant="flat" disabled={busy} onClick={() => choose(choice)}
                        className={cn(cardShape, roleStyles[role]?.card ?? neutralCard, "py-0 text-foreground enabled:hover:ring-2 enabled:hover:ring-secondary focus-visible:ring-2 focus-visible:ring-secondary")}>
                        {role}
                      </Button>
                    ) : <InfluenceCard key={index} label={role} />;
                  })}
                  {ownPlayer.revealed.map((role, index) => <InfluenceCard key={`revealed-${index}`} label={role} revealed />)}
                </div>
              </section>
            )}
          </section>
        </Card>
        <div>
          <section id={guideId} aria-labelledby={`${guideId}-title`} data-lenis-prevent>
            <h2 id={`${guideId}-title`} className="px-2 pb-2 text-sm font-semibold">Ações do turno</h2>
            <ul className="grid gap-1">
              {turnActions.map(({ id, role, icon: Icon, description }) => {
                const direct = onTurn ? choices.find(choice => choice.key === id) : undefined;
                const targeted = onTurn && choices.some(choice => choice.key.startsWith(id + ":"));
                const selected = action?.id === id;
                return (
                  <li key={id}>
                    <Button variant="flat" disabled={busy || (!direct && !targeted)}
                      aria-pressed={targeted ? selected : undefined}
                      onClick={() => {
                        if (direct) choose(direct);
                        else setTargetPrompt(selected ? undefined : { step: state.step, action: id });
                      }}
                      className={cn("grid w-full grid-cols-[2rem_minmax(0,1fr)] items-start gap-2 rounded-xl p-2 text-left text-foreground disabled:opacity-100 motion-reduce:transition-none",
                        "enabled:cursor-pointer enabled:hover:border-secondary/50 enabled:hover:bg-contrast/6 focus-visible:border-secondary",
                        selected ? "border-secondary/60 bg-secondary/10" : "bg-contrast/3")}>
                      <span className={cn("grid size-8 place-items-center rounded-lg bg-contrast/6 text-muted", (direct || targeted) && "text-secondary")}>
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="grid min-w-0 gap-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-sm font-medium">{coupActionLabels[id]}</span>
                          {role && <RoleBadge role={role} />}
                        </span>
                        <span className="text-xs leading-snug font-normal text-muted">{description}</span>
                      </span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
      <GameActionBar contained={!playing} status={<>
        <span>{status}</span>
        {context && <span className="mt-0.5 block text-xs font-normal text-muted">{context}</span>}
      </>}>
        {targets.length > 0 && <div role="group" aria-label="Alvos disponíveis" className="flex min-w-0 flex-wrap justify-center gap-2">
          {targets.map(choice => (
            <Button size="sm" key={choice.key} variant="secondary" disabled={busy} onClick={() => choose(choice)}>
              {state.players[Number(choice.key.split(":")[1])].name}
            </Button>
          ))}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setTargetPrompt(undefined)}>Cancelar</Button>
        </div>}
        {responses.length > 0 && <div role="group" aria-label="Respostas à jogada" className="flex min-w-0 flex-wrap justify-center gap-2">
          {responses.map(choice => (
            <Button size="sm" key={choice.key} variant={choice.key === "pass" ? "default" : "secondary"} disabled={busy} onClick={() => choose(choice)}>
              {choice.key === "pass" ? "Aceitar" : choice.label}
            </Button>
          ))}
        </div>}
        {playing && (
          <Button size="sm" variant="secondary" asChild className="@[47rem]/coup:hidden">
            <a href={`#${guideId}`}>Ver ações</a>
          </Button>
        )}
      </GameActionBar>
    </div>
  );
}
