
"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";
import {
  publicEmblemGallerySchema,
  type PublicEmblem,
  type PublicProfile,
} from "@croebet/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  EmblemArt,
  EmblemDetails,
} from "@/features/achievements/emblem-art";
import { managementRequest } from "@/features/admin/management-api";

export function ProfileEmblems({
  profile,
  own,
}: {
  profile: PublicProfile;
  own: boolean;
}) {
  const { emblems, hasEmblems, username } = profile;

  if (!hasEmblems && !own) return null;

  return (
    <section
      className="mt-2 flex flex-wrap items-center gap-2"
      aria-label="Emblemas em destaque"
    >
      {emblems.length > 0 && (
        <ul className="flex flex-wrap items-center gap-1">
          {emblems.map((emblem) => (
            <li key={emblem.id}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size={null}
                    variant="flat"
                    className="rounded-panel"
                    aria-label={emblem.name}
                  >
                    <EmblemArt
                      emblem={emblem}
                      className="size-10 sm:size-12"
                    />
                  </Button>
                </TooltipTrigger>

                <TooltipContent>
                  <EmblemDetails emblem={emblem} />
                </TooltipContent>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}

      {own ? (
        <Button
          asChild
          variant="ghost"
          size="sm"
        >
          <Link href="/conquistas#colecao">
            <Pencil className="size-3.5" />
            {emblems.length
              ? "Editar destaques"
              : "Minha coleção"}
          </Link>
        </Button>
      ) : (
        <PublicEmblemGallery username={username} />
      )}
    </section>
  );
}

function PublicEmblemGallery({
  username,
}: {
  username: string;
}) {
  const [gallery, setGallery] =
    useState<PublicEmblem[] | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function load() {
    setError(false);
    setLoading(true);

    try {
      const result = await managementRequest(
        `/profiles/${encodeURIComponent(username)}/emblems`,
        publicEmblemGallerySchema,
      );

      setGallery(result.items);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      onOpenChange={(visible) => {
        if (visible && !gallery && !loading) {
          void load();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Ver coleção
        </Button>
      </DialogTrigger>

      <DialogContent aria-describedby={undefined}>
        <DialogTitle>
          Emblemas de {username}
        </DialogTitle>

        {loading && (
          <p className="mt-4 text-sm text-muted" role="status">
            Carregando emblemas…
          </p>
        )}

        {error && (
          <div className="mt-4 grid gap-2">
            <p role="alert">
              Não foi possível carregar os emblemas.
            </p>

            <Button onClick={() => void load()}>
              Tentar novamente
            </Button>
          </div>
        )}

        {gallery && (
          <ul className="mt-4 divide-y divide-contrast/6">
            {gallery.map((emblem) => (
              <li
                key={emblem.id}
                className="flex items-start gap-3 py-3"
              >
                <EmblemArt emblem={emblem} />

                <div>
                  <EmblemDetails emblem={emblem} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
