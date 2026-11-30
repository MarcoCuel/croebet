"use client";

import Link from "next/link";
import { DeleteAwardButton } from "./delete-award-button";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { couponsSchema, emblemSchema, emblemWriteSchema, type Coupon, type Emblem, type IconName } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { IconPicker } from "@/components/ui/icon-picker";
import { ImagePicker } from "@/features/media/image-picker";
import { managementRequest } from "./management-api";
import { EmblemDistribution } from "./emblem-distribution";

const brazilDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const localDate = (value?: string) => value ? brazilDateTime.format(new Date(value)).replace(" ", "T") : "";
const toUtc = (value: string) => new Date(`${value}:00-03:00`).toISOString();

export function AdminEmblemEditor({ initial, initialCoupon }: { initial?: Emblem; initialCoupon?: Coupon }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? "");
  const [icon, setIcon] = useState<IconName | null>(initial?.icon ?? "award");
  const [couponId, setCouponId] = useState(initial?.couponId ?? "");
  const [couponSearch, setCouponSearch] = useState("");
  const [couponResults, setCouponResults] = useState<Coupon[]>([]);
  const [couponBusy, setCouponBusy] = useState(false);
  const [selectedCoupon, setSelectedCoupon] = useState(initialCoupon);
  const [presence, setPresence] = useState(Boolean(initial?.presenceWindow));

  async function searchCoupons() {
    setCouponBusy(true);
    try {
      const result = await managementRequest(`/admin/coupons?${new URLSearchParams({ q: couponSearch, limit: "50" })}`, couponsSchema);
      setCouponResults(result.items);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível buscar cupons."); }
    finally { setCouponBusy(false); }
  }

  const couponOptions = selectedCoupon && !couponResults.some(item => item.id === selectedCoupon.id) ? [selectedCoupon, ...couponResults] : couponResults;
  return <div className="grid gap-4">
    <Card>
      <h1 className="mb-4 font-semibold">{initial ? "Editar emblema" : "Criar emblema"}</h1>
      <form className="grid gap-5" onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        let presenceWindow = null;
        try {
          if (presence) presenceWindow = { start: toUtc(String(form.get("start"))), end: toUtc(String(form.get("end"))) };
        } catch { return void toast.error("Confira as datas da janela de presença."); }
        const input = emblemWriteSchema.safeParse({
          name: form.get("name"), description: form.get("description"), icon, imageUrl,
          active: form.get("active") === "on", couponId: couponId || null, futureRedemptions: form.get("future") === "on",
          presenceWindow, version: initial?.version ?? 0,
        });
        if (!input.success) return void toast.error(input.error.issues[0].message);
        setSaving(true);
        try {
          const saved = await managementRequest(initial ? `/admin/emblems/${initial.id}` : "/admin/emblems", emblemSchema, initial ? "PATCH" : "POST", input.data);
          toast.success("Emblema salvo.");
          router.replace(`/admin/conquistas/emblemas/${saved.id}`);
          router.refresh();
        } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar o emblema."); }
        finally { setSaving(false); }
      }}>
        <Field>Nome<Input name="name" defaultValue={initial?.name} required maxLength={80} disabled={saving} /></Field>
        <Field>Descrição<Textarea name="description" defaultValue={initial?.description} required maxLength={240} disabled={saving} /></Field>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div className="grid gap-2"><span className="text-sm font-medium">Arte</span><ImagePicker value={imageUrl} onChange={setImageUrl} label="Arte do emblema" disabled={saving} /></div>
          <Field>Ícone de reserva<IconPicker value={icon} onValueChange={setIcon} disabled={saving} /></Field>
        </div>
        <fieldset className="grid gap-4 border-t border-contrast/6 pt-4" disabled={saving}>
          <legend className="pr-2 text-sm font-semibold">Cupom</legend>
          <div className="flex flex-wrap items-end gap-2">
            <Field className="min-w-32 flex-1">Código<SearchInput value={couponSearch} onChange={event => setCouponSearch(event.target.value)}
              onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void searchCoupons(); } }}
              placeholder="Ex.: BETA" maxLength={80} /></Field>
            <Button variant="secondary" loading={couponBusy} onClick={() => void searchCoupons()}>Buscar cupons</Button>
          </div>
          <Field>Cupom vinculado<Select value={couponId} onChange={event => {
            setCouponId(event.target.value);
            setSelectedCoupon(couponOptions.find(item => item.id === event.target.value));
          }}>
            <option value="">Sem cupom</option>
            {couponId && !couponOptions.some(item => item.id === couponId) && <option value={couponId}>Cupom vinculado</option>}
            {couponOptions.map(item => <option key={item.id} value={item.id}>{item.code}</option>)}
          </Select></Field>
          <Field className="flex items-center justify-between gap-3">Conceder em novos resgates<Switch key={couponId} name="future" disabled={!couponId} defaultChecked={Boolean(couponId && initial?.futureRedemptions)} /></Field>
        </fieldset>
        <fieldset className="grid gap-3 border-t border-contrast/6 pt-4" disabled={saving}>
          <legend className="pr-2 text-sm font-semibold">Presença</legend>
          <Field className="flex items-center justify-between gap-3">Conceder durante uma janela<Switch checked={presence} onCheckedChange={setPresence} /></Field>
          {presence && <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>Início (Brasília)<Input type="datetime-local" name="start" required defaultValue={localDate(initial?.presenceWindow?.start)} /></Field>
              <Field>Término (Brasília)<Input type="datetime-local" name="end" required defaultValue={localDate(initial?.presenceWindow?.end)} /></Field>
            </div>
            <p className="text-sm text-muted">Para um dia inteiro, use meia-noite do dia até meia-noite do dia seguinte.</p>
          </>}
        </fieldset>
        <Field className="flex items-center justify-between gap-3">Distribuição ativa<Switch name="active" defaultChecked={initial?.active ?? false} disabled={saving} /></Field>
        <div className="flex flex-wrap gap-2"><Button type="submit" loading={saving}>Salvar emblema</Button>
          <Button asChild variant="secondary"><Link href="/admin/conquistas?aba=emblemas">Voltar para emblemas</Link></Button>
          {initial && <DeleteAwardButton kind="emblem" award={initial} disabled={saving} />}</div>
      </form>
    </Card>
    {initial && <EmblemDistribution emblem={initial} />}
  </div>;
}
