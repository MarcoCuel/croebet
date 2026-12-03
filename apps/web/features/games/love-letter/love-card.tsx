import { Crown, Eye, Feather, Heart, Mail, Search, Shield, Swords, UserRound, type LucideIcon } from "lucide-react";
import type { LoveView } from "@croebet/shared";
import { cn } from "@/lib/utils";
import { CardArtwork } from "@/components/shared/card-artwork";
import { loveArtwork } from "./artwork";

export const loveRoles: Record<string, { icon: LucideIcon; effect: string }> = {
  Espiã: { icon: Eye, effect: "Sobreviva para disputar uma ficha extra." },
  Guarda: { icon: Search, effect: "Adivinhe a carta de outro jogador." },
  Sacerdote: { icon: Eye, effect: "Veja a mão de outro jogador." },
  Barão: { icon: Swords, effect: "Compare mãos. A menor é eliminada." },
  Aia: { icon: Shield, effect: "Proteja-se até seu próximo turno." },
  Príncipe: { icon: UserRound, effect: "Escolha quem descarta e compra outra carta." },
  Chanceler: { icon: Feather, effect: "Compre duas cartas e escolha uma para manter." },
  Rei: { icon: Crown, effect: "Troque sua mão com outro jogador." },
  Condessa: { icon: Crown, effect: "Descarte se tiver o Rei ou o Príncipe." },
  Princesa: { icon: Heart, effect: "Se descartar esta carta, você é eliminado." },
};
export const classic = ["", "Guarda", "Sacerdote", "Barão", "Aia", "Príncipe", "Rei", "Condessa", "Princesa"];
export const modern = ["Espiã", "Guarda", "Sacerdote", "Barão", "Aia", "Príncipe", "Chanceler", "Rei", "Condessa", "Princesa"];
export function LoveCard({ value, mode, small = false, compact = false, fill = false, decorative = false }: {
  value?: number;
  mode: LoveView["mode"];
  small?: boolean;
  compact?: boolean;
  fill?: boolean;
  decorative?: boolean;
}) {
  const name = value === undefined ? undefined : (mode === "classic" ? classic : modern)[value];
  const Icon = name ? loveRoles[name].icon : Mail;
  const artwork = value === undefined ? loveArtwork[mode].back : loveArtwork[mode].faces[value];
  const size = fill ? "absolute inset-0 size-full" : compact ? "relative w-11" : small ? "relative w-16" : "relative w-32 sm:w-36";
  if (artwork) return <span aria-hidden={decorative || undefined} className={cn(
    "@container block shrink-0 aspect-[586/888] overflow-hidden select-none", size, !fill && "rounded-xl",
  )}>
    <CardArtwork artwork={artwork} label={name ? `${value} · ${name}` : "Verso da carta"}
      valueClassName="top-[11.5%] left-[16%] h-[15%] w-[26%] rounded-none bg-[#470a15] font-serif text-[length:25cqw] leading-none font-normal text-[#ffd9cd]" />
  </span>;
  return (
    <span aria-hidden={decorative || undefined} className={cn("flex shrink-0 flex-col items-center justify-between aspect-[586/888] border border-contrast/10 p-3 select-none", size, !fill && "rounded-xl", compact && "p-2 [&>span:first-child]:text-sm", name ? "bg-surface text-foreground" : "bg-brand/10 text-brand")}>
      {name ? <><span className={cn("self-start font-semibold leading-none text-brand", small ? "text-lg" : "text-3xl")}>{value}</span><Icon aria-hidden className={small ? "size-5 text-brand" : "size-10 text-brand sm:size-12"} /><span className={cn("font-medium", small ? "sr-only" : "text-xs sm:text-sm")}>{name}</span></> : <><span /><Icon aria-hidden className={small ? "size-5" : "size-10"} /><span className="h-3" /></>}
    </span>
  );
}

