import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { AviadorGame } from "@/features/games/aviador/aviador-game";
import { getAviadorState } from "@/features/games/aviador/server-aviador";

export async function generateMetadata(): Promise<Metadata> {
  const unlocked = await getAviadorState();
  return { title: unlocked ? "Aviador · Croebet" : "Página não encontrada · Croebet", robots: { index: false, follow: false } };
}

export default async function AviadorPage() {
  const state = await getAviadorState();
  if (!state) notFound();
  return <PageShell><h1 className="sr-only">Aviador</h1><AviadorGame initial={state} /></PageShell>;
}
