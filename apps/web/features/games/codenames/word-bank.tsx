"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MoreHorizontal, Plus, SlidersHorizontal, Upload, ThumbsDown, ThumbsUp } from "lucide-react";
import { commandResultSchema, wordBankPageSchema, wordVoteListSchema, type wordAdminInputSchema, type wordSuggestionSchema } from "@croebet/shared";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { ListFilterBar } from "@/components/shared/list-filter-bar";
import { SearchInput } from "@/components/ui/search-input";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { managementRequest } from "@/features/admin/management-api";


const statuses = { pending: "Em votação", approved: "Aprovada", rejected: "Rejeitada", moderated: "Moderada" };
type Bank = ReturnType<typeof wordBankPageSchema.parse>;
type Suggestion = ReturnType<typeof wordSuggestionSchema.parse>;
type AdminInput = ReturnType<typeof wordAdminInputSchema.parse>;
type Confirm = { title: string; description: string; action: () => Promise<void> };

export function WordBank({ admin = false }: { admin?: boolean }) {
  const pageSize = admin ? 30 : 60;
  const path = admin ? "/admin/codenames/words" : "/games/codenames/words";
  const suggestionsPath = admin ? "/admin/codenames/suggestions" : "/games/codenames/suggestions";
  const [data, setData] = useState<Bank | null>(null);
  const [totals, setTotals] = useState<Bank["totals"]>();
  const [tab, setTab] = useState<"words" | "suggestions" | "mine">("words");
  const [status, setStatus] = useState("all");
  const [adminDialog, setAdminDialog] = useState<"import" | "settings" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const inlineInput = useRef<HTMLInputElement>(null);
  const focusEditor = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [voteList, setVoteList] = useState<{ word: string; items: ReturnType<typeof wordVoteListSchema.parse> } | null>(null);

  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ q: query, status, offset: String(offset), mine: tab === "mine" ? "1" : "0" });
      void managementRequest(`${path}?${params}`, wordBankPageSchema)
        .then(value => {
          if (!current) return;
          if (value.totals) setTotals(value.totals);
          setData(previous => offset && previous ? {
            ...value,
            words: [...previous.words, ...value.words.filter(item => !previous.words.some(old => old.id === item.id))],
            suggestions: [...previous.suggestions, ...value.suggestions.filter(item => !previous.suggestions.some(old => old.id === item.id))],
          } : value);
        })
        .catch(reason => { if (current) setError(reason.message); })
        .finally(() => { if (current) setLoading(false); });
    }, 150);
    return () => { current = false; window.clearTimeout(timer); };
  }, [offset, path, query, revision, tab, status]);

  async function mutate(action: () => Promise<unknown>, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); setOffset(0); after?.(); setRevision(value => value + 1); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  const update = (input: AdminInput) => managementRequest(path, commandResultSchema, "PUT", input);
  const changeTab = (next: typeof tab) => {
    if (next === tab && offset === 0) return;
    setTab(next); setStatus("all"); setEditing(null); setOffset(0); setData(null);
  };
  const search = (value: string) => { setQuery(value); setOffset(0); setData(null); };
  const addWord = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get("word"));
    void mutate(() => admin ? update({ type: "import", words: [value] })
      : managementRequest(suggestionsPath, commandResultSchema, "POST", { kind: "add", word: value }), () => {
      form.reset();
      setAdding(false);
      if (!admin) { setQuery(""); changeTab("mine"); }
    });
  };
  const more = tab === "words" ? data?.more : data?.moreSuggestions;
  useEffect(() => {
    const target = sentinel.current;
    if (admin || !target || !more || loading || error || !data) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setOffset(value => value + pageSize);
      }
    }, { rootMargin: "200px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [admin, more, loading, error, data, pageSize]);

  return <section className="grid min-w-0 gap-4" aria-label={admin ? "Gerenciar palavras do Codenames" : "Banco de palavras"}>
    {admin && <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">Palavras</h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!data} onClick={() => setAdminDialog("settings")}><SlidersHorizontal className="size-4" aria-hidden="true" />Critérios</Button>
        <Button variant="secondary" onClick={() => setAdminDialog("import")}><Upload className="size-4" aria-hidden="true" />Importar</Button>
        <Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden="true" />Adicionar palavra</Button>
      </div>
    </div>}
    <ListFilterBar filterLabel="Listagem de palavras" filters={<>
      <Button variant={tab === "words" ? "secondary" : "ghost"} aria-pressed={tab === "words"} aria-label={admin ? "Todas" : "Aprovadas"} onClick={() => changeTab("words")}>{admin ? "Todas" : "Aprovadas"}{totals && <Badge variant="secondary">{totals.words}</Badge>}</Button>
      <Button variant={tab === "suggestions" ? "secondary" : "ghost"} aria-pressed={tab === "suggestions"} aria-label="Sugestões" onClick={() => changeTab("suggestions")}>Sugestões{totals && <Badge variant="secondary">{totals.suggestions}</Badge>}</Button>
      {!admin && <Button variant={tab === "mine" ? "secondary" : "ghost"} aria-pressed={tab === "mine"} aria-label="Minhas sugestões" onClick={() => changeTab("mine")}>Minhas sugestões{totals && <Badge variant="secondary">{totals.mine}</Badge>}</Button>}
    </>} search={<SearchInput aria-label="Buscar palavras" placeholder="Buscar palavra…" value={query} onChange={event => search(event.target.value)} />}
      action={admin ? <Select aria-label="Filtrar por status" value={status} onChange={event => { setStatus(event.target.value); setOffset(0); setData(null); }}>
        <option value="all">Todos os status</option>
        {tab === "words" ? <><option value="active">Ativas</option><option value="inactive">Desativadas</option></> :
          Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Select> : <Button onClick={() => setAdding(true)} className="bg-none px-3 inset-shadow-none sm:px-4">
        <Plus className="size-4" aria-hidden="true" />{admin ? "Adicionar palavra" : "Sugerir palavra"}
      </Button>} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!data && !error && <p role="status" className="text-sm text-muted">Carregando palavras…</p>}
    {data && tab === "words" && <ul aria-label="Palavras do banco" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {data.words.map(item => <li key={item.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-contrast/8 bg-surface px-3 py-1">
        {admin && editing === item.id ? <form className="min-w-0 flex-1" onSubmit={event => {
            event.preventDefault();
            const word = String(new FormData(event.currentTarget).get("word"));
            void mutate(() => update({ type: "edit", id: item.id, word, active: item.active }), () => setEditing(null));
          }}>
            <Input ref={inlineInput} autoFocus aria-label={`Editar ${item.word}`} name="word" defaultValue={item.word} maxLength={28} required disabled={busy}
              onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setEditing(null); } }} />
          </form> : <span className={`min-w-0 flex-1 wrap-anywhere text-sm ${item.active ? "" : "line-through opacity-50"}`}>{item.word}</span>}
          <DropdownMenu><DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" aria-label={`Ações de ${item.word}`} disabled={busy}><MoreHorizontal className="size-4" aria-hidden="true" /></Button>
          </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={event => { if (focusEditor.current) { event.preventDefault(); inlineInput.current?.focus(); focusEditor.current = false; } }}>
              {admin ? <><DropdownMenuItem onSelect={() => { focusEditor.current = true; setEditing(item.id); }}>Editar</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => {
                if (!item.active) { void mutate(() => update({ type: "edit", id: item.id, word: item.word, active: true })); return; }
                setConfirm({ title: `Desativar “${item.word}”?`, description: "A palavra sai do sorteio dos próximos tabuleiros.", action: () => mutate(() => update({ type: "edit", id: item.id, word: item.word, active: false }), () => setConfirm(null)) });
              }}>{item.active ? "Desativar" : "Ativar"}</DropdownMenuItem></> : <DropdownMenuItem onSelect={() => setConfirm({
                title: `Sugerir a remoção de “${item.word}”?`, description: "A comunidade poderá votar na sua sugestão.",
                action: () => mutate(() => managementRequest(suggestionsPath, commandResultSchema, "POST", { kind: "remove", wordId: item.id }),
                  () => { setConfirm(null); setQuery(""); changeTab("mine"); }),
              })}>Sugerir remoção</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>

      </li>)}
      {!data.words.length && <li className="col-span-full"><EmptyState title="Nenhuma palavra encontrada." /></li>}
    </ul>}
    {data && tab !== "words" && <ul aria-label="Sugestões da comunidade" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {data.suggestions.map(item => <li key={item.id} className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-contrast/8 bg-surface p-3">
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm text-muted">{item.kind === "add" ? "Adição" : "Remoção"}</span><Badge variant="secondary">{statuses[item.status]}</Badge>
          </div>
          <strong className="text-center text-lg wrap-anywhere bg-contrast/6 p-2 rounded-xl">{item.word}</strong>
          <div className="flex items-center gap-2 text-xs text-muted"><span>Sugerido por</span><ProfileAvatar profile={{ username: item.author, name: item.authorName ?? item.author ?? "Conta excluída", avatarUrl: item.authorAvatarUrl, equippedHatUrl: item.equippedHatUrl }} size="xs" className="shrink-0" /><span>{item.authorName ?? item.author ?? "Conta excluída"}</span></div>
        </div>
        <VoteRatio positive={item.positive} negative={item.negative} word={item.word} />
        <div className="flex flex-wrap items-center gap-1.5 [&>button]:flex-1">
          {admin ? <>
            <Button variant="secondary" aria-label={`Consultar votos de ${item.word}`} onClick={() => void mutate(async () => {
              const items = await managementRequest(`${suggestionsPath}/${item.id}/votes`, wordVoteListSchema);
              setVoteList({ word: item.word, items });
            })}><ThumbsUp className="size-3.5" />{item.positive}<ThumbsDown className="size-3.5" />{item.negative}</Button>
            {item.status === "pending" && <>
              <Button disabled={busy} onClick={() => void mutate(() => update({ type: "moderate", id: item.id, status: "approved" }))}>Aprovar</Button>
              <Button variant="outline" disabled={busy} onClick={() => void mutate(() => update({ type: "moderate", id: item.id, status: "rejected" }))}>Rejeitar</Button>
            </>}
            {item.status !== "moderated" && <Button variant="ghost" disabled={busy} onClick={() => setConfirm({
              title: `Moderar “${item.word}”?`, description: "A sugestão ficará visível apenas para seu autor e para a administração.",
              action: () => mutate(() => update({ type: "moderate", id: item.id, status: "moderated" }), () => setConfirm(null)),
            })}>Moderar</Button>}
          </> : <Votes item={item} busy={busy} onVote={vote => void mutate(() =>
            managementRequest(`${suggestionsPath}/${item.id}/vote`, commandResultSchema, "PUT", { vote: item.vote === vote ? 0 : vote }))} />}
        </div>
      </li>)}
      {!data.suggestions.length && <li className="col-span-full"><EmptyState title="Nenhuma sugestão encontrada." /></li>}
    </ul>}
    <div ref={sentinel} className="flex justify-center">
      {loading && data && <p role="status" className="text-sm text-muted">Carregando mais palavras…</p>}
      {error && <Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tentar novamente</Button>}
      {more && !loading && !error && <Button variant="ghost" onClick={() => setOffset(value => value + pageSize)}>Carregar mais</Button>}
    </div>
    {admin && <><Dialog open={adminDialog === "import"} onOpenChange={open => { if (!open && !busy) setAdminDialog(null); }}>
      <DialogContent><DialogTitle>Importar palavras</DialogTitle><DialogDescription>Insira uma palavra por linha.</DialogDescription>

        <form className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const words = String(new FormData(form).get("bulk")).split(/[\n,;]+/).map(word => word.trim()).filter(Boolean);
          void mutate(() => update({ type: "import", words }), () => { form.reset(); setAdminDialog(null); });
        }}>
          <Field>Importar palavras<Textarea name="bulk" placeholder="Uma palavra por linha" rows={3} maxLength={33000} required /></Field>
          <Button type="submit" variant="secondary" className="justify-self-start" disabled={busy}>Importar palavras</Button>
        </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent></Dialog>
      <Dialog open={adminDialog === "settings"} onOpenChange={open => { if (!open && !busy) setAdminDialog(null); }}>
      <DialogContent><DialogTitle>Critérios de aprovação</DialogTitle><DialogDescription>Defina os critérios de aprovação das sugestões.</DialogDescription>
      {data && <>
        <form key={`${data.settings.minimumVotes}:${data.settings.approvalPercent}`} className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void mutate(() => update({ type: "settings", settings: { minimumVotes: Number(values.get("votes")), approvalPercent: Number(values.get("percent")) } }), () => setAdminDialog(null));
        }}>
          <div className="grid grid-cols-2 gap-3">
            <Field>Votos mínimos<Input type="number" name="votes" min={1} max={10000} defaultValue={data.settings.minimumVotes} required /></Field>
            <Field>Aprovação (%)<Input type="number" name="percent" min={50} max={100} defaultValue={data.settings.approvalPercent} required /></Field>
          </div>
          <Button type="submit" variant="secondary" className="justify-self-start" disabled={busy}>Salvar critérios</Button>
        </form>
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent></Dialog></>}

    <Dialog open={adding} onOpenChange={open => { if (!busy) setAdding(open); }}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>{admin ? "Adicionar palavra" : "Sugerir palavra"}</DialogTitle>
        <form onSubmit={addWord} className="grid gap-4" aria-label={admin ? "Adicionar palavra" : "Sugerir palavra"}>
          <Field>Nova palavra<Input name="word" placeholder="Nova palavra" maxLength={28} required /></Field>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button disabled={busy} type="submit">{admin ? "Adicionar" : "Sugerir"}</Button>
        </form>
      </DialogContent>
    </Dialog>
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
          {!voteList.items.length && <li><EmptyState title="Nenhum voto registrado." /></li>}
        </ul></DialogContent>}
    </Dialog>
  </section>;
}

