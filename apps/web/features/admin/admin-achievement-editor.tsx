"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LockKeyhole, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  achievementDefinitionSchema, achievementMetrics, achievementWriteSchema, couponsSchema,
  emblemSchema, emblemWriteSchema, gameScopedAchievementMetrics,
  type AchievementDefinition, type AchievementMetric, type Coupon, type Emblem,
  type IconName, type gamesSchema,
} from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { IconPicker } from "@/components/ui/icon-picker";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ImagePicker } from "@/features/media/image-picker";
import { randomUUID } from "@/lib/uuid";
import { CatalogActionButton } from "./catalog-action-button";
import { EmblemDistribution } from "./emblem-distribution";
import { managementRequest } from "./management-api";

type Level = AchievementDefinition["levels"][number];
const criteria = {
  progress: "Progresso",
  coupon: "Cupom",
  presence: "Presença",
  manual: "Manual",
  couponOrPresence: "Cupom ou presença",
} as const;
type Criterion = keyof typeof criteria;

const brazilDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const localDate = (value?: string) => value ? brazilDateTime.format(new Date(value)).replace(" ", "T") : "";
const toUtc = (value: string, previous?: string) => previous && localDate(previous) === value
  ? previous : new Date(`${value}:00-03:00`).toISOString();

function newLevel(target: number): Level {
  return { id: randomUUID(), target, description: "", color: null, imageUrl: "", locked: false };
}

function initialCriterion(emblem?: Emblem): Criterion {
  if (!emblem) return "progress";
  if (emblem.couponId) return emblem.presenceWindow ? "couponOrPresence" : "coupon";
  return emblem.presenceWindow ? "presence" : "manual";
}

