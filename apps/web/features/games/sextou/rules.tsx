import { BookOpen } from "lucide-react";
import { sextouEndLabel, sextouOptionsSchema, type Lobby } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { billsLabel, SextouCard } from "./card";

const costs = [[1, 1], [25, 2], [30, 3], [33, 5], [55, 7]] as const;

export function SextouRules({ options }: { options: Lobby["options"] }) {
  const { end, seconds, short } = sextouOptionsSchema.parse(options);
  return <Dialog><DialogTrigger asChild><Button variant="secondary" className="w-full"><BookOpen className="size-4" aria-hidden="true" />Regras</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[85dvh] w-[min(34rem,calc(100%-2rem))] overflow-y-auto" data-lenis-prevent>
      <DialogTitle>Como jogar Sextou</DialogTitle>
      <ol className="mt-5 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted">
        <li>Cada pessoa recebe dez cartas. Todos escolhem uma em segredo e revelam juntos.</li>
        <li>Da menor para a maior, cada carta vai para a mesa cuja última carta seja menor e mais próxima.</li>
        <li>Quem coloca a <strong className="text-foreground">sexta carta</strong> paga as cinco que já estavam lá. A sexta recomeça a mesa.</li>
        <li>Se a carta for menor que o final de todas as mesas, quem jogou escolhe uma mesa para pagar.</li>
        <li>Ninguém compra cartas: são dez jogadas por rodada. Vence quem tiver pago menos contas no fim da partida.</li>
        <li>Se o tempo acabar, vale a carta marcada. Sem marca, sai uma da mão ao acaso.</li>
        <li>Quem sai é substituído por um bot até o fim.</li>
      </ol>
      <h3 className="mt-5 text-sm font-semibold">Quanto cada carta custa</h3>
      <ul className="mt-3 grid grid-cols-5 gap-2 text-center text-xs text-muted">
        {costs.map(([card, cost]) => <li key={card} className="min-w-0"><SextouCard card={card} /><span className="mt-1.5 block">{billsLabel(cost)}</span></li>)}
      </ul>
      <p className="mt-3 text-sm leading-relaxed text-muted">O 55 custa 7. Os outros números repetidos, como 11 e 22, custam 5. Dezenas custam 3, finais 5 custam 2 e as demais, 1.</p>
      <p className="mt-5 text-xs text-muted">Sua configuração: {end.startsWith("p") ? `até alguém chegar a ${sextouEndLabel(end)}` : sextouEndLabel(end)}, {seconds} s por carta
        {short ? " e baralho curto, só com as cartas que serão distribuídas" : ""}.</p>
    </DialogContent>
  </Dialog>;
}