function Votes({ item, busy, onVote }: { item: Suggestion; busy: boolean; onVote: (vote: -1 | 1) => void }) {
  return <>
    <Button variant="secondary" className={item.vote === -1 ? "bg-contrast/12 hover:bg-contrast/12" : "bg-tertiary text-tertiary-foreground hover:bg-tertiary/90"} aria-pressed={item.vote === 1}
      aria-label={`A favor de ${item.word} · ${item.positive} votos`} disabled={busy || item.status !== "pending"} onClick={() => onVote(1)}>
      <ThumbsUp className="size-3.5" />{item.positive}
    </Button>
    <Button variant="secondary" className={item.vote === 1 ? "bg-contrast/12 hover:bg-contrast/12" : "bg-brand text-white hover:bg-brand/90"} aria-pressed={item.vote === -1}
      aria-label={`Contra ${item.word} · ${item.negative} votos`} disabled={busy || item.status !== "pending"} onClick={() => onVote(-1)}>
      <ThumbsDown className="size-3.5" />{item.negative}
    </Button>
  </>;
}

function VoteRatio({ positive, negative, word }: { positive: number; negative: number; word: string }) {
  const total = positive + negative;
  const percent = total ? positive / total * 100 : 0;
  return <div role="meter" aria-label={`Proporção dos votos de ${word}`} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={percent} aria-valuetext={total ? `${positive} a favor e ${negative} contra` : "Nenhum voto"}
    className="my-1 flex h-1 overflow-hidden rounded-full bg-contrast/8">
    {total > 0 && <>
      <span className="bg-tertiary" style={{ width: `${percent}%` }} />
      <span className="flex-1 bg-brand" />
    </>}
  </div>;
}
