"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { commandResultSchema, wordBankPageSchema, wordVoteListSchema, type wordAdminInputSchema, type wordSuggestionSchema } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { managementRequest } from "@/features/admin/management-api";

const pageSize = 30;
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const statuses = { pending: "Em votação", approved: "Aprovada", rejected: "Rejeitada", moderated: "Moderada" };
type Bank = ReturnType<typeof wordBankPageSchema.parse>;
type Suggestion = ReturnType<typeof wordSuggestionSchema.parse>;
type AdminInput = ReturnType<typeof wordAdminInputSchema.parse>;
type Confirm = { title: string; description: string; action: () => Promise<void> };

export function WordBank({ admin = false }: { admin?: boolean }) {
  const path = admin ? "/admin/codenames/words" : "/games/codenames/words";
  const suggestionsPath = admin ? "/admin/codenames/suggestions" : "/games/codenames/suggestions";
  const [data, setData] = useState<Bank | null>(null);
  const [tab, setTab] = useState<"words" | "suggestions" | "mine">("words");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [voteList, setVoteList] = useState<{ word: string; items: ReturnType<typeof wordVoteListSchema.parse> } | null>(null);

  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: query, offset: String(offset), mine: tab === "mine" ? "1" : "0" });
      void managementRequest(`${path}?${params}`, wordBankPageSchema)
        .then(value => { if (current) setData(value); })
        .catch(reason => { if (current) setError(reason.message); });
    }, 150);
    return () => { current = false; window.clearTimeout(timer); };
  }, [offset, path, query, revision, tab]);

  async function mutate(action: () => Promise<unknown>, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); after?.(); setRevision(value => value + 1); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  const update = (input: AdminInput) => managementRequest(path, commandResultSchema, "PUT", input);
  const changeTab = (next: typeof tab) => {
    if (next === tab && offset === 0) return;
    setTab(next); setOffset(0); setData(null);
  };
  const search = (value: string) => { setQuery(value); setOffset(0); };
  const addWord = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get("word"));
    void mutate(() => admin ? update({ type: "import", words: [value] })
      : managementRequest(suggestionsPath, commandResultSchema, "POST", { kind: "add", word: value }), () => {
      form.reset();
      if (!admin) { setQuery(""); changeTab("mine"); }
    });
  };
  const more = tab === "words" ? data?.more : data?.moreSuggestions;
  return <section className="grid min-w-0 gap-4" aria-label={admin ? "Gerenciar palavras do Codenames" : "Banco de palavras"}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      {admin && <h2 className="font-semibold">Palavras do Codenames</h2>}
      <form onSubmit={addWord} className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-md" aria-label={admin ? "Adicionar palavra" : "Sugerir palavra"}>
        <Input aria-label="Nova palavra" name="word" placeholder="Nova palavra" maxLength={28} required />
        <Button disabled={busy} type="submit">{admin ? "Adicionar" : "Sugerir"}</Button>
      </form>
    </div>
    {admin && data && <div className="grid gap-3 lg:grid-cols-2">
      <Card>
        <form className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const words = String(new FormData(form).get("bulk")).split(/[\n,;]+/).map(word => word.trim()).filter(Boolean);
          void mutate(() => update({ type: "import", words }), () => form.reset());
        }}>
          <Field>Importar palavras<Textarea name="bulk" placeholder="Uma palavra por linha" rows={3} maxLength={33000} required /></Field>
          <Button type="submit" size="sm" variant="secondary" className="justify-self-start" disabled={busy}>Importar</Button>
        </form>
      </Card>
      <Card>
        <form key={`${data.settings.minimumVotes}:${data.settings.approvalPercent}`} className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void mutate(() => update({ type: "settings", settings: { minimumVotes: Number(values.get("votes")), approvalPercent: Number(values.get("percent")) } }));
        }}>
          <div className="grid grid-cols-2 gap-3">
            <Field>Votos mínimos<Input type="number" name="votes" min={1} max={10000} defaultValue={data.settings.minimumVotes} required /></Field>
            <Field>Aprovação (%)<Input type="number" name="percent" min={50} max={100} defaultValue={data.settings.approvalPercent} required /></Field>
          </div>
          <Button type="submit" size="sm" variant="secondary" className="justify-self-start" disabled={busy}>Salvar critérios</Button>
        </form>
      </Card>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1" aria-label="Listagem de palavras">
        <Button size="sm" variant={tab === "words" ? "default" : "secondary"} aria-pressed={tab === "words"} onClick={() => changeTab("words")}>{admin ? "Todas as palavras" : "Aprovadas"}</Button>
        <Button size="sm" variant={tab === "suggestions" ? "default" : "secondary"} aria-pressed={tab === "suggestions"} onClick={() => changeTab("suggestions")}>Sugestões</Button>
        {!admin && <Button size="sm" variant={tab === "mine" ? "default" : "secondary"} aria-pressed={tab === "mine"} onClick={() => changeTab("mine")}>Minhas sugestões</Button>}
      </div>
      <Input type="search" aria-label="Buscar palavras" placeholder="Buscar palavra" className="w-full sm:w-48" value={query} onChange={event => search(event.target.value)} />
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!data && !error && <p role="status" className="text-sm text-muted">Carregando palavras…</p>}
    {data && tab === "words" && <ul aria-label="Palavras do banco" className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
      {data.words.map(item => <li key={item.id} className="flex min-w-0 items-center justify-between gap-2 border-b border-contrast/8 py-2.5">
        {admin ? <form className="flex min-w-0 flex-1 gap-1" key={item.word} onSubmit={event => {
          event.preventDefault();
          const word = String(new FormData(event.currentTarget).get("word"));
          void mutate(() => update({ type: "edit", id: item.id, word, active: item.active }));
        }}>
          <Input aria-label={`Editar ${item.word}`} name="word" defaultValue={item.word} className="min-w-0" maxLength={28} required />
          <Button type="submit" size="sm" variant="ghost" disabled={busy}>Salvar</Button>
        </form> : <span className="min-w-0 wrap-anywhere">{item.word}</span>}
        {admin ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => {
          if (!item.active) { void mutate(() => update({ type: "edit", id: item.id, word: item.word, active: true })); return; }
          setConfirm({ title: `Desativar “${item.word}”?`, description: "A palavra sai do sorteio dos próximos tabuleiros.", action: () => mutate(() => update({ type: "edit", id: item.id, word: item.word, active: false }), () => setConfirm(null)) });
        }}>{item.active ? "Desativar" : "Reativar"}</Button>
          : <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
            title: `Sugerir a remoção de “${item.word}”?`, description: "A comunidade poderá votar na sua sugestão.",
            action: () => mutate(() => managementRequest(suggestionsPath, commandResultSchema, "POST", { kind: "remove", wordId: item.id }),
              () => { setConfirm(null); setQuery(""); changeTab("mine"); }),
          })}>Sugerir remoção</Button>}
      </li>)}
      {!data.words.length && <li className="text-sm text-muted">Nenhuma palavra encontrada.</li>}
    </ul>}
    {data && tab !== "words" && <ul aria-label="Sugestões da comunidade" className="divide-y divide-contrast/8">
      {data.suggestions.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{item.word}</strong><Badge variant="secondary">{item.kind === "add" ? "Adição" : "Remoção"}</Badge><Badge variant="secondary">{statuses[item.status]}</Badge>
          </div>
          <p className="text-xs text-muted">{item.author ?? "Conta excluída"} · {date.format(new Date(item.createdAt))}{item.mine ? " · Sua sugestão" : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {admin ? <>
            <Button size="sm" variant="secondary" aria-label={`Consultar votos de ${item.word}`} onClick={() => void mutate(async () => {
              const items = await managementRequest(`${suggestionsPath}/${item.id}/votes`, wordVoteListSchema);
              setVoteList({ word: item.word, items });
            })}><ThumbsUp className="size-3.5" />{item.positive}<ThumbsDown className="size-3.5" />{item.negative}</Button>
            {item.status === "pending" && <>
              <Button size="sm" disabled={busy} onClick={() => void mutate(() => update({ type: "moderate", id: item.id, status: "approved" }))}>Aprovar</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void mutate(() => update({ type: "moderate", id: item.id, status: "rejected" }))}>Rejeitar</Button>
            </>}
            {item.status !== "moderated" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
              title: `Moderar “${item.word}”?`, description: "A sugestão ficará visível apenas para seu autor e para a administração.",
              action: () => mutate(() => update({ type: "moderate", id: item.id, status: "moderated" }), () => setConfirm(null)),
            })}>Moderar</Button>}
          </> : <Votes item={item} busy={busy} onVote={vote => void mutate(() =>
            managementRequest(`${suggestionsPath}/${item.id}/vote`, commandResultSchema, "PUT", { vote: item.vote === vote ? 0 : vote }))} />}
        </div>
      </li>)}
      {!data.suggestions.length && <li className="text-sm text-muted">Nenhuma sugestão encontrada.</li>}
    </ul>}
    {(offset > 0 || more) && <div className="flex justify-end gap-2">
      <Button size="sm" variant="secondary" disabled={!offset} onClick={() => setOffset(value => value - pageSize)}>Anterior</Button>
      <Button size="sm" variant="secondary" disabled={!more} onClick={() => setOffset(value => value + pageSize)}>Próxima</Button>
    </div>}
    <Dialog open={!!confirm} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}>
      {confirm && <DialogContent footer={<Button disabled={busy} onClick={() => void confirm.action()}>Confirmar</Button>}>
        <DialogTitle>{confirm.title}</DialogTitle><DialogDescription>{confirm.description}</DialogDescription>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>}
    </Dialog>
    <Dialog open={!!voteList} onOpenChange={open => { if (!open) setVoteList(null); }}>
      {voteList && <DialogContent aria-describedby={undefined}><DialogTitle>Votos de {voteList.word}</DialogTitle>
        <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
          {voteList.items.map(item => <li key={item.username}>{item.username} · {item.vote === 1 ? "A favor" : "Contra"}</li>)}
          {!voteList.items.length && <li>Nenhum voto registrado.</li>}
        </ul></DialogContent>}
    </Dialog>
  </section>;
}

function Votes({ item, busy, onVote }: { item: Suggestion; busy: boolean; onVote: (vote: -1 | 1) => void }) {
  return <>
    <Button size="sm" variant={item.vote === 1 ? "default" : "secondary"} aria-pressed={item.vote === 1}
      aria-label={`A favor de ${item.word} · ${item.positive} votos`} disabled={busy || item.status !== "pending"} onClick={() => onVote(1)}>
      <ThumbsUp className="size-3.5" />{item.positive}
    </Button>
    <Button size="sm" variant={item.vote === -1 ? "default" : "secondary"} aria-pressed={item.vote === -1}
      aria-label={`Contra ${item.word} · ${item.negative} votos`} disabled={busy || item.status !== "pending"} onClick={() => onVote(-1)}>
      <ThumbsDown className="size-3.5" />{item.negative}
    </Button>
  </>;
}
