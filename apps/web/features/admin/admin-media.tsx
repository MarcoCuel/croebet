"use client";
import { mediaFolderIdSchema } from "@croebet/shared";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { MediaBrowser } from "@/features/media/media-browser";

export function AdminMedia() {
  const searchParams = useSearchParams();
  const folder = searchParams.get("pasta");
  const location = folder === "sem-pasta" ? null : mediaFolderIdSchema.safeParse(folder).data;

  function changeFolder(next: string | null | undefined) {
    const url = new URL(window.location.href);
    if (next === undefined) url.searchParams.delete("pasta");
    else url.searchParams.set("pasta", next ?? "sem-pasta");
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
  }

  return <Card className="min-w-0">
    <h1 className="sr-only">Biblioteca de mídia</h1>
    <MediaBrowser folderNavigation={{ location, onChange: changeFolder }} />
  </Card>;
}
