import { useState } from "react";
import { ChevronRight, Folder, FolderOpen, Images } from "lucide-react";
import type { MediaFolder } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function mediaFolderPath(folders: MediaFolder[], id: string | null | undefined) {
  const path: MediaFolder[] = [];
  const seen = new Set<string>();
  let folder = folders.find(folder => folder.id === id);
  while (folder && !seen.has(folder.id)) {
    path.unshift(folder);
    seen.add(folder.id);
    const parentId = folder.parentId;
    folder = folders.find(item => item.id === parentId);
  }
  return path;
}

export function MediaFolders({ folders, location, onSelect, destination = false, excluded = [], rootLabel = "Raiz da biblioteca" }: {
  folders: MediaFolder[];
  location?: string | null;
  onSelect: (id: string | null | undefined) => void;
  destination?: boolean;
  excluded?: string[];
  rootLabel?: string;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const ancestors = new Set(mediaFolderPath(folders, location).map(folder => folder.id));
  const byParent = new Map<string | null, MediaFolder[]>();
  for (const folder of folders) {
    if (excluded.includes(folder.id)) continue;
    const siblings = byParent.get(folder.parentId);
    if (siblings) siblings.push(folder);
    else byParent.set(folder.parentId, [folder]);
  }

  function renderChildren(parentId: string | null) {
    return byParent.get(parentId)?.map(folder => {
      const hasChildren = byParent.has(folder.id);
      const open = expanded[folder.id] ?? ancestors.has(folder.id);
      const Icon = folder.id === location ? FolderOpen : Folder;
      return <li key={folder.id} className="min-w-0">
        <div className="flex min-w-0 items-center gap-0.5">
          {hasChildren ? <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0"
            aria-label={`${open ? "Recolher" : "Expandir"} ${folder.name}`} aria-expanded={open}
            onClick={() => setExpanded(value => ({ ...value, [folder.id]: !open }))}>
            <ChevronRight className={cn("size-3.5", open && "rotate-90")} aria-hidden="true" />
          </Button> : <span className="w-7 shrink-0" />}
          <Button type="button" variant={location === folder.id ? "secondary" : "ghost"} size="sm"
            className="min-w-0 flex-1 justify-start px-2" title={folder.name}
            aria-current={location === folder.id ? "location" : undefined} onClick={() => {
              setExpanded(value => ({ ...value, [folder.id]: true }));
              onSelect(folder.id);
            }}>
            <Icon className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{folder.name}</span>
          </Button>
        </div>
        {open && hasChildren && <ul className="ml-3 border-l border-contrast/10 pl-1">{renderChildren(folder.id)}</ul>}
      </li>;
    });
  }

  return <ul className="grid min-w-0 gap-0.5">
    {!destination && <li><Button type="button" variant={location === undefined ? "secondary" : "ghost"} size="sm" className="w-full justify-start"
      aria-current={location === undefined ? "location" : undefined} onClick={() => onSelect(undefined)}>
      <Images className="size-4" aria-hidden="true" />Todas as imagens
    </Button></li>}
    <li><Button type="button" variant={location === null ? "secondary" : "ghost"} size="sm" className="w-full justify-start"
      aria-current={location === null ? "location" : undefined} onClick={() => onSelect(null)}>
      <Folder className="size-4" aria-hidden="true" />{destination ? rootLabel : "Sem pasta"}
    </Button></li>
    {renderChildren(null)}
  </ul>;
}
