const format = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Centésimos inteiros para o texto exibido: 150 → 1,50x. */
export const formatMultiplier = (multiplier: number) => `${format.format(multiplier / 100)}x`;

/** Texto digitado para centésimos; null quando não é um multiplicador com até duas casas. */
export function parseMultiplier(text: string) {
  const match = /^\s*(\d{1,3})(?:[.,](\d{1,2}))?\s*x?\s*$/i.exec(text);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}
