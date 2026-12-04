"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronRight, Ellipsis, Folder, FolderOpen, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import {
  mediaContentTypes, mediaDeleteBatchSize, mediaDeleteResultSchema, mediaFolderDeleteSchema, mediaFolderSchema, mediaFoldersSchema,
  mediaItemSchema, mediaListSchema, mediaMaxBytes, mediaMoveResultSchema, mediaUsagesSchema,
  type MediaFolder, type MediaItem, type MediaUsages,
} from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchInput } from "@/components/ui/search-input";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { managementRequest } from "@/features/admin/management-api";
import { mediaFolderPath } from "./media-folders";
import { MediaFolderDialog, type MediaFolderAction } from "./media-folder-dialog";
import { MediaSelectionBar } from "./media-selection-bar";
import { useMediaDragSelection } from "./use-media-drag-selection";

export function MediaPreview({ url, name, className = "aspect-square w-full" }: { url: string; name: string; className?: string }) {
  return <div className={`relative overflow-hidden rounded-panel bg-contrast/3 ${className}`}>
    <Image src={url} alt={name} fill sizes="(max-width: 640px) 50vw, 25vw" unoptimized draggable={false} className="pointer-events-none select-none object-contain" />
  </div>;
}

type UploadStatus = { name: string; status: "waiting" | "uploading" | "done" | "failed"; error?: string };
type UsageResult = { key: string; items: MediaUsages; error?: boolean };
const firstPage = { offset: 0 };
type MediaList = {
  key: string;
  page: typeof firstPage;
  items: MediaItem[];
  nextOffset: number;
  hasMore: boolean;
  error?: string;
};
const uploadLabels = { waiting: "Na fila", uploading: "Enviando…", done: "Enviada", failed: "Falhou" };

type FolderLocation = string | null | undefined;

