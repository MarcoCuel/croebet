import { useState, type FormEvent } from "react";
import type { MediaFolder } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MediaFolders, mediaFolderPath } from "./media-folders";

export type MediaFolderAction =
  | { type: "browse" }
  | { type: "create"; parentId: string | null }
  | { type: "rename" | "move-folder" | "delete"; folder: MediaFolder }
  | { type: "move-images"; count: number; folderId: string | null };

export function MediaFolderDialog({ action, folders, location, onDismiss, onBrowse, onSubmit }: {
  action: MediaFolderAction;
  folders: MediaFolder[];
  location?: string | null;
  onDismiss: () => void;
  onBrowse: (id?: string | null) => void;
  onSubmit: (name: string, parentId: string | null) => Promise<void>;
}) {
  const [name, setName] = useState("folder" in action ? action.folder.name : "");
  const [destination, setDestination] = useState(
    "folder" in action ? action.folder.parentId : action.type === "create" ? action.parentId : action.type === "move-images" ? action.folderId : null,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const browsing = action.type === "browse";
  const naming = action.type === "create" || action.type === "rename";
  const moving = action.type === "move-images" || action.type === "move-folder";
  const removing = action.type === "delete";
  const path = mediaFolderPath(folders, destination).map(folder => folder.name).join(" / ");
  const destinationName = path || (action.type === "move-images" ? "Sem pasta" : "Raiz da biblioteca");
  const title = {
    browse: "Pastas", create: "Nova pasta", rename: "Renomear pasta", "move-folder": "Mover pasta",
    "move-images": action.type === "move-images" && action.count > 1 ? `Mover ${action.count} imagens` : "Mover imagem", delete: "Excluir pasta",
  }[action.type];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (naming && !name.trim())) return;
    setPending(true);
    setError("");
    try { await onSubmit(name.trim(), destination); }
    catch (error) { setError(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setPending(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !pending) onDismiss(); }}>
    <DialogContent {...(!removing && !moving ? { "aria-describedby": undefined } : {})} className="grid gap-4">
      <DialogTitle>{title}</DialogTitle>
      {browsing ? <MediaFolders folders={folders} location={location} onSelect={onBrowse} /> :
        <form onSubmit={submit} className="grid min-w-0 gap-4">
          {naming && <label className="grid gap-2 text-sm">Nome da pasta
            <Input autoFocus required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
          </label>}
          {moving && <>
            <DialogDescription className="mt-0 wrap-anywhere">Destino: {destinationName}</DialogDescription>
            <div className="max-h-60 min-w-0 overflow-y-auto" data-lenis-prevent>
              <MediaFolders folders={folders} location={destination} onSelect={id => setDestination(id ?? null)}
                destination excluded={action.type === "move-folder" ? [action.folder.id] : []}
                rootLabel={action.type === "move-images" ? "Sem pasta" : "Raiz da biblioteca"} />
            </div>
          </>}
          {removing && <DialogDescription className="mt-0 wrap-anywhere">
            A pasta “{action.folder.name}” será excluída. Suas imagens e subpastas serão movidas para {destinationName}.
          </DialogDescription>}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" disabled={pending} onClick={onDismiss}>Cancelar</Button>
            <Button type="submit" loading={pending} disabled={naming && !name.trim()}>
              {removing ? "Excluir pasta" : moving ? "Mover" : action.type === "create" ? "Criar pasta" : "Salvar"}
            </Button>
          </div>
        </form>}
    </DialogContent>
  </Dialog>;
}
