"use client";

import { useState } from "react";
import { Download, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  spyfallLocationEditorSchema, spyfallLocationImportMaxBytes, spyfallLocationImportResultSchema,
  spyfallLocationImportSchema, spyfallLocationWriteSchema, type SpyfallLocationEditor, type SpyfallLocationImportResult,
} from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { LocationCard } from "@/features/games/spyfall/location-card";
import { ImagePicker } from "@/features/media/image-picker";
import { managementRequest } from "./management-api";

type Location = SpyfallLocationEditor[number];
type Draft = Omit<Location, "id" | "version" | "identities"> & { identities: string; id?: string; version?: number };
const emptyDraft: Draft = { name: "", imageUrl: null, identities: "", active: true };

function ImportLocations({ path, onImported }: { path: string; onImported: (locations: SpyfallLocationEditor) => void }) {
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [result, setResult] = useState<SpyfallLocationImportResult | null>(null);

  function changeOpen(next: boolean) {
    if (importing) return;
    setErrors([]);
    setResult(null);
    setOpen(next);
  }

  async function importFile(file: File) {
    if (importing) return;
    setErrors([]);
    if (file.size > spyfallLocationImportMaxBytes) {
      setErrors(["Escolha um arquivo JSON de até 1 MB."]);
      return;
    }
    setImporting(true);
    try {
      let payload: unknown;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        setErrors(["Não foi possível ler o arquivo. Confira se ele contém um JSON válido."]);
        return;
      }
      const parsed = spyfallLocationImportSchema.safeParse(payload);
      if (!parsed.success) {
        setErrors(parsed.error.issues.map(({ path, message }) => {
          if (typeof path[0] !== "number") return "O arquivo deve conter uma lista de locais.";
          const field = path.slice(1).map(part => typeof part === "number" ? part + 1 : String(part)).join(".");
          return `Local ${path[0] + 1}${field ? ` (${field})` : ""}. ${message}`;
        }));
        return;
      }
      const summary = await managementRequest(`${path}/import`, spyfallLocationImportResultSchema, "POST", payload);
      onImported(summary.locations);
      setResult(summary);
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Não foi possível importar os locais."]);
    } finally {
      setImporting(false);
    }
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button size="sm" variant="secondary"><Upload aria-hidden="true" className="size-4" />Importar JSON</Button>
    </DialogTrigger>
    {open && <DialogContent className="max-h-[90dvh] overflow-y-auto" showCloseButton={!importing} data-lenis-prevent>
      <DialogTitle>{result ? "Resultado da importação" : "Importar locais do Spyfall"}</DialogTitle>
      <DialogDescription>
        {result ? "Nomes repetidos são ignorados." : "Escolha um JSON de até 1 MB. Você pode usar uma exportação como modelo."}
      </DialogDescription>
      {result ? <>
        <div className="grid gap-2 text-sm wrap-break-word" role="status">
          <p><strong>Importados ({result.imported.length})</strong>{result.imported.length > 0 && ` · ${result.imported.join(", ")}`}</p>
          <p><strong>Ignorados ({result.ignored.length})</strong>{result.ignored.length > 0 && ` · ${result.ignored.join(", ")}`}</p>
          <div>
            <strong>Erros ({result.errors.length})</strong>
            {result.errors.length > 0 && <ul className="list-disc pl-5">
              {result.errors.map(({ name, message }, index) => <li key={index}>{name} · {message}</li>)}
            </ul>}
          </div>
        </div>
        <div className="flex justify-end"><Button onClick={() => changeOpen(false)}>Concluir</Button></div>
      </> : <form className="mt-3 grid gap-4" onSubmit={event => {
        event.preventDefault();
        const file = new FormData(event.currentTarget).get("file");
        if (file instanceof File) void importFile(file);
      }}>
        <Field>Arquivo JSON<Input name="file" type="file" accept=".json,application/json" required disabled={importing} onChange={() => setErrors([])} /></Field>
        {errors.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-destructive wrap-break-word" role="alert">
          {errors.map((message, index) => <li key={index}>{message}</li>)}
        </ul>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={importing} onClick={() => changeOpen(false)}>Cancelar</Button>
          <Button type="submit" disabled={importing} loading={importing}>Importar locais</Button>
        </div>
      </form>}
    </DialogContent>}
  </Dialog>;
}

export function AdminSpyfallLocations({ gameId, initial }: { gameId: string; initial: SpyfallLocationEditor }) {
  const [locations, setLocations] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const path = `/admin/games/${gameId}/spyfall-locations`;

  async function exportLocations() {
    if (exporting) return;
    setExporting(true);
    try {
      const current = await managementRequest(path, spyfallLocationEditorSchema);
      const data = current.map(({ name, identities, imageUrl, active }) => ({ name, identities, imageUrl, active }));
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "spyfall-locais.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível exportar os locais.");
    } finally {
      setExporting(false);
    }
  }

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
      setLocations(await managementRequest(path, spyfallLocationEditorSchema, "PUT", command.data));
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
      <div className="flex flex-wrap gap-2">
        <ImportLocations path={path} onImported={setLocations} />
        <Button size="sm" variant="secondary" disabled={exporting} loading={exporting} onClick={() => void exportLocations()}>
          <Download aria-hidden="true" className="size-4" />Exportar JSON
        </Button>
        <Button size="sm" onClick={() => edit()}><Plus aria-hidden="true" className="size-4" />Cadastrar local</Button>
      </div>
    </div>
    {locations.length === 0 ? <p className="text-sm text-muted">Cadastre e ative pelo menos dois locais para iniciar uma partida.</p>
    : <ul className="grid gap-x-5 sm:grid-cols-2">
      {locations.map(location => <li key={location.id} className="min-w-0 border-b border-contrast/10">
        <Button type="button" variant="flat" onClick={() => edit(location)}
          aria-label={`Editar ${location.name}`}
          className="h-auto w-full justify-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-contrast/5">
          {location.imageUrl && <span aria-hidden="true" className="size-9 shrink-0 rounded-md bg-contrast/6 bg-cover bg-center"
            style={{ backgroundImage: `url("${location.imageUrl}")` }} />}
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{location.name}</span>
          {!location.active && <Badge variant="secondary">Inativo</Badge>}
        </Button>
      </li>)}
    </ul>}
    <Dialog open={draft !== null} onOpenChange={open => { if (!open && !saving) setDraft(null); }}>
      {draft && <DialogContent className="max-h-[90dvh] overflow-y-auto" data-lenis-prevent>
        <DialogTitle>{deleting ? `Excluir ${draft.name}?` : draft.id ? "Editar local" : "Cadastrar local"}</DialogTitle>
        <DialogDescription>{deleting
          ? "O local será removido do catálogo das próximas partidas."
          : "As alterações valem para as próximas partidas."}</DialogDescription>
        <form className="mt-3 grid gap-4" onSubmit={event => { event.preventDefault(); void save(); }}>
          {!deleting && <>
            <div className="grid gap-3">
              <Field>Nome<Input required maxLength={80} value={draft.name} onChange={event => update({ name: event.target.value })} /></Field>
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