export function MediaBrowser({ onSelect, onSelectMany, onDelete, folderNavigation }: {
  onSelect?: (item: MediaItem) => void;
  onSelectMany?: (items: MediaItem[]) => void;
  onDelete?: (ids: string[]) => void;
  folderNavigation?: { location: FolderLocation; onChange: (location: FolderLocation) => void };
}) {
  const selecting = !!(onSelect || onSelectMany);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadOverlay = useRef<HTMLDivElement>(null);
  const loadMoreButton = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const selectionAnchor = useRef<{ itemId: string; listKey: string } | null>(null);
  const [folders, setFolders] = useState<MediaFolder[] | null>(null);
  const [folderError, setFolderError] = useState(false);
  const [folderReload, setFolderReload] = useState(0);
  const [lastLocation, setLastLocation] = useState<FolderLocation>(folderNavigation?.location);
  const [folderAction, setFolderAction] = useState<MediaFolderAction | null>(null);
  const [q, setQ] = useState("");
  const [searchAll, setSearchAll] = useState(false);
  const [page, setPage] = useState(firstPage);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<MediaList | null>(null);
  const [selected, setSelected] = useState<MediaItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [dragSelection, setDragSelection] = useState<"with-details" | "without-details" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus[]>([]);
  const [usages, setUsages] = useState<UsageResult | null>(null);
  const [retryUsages, setRetryUsages] = useState(0);
  const requestedLocation = folderNavigation ? folderNavigation.location : lastLocation;
  const missingFolder = !!requestedLocation && !!folders && !folders.some(folder => folder.id === requestedLocation);
  const location = missingFolder ? undefined : requestedLocation;
  const activeItem = selected.length === 1 ? selected[0] : undefined;
  const selectedFolder = folders?.find(folder => folder.id === selectedFolderId);
  const currentFolder = folders?.find(folder => folder.id === location);
  const path = mediaFolderPath(folders ?? [], location);
  const visibleFolders = !q.trim() && location !== null ? (folders ?? []).filter(folder => folder.parentId === (location ?? null)) : [];
  const requestQuery = new URLSearchParams({ q });
  if (location !== undefined && !(q.trim() && searchAll)) requestQuery.set("folder", location ?? "unfiled");
  const requestPath = `/admin/media?${requestQuery}`;
  const requestKey = `${requestPath}:${refresh}`;
  const activeData = data?.key === requestKey ? data : null;
  const loadingMore = !!activeData && activeData.page !== page;
  const usageIds = (confirm ? selected : activeItem && !selecting ? [activeItem] : []).map(item => item.id).join(",");
  const usageKey = `${usageIds}:${retryUsages}`;
  const usageData = usages?.key === usageKey ? usages : null;
  const busy = pending || uploading;
  const bulkSelection = selected.length > 1;
  const showDetails = !!activeItem && dragSelection !== "without-details";
  const showSelectionBar = (bulkSelection || !!selectedFolder) && !dragSelection;

  function selectItems(items: MediaItem[]) {
    setSelectedFolderId(null);
    setSelected(items);
    setTitle(items.length === 1 ? items[0].title : "");
    setDescription(items.length === 1 ? items[0].description : "");
    setConfirm(false);
  }

  function clearSelection() {
    selectionAnchor.current = null;
    selectItems([]);
  }

  function moveSelection() {
    const folderId = selected[0].folderId ?? null;
    setFolderAction({
      type: "move-images", count: selected.length,
      folderId: selected.every(item => (item.folderId ?? null) === folderId) ? folderId : location ?? null,
    });
  }

  function toggleImage(item: MediaItem, checked: boolean, extend: boolean) {
    if (onSelect) {
      selectItems(checked ? [item] : []);
      return;
    }
    const visible = activeData?.items ?? [];
    const anchor = selectionAnchor.current;
    const start = extend && anchor?.listKey === requestKey ? visible.findIndex(value => value.id === anchor.itemId) : -1;
    const end = visible.findIndex(value => value.id === item.id);
    const range = start >= 0 && end >= 0 ? visible.slice(Math.min(start, end), Math.max(start, end) + 1) : [item];
    const ids = new Set((checked ? selected : range).map(value => value.id));
    selectItems(checked ? [...selected, ...range.filter(value => !ids.has(value.id))] : selected.filter(value => !ids.has(value.id)));
    selectionAnchor.current = { itemId: item.id, listKey: requestKey };
  }

  const gallery = useMediaDragSelection(!onSelect && !busy && !confirm && !folderAction, selecting, ids => {
    const added = (activeData?.items ?? []).filter(item => ids.includes(item.id));
    setSelectedFolderId(null);
    setSelected(items => [...items, ...added.filter(item => !items.some(selected => selected.id === item.id))]);
    selectionAnchor.current = { itemId: ids[ids.length - 1], listKey: requestKey };
    if (selected.length === 0 && added.length === 1) {
      setTitle(added[0].title);
      setDescription(added[0].description);
    }
  }, active => setDragSelection(!active ? null : activeItem ? "with-details" : "without-details"));

  function resetList() {
    setPage(firstPage);
    setRefresh(value => value + 1);
  }

  function navigate(next?: string | null) {
    if (busy) return;
    selectionAnchor.current = null;
    if (folderNavigation && next !== requestedLocation) {
      folderNavigation.onChange(next);
      return;
    }
    setLastLocation(next);
    resetFolderView();
    if (onSelect) selectItems([]);
    if (selecting) gallery.current?.scrollTo(0, 0);
  }

  function resetFolderView() {
    resetList();
    setQ("");
    setSearchAll(false);
    setFolderAction(null);
    setConfirm(false);
  }

  if (folderNavigation && requestedLocation !== lastLocation) {
    setLastLocation(requestedLocation);
    resetFolderView();
  }

  useLayoutEffect(() => {
    const overlay = uploadOverlay.current;
    const library = overlay?.parentElement;
    if (!draggingFiles || !overlay || !library) return;
    const topbar = selecting ? null : document.querySelector(".topbar");

    const fitToViewport = () => {
      const bounds = library.getBoundingClientRect();
      const top = Math.max(bounds.top, topbar?.getBoundingClientRect().bottom ?? 0);
      const bottom = Math.min(bounds.bottom, window.innerHeight);
      overlay.style.top = `${top - bounds.top}px`;
      overlay.style.height = `${Math.max(0, bottom - top)}px`;
    };

    fitToViewport();
    const observer = new ResizeObserver(fitToViewport);
    observer.observe(library);
    window.addEventListener("scroll", fitToViewport, { capture: true, passive: true });
    window.addEventListener("resize", fitToViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", fitToViewport, true);
      window.removeEventListener("resize", fitToViewport);
    };
  }, [draggingFiles, selecting]);

  useEffect(() => {
    let active = true;
    managementRequest("/admin/media/folders", mediaFoldersSchema)
      .then(result => { if (active) { setFolders(result); setFolderError(false); } })
      .catch(() => { if (active) setFolderError(true); });
    return () => { active = false; };
  }, [folderReload]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      managementRequest(`${requestPath}&offset=${page.offset}`, mediaListSchema)
        .then(result => {
          if (!active) return;
          setData(current => {
            const previous = page.offset > 0 && current?.key === requestKey ? current.items : [];
            const ids = new Set(previous.map(item => item.id));
            return {
              key: requestKey,
              page,
              items: [...previous, ...result.items.filter(item => !ids.has(item.id))],
              nextOffset: page.offset + result.items.length,
              hasMore: result.hasMore,
            };
          });
        })
        .catch(error => {
          if (!active) return;
          const message = error instanceof Error ? error.message : "Não foi possível carregar as imagens.";
          setData(current => page.offset > 0 && current?.key === requestKey
            ? { ...current, page, error: message }
            : { key: requestKey, page, items: [], nextOffset: 0, hasMore: false, error: message });
        });
    }, page.offset === 0 ? 180 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [page, requestKey, requestPath]);

  const loadMore = useCallback(() => {
    if (!activeData?.hasMore || loadingMore || busy) return;
    setPage(current => current === page ? { offset: activeData.nextOffset } : current);
  }, [activeData, busy, loadingMore, page]);

  useEffect(() => {
    const button = loadMoreButton.current;
    if (!button || !activeData?.hasMore || activeData.error || loadingMore || busy || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadMore();
    }, { root: selecting ? gallery.current : null, rootMargin: "0px 0px 320px 0px" });
    observer.observe(button);
    return () => observer.disconnect();
  }, [activeData, busy, gallery, loadMore, loadingMore, selecting]);

  useEffect(() => {
    if (!usageIds) return;
    let active = true;
    const ids = usageIds.split(",");
    const requests: Promise<MediaUsages>[] = [];
    for (let start = 0; start < ids.length; start += 100) {
      requests.push(managementRequest(`/admin/media/usages?ids=${ids.slice(start, start + 100).join(",")}`, mediaUsagesSchema));
    }
    Promise.all(requests)
      .then(result => { if (active) setUsages({ key: usageKey, items: result.flat() }); })
      .catch(() => { if (active) setUsages({ key: usageKey, items: [], error: true }); });
    return () => { active = false; };
  }, [usageIds, usageKey]);

  async function submitFolder(name: string, parentId: string | null) {
    if (!folderAction || folderAction.type === "browse") return;
    if (folderAction.type === "move-images") {
      const { ids } = await managementRequest("/admin/media/location", mediaMoveResultSchema, "PATCH", {
        ids: selected.map(item => item.id), folderId: parentId,
      });
      selectItems(selected.map(item => ids.includes(item.id) ? { ...item, folderId: parentId } : item));
      resetList();
      toast.success(ids.length === 1 ? "Imagem movida." : "Imagens movidas.");
    } else if (folderAction.type === "delete") {
      const { folder } = folderAction;
      const result = await managementRequest(`/admin/media/folders/${folder.id}`, mediaFolderDeleteSchema, "DELETE");
      setFolders(items => items?.filter(item => item.id !== folder.id)
        .map(item => item.parentId === folder.id ? { ...item, parentId: result.parentId } : item) ?? null);
      if (selected.length) selectItems(selected.map(item => item.folderId === folder.id ? { ...item, folderId: result.parentId } : item));
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      if (location === folder.id) navigate(result.parentId ?? undefined);
      else resetList();
      toast.success("Pasta excluída.");
    } else {
      const creating = folderAction.type === "create";
      const folder = await managementRequest(creating ? "/admin/media/folders" : `/admin/media/folders/${folderAction.folder.id}`,
        mediaFolderSchema, creating ? "POST" : "PATCH", { name, parentId });
      setFolders(items => [...(items ?? []).filter(item => item.id !== folder.id), folder].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      if (creating) navigate(folder.id);
      if (folderAction.type === "move-folder" && selectedFolderId === folder.id) setSelectedFolderId(null);
      toast.success(creating ? "Pasta criada." : folderAction.type === "rename" ? "Pasta renomeada." : "Pasta movida.");
    }
    setFolderAction(null);
  }

  async function upload(files: File[]) {
    if (!files.length || busy || folderAction || confirm) return;
    const folderId = location;
    setUploading(true);
    setUploadStatus(files.map(file => ({ name: file.name, status: "waiting" })));
    const uploaded: MediaItem[] = [];
    function update(index: number, status: UploadStatus["status"], error?: string) {
      setUploadStatus(items => items.map((item, position) => position === index ? { ...item, status, error } : item));
    }
    for (const [index, file] of files.entries()) {
      if (!(mediaContentTypes as readonly string[]).includes(file.type) || file.size > mediaMaxBytes || !file.size) {
        update(index, "failed", "Escolha um JPG, PNG ou WebP de até 10 MB.");
        continue;
      }
      update(index, "uploading");
      try {
        const params = new URLSearchParams({ name: file.name });
        if (folderId) params.set("folderId", folderId);
        uploaded.push(await managementRequest(`/admin/media?${params}`, mediaItemSchema, "POST", file));
        update(index, "done");
      } catch (error) {
        update(index, "failed", error instanceof Error ? error.message : "Não foi possível enviar.");
      }
    }
    if (uploaded.length) {
      selectItems(onSelect || (!onSelectMany && !selected.length) ? uploaded.slice(-1) : [...selected, ...uploaded]);
      setQ("");
      setSearchAll(false);
      resetList();
    }
    if (uploaded.length === files.length) toast.success("Envio concluído.");
    else toast.error(uploaded.length ? "Algumas imagens não foram enviadas. Confira os detalhes." : "Nenhuma imagem enviada. Confira os detalhes.");
    setUploading(false);
  }

  async function removeSelected() {
    if (busy || !selected.length) return;
    if (!confirm) { setConfirm(true); return; }
    setPending(true);
    let completed = 0;
    try {
      while (completed < selected.length) {
        const batch = selected.slice(completed, completed + mediaDeleteBatchSize);
        await managementRequest("/admin/media/bulk-delete", mediaDeleteResultSchema, "POST", {
          ids: batch.map(item => item.id),
        });
        completed += batch.length;
      }
      toast.success("Exclusão concluída.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível excluir.";
      toast.error(completed ? `${completed} de ${selected.length} imagens processadas. ${message}` : message);
    } finally {
      if (completed) {
        onDelete?.(selected.slice(0, completed).map(item => item.id));
        selectItems(selected.slice(completed));
        resetList();
      }
      setPending(false);
    }
  }

  const usageDetails = !!usageIds && <div className="grid gap-2 text-xs">
    <p className="font-medium">{bulkSelection ? "Onde são usadas" : "Onde é usada"}</p>
    {!usageData ? <p className="text-muted">Consultando referências…</p> : usageData.error ?
      <Button type="button" variant="ghost" size="sm" className="justify-self-start px-0" onClick={() => setRetryUsages(value => value + 1)}>Tentar consultar os usos novamente</Button> :
      selected.map(item => {
        const usage = usageData.items.find(value => value.id === item.id);
        return <div key={item.id} className="grid gap-1">
          {bulkSelection && <p className="font-medium wrap-anywhere">{item.name}</p>}
          {usage?.labels.length ? <ul className="grid gap-1">{usage.labels.map(label => <li key={label} className="wrap-anywhere text-muted">{label}</li>)}</ul>
            : <p className="text-muted">Sem referências atuais.</p>}
          {confirm && usage?.usedInDixitDeck && <p className="text-muted">A carta fica no baralho do Dixit para você substituir ou remover no editor.</p>}
          {usage?.preservedForDixit && <p className="text-muted">Arte preservada para partidas e replays do Dixit.</p>}
        </div>;
      })}
  </div>;

  async function saveMetadata() {
    if (!activeItem) return;
    setPending(true);
    try {
      const item = await managementRequest(`/admin/media/${activeItem.id}`, mediaItemSchema, "PATCH", { title, description });
      selectItems([item]);
      if (q.trim()) resetList();
      else setData(current => current?.key === requestKey
        ? { ...current, items: current.items.map(value => value.id === item.id ? item : value) }
        : current);
      toast.success("Imagem atualizada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally { setPending(false); }
  }

  return <div className={cn("@container relative grid min-w-0 gap-4", selecting && "h-full grid-rows-[auto_minmax(0,1fr)]")}
    onDragEnter={event => {
      if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); dragDepth.current++; setDraggingFiles(!busy && !folderAction && !confirm); }
    }}
    onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
    onDragLeave={() => {
      if (dragDepth.current > 0 && --dragDepth.current === 0) setDraggingFiles(false);
    }}
    onDrop={event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDraggingFiles(false);
      void upload(Array.from(event.dataTransfer.files));
    }}>
    {draggingFiles && <div ref={uploadOverlay} role="status" className="pointer-events-none absolute inset-x-0 z-20 grid place-items-center overflow-hidden rounded-panel border-2 border-dashed border-primary bg-background/90 text-center text-sm font-medium">
      <span className="px-4">{currentFolder ? `Solte as imagens para enviar para ${currentFolder.name}` : "Solte as imagens para enviar"}</span>
    </div>}
    <header className="grid min-w-0 gap-2 border-b border-contrast/8 pb-3">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <SearchInput placeholder="Buscar imagens" aria-label="Buscar imagens" value={q} maxLength={160} disabled={busy}
          onChange={event => { setQ(event.target.value); resetList(); if (!event.target.value.trim()) setSearchAll(false); }} />
        <Button type="button" className="px-3 @min-[26rem]:px-4" disabled={busy || confirm} onClick={() => fileInput.current?.click()}>
          <Upload className="size-4" aria-hidden="true" />
          <span className="sr-only @min-[26rem]:not-sr-only">{uploading ? "Enviando…" : "Enviar imagens"}</span>
        </Button>
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <Button type="button" variant="ghost" size="icon" disabled={busy} aria-label="Pastas" title="Pastas"
          className="size-8 shrink-0"
          onClick={() => setFolderAction({ type: "browse" })}><FolderOpen className="size-4" aria-hidden="true" /></Button>
        <nav aria-label="Localização na biblioteca" className="flex min-h-8 min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-sm text-muted">
          {requestedLocation === undefined ? <span aria-current="location" className="shrink-0 px-1.5 font-medium text-foreground">Todas as imagens</span> :
            <Button type="button" variant="ghost" size="sm" className="px-1.5 text-sm font-medium" disabled={busy} onClick={() => navigate()}>Todas as imagens</Button>}
          {location === null && <><ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /><span aria-current="location" className="shrink-0 px-1.5 font-medium text-foreground">Sem pasta</span></>}
          {path.map(folder => <span key={folder.id} className="flex shrink-0 items-center gap-1">
            <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
            {folder.id === location ? <span aria-current="location" title={folder.name} className="max-w-48 truncate px-1.5 font-medium text-foreground">{folder.name}</span> :
              <Button type="button" variant="ghost" size="sm" disabled={busy} title={folder.name} className="max-w-48 px-1.5 text-sm font-medium"
                onClick={() => navigate(folder.id)}><span className="truncate">{folder.name}</span></Button>}
          </span>)}
        </nav>
        {currentFolder && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" className="size-8 shrink-0"
            disabled={busy} aria-label="Ações da pasta"><Ellipsis className="size-4" aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => setFolderAction({ type: "rename", folder: currentFolder })}>Renomear pasta</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setFolderAction({ type: "move-folder", folder: currentFolder })}>Mover pasta</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setFolderAction({ type: "delete", folder: currentFolder })}>Excluir pasta</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
        <Button type="button" variant="ghost" size="icon" disabled={busy || !folders} className="size-8 shrink-0" aria-label="Nova pasta" title="Nova pasta"
          onClick={() => setFolderAction({ type: "create", parentId: location ?? null })}><Plus className="size-4" aria-hidden="true" /></Button>
      </div>
      {location !== undefined && q.trim() && <Button type="button" variant="ghost" size="sm" className="justify-self-start" disabled={busy}
        onClick={() => { setSearchAll(!searchAll); resetList(); }}>{searchAll ? "Buscar neste local" : "Buscar em toda a biblioteca"}</Button>}
      {missingFolder && <p className="text-xs text-muted" role="status">Pasta não encontrada. Mostrando todas as imagens.</p>}
      {folderError && <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted" role="status">
        Não foi possível carregar as pastas.
        <Button type="button" variant="link" size="sm" onClick={() => setFolderReload(value => value + 1)}>Tentar novamente</Button>
      </div>}
      <Input ref={fileInput} type="file" multiple accept={mediaContentTypes.join(",")} aria-label="Enviar imagens" className="hidden" disabled={busy}
        onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void upload(files); }} />
      {uploadStatus.length > 0 && <div className="flex items-start gap-2">
        <details className="min-w-0 flex-1 rounded-md border border-contrast/10 px-3 py-2 text-sm">
          <summary className="cursor-pointer">
            {uploadStatus.filter(item => item.status === "done").length} de {uploadStatus.length} enviadas
            {uploadStatus.some(item => item.status === "failed") && ` · ${uploadStatus.filter(item => item.status === "failed").length} com erro`}
          </summary>
          <ul className="mt-2 grid max-h-24 gap-1 overflow-y-auto text-xs text-muted" data-lenis-prevent>
            {uploadStatus.map((item, index) => <li key={index} className="break-all">{item.name} · {item.error ?? uploadLabels[item.status]}</li>)}
          </ul>
        </details>
        {!uploading && <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Dispensar resumo do envio" onClick={() => setUploadStatus([])}>
          <X className="size-4" aria-hidden="true" />
        </Button>}
      </div>}
    </header>
    <div className={cn(
      "relative grid min-w-0 items-start gap-4",
      (showDetails || dragSelection === "with-details") && "@min-[36rem]:grid-cols-[minmax(0,1fr)_16rem]",
      selecting && "min-h-0 grid-rows-[minmax(0,1fr)_auto] items-stretch @min-[36rem]:grid-rows-[minmax(0,1fr)]",
    )}>
      {dragSelection && <span role="status" className={cn("pointer-events-none z-20 rounded-full bg-brand px-3 py-1 text-xs font-medium text-white",
        selecting ? "absolute top-2 right-2" : "fixed right-6 bottom-6")}>
        {selected.length === 1 ? "1 imagem selecionada" : `${selected.length} imagens selecionadas`}
      </span>}
      <section aria-label="Grade de mídia" ref={gallery} className={cn("grid min-w-0 content-start gap-3",
        selecting && "min-h-0 overflow-y-auto overscroll-contain p-1", showSelectionBar && "pb-16")} data-lenis-prevent={selecting ? "" : undefined}>
        {(visibleFolders.length > 0 || !!activeData?.items.length) && <div className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-2 select-none">
          {visibleFolders.map(folder => {
            const picked = folder.id === selectedFolderId;
            return <div key={folder.id} className="relative min-w-0">
              <Button variant="flat" title={folder.name} disabled={busy || confirm} onClick={() => navigate(folder.id)}
                className={cn("grid w-full min-w-0 grid-cols-1 border p-2 text-left text-foreground focus-visible:border-brand",
                  picked ? "border-brand bg-contrast/6" : "border-transparent hover:bg-contrast/6")}>
                <span className="grid aspect-square w-full place-items-center rounded-panel bg-contrast/3">
                  <Folder className="size-16 text-muted" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="min-w-0 truncate text-sm font-medium">{folder.name}</span>
              </Button>
              {!selecting && <Checkbox checked={picked} disabled={busy || confirm}
                className="absolute top-4 left-4 z-10" aria-label={`Selecionar pasta ${folder.name}`}
                onChange={event => {
                  clearSelection();
                  if (event.target.checked) setSelectedFolderId(folder.id);
                }} />}
            </div>;
          })}
          {activeData?.items.map(item => {
            const picked = selected.some(value => value.id === item.id);
            const itemPath = q.trim() && (location === undefined || searchAll) ? mediaFolderPath(folders ?? [], item.folderId).map(folder => folder.name).join(" / ") : "";
            return <div key={item.id} className="group relative min-w-0">
              <Checkbox data-media-id={item.id} checked={picked} disabled={busy || confirm}
                className="absolute inset-0 z-10 size-full" indicatorClassName="top-4 left-4"
                aria-label={`Selecionar ${item.name}`} onChange={event => {
                  const shift = event.nativeEvent instanceof MouseEvent && event.nativeEvent.shiftKey;
                  toggleImage(item, event.target.checked, shift);
                }} />
              <div className={cn("grid min-w-0 gap-2 rounded-panel border p-2 group-has-disabled:opacity-50",
                picked ? "border-brand bg-contrast/6" : "border-transparent group-hover:bg-contrast/6")}>
                <MediaPreview url={item.url} name={item.title || item.name} />
                <span className="truncate text-sm font-medium">{item.title || item.name}</span>
                {itemPath && <span className="truncate text-xs text-muted">{itemPath}</span>}
              </div>
            </div>;
          })}
        </div>}
        {!activeData ? <p role="status" className="py-6 text-center text-sm text-muted">Carregando imagens…</p>
          : activeData.error && !activeData.hasMore ? <div role="alert" className="grid justify-items-start gap-4 text-sm">
            <p>{activeData.error}</p><Button type="button" variant="outline" onClick={resetList}>Tentar novamente</Button>
          </div>
          : !visibleFolders.length && !activeData.items.length && <EmptyState title={q.trim() ? "Nenhuma imagem encontrada." : location === undefined ? "Nenhuma mídia enviada." : "Pasta vazia."} />}
        {activeData?.hasMore && <div className="grid justify-items-center gap-2 py-2">
          {activeData.error && !loadingMore && <p role="alert" className="text-sm text-muted">{activeData.error}</p>}
          <Button ref={loadMoreButton} variant="secondary" loading={loadingMore} disabled={busy} onClick={loadMore}>
            {loadingMore ? "Carregando mais imagens…" : activeData.error ? "Tentar carregar mais" : "Carregar mais"}
          </Button>
        </div>}
      </section>
      {showDetails && activeItem && <aside aria-label="Detalhes da mídia" className={cn(
        "flex min-w-0 flex-col self-start rounded-panel bg-contrast/6",
        dragSelection && "hidden @min-[36rem]:flex",
        selecting ? "max-h-[min(12rem,36dvh)] @min-[36rem]:max-h-full"
          : "sticky bottom-2 max-h-[min(20rem,52dvh)] @min-[36rem]:top-[calc(var(--header-height)+1rem)] @min-[36rem]:bottom-auto @min-[36rem]:max-h-[calc(100dvh-var(--header-height)-2rem)]",
      )}>
        <div key={activeItem.id} className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain p-4" data-lenis-prevent>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <p aria-live="polite" className="text-sm font-medium wrap-anywhere">
              {activeItem.name}
            </p>
            {!onSelect && !confirm && <Button type="button" variant="ghost" size="icon-sm" disabled={busy}
              aria-label="Limpar seleção" title="Limpar seleção" onClick={clearSelection}>
              <X className="size-4" aria-hidden="true" />
            </Button>}
          </div>
          {!confirm && <>
            {!selecting && <MediaPreview url={activeItem.url} name={activeItem.title || activeItem.name} className="aspect-4/3 w-full" />}
            <p className="text-xs text-muted">{activeItem.width} × {activeItem.height} · {Math.ceil(activeItem.bytes / 1024)} KB · {new Date(activeItem.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
            <p className="text-xs text-muted wrap-anywhere">{mediaFolderPath(folders ?? [], activeItem.folderId).map(folder => folder.name).join(" / ") || "Sem pasta"}</p>
            <label className="grid gap-2 text-sm">Título<Input value={title} disabled={busy} maxLength={160} onChange={event => setTitle(event.target.value)} /></label>
            <label className="grid gap-2 text-sm">Descrição
              <Textarea className="min-h-20 w-full rounded-md border border-contrast/10 bg-transparent p-3 text-sm" disabled={busy}
                value={description} maxLength={2000} onChange={event => setDescription(event.target.value)} />
            </label>
            <div><Button type="button" variant="ghost" size="sm" disabled={busy || (title === activeItem.title && description === activeItem.description)}
              onClick={() => void saveMetadata()}>Salvar alterações</Button></div>
          </>}
          {confirm && <p className="text-sm">A imagem será excluída da biblioteca. Confira o efeito nos usos abaixo.</p>}
          {usageDetails}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-contrast/8 p-3">
          {onSelect && !confirm && <Button type="button" size="sm" disabled={busy} onClick={() => onSelect(activeItem)}>Usar imagem</Button>}
          {onSelectMany && !confirm && <Button type="button" size="sm" disabled={busy} onClick={() => onSelectMany(selected)}>Adicionar ao baralho</Button>}
          {!confirm && <Button type="button" size="sm" variant="ghost" disabled={busy || !folders} onClick={moveSelection}>Mover para…</Button>}
          <Button type="button" size="sm" variant={confirm ? "destructive" : "ghost"} loading={pending} disabled={uploading || (confirm && !usageData)}
            onClick={() => void removeSelected()}>{confirm ? "Confirmar exclusão" : "Excluir imagem"}</Button>
          {confirm && <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>Cancelar</Button>}
        </div>
      </aside>}
    </div>
    {selectedFolder && showSelectionBar && <MediaSelectionBar label={selectedFolder.name} inDialog={false} disabled={busy || confirm || !!folderAction}
      canMove={!!folders} onClear={clearSelection} deleteLabel="Excluir pasta"
      onMove={() => setFolderAction({ type: "move-folder", folder: selectedFolder })}
      onRename={() => setFolderAction({ type: "rename", folder: selectedFolder })}
      onDelete={() => setFolderAction({ type: "delete", folder: selectedFolder })} />}
    {bulkSelection && showSelectionBar && <MediaSelectionBar label={`${selected.length} imagens selecionadas`} inDialog={selecting} disabled={busy || confirm || !!folderAction}
      canMove={!!folders} onClear={clearSelection} onMove={moveSelection} deleteLabel="Excluir imagens" onDelete={() => setConfirm(true)}
      onAdd={onSelectMany ? () => onSelectMany(selected) : undefined} />}
    {bulkSelection && confirm && <Dialog open onOpenChange={open => { if (!open && !pending) setConfirm(false); }}>
      <DialogContent footer={<div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>Cancelar</Button>
        <Button type="button" variant="destructive" loading={pending} disabled={!usageData} onClick={() => void removeSelected()}>Confirmar exclusão</Button>
      </div>}>
        <DialogTitle>Excluir {selected.length} imagens</DialogTitle>
        <DialogDescription>As imagens serão excluídas da biblioteca. Confira o efeito nos usos abaixo.</DialogDescription>
        <div className="mt-4">{usageDetails}</div>
      </DialogContent>
    </Dialog>}
    {folderAction && <MediaFolderDialog action={folderAction} folders={folders ?? []} location={location}
      onDismiss={() => setFolderAction(null)} onBrowse={navigate} onSubmit={submitFolder} />}
  </div>;
}
