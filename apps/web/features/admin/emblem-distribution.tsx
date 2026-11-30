"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { auditPageSchema, adminUsersSchema, commandResultSchema, revokeAwardSchema, distributeEmblemSchema, emblemDistributionSchema, emblemRecipientsSchema, type AdminUser, type Emblem, type EmblemRecipientPage, type EmblemDistributionInput } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Switch } from "@/components/ui/switch";
import { adminDate, AuditHistory } from "./management-shared";
import { managementRequest } from "./management-api";

type Recipients = EmblemRecipientPage;
type Distribution = EmblemDistributionInput;
const sources = { manual: "Manual", coupon: "Cupom", couponHistory: "Resgate anterior", presence: "Presença", progress: "Progresso" };

export function EmblemDistribution({ id, emblem }: { id: string; emblem?: Emblem }) {
  const router = useRouter();
  const [recipient, setRecipient] = useState<Recipients["items"][number] | null>(null);
  const [revocationReason, setRevocationReason] = useState("");
  const [preview, setPreview] = useState<Recipients | null>(null);
  const [audit, setAudit] = useState<ReturnType<typeof auditPageSchema.parse> | null>(null);
  const [history, setHistory] = useState<Recipients | null>(null);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selected, setSelected] = useState<AdminUser[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/admin/${emblem ? "emblems" : "achievements"}/${id}`;
  const visibleUsers = [...selected, ...users.filter(user => !selected.some(item => item.id === user.id))];

  async function loadRecipients(mode: "coupon" | "history", previous: Recipients | null = null) {
    const params = new URLSearchParams({ offset: String(previous?.items.length ?? 0) });
    if (emblem) params.set("mode", mode);
    if (previous && mode === "coupon") params.set("before", previous.before);
    const result = await managementRequest(`${path}/recipients?${params}`, emblemRecipientsSchema);
    (mode === "coupon" ? setPreview : setHistory)({ ...result, items: [...previous?.items ?? [], ...result.items] });
  }

  async function loadHistory() {
    await Promise.all([
      loadRecipients("history"),
      managementRequest(`/admin/audit/${id}`, auditPageSchema).then(setAudit),
    ]);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível concluir a operação."); }
    finally { setBusy(false); }
  }

  async function distribute(input: Distribution) {
    const result = await managementRequest(`${path}/distribute`, emblemDistributionSchema, "POST", distributeEmblemSchema.parse(input));
    toast.success(result.granted ? `Distribuição concluída: ${result.granted} conta(s).` : "Nenhuma nova concessão.");
    if (input.type === "manual") { setSelected([]); setReason(""); }
    setPreview(null);
    await loadHistory();
  }

  async function revoke(userId: string) {
    const input = revokeAwardSchema.parse({ userId, reason: revocationReason });
    await managementRequest(`${path}/revoke`, commandResultSchema, "POST", input);
    setRecipient(null);
    setPreview(null);
    router.refresh();
    toast.success("Conquista revogada.");
    setHistory(null);
    await loadHistory();
  }

  return <div className="grid gap-4">
    {emblem?.couponId && !emblem.archivedAt && <Card className="grid gap-3">
      <h2 className="font-semibold">Resgates anteriores</h2>
      <Button variant="secondary" className="justify-self-start" disabled={busy} onClick={() => void run(() => loadRecipients("coupon"))}>Prévia da distribuição</Button>
      {preview && <div className="grid gap-3">
        <p role="status" className="text-sm">{preview.pending} a receber · {preview.total - preview.pending} já receberam</p>
        <RecipientList data={preview} />
        <div className="flex flex-wrap gap-2">
          {preview.hasMore && <Button variant="secondary" disabled={busy} onClick={() => void run(() => loadRecipients("coupon", preview))}>Mostrar mais destinatários</Button>}
          <Button disabled={busy || !emblem.active || !preview.pending} onClick={() => void run(() =>
            distribute({ type: "couponHistory", version: emblem.version, before: preview.before }))}>Confirmar distribuição retroativa</Button>
        </div>
      </div>}
    </Card>}
    {emblem && !emblem.archivedAt && <Card className="grid gap-4">
      <h2 className="font-semibold">Distribuição manual</h2>
      {!emblem.active && <p className="text-sm text-muted">Ative o emblema para distribuir.</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const result = await managementRequest(`/admin/users?${new URLSearchParams({ q: query, status: "active", limit: "40" })}`, adminUsersSchema);
          setUsers(result.items);
        });
      }}>
        <Field className="min-w-32 flex-1">Usuário<SearchInput value={query} onChange={event => setQuery(event.target.value)} maxLength={80} placeholder="Nome ou usuário" /></Field>
        <Button type="submit" variant="secondary" disabled={busy}>Buscar usuários</Button>
      </form>
      {visibleUsers.length > 0 && <ul className="max-h-60 divide-y divide-contrast/6 overflow-y-auto">
        {visibleUsers.map(user => {
          const checked = selected.some(item => item.id === user.id);
          return <li key={user.id}><Field className="flex items-center justify-between gap-2 py-2">
            <span>{user.displayName} <span className="text-muted">@{user.username}</span></span>
            <Switch checked={checked} disabled={busy || (!checked && selected.length === 100)} onCheckedChange={value => setSelected(items => value ? [...items, user] : items.filter(item => item.id !== user.id))} />
          </Field></li>;
        })}
      </ul>}
      <Field>Motivo<Input value={reason} maxLength={256} onChange={event => setReason(event.target.value)} disabled={busy} /></Field>
      <Button className="justify-self-start" disabled={busy || !emblem.active || !selected.length || !reason.trim()}
        onClick={() => void run(() => distribute({ type: "manual", ids: selected.map(user => user.id), reason }))}>Distribuir a {selected.length} conta(s)</Button>
    </Card>}
    <Card className="grid gap-3">
      <h2 className="font-semibold">Quem recebeu</h2>
      <Button variant="secondary" className="justify-self-start" disabled={busy} onClick={() => void run(loadHistory)}>Consultar histórico</Button>
      {history && <RecipientList data={history} disabled={busy} onRevoke={item => {
        setRevocationReason("");
        setRecipient(item);
      }} />}
      {history?.hasMore && <Button variant="secondary" className="justify-self-start" disabled={busy} onClick={() => void run(() => loadRecipients("history", history))}>Mostrar mais concessões</Button>}
    </Card>
    <Dialog open={recipient !== null} onOpenChange={open => { if (!open && !busy) setRecipient(null); }}>
      <DialogContent>
        <DialogTitle>Revogar conquista?</DialogTitle>
        <DialogDescription>A conquista sairá da coleção e dos destaques de @{recipient?.username}. O motivo e a concessão original ficarão na auditoria.</DialogDescription>
        <form className="mt-4 grid gap-4" onSubmit={event => {
          event.preventDefault();
          if (recipient && !busy) void run(() => revoke(recipient.id));
        }}>
          <Field>Motivo da revogação<Input required maxLength={256} value={revocationReason}
            onChange={event => setRevocationReason(event.target.value)} disabled={busy} /></Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setRecipient(null)}>Cancelar</Button>
            <Button type="submit" variant="destructive" loading={busy} disabled={!revocationReason.trim()}>Confirmar revogação</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {audit && <AuditHistory key={audit.items[0]?.id} targetId={id} initial={audit} />}
  </div>;
}

function RecipientList({ data, disabled, onRevoke }: {
  data: Recipients; disabled?: boolean; onRevoke?: (item: Recipients["items"][number]) => void;
}) {
  if (!data.items.length) return <p className="text-sm text-muted">Nenhuma conta encontrada.</p>;
  return <ul aria-label="Destinatários" className="max-h-56 divide-y divide-contrast/6 overflow-y-auto">
    {data.items.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <span>@{item.username}</span>
      <span className="ml-auto text-muted">{item.earnedAt && item.source ? `${sources[item.source]} · ${adminDate(item.earnedAt)}` : "A receber"}</span>
      {onRevoke && item.earnedAt && <Button variant="outline" size="sm" disabled={disabled} aria-label={`Revogar de @${item.username}`}
        onClick={() => onRevoke(item)}>Revogar</Button>}
    </li>)}
  </ul>;
}
