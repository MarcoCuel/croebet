"use client";

import type { IconName } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconPicker } from "@/components/ui/icon-picker";
import { Input } from "@/components/ui/input";
import { ImagePicker } from "@/features/media/image-picker";

export type AchievementAppearance = {
  imageUrl: string;
  icon?: IconName | null;
  color: string | null;
};

export function AchievementAppearanceFields({ value, onChange, disabled, level, defaultColor }: {
  value: AchievementAppearance;
  onChange: (patch: Partial<AchievementAppearance>) => void;
  disabled: boolean;
  level?: number;
  defaultColor?: string | null;
}) {
  const inheritColor = level ? "Usar cor padrão" : "Usar cor da marca";

  return <div className="@container">
    <div className="grid min-w-0 items-start gap-4 @min-[28rem]:grid-cols-3">
      <div className="grid min-w-0 gap-2">
        <span className="text-sm font-semibold">Imagem</span>
        <ImagePicker compact value={value.imageUrl} onChange={imageUrl => onChange({ imageUrl })}
          label={level ? `Imagem do nível ${level}` : "Emblema da conquista"} disabled={disabled} />
      </div>
      <Field className="min-w-0">Ícone<IconPicker value={value.icon} onValueChange={icon => onChange({ icon })}
        emptyLabel={level ? "Usar ícone padrão" : undefined} disabled={disabled} /></Field>
      <div className="grid min-w-0 gap-2">
        <Field>{level ? `Cor do nível ${level}` : "Cor padrão"}
          <Input type="color" className="w-20 cursor-pointer p-1" value={value.color ?? defaultColor ?? "#ff2c67"}
            onChange={event => onChange({ color: event.target.value })} disabled={disabled} />
        </Field>
        {value.color && <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span>{value.color}</span>
          <Button variant="ghost" size="sm" disabled={disabled}
            onClick={() => onChange({ color: null })}>{inheritColor}</Button>
        </div>}
      </div>
    </div>
  </div>;
}
