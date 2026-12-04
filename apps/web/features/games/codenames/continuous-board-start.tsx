"use client";

import { codenamesGuessSecondsSchema, codenamesMasterSlotsSchema } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";

export function ContinuousBoardStart({ onStart, disabled, masterSlots = 1, guessSeconds = null, label }: {
  onStart: (slots: number, seconds: number | null) => void;
  disabled: boolean;
  masterSlots?: number;
  guessSeconds?: number | null;
  label: string;
}) {
  const durations = [...new Set([30, 60, 90, 120, 180, 300, ...(guessSeconds === null ? [] : [guessSeconds])])].sort((a, b) => a - b);
  return <form className="flex flex-wrap items-end justify-center gap-3" onSubmit={event => {
    event.preventDefault();
    if (disabled) return;
    const data = new FormData(event.currentTarget);
    const slots = codenamesMasterSlotsSchema.parse(Number(data.get("slots")));
    const duration = data.get("guessSeconds");
    onStart(slots, codenamesGuessSecondsSchema.parse(duration === "none" ? null : Number(duration)));
  }}>
    <Field>Mestres por equipe
      <Select name="slots" defaultValue={masterSlots} disabled={disabled}>
        {Array.from({ length: codenamesMasterSlotsSchema.maxValue ?? 1 }, (_, index) => index + 1).map(count => <option key={count}>{count}</option>)}
      </Select>
    </Field>
    <Field>Tempo para palpites
      <Select name="guessSeconds" defaultValue={guessSeconds ?? "none"} disabled={disabled}>
        <option value="none">Sem limite</option>
        {durations.map(seconds => <option key={seconds} value={seconds}>{seconds} s</option>)}
      </Select>
    </Field>
    <Button type="submit" disabled={disabled} className="bg-tertiary text-white">{label}</Button>
  </form>;
}