export function AdminAchievementEditor({ achievement, emblem, games = [], initialCoupon, manual = false }: {
  achievement?: AchievementDefinition;
  emblem?: Emblem;
  games?: ReturnType<typeof gamesSchema.parse>["items"];
  initialCoupon?: Coupon;
  manual?: boolean;
}) {
  const router = useRouter();
  const initial = achievement ?? emblem;
  const archived = Boolean(emblem?.archivedAt);
  const [saving, setSaving] = useState(false);
  const [criterion, setCriterion] = useState<Criterion>(manual ? "manual" : initialCriterion(emblem));
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(achievement?.levels[0]?.description ?? emblem?.description ?? "");
  const [icon, setIcon] = useState<IconName | null>(initial?.icon ?? "award");
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? "");
  const [color, setColor] = useState(initial?.color ?? null);
  const [activeOverride, setActive] = useState(initial?.active);
  const [metric, setMetric] = useState<AchievementMetric>(achievement?.metric ?? "games");
  const [gameId, setGameId] = useState(achievement?.gameId ?? "");
  const [order, setOrder] = useState(achievement?.order ?? 0);
  const [levels, setLevels] = useState(() => achievement?.levels ?? [newLevel(1)]);
  const [couponId, setCouponId] = useState(emblem?.couponId ?? "");
  const [futureRedemptions, setFutureRedemptions] = useState(emblem?.futureRedemptions ?? false);
  const [start, setStart] = useState(localDate(emblem?.presenceWindow?.start));
  const [end, setEnd] = useState(localDate(emblem?.presenceWindow?.end));

  const progress = criterion === "progress";
  const coupon = criterion === "coupon" || criterion === "couponOrPresence";
  const presence = criterion === "presence" || criterion === "couponOrPresence";
  const active = activeOverride ?? progress;
  const disabled = saving || archived;
  const scoped = gameScopedAchievementMetrics.has(metric);
  const locked = levels.some(level => level.locked);

  function updateLevel(index: number, patch: Partial<Level>) {
    setLevels(items => items.map((level, position) => position === index ? { ...level, ...patch } : level));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    setSaving(true);
    const appearance = { name, icon, imageUrl, color, active, version: initial?.version ?? 0 };
    try {
      let href: string;
      if (progress) {
        const input = achievementWriteSchema.safeParse({
          ...appearance, metric, gameId: scoped && gameId ? gameId : null, order,
          levels: levels.map(({ id, target, imageUrl, color, description: levelDescription }, index) =>
            ({ id, target, imageUrl, color, description: index === 0 ? description : levelDescription })),
        });
        if (!input.success) throw new Error(input.error.issues[0].message);
        const saved = await managementRequest(achievement ? `/admin/achievements/${achievement.id}` : "/admin/achievements",
          achievementDefinitionSchema, achievement ? "PATCH" : "POST", input.data);
        href = `/admin/conquistas/${saved.id}`;
      } else {
        const input = emblemWriteSchema.safeParse({
          ...appearance, description, couponId: coupon ? couponId : null, futureRedemptions: coupon && futureRedemptions,
          presenceWindow: presence ? { start: toUtc(start, emblem?.presenceWindow?.start), end: toUtc(end, emblem?.presenceWindow?.end) } : null,
        });
        if (!input.success) throw new Error(input.error.issues[0].message);
        const saved = await managementRequest(emblem ? `/admin/emblems/${emblem.id}` : "/admin/emblems",
          emblemSchema, emblem ? "PATCH" : "POST", input.data);
        href = `/admin/conquistas/emblemas/${saved.id}`;
      }
      toast.success("Conquista salva.");
      router.replace(href);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof RangeError ? "Confira as datas da janela de presença."
        : error instanceof Error ? error.message : "Não foi possível salvar a conquista.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="grid gap-4">
    <h1 className="sr-only">{archived ? "Conquista arquivada" : initial ? "Editar conquista" : "Criar conquista"}</h1>
    <form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]" onSubmit={save}>
      <div className="grid gap-4">
        <Card className="grid gap-4">
          <Field>Nome<Input value={name} maxLength={80} required onChange={event => setName(event.target.value)} disabled={disabled} /></Field>
          <Field>Descrição<Textarea value={description} maxLength={240} required onChange={event => setDescription(event.target.value)} disabled={disabled} /></Field>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <span className="text-sm font-medium">Imagem</span>
              <ImagePicker value={imageUrl} onChange={setImageUrl} label="Emblema da conquista" disabled={disabled} />
            </div>
            <div className="grid gap-4">
              <Field>Ícone<IconPicker value={icon} onValueChange={setIcon} disabled={disabled} /></Field>
              <ColorField label="Cor padrão" value={color} onChange={setColor} disabled={disabled} />
            </div>
          </div>
        </Card>
        <Card className="grid gap-4">
          <Field>Como se ganha?<Select value={criterion} onChange={event => setCriterion(event.target.value as Criterion)} disabled={disabled || Boolean(achievement)}>
            {Object.entries(criteria).filter(([value]) => !emblem || value !== "progress").map(([value, label]) =>
              <option key={value} value={value}>{label}</option>)}
          </Select></Field>
          {progress && <>
            <Field>Métrica<Select value={metric} disabled={disabled || locked} onChange={event => setMetric(event.target.value as AchievementMetric)}>
              {Object.entries(achievementMetrics).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
            </Select></Field>
            {scoped && <Field>Jogo<Select value={gameId} disabled={disabled || locked} onChange={event => setGameId(event.target.value)}>
              <option value="">Todos os jogos</option>
              {gameId && !games.some(game => game.id === gameId) && <option value={gameId}>Jogo vinculado</option>}
              {games.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}
            </Select></Field>}
            {levels.map((level, index) => <fieldset key={level.id} disabled={disabled} className="grid min-w-0 gap-4 border-t border-contrast/6 pt-4">
              {levels.length > 1 && <legend className="pr-2 text-sm font-semibold">Nível {index + 1}</legend>}
              <div className="flex items-end gap-3">
                <Field className="flex-1">Meta<Input type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} required
                  value={level.target || ""} disabled={level.locked} onChange={event => updateLevel(index, { target: Number(event.target.value) })} /></Field>
                {level.locked && <LockKeyhole className="mb-2.5 size-4 text-muted" aria-label="Meta já conquistada" />}
                {levels.length > 1 && <Button variant="ghost" size="icon" aria-label={`Remover nível ${index + 1}`}
                  disabled={level.locked} onClick={() => {
                    if (index === 0) setDescription(levels[1].description);
                    setLevels(items => items.filter(item => item.id !== level.id));
                  }}><Trash2 className="size-4" aria-hidden="true" /></Button>}
              </div>
              {index > 0 && <Field>Descrição do nível<Input maxLength={240} required value={level.description}
                onChange={event => updateLevel(index, { description: event.target.value })} /></Field>}
              {(levels.length > 1 || level.color) && <ColorField label={`Cor do nível ${index + 1}`} value={level.color}
                fallback={color} onChange={color => updateLevel(index, { color })} disabled={disabled} inheritedLabel="Usar cor padrão" />}
              {level.imageUrl && <div className="grid gap-2">
                <span className="text-sm font-medium">Imagem anterior do nível {index + 1}</span>
                <ImagePicker value={level.imageUrl} onChange={imageUrl => updateLevel(index, { imageUrl })}
                  label={`Imagem do nível ${index + 1}`} disabled={disabled} />
              </div>}
            </fieldset>)}
            <Button variant="secondary" className="justify-self-start" disabled={disabled}
              onClick={() => setLevels(items => [...items, newLevel(Math.min(Number.MAX_SAFE_INTEGER, (items.at(-1)?.target ?? 0) + 1))])}>
              <Plus className="size-4" aria-hidden="true" />Adicionar nível
            </Button>
          </>}
          {coupon && <CouponFields initialCoupon={initialCoupon} couponId={couponId} onSelect={setCouponId}
            future={futureRedemptions} onFutureChange={setFutureRedemptions} disabled={disabled} />}
          {presence && <div className="grid gap-3 sm:grid-cols-2">
            <Field>Início (Brasília)<Input type="datetime-local" required value={start} onChange={event => setStart(event.target.value)} disabled={disabled} /></Field>
            <Field>Término (Brasília)<Input type="datetime-local" required value={end} onChange={event => setEnd(event.target.value)} disabled={disabled} /></Field>
          </div>}
          {criterion === "manual" && !emblem && <p className="text-sm text-muted">Salve a conquista para selecionar quem vai recebê-la.</p>}
        </Card>
      </div>
      <Card className="grid gap-4 xl:sticky xl:top-(--header-height)">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Publicação</h2>
          {archived && <Badge variant="secondary">Arquivada</Badge>}
        </div>
        <Field className="flex items-center justify-between">Conquista ativa<Switch checked={active} onCheckedChange={setActive} disabled={disabled} /></Field>
        {progress && <Field>Ordem<Input type="number" min={0} max={2147483647} step={1} required value={order}
          onChange={event => setOrder(Number(event.target.value))} disabled={disabled} /></Field>}
        {!archived && <Button type="submit" loading={saving}>Salvar conquista</Button>}
        <Button asChild variant="secondary"><Link href="/admin/conquistas">Voltar para conquistas</Link></Button>
        {achievement && <CatalogActionButton kind="achievement" item={achievement} disabled={saving} />}
        {emblem && !emblem.hasGrants && <CatalogActionButton kind="emblem" item={emblem} disabled={saving} />}
        {emblem && !archived && <CatalogActionButton kind="emblem" item={emblem} disabled={saving} action="archive" />}
      </Card>
    </form>
    {initial && <EmblemDistribution id={initial.id} emblem={emblem} />}
  </div>;
}

