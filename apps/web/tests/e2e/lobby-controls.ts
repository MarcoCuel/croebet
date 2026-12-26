import { expect, type Locator } from "@playwright/test";

export function lobbyCapacity(dialog: Locator) {
  return dialog.getByLabel("Número de jogadores", { exact: true });
}

export async function setLobbyCapacity(dialog: Locator, target: number) {
  const capacity = lobbyCapacity(dialog);
  const current = Number(await capacity.textContent());
  expect(Number.isInteger(current)).toBe(true);
  const direction = target > current ? "Aumentar" : "Diminuir";
  const step = dialog.getByRole("button", { name: `${direction} número de jogadores`, exact: true });
  for (let count = current; count !== target;) {
    count += Math.sign(target - current);
    await step.click();
    await expect(capacity).toHaveText(String(count));
  }
}
