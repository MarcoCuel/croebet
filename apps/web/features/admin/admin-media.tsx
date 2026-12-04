"use client";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { MediaBrowser } from "@/features/media/media-browser";
export function AdminMedia({ renderLayout }: { renderLayout: (content: ReactNode, folders: ReactNode) => ReactNode }) {
  return <MediaBrowser renderLibrary={(gallery, folders) => renderLayout(
    <Card className="min-w-0"><h1 className="sr-only">Biblioteca de mídia</h1>{gallery}</Card>, folders,
  )} />;
}