function CouponFields({ initialCoupon, couponId, onSelect, future, onFutureChange, disabled }: {
  initialCoupon?: Coupon; couponId: string; onSelect: (id: string) => void;
  future: boolean; onFutureChange: (value: boolean) => void; disabled: boolean;
}) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Coupon[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(initialCoupon);
  const options = selected && !results.some(item => item.id === selected.id) ? [selected, ...results] : results;

  async function searchCoupons() {
    if (disabled || busy) return;
    setBusy(true);
    try {
      const result = await managementRequest(`/admin/coupons?${new URLSearchParams({ q: search, limit: "50" })}`, couponsSchema);
      setResults(result.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível buscar cupons.");
    } finally {
      setBusy(false);
    }
  }

  return <fieldset className="grid gap-4" disabled={disabled}>
    <div className="flex flex-wrap items-end gap-2">
      <Field className="min-w-32 flex-1">Código<SearchInput value={search} onChange={event => setSearch(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void searchCoupons(); } }}
        placeholder="Ex.: BETA" maxLength={80} /></Field>
      <Button variant="secondary" loading={busy} onClick={() => void searchCoupons()}>Buscar cupons</Button>
    </div>
    <Field>Cupom vinculado<Select value={couponId} required onChange={event => {
      onSelect(event.target.value);
      setSelected(options.find(item => item.id === event.target.value));
    }}>
      <option value="">Selecione um cupom</option>
      {couponId && !options.some(item => item.id === couponId) && <option value={couponId}>Cupom vinculado</option>}
      {options.map(item => <option key={item.id} value={item.id}>{item.code}</option>)}
    </Select></Field>
    <Field className="flex items-center justify-between gap-3">Conceder em novos resgates<Switch checked={future}
      disabled={!couponId} onCheckedChange={onFutureChange} /></Field>
  </fieldset>;
}

function ColorField({ label, value, fallback, onChange, disabled, inheritedLabel = "Usar cor da marca" }: {
  label: string; value: string | null; fallback?: string | null; onChange: (color: string | null) => void; disabled: boolean; inheritedLabel?: string;
}) {
  return <div className="grid gap-2">
    <Field>{label}<Input type="color" className="w-20 cursor-pointer p-1" value={value ?? fallback ?? "#ff2c67"}
      onChange={event => onChange(event.target.value)} disabled={disabled} /></Field>
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>{value ?? inheritedLabel}</span>
      {value && <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(null)}>{inheritedLabel}</Button>}
    </div>
  </div>;
}
