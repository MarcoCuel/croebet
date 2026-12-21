"use client";
import { WordBank } from "@/features/games/codenames/word-bank";
import { AdminDixitDeck, type DixitDeckEditor } from "./admin-dixit-deck";
import { AdminSpyfallLocations } from "./admin-spyfall-locations";
import { ImagePicker } from "@/features/media/image-picker";
import { AdminGameHistory } from "./admin-game-history";
import { SeoEditor } from "./seo-fields";
import { getGameDefinition, normalizeSlug, seoFieldsSchema, type SpyfallLocationEditor } from "@croebet/shared";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { gameCreateConflictSchema, gameCreateSchema, gameSchema, gameWriteSchema, type GameRecord } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SlugInput } from "@/components/ui/slug-input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { commandResultSchema } from "@croebet/shared";
import { ManagementRequestError, managementRequest } from "@/features/admin/management-api";

async function updateGame(game: GameRecord, draft: ReturnType<typeof gameWriteSchema.parse>) {
  const path = `/admin/games/${game.id}`;
  try {
    return await managementRequest(path, gameSchema, "PATCH", draft);
  } catch (error) {
    if (!(error instanceof ManagementRequestError) || !["VERSION_CONFLICT", "MEDIA_UNAVAILABLE"].includes(error.code ?? "")) throw error;

    const current = await managementRequest(path, gameSchema);
    const coverRemoved = !!game.imageUrl && current.imageUrl === null;
    const seoImageRemoved = !!game.seo.image && !current.seo.image && !current.seo.imageAlt;
    const expectedSeo = seoImageRemoved ? { ...game.seo, image: "", imageAlt: "" } : game.seo;
    if ((!coverRemoved && !seoImageRemoved) || current.version <= game.version
      || current.name !== game.name || current.description !== game.description
      || current.slug !== game.slug || current.enabled !== game.enabled
      || current.fallbackDurationMinutes !== game.fallbackDurationMinutes
      || (!coverRemoved && current.imageUrl !== game.imageUrl)
      || JSON.stringify(current.seo) !== JSON.stringify(expectedSeo)) throw error;

    const seo = { ...draft.seo };
    if (seoImageRemoved && (!seo.image || seo.image === game.seo.image)) {
      seo.image = "";
      if (seo.imageAlt === game.seo.imageAlt) seo.imageAlt = "";
    }
    return managementRequest(path, gameSchema, "PATCH", {
      ...draft,
      version: current.version,
      imageUrl: coverRemoved && draft.imageUrl === game.imageUrl ? null : draft.imageUrl,
      seo,
    });
  }
}

