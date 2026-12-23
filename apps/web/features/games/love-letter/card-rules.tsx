import { modern } from "./card-names";
import { useId } from "react";
import { Info } from "lucide-react";
import type { LoveView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const rules = [
  { name: "Princesa", count: 1, color: "#CE829C", text: "Saia da rodada se jogar ou descartar." },
  { name: "Condessa", count: 1, color: "#FFAE50", text: "Jogue se tiver o Rei ou o Príncipe." },
  { name: "Rei", count: 1, color: "#B85B5B", text: "Troquem as mãos." },
  { name: "Chanceler", count: 2, color: "#B0A3B6", text: "Compre até duas cartas e devolva a mesma quantidade ao fundo do baralho, uma por vez." },
  { name: "Príncipe", count: 2, color: "#C6895D", text: "Escolha quem descarta a mão e compra outra." },
  { name: "Criado", count: 2, color: "#99AAB4", text: "Imune até seu próximo turno." },
  { name: "Barão", count: 2, color: "#5D7E66", text: "Compare as mãos. (A maior vence)." },
  { name: "Padre", count: 2, color: "#783951", text: "Olhe a mão de outro jogador." },
  { name: "Guarda", count: 6, color: "#BBA38D", text: "Adivinhe a mão. (Exceto Guarda)" },
  { name: "Espiã", count: 2, color: "#725654", text: "Ganhe uma ficha extra se for o único sobrevivente que jogou ou descartou uma Espiã." },
];

export function LoveCardRules({ mode }: { mode: LoveView["mode"] }) {
  const id = useId();
  const cards = mode === "classic" ? rules.filter(card => card.name !== "Chanceler" && card.name !== "Espiã") : rules;
  return <>
    <Button variant="secondary" size="icon" popoverTarget={id} aria-label="Regras das cartas"
      title="Regras das cartas" className="fixed bottom-2 left-6 z-40">
      <Info className="size-5" aria-hidden="true" />
    </Button>
    <section id={id} popover="auto" aria-label="Regras das cartas" data-lenis-prevent
      className="fixed inset-auto bottom-20 left-4 m-0 max-h-[calc(100dvh-7rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-panel border border-contrast/10 bg-surface p-4 text-foreground shadow-xl">
      <h2 className="mb-3 text-sm font-semibold">Regras das cartas</h2>
      <ul className="space-y-2 text-xs leading-relaxed">
        {cards.map((card) => (
          <li key={card.name}>
            <strong>
              <span style={{ color: card.color }}>
                ({modern.indexOf(card.name)}) {card.name}
              </span>{" "}
              <Badge variant="secondary" size="sm">
                x{mode === "classic" && card.name === "Guarda" ? 5 : card.count}
              </Badge>
            </strong>{" "}
            {card.text}
          </li>
        ))}
      </ul>
    </section>
  </>;
}
