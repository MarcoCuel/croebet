"use client";

import { codenamesMasterSlotsSchema } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";

export function ContinuousBoardStart({ onStart, disabled, compact = false, label = "Iniciar", error }: {
  onStart: (slots: number) => void;
  disabled: boolean;
  compact?: boolean;
  label?: string;
  error?: string;
}) {
  return <form className={compact ? "flex flex-wrap items-center gap-2" : "mt-4 grid gap-4"} onSubmit={event => {
    event.preventDefault();
    if (disabled) return;
    const slots = codenamesMasterSlotsSchema.parse(Number(new FormData(event.currentTarget).get("slots")));
    onStart(slots);
  }}>
    <Field className={compact ? "flex items-center gap-2 text-xs" : undefined}>Mestres por equipe
      <Select name="slots" defaultValue="1" disabled={disabled} className={compact ? "w-16" : undefined}>
        {Array.from({ length: codenamesMasterSlotsSchema.maxValue ?? 1 }, (_, index) => index + 1).map(count => <option key={count}>{count}</option>)}
      </Select>
    </Field>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button size={compact ? "sm" : "default"} type="submit" disabled={disabled} className={compact ? undefined : "bg-tertiary text-white"}>{label}</Button>
  </form>;
}
