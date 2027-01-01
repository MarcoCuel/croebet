import { sextouCost } from "@croebet/shared";
import { cn } from "@/lib/utils";
import { bebasNeue } from "../typography";
import { SixNine, SixSeven } from "./moving-art";

const colors = { 1: "#b9b2cc", 2: "#4cc7d6", 3: "#efc433", 5: "#ff7a5c", 7: "#cf74ff" } as const;
const ownArt: Record<number, string> = {
  11: "espetinhos", 22: "patinhos", 33: "karaoke", 44: "violao", 51: "cachaca", 55: "comanda",
  66: "pizza", 77: "sinuca", 88: "caca-niquel", 99: "bolo",
};

/** Common cards take turns between the illustrations of their cost. */
function artOf(card: number) {
  const cost = sextouCost(card);
  return ownArt[card] ?? (cost === 1 ? ["cafezinho", "chope", "cachaca"][card % 3] : cost === 2 ? "pastel" : card % 20 ? "batata" : "caipirinha");
}

export const billsLabel = (amount: number) => amount === 1 ? "1 conta" : `${amount.toLocaleString("pt-BR")} contas`;
export const sextouCardLabel = (card: number) => `Carta ${card}, ${billsLabel(sextouCost(card))}`;
const shape = "relative block w-full aspect-[400/525] overflow-hidden rounded-[12%/9%] select-none";

export function SextouCard({ card, className, labelled = true }: { card: number; className?: string; labelled?: boolean }) {
  const cost = sextouCost(card);
  const moving = card === 67 || card === 69;
  return <span role={labelled ? "img" : undefined} aria-label={labelled ? sextouCardLabel(card) : undefined} aria-hidden={labelled ? undefined : true}
    className={cn(shape, "@container text-[#1c1220]", className)} style={{ backgroundColor: colors[cost] }}>
    {moving ? <svg viewBox="0 75 400 525" className="absolute inset-0 size-full" aria-hidden="true">{card === 67 ? <SixSeven /> : <SixNine />}</svg>
      : <span className="absolute inset-0 bg-cover bg-bottom" style={{ backgroundImage: `url(/games/sextou/${artOf(card)}.svg)` }} />}
    <span className={cn(bebasNeue.className, "absolute top-[5cqi] left-[7cqi] leading-[0.86]", card > 99 ? "text-[38cqi]" : "text-[43cqi]")}>
      {moving ? String(card).split("").map((digit, index) => <span key={digit} className={cn("inline-block", index === 1 && "[animation-delay:-1.2s]",
        card === 67 ? "motion-safe:animate-sextou-lift" : "motion-safe:animate-sextou-swing")}>{digit}</span>) : card}
    </span>
    {/* One mark per bill, so the cost never depends on color alone. */}
    <span className="absolute top-[6cqi] right-[7cqi] grid grid-flow-col grid-rows-[repeat(4,auto)] gap-[2cqi]">
      {Array.from({ length: cost }, (_, index) => <span key={index}
        className="h-[10cqi] w-[9.5cqi] bg-current [clip-path:polygon(0_0,100%_0,100%_100%,75%_80%,50%_100%,25%_80%,0_100%)]" />)}
    </span>
  </span>;
}

export function SextouCardBack({ className, label = "Carta virada para baixo" }: { className?: string; label?: string }) {
  return <span role="img" aria-label={label} className={cn(shape, "bg-[#1c1c26]", className)}>
    <span className="absolute inset-0 bg-[url(/games/sextou/verso.svg)] bg-[length:100%_100%]" />
  </span>;
}
