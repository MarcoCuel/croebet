"use client";

import { useId, type Dispatch, type SetStateAction } from "react";
import { Gamepad2, Minus, Plus, Trophy } from "lucide-react";
import { gameOptionsForPlayers, gameOptionsSchema, maxGamePlayers, settingValue, visibleSettings, type Economy, type GameDefinition, type Lobby } from "@croebet/shared";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BetInput } from "@/components/ui/bet-input";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

type Choice = Partial<Lobby["options"] & { count: number }>;

export function LobbyCreateDialog({
  open,
  onOpenChange,
  definition,
  playerLimit,
  settings,
  capacity,
  entry,
  bots,
  onlyBots,
  development,
  casual,
  economy,
  busy,
  connected,
  error,
  editing = false,
  onChange,
  onBots,
  onOnlyBots,
  onCasualChange,
  onReturn,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  definition: GameDefinition;
  playerLimit?: number;
  settings: Lobby["options"];
  capacity: number;
  entry: number;
  bots: number;
  onlyBots: boolean;
  development: boolean;
  casual: boolean;
  economy: Economy | null;
  busy: boolean;
  connected: boolean;
  error: string;
  editing?: boolean;
  onChange: (settings: Lobby["options"], capacity: number, entry: number, choice: Choice) => void;
  onBots: Dispatch<SetStateAction<number>>;
  onOnlyBots: Dispatch<SetStateAction<boolean>>;
  onCasualChange: (casual: boolean) => void;
  onReturn?: () => void;
  onCreate: (name?: string) => void;
}) {
  const fieldId = useId();
  const limit = Math.min(maxGamePlayers(definition, settings), playerLimit ?? Infinity);
  const canCreate = limit >= definition.minPlayers && capacity <= limit;
  const showCapacity = editing || !casual;
  const changeCapacity = (count: number) => {
    const options = gameOptionsForPlayers(definition, settings, count);
    onChange(options, count, entry, { ...options, count });
  };
  return <Dialog open={open} onOpenChange={next => { if (!busy) onOpenChange(next); }}>
    <DialogContent aria-describedby={undefined} className="w-[min(28rem,calc(100%-2rem))]">
      <DialogTitle>{editing ? "Editar partida" : "Configurar sala"}</DialogTitle>
      <form className="mt-5 grid gap-4" onSubmit={event => { event.preventDefault(); if (editing) onOpenChange(false); else if (canCreate && !onReturn) {
        const name = new FormData(event.currentTarget).get("name");
        onCreate(typeof name === "string" ? name : undefined);
      } }}>
        <fieldset disabled={busy || !!onReturn} className="grid min-w-0 gap-4">
          {!editing && !development && definition.casual && <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-semibold">Modalidade</legend>
            <div className={definition.casual.only ? "grid" : "grid grid-cols-2 gap-2"}>
              {[
                { value: true, label: "Casual", description: "Jogue sem compromisso", icon: Gamepad2 },
                { value: false, label: "Competitivo", description: "Dispute o ranking", icon: Trophy },
              ].filter(option => option.value || !definition.casual?.only).map(({ value, label, description, icon: Icon }) => (
                <Card asChild key={label} className="relative grid cursor-pointer gap-2 rounded-xl border border-field-border bg-contrast/6 p-3 text-sm transition-colors hover:bg-contrast/12 has-checked:border-tertiary has-checked:bg-tertiary/12 has-focus-visible:ring-2 has-focus-visible:ring-foreground">
                  <label>
                    <Radio name={`${fieldId}-modality`}
                      checked={casual === value} onChange={() => onCasualChange(value)} aria-label={label} aria-describedby={`${fieldId}-${label}`} />
                    <Icon aria-hidden="true" className={casual === value ? "size-4 text-tertiary" : "size-4 text-muted"} />
                    <span className="font-semibold">{label}</span>
                    <span id={`${fieldId}-${label}`} className="text-muted">{description}</span>
                  </label>
                </Card>
              ))}
            </div>
          </fieldset>}
          {visibleSettings(definition, settings).map(field => {
            const value = settingValue(settings, field.key);
            const change = (next: string | boolean) => {
              const choice = { ...field.reset, [field.key]: next };
              const options = gameOptionsSchema.parse(definition.options.parse({ ...settings, ...choice }));
              const count = Math.min(capacity, definition.maxPlayers(options));
              onChange(options, count, entry, { ...choice, count });
            };
            if (field.presentation === "segmented") {
              return <fieldset key={field.key} className="min-w-0" aria-label={field.ariaLabel}>
                <legend className="mb-2 text-sm font-semibold">{field.label}</legend>
                <div className="inline-grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-contrast/6 p-1">
                  {field.choices?.map(choice => <label key={choice.value} className="relative cursor-pointer rounded-lg px-3 py-1.5 text-center text-sm font-semibold text-muted hover:text-foreground has-checked:bg-contrast/12 has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-foreground">
                    <Radio name={`${fieldId}-${field.key}`}
                      checked={value === choice.value} onChange={() => change(choice.value)} />
                    {choice.shortLabel ?? choice.label}
                  </label>)}
                </div>
              </fieldset>;
            }
            const descriptionId = field.description ? `${fieldId}-${field.key}-description` : undefined;
            return <Field key={field.key} className="grid-cols-[1fr_auto] items-center gap-4">
              <span>{field.label}{field.description && <span id={descriptionId} className="mt-1 block font-normal text-muted">{field.description}</span>}</span>
              {field.type === "select"
                ? <Select className="max-w-full" aria-label={field.ariaLabel ?? field.label} value={String(value)} onChange={event => change(event.target.value)}>{field.choices?.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</Select>
                : <Switch aria-label={field.label} aria-describedby={descriptionId} checked={value === true} onCheckedChange={change} />}
            </Field>;
          })}
          {definition.continuous ? <Field>Nome da sala<Input name="name" defaultValue={"name" in settings ? settings.name : undefined}
            required maxLength={50} pattern=".*\S.*" /></Field> : showCapacity && <div className="flex items-center justify-between gap-4" role="group" aria-label="Vagas na sala">
            <div className="text-sm">
              <p className="font-semibold">Vagas na sala</p>
              {limit >= definition.minPlayers && <p className="mt-1 text-muted">Até {limit} jogadores</p>}
            </div>
            <div className="flex shrink-0 items-center rounded-xl bg-contrast/6">
              <Button variant="flat" size="icon" aria-label="Diminuir número de jogadores" disabled={limit < definition.minPlayers || capacity <= definition.minPlayers} onClick={() => changeCapacity(Math.min(capacity - 1, limit))}><Minus className="size-4" aria-hidden="true" /></Button>
              <output className="min-w-6 text-center text-sm font-semibold tabular-nums" aria-label="Número de jogadores">{capacity}</output>
              <Button variant="flat" size="icon" aria-label="Aumentar número de jogadores" disabled={capacity >= limit} onClick={() => changeCapacity(capacity + 1)}><Plus className="size-4" aria-hidden="true" /></Button>
            </div>
          </div>}
          {!development && !casual && !definition.beta && definition.croins && <div className="min-w-0 space-y-4 rounded-xl bg-contrast/6 p-4" role="group" aria-label="Aposta da partida">
            <Field className="grid-cols-[1fr_auto] items-center gap-3">Jogar apostando<Switch aria-label="Jogar apostando" checked={entry > 0} disabled={!economy && !entry} onCheckedChange={enabled => { if (!enabled || economy) onChange(settings, capacity, enabled ? economy!.defaultBet : 0, {}); }} /></Field>
            {entry > 0 && <BetInput label="Entrada por jogador" value={entry} presets={economy?.suggestedBets ?? []} disabled={busy} onValueChange={amount => onChange(settings, capacity, amount, {})} />}
          </div>}
          {development && !editing && definition.bots !== false && <>
            <Field className="grid-cols-[1fr_auto] items-center gap-4">Bots<Select aria-label="Bots" value={bots} onChange={event => onBots(Number(event.target.value))}>{Array.from({ length: capacity + (onlyBots ? 1 : 0) }, (_, index) => index).filter(count => !onlyBots || count >= definition.minPlayers).map(count => <option key={count} value={count}>{count}</option>)}</Select></Field>
            <Field className="grid-cols-[1fr_auto] items-center gap-4">Somente bots<Switch aria-label="Somente bots" checked={onlyBots} onCheckedChange={value => { onOnlyBots(value); onBots(value ? capacity : 0); }} /></Field>
          </>}
        </fieldset>
        {playerLimit !== undefined && <p className="text-sm text-muted">{playerLimit
          ? `O baralho publicado permite até ${playerLimit} jogadores.`
          : "O Dixit precisa de um baralho publicado para abrir salas."}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {editing
          ? <Button type="button" className="w-full bg-tertiary text-white" disabled={busy} onClick={() => onOpenChange(false)}>Concluir</Button>
          : onReturn ? <Button type="button" className="w-full bg-tertiary text-white" disabled={busy} onClick={onReturn}>Voltar à sala</Button>
          : <Button type="submit" className="w-full bg-tertiary text-white" loading={busy} disabled={busy || !connected || !canCreate}>Criar sala</Button>}
      </form>
    </DialogContent>
  </Dialog>;
}
