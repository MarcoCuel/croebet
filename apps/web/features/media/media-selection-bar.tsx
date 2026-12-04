import { createPortal } from "react-dom";
import { EllipsisVertical, FolderInput, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function MediaSelectionBar({ label, inDialog, disabled, canMove, onClear, onMove, onDelete, deleteLabel, onAdd, onRename }: {
  label: string;
  inDialog: boolean;
  disabled: boolean;
  canMove: boolean;
  onClear: () => void;
  onMove: () => void;
  onDelete: () => void;
  deleteLabel: string;
  onAdd?: () => void;
  onRename?: () => void;
}) {
  const bar = <div role="group" aria-label="Seleção de mídia" className={cn(
    "left-1/2 z-30 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1 rounded-panel border border-contrast/10 bg-surface p-1.5 pl-3 shadow-lg",
    inDialog ? "absolute bottom-1" : "fixed bottom-[max(1rem,env(safe-area-inset-bottom))]",
  )}>
    <span role="status" className="min-w-0 truncate text-sm font-medium tabular-nums">{label}</span>
    <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label="Limpar seleção" title="Limpar seleção" onClick={onClear}>
      <X className="size-4" aria-hidden="true" />
    </Button>
    <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-contrast/10" />
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" size="icon" className="size-8" disabled={disabled} aria-label="Ações da seleção" title="Ações da seleção">
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end">
        {onAdd && <DropdownMenuItem onSelect={onAdd}><Plus className="size-4" aria-hidden="true" />Adicionar ao baralho</DropdownMenuItem>}
        {onRename && <DropdownMenuItem onSelect={onRename}><Pencil className="size-4" aria-hidden="true" />Renomear pasta</DropdownMenuItem>}
        <DropdownMenuItem disabled={!canMove} onSelect={onMove}><FolderInput className="size-4" aria-hidden="true" />Mover para…</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive" onSelect={onDelete}><Trash2 className="size-4" aria-hidden="true" />{deleteLabel}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;

  return inDialog ? bar : createPortal(bar, document.body);
}
