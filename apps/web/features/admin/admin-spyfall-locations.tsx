"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { spyfallLocationEditorSchema, spyfallLocationWriteSchema, type SpyfallLocationEditor } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { IconPicker } from "@/components/ui/icon-picker";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { LocationCard, LocationIcon } from "@/features/games/spyfall/location-card";
import { ImagePicker } from "@/features/media/image-picker";
import { managementRequest } from "./management-api";

type Location = SpyfallLocationEditor[number];
type Draft = Omit<Location, "id" | "version" | "identities"> & { identities: string; id?: string; version?: number };
const emptyDraft: Draft = { name: "", category: "", icon: "map-pin", imageUrl: null, identities: "", active: true };

export function AdminSpyfallLocations({ gameId, initial }: { gameId: string; initial: SpyfallLocationEditor }) {
  const [locations, setLocations] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);

  function edit(location?: Location) {
    setDeleting(false);
    setDraft(location ? { ...location, identities: location.identities.join("\n") } : emptyDraft);
  }

  function update(patch: Partial<Draft>) {
    setDraft(current => current && { ...current, ...patch });
  }

  async function save() {
    if (!draft || saving) return;
    const { id, version, identities, ...fields } = draft;
    const values = { ...fields, identities: identities.split("\n").map(item => item.trim()).filter(Boolean) };
    const command = spyfallLocationWriteSchema.safeParse(deleting ? { action: "delete", id, version }
      : id ? { action: "update", id, version, ...values }
      : { action: "create", ...values });
    if (!command.success) {
      toast.error(command.error.issues[0].message);
      return;
    }
    setSaving(true);
    try {
      setLocations(await managementRequest(`/admin/games/${gameId}/spyfall-locations`, spyfallLocationEditorSchema, "PUT", command.data));
      setDraft(null);
      toast.success(deleting ? "Local excluído." : "Local salvo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a alteração.");
    } finally {
      setSaving(false);
    }
  }

  return <Card className="grid min-w-0 gap-4" role="region" aria-labelledby="spyfall-locations-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="spyfall-locations-heading" className="font-semibold">Locais do Spyfall</h2>
        <p className="text-sm text-muted">{locations.filter(location => location.active).length} de {locations.length} ativos</p>
      </div>
      <Button size="sm" onClick={() => edit()}><Plus aria-hidden="true" className="size-4" />Cadastrar local</Button>
    </div>
    <ul className="grid gap-x-5 sm:grid-cols-2">
      {locations.map(location => <li key={location.id} className="min-w-0 border-b border-contrast/10">
        <Button type="button" variant="flat" onClick={() => edit(location)}
          aria-label={`Editar ${location.name}`}
          className="h-auto w-full justify-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-contrast/5">
          <LocationIcon icon={location.icon} className="size-4 shrink-0 text-brand" />
          <span className="grid min-w-0 flex-1 text-sm">
            <span className="truncate font-medium">{location.name}</span>
            <span className="truncate text-xs text-muted">{location.category}</span>
          </span>
          {!location.active && <Badge variant="secondary">Inativo</Badge>}
        </Button>
      </li>)}
    </ul>
    <Dialog open={draft !== null} onOpenChange={open => { if (!open && !saving) setDraft(null); }}>
      {draft && <DialogContent className="max-h-[90dvh] overflow-y-auto" data-lenis-prevent>
        <DialogTitle>{deleting ? `Excluir ${draft.name}?` : draft.id ? "Editar local" : "Cadastrar local"}</DialogTitle>
        <DialogDescription>{deleting
          ? "O local será removido do catálogo das próximas partidas."
          : "As alterações valem para as próximas partidas."}</DialogDescription>
        <form className="mt-3 grid gap-4" onSubmit={event => { event.preventDefault(); void save(); }}>
          {!deleting && <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>Nome<Input required maxLength={80} value={draft.name} onChange={event => update({ name: event.target.value })} /></Field>
              <Field>Categoria<Input required maxLength={50} value={draft.category} onChange={event => update({ category: event.target.value })} /></Field>
              <div className="grid content-start gap-2">
                <span className="text-sm font-medium">Ícone</span>
                <IconPicker value={draft.icon} disabled={saving} onValueChange={icon => update({ icon: icon ?? "map-pin" })} />
              </div>
              <div className="grid content-start gap-2">
                <span className="text-sm font-medium">Imagem</span>
                <ImagePicker value={draft.imageUrl ?? ""} disabled={saving} compact onChange={url => update({ imageUrl: url || null })} />
              </div>
            </div>
            <Field>Identidades (uma por linha)
              <Textarea required rows={4} value={draft.identities} onChange={event => update({ identities: event.target.value })} />
            </Field>
            <Field className="flex items-center justify-between">Local ativo
              <Switch checked={draft.active} onCheckedChange={active => update({ active })} disabled={saving} />
            </Field>
            <div className="@container grid gap-2">
              <p className="text-sm font-medium">Prévia do card</p>
              <div className="w-full max-w-72">
                <LocationCard location={{ ...draft, name: draft.name.trim() || "Nome do local" }} />
              </div>
            </div>
          </>}
          <div className="flex flex-wrap justify-end gap-2">
            {draft.id && !deleting && <Button type="button" variant="ghost" disabled={saving} className="mr-auto"
              onClick={() => setDeleting(true)}>Excluir local</Button>}
            <Button type="button" variant="secondary" disabled={saving}
              onClick={() => deleting ? setDeleting(false) : setDraft(null)}>Cancelar</Button>
            <Button type="submit" variant={deleting ? "destructive" : "default"} disabled={saving} loading={saving}>
              {deleting ? "Confirmar exclusão" : "Salvar local"}
            </Button>
          </div>
        </form>
      </DialogContent>}
    </Dialog>
  </Card>;
}
