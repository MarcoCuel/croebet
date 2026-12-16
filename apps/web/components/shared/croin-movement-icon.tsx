import { ArrowDownLeft, ArrowUpRight, Gift, RotateCcw, Ticket, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";

const icons = {
  coupon: Ticket,
  bonus: Gift,
  refund: RotateCcw,
  prize: Trophy,
  income: ArrowDownLeft,
  expense: ArrowUpRight,
};

function movementOrigin(description: string, amount: number): keyof typeof icons {
  if (/cupom/i.test(description)) return "coupon";
  if (/bônus|cadastro|diário|resgate/i.test(description)) return "bonus";
  if (/devol|reembols/i.test(description)) return "refund";
  if (/vitória|prêmio/i.test(description)) return "prize";
  return amount > 0 ? "income" : "expense";
}

export function CroinMovementIcon({ description, amount }: { description: string; amount: number }) {
  const origin = movementOrigin(description, amount);
  const Icon = icons[origin];
  const background = origin === "bonus" ? "bg-quaternary"
    : origin === "coupon" ? "bg-secondary"
    : amount > 0 ? "bg-tertiary" : "bg-brand";

  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-white", background)}>
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}
