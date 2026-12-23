
"use client";

import { useState, type ReactElement } from "react";
import { Check, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  commandResultSchema,
  showcaseSchema,
  type EmblemCollectionData,
  type EarnedEmblem,
} from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { managementRequest } from "@/features/admin/management-api";
import { cn } from "@/lib/utils";
import { EmblemArt, EmblemDetails } from "./emblem-art";

export function EmblemCollection({
  data,
}: {
  data: EmblemCollectionData;
}) {
  const [items, setItems] = useState(data.items);
  const [selected, setSelected] = useState(data.showcase);
  const [saved, setSaved] = useState(data.showcase);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const dirty = selected.join() !== saved.join();
  const newItems = items.filter((item) => item.isNew);

  function move(index: number, offset: number) {
    setSelected((current) => {
      const target = index + offset;

      if (target < 0 || target >= current.length) {
        return current;
      }

      const next = [...current];

      [next[index], next[target]] = [
        next[target],
        next[index],
      ];

      return next;
    });
  }

  function cancel() {
    setSelected(saved);
    setEditing(false);
  }

  async function save() {
    if (!dirty) {
      setEditing(false);
      return;
    }

    setBusy(true);

    try {
      const result = await managementRequest(
        "/me/emblems/showcase",
        showcaseSchema,
        "PATCH",
        { ids: selected },
      );

      setSelected(result.ids);
      setSaved(result.ids);
      setEditing(false);

      toast.success("Destaques do perfil salvos.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar os destaques.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function markSeen() {
    const through = newItems.reduce(
      (latest, item) =>
        item.earnedAt > latest ? item.earnedAt : latest,
      "",
    );

    if (!through) return;

    setBusy(true);

    try {
      await managementRequest(
        "/me/emblems/seen",
        commandResultSchema,
        "PATCH",
        { through },
      );

      setItems((current) =>
        current.map((item) =>
          item.earnedAt <= through
            ? { ...item, isNew: false }
            : item,
        ),
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível marcar os emblemas como vistos.",
      );
    } finally {
      setBusy(false);
    }
  }

  function toggle(emblem: EarnedEmblem) {
    if (selected.includes(emblem.id)) {
      setSelected((ids) =>
        ids.filter((id) => id !== emblem.id),
      );
    } else if (selected.length < 5) {
      setSelected((ids) => [...ids, emblem.id]);
    } else {
      toast.info("Você pode destacar até cinco emblemas.");
    }
  }

  return (
    <Card className="grid gap-5">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <h3 className="text-sm font-medium">
              Destaques do perfil
            </h3>

            <p className="text-xs text-muted">
              {selected.length} de 5 emblemas
            </p>
          </div>

          {editing ? (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={cancel}
              >
                Cancelar
              </Button>

              <Button
                size="sm"
                variant="tertiary"
                disabled={busy}
                onClick={() => void save()}
              >
                Salvar
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || !items.length}
              onClick={() => setEditing(true)}
            >
              <Pencil className="size-3.5" />
              Editar
            </Button>
          )}
        </div>

        <ol
          aria-label="Destaques do perfil"
          className="grid max-w-lg grid-cols-5 gap-2"
        >
          {Array.from({ length: 5 }, (_, index) => {
            const id = selected[index];
            const emblem = items.find(
              (item) => item.id === id,
            );

            return (
              <li
                key={id ?? `empty-${index}`}
                className="min-w-0"
              >
                {emblem ? (
                  editing ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size={null}
                          variant="flat"
                          className="aspect-square w-full bg-contrast/6"
                          aria-label={`Editar ${emblem.name}`}
                          disabled={busy}
                        >
                          <EmblemArt
                            emblem={emblem}
                            className="size-full max-w-20"
                          />
                        </Button>
                      </DropdownMenuTrigger>

                      <DropdownMenuContent align="start">
                        <DropdownMenuItem
                          disabled={index === 0}
                          onSelect={() => move(index, -1)}
                        >
                          Mover à esquerda
                        </DropdownMenuItem>

                        <DropdownMenuItem
                          disabled={
                            index === selected.length - 1
                          }
                          onSelect={() => move(index, 1)}
                        >
                          Mover à direita
                        </DropdownMenuItem>

                        <DropdownMenuItem
                          onSelect={() => toggle(emblem)}
                        >
                          Remover destaque
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <EmblemTooltip emblem={emblem}>
                      <Button
                        aria-label={emblem.name}
                        className="aspect-square h-auto bg-contrast/6"
                      >
                        <EmblemArt
                          emblem={emblem}
                          className="size-full max-w-20"
                        />
                      </Button>
                    </EmblemTooltip>
                  )
                ) : (
                  <Button
                    size={null}
                    variant="flat"
                    disabled={busy || !items.length}
                    aria-label="Adicionar destaque"
                    onClick={() => setEditing(true)}
                    className="aspect-square w-full rounded-panel border border-dashed border-contrast/12"
                  >
                    <Plus className="size-5 text-muted" />
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid gap-3 border-t border-contrast/6 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid gap-1">
            <h3 className="text-sm font-medium">
              Emblemas
            </h3>

            {editing && (
              <p className="text-xs text-muted">
                Selecione até cinco emblemas para destacar.
              </p>
            )}
          </div>

          {newItems.length > 0 && !editing && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void markSeen()}
            >
              Marcar como vistos
            </Button>
          )}
        </div>

        {items.length > 0 ? (
          <ul
            aria-label="Emblemas da coleção"
            className="flex flex-wrap gap-2"
          >
            {items.map((emblem) => {
              const active = selected.includes(emblem.id);

              return (
                <li key={emblem.id}>
                  <EmblemTooltip emblem={emblem}>
                    <Button
                      size={null}
                      variant="flat"
                      className={cn(
                        "relative rounded-panel border border-transparent",
                        editing &&
                          active &&
                          "border-foreground/40 bg-contrast/6",
                      )}
                      aria-label={
                        editing
                          ? `Destacar ${emblem.name}`
                          : emblem.name
                      }
                      aria-pressed={
                        editing ? active : undefined
                      }
                      disabled={busy}
                      onClick={
                        editing
                          ? () => toggle(emblem)
                          : undefined
                      }
                    >
                      <EmblemArt emblem={emblem} />

                      {editing && active ? (
                        <span className="absolute right-0 bottom-0 grid size-5 place-items-center rounded-full bg-tertiary text-tertiary-foreground">
                          <Check className="size-3" />
                        </span>
                      ) : emblem.isNew ? (
                        <span
                          className="absolute top-1 right-1 size-1.5 rounded-full bg-foreground"
                          aria-hidden="true"
                        />
                      ) : null}
                    </Button>
                  </EmblemTooltip>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            Você ainda não conquistou nenhum emblema.
          </p>
        )}
      </div>
    </Card>
  );
}

function EmblemTooltip({
  emblem,
  children,
}: {
  emblem: EarnedEmblem;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {children}
      </TooltipTrigger>

      <TooltipContent>
        <EmblemDetails emblem={emblem} />

        {emblem.isNew && (
          <p className="mt-1 text-muted">Novo</p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
