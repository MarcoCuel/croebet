import { randomUUID } from "node:crypto";

export function spyfallCatalog(count = 2) {
  return Array.from({ length: count }, (_, index) => ({
    id: randomUUID(), name: `Local ${index + 1}`, category: "Teste",
    imageUrl: null, active: true, version: 1, identities: ["visitante"],
  }));
}