export function AdminGameEditor({ game: initialGame, dixitDeck, spyfallLocations }: {
  game?: GameRecord;
  dixitDeck?: DixitDeckEditor | null;
  spyfallLocations?: SpyfallLocationEditor | null;
}) {
  const router = useRouter();
  const [game, setGame] = useState(initialGame);
  const [imageUrl, setImageUrl] = useState(game?.imageUrl ?? "");
  const [seo, setSeo] = useState(game?.seo ?? seoFieldsSchema.parse({}));
  const [deleting, setDeleting] = useState(false);
  const [pending, setPending] = useState(false);
  const [autoSlug, setAutoSlug] = useState("");
  const [customSlug, setCustomSlug] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ id: string; version: number; deleted: boolean; message: string } | null>(null);
  return <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
    <div className="grid min-w-0 gap-4">
      <form id="game-editor" className="min-w-0" onSubmit={async event => {
        event.preventDefault();
        if (pending) return;
        setConflict(null);
        const form = new FormData(event.currentTarget);
        const fields = { fallbackDurationMinutes: form.get("fallbackDurationMinutes") ? Number(form.get("fallbackDurationMinutes")) : null, seo, name: form.get("name"), description: form.get("description"), enabled: form.get("enabled") === "on", imageUrl: imageUrl || null };
        const parsed = game
          ? gameWriteSchema.safeParse({ ...fields, slug: customSlug ?? game.slug, version: game.version })
          : gameCreateSchema.safeParse({ ...fields, slug: customSlug ?? normalizeSlug(String(form.get("name") ?? "")) });
        if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
        setPending(true);
        try {
          const saved = game && "version" in parsed.data
            ? await updateGame(game, parsed.data)
            : await managementRequest("/admin/games", gameSchema, "POST", parsed.data);
          if (game) {
            setGame(saved);
            setCustomSlug(null);
            setImageUrl(saved.imageUrl ?? "");
            setSeo(saved.seo);
          } else {
            router.replace(`/admin/jogos/${saved.id}`);
          }
          toast.success(game ? "Jogo salvo." : "Jogo criado.");
          router.refresh();
        } catch (error) {
          if (error instanceof ManagementRequestError && error.code === "GAME_ALREADY_EXISTS") {
            const existing = gameCreateConflictSchema.safeParse(error.details);
            if (existing.success) {
              setConflict({ ...existing.data, message: error.message });
              return;
            }
          }
          toast.error(error instanceof Error ? error.message : "Não foi possível salvar o jogo.");
        }
        finally { setPending(false); }
      }}>
        <Card className="grid min-w-0 gap-4" inert={pending}>
          <h1 className="sr-only">{game ? "Editar jogo" : "Criar jogo"}</h1>
          <Field>Nome do jogo<Input name="name" defaultValue={game?.name} required maxLength={100} onChange={() => setConflict(null)} onBlur={event => setAutoSlug(normalizeSlug(event.currentTarget.value))} /></Field>
          <Field>Descrição<Textarea name="description" defaultValue={game?.description} maxLength={2000} rows={12} /></Field>
        </Card>
      </form>
      {game && dixitDeck && <AdminDixitDeck gameId={game.id} initial={dixitDeck} />}
      {dixitDeck === null && <Card role="alert">Não foi possível carregar o baralho. Atualize a página para tentar novamente.</Card>}
      {game && spyfallLocations && <AdminSpyfallLocations gameId={game.id} initial={spyfallLocations} />}
      {spyfallLocations === null && <Card role="alert">Não foi possível carregar os locais do Spyfall. Atualize a página para tentar novamente.</Card>}
      {game?.moduleId === "codenames" && <Card><WordBank admin /></Card>}
      {game && <AdminGameHistory gameId={game.id} beta={getGameDefinition(game.moduleId ?? game.slug)?.beta} />}
    </div>
    <aside className="grid min-w-0 gap-4 xl:sticky xl:top-[var(--header-height)]" aria-label="Configurações do jogo">
      <Button type="submit" form="game-editor" loading={pending} disabled={pending}>{game ? "Salvar jogo" : "Criar jogo"}</Button>
      {conflict && <Card className="grid gap-3">
        <p role="alert" className="text-sm">{conflict.message}{conflict.deleted && " O cadastro será restaurado como inativo."}</p>
        {conflict.deleted ? <Button variant="secondary" disabled={pending} onClick={async () => {
          setPending(true);
          try {
            const restored = await managementRequest(`/admin/games/${conflict.id}/restore`, gameSchema, "POST", { version: conflict.version });
            toast.success("Jogo restaurado.");
            router.replace(`/admin/jogos/${restored.id}`);
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Não foi possível restaurar o jogo.");
          } finally { setPending(false); }
        }}>Restaurar cadastro</Button> : <Button asChild variant="secondary">
          <Link href={`/admin/jogos/${conflict.id}`}>Abrir cadastro</Link>
        </Button>}
      </Card>}
      <Card className="grid min-w-0 gap-4" inert={pending}>
        <Field className="flex items-center justify-between">Jogo ativo<Switch form="game-editor" name="enabled" defaultChecked={game?.enabled ?? true} /></Field>
        <Field>Endereço do jogo<SlugInput form="game-editor" name="slug" value={customSlug ?? game?.slug ?? autoSlug} onValueChange={value => { setCustomSlug(value); setConflict(null); }} required={!!game || customSlug !== null} maxLength={100} placeholder="meu-jogo" /></Field>
        <Field>Duração padrão (minutos)<Input form="game-editor" name="fallbackDurationMinutes" type="number" min={1} max={10080} step={1} defaultValue={game?.fallbackDurationMinutes ?? ""} placeholder="Sem estimativa" /><span className="text-xs text-muted">Usada quando não há partidas concluídas com duração registrada, oficiais ou de teste.</span></Field>
        <div className="grid gap-2"><p className="text-sm font-semibold">Imagem de capa</p><ImagePicker value={imageUrl} onChange={setImageUrl} label="Imagem de capa" disabled={pending} /></div>
      </Card>
      <SeoEditor variant="card" form="game-editor" value={seo} onChange={setSeo} disabled={pending} />
      {game && <Button variant="outline" size="sm" disabled={pending} onClick={() => setDeleting(true)}>Excluir jogo</Button>}
    </aside>
    <Dialog open={deleting} onOpenChange={open => { if (!pending) setDeleting(open); }}>
      <DialogContent>
        <DialogTitle>Excluir jogo?</DialogTitle>
        <DialogDescription>O jogo será removido do catálogo. O histórico de partidas e a auditoria serão preservados. Salas e partidas em andamento precisam ser encerradas antes.</DialogDescription>
        <div className="flex justify-end gap-3">
          <Button variant="outline" disabled={pending} onClick={() => setDeleting(false)}>Cancelar</Button>
          <Button loading={pending} disabled={pending} onClick={async () => {
            if (!game || pending) return;
            setPending(true);
            try {
              await managementRequest(`/admin/games/${game.id}`, commandResultSchema, "DELETE", { version: game.version });
              toast.success("Jogo excluído."); router.replace("/admin/jogos"); router.refresh();
            } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir o jogo."); }
            finally { setPending(false); }
          }}>Excluir jogo</Button>
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}
