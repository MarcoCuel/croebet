import type { SpyfallLocationCard } from "@croebet/shared";

// The original order is part of persisted version-5 matches that store only a location index.
const originalLocations = [
  ["Buteco da praça", "beer"],
  ["Rádio comunitária", "radio"],
  ["Brechó", "shirt"],
  ["Rodoviária", "bus"],
  ["Cinema de rua", "clapperboard"],
  ["Feira livre", "store"],
  ["Biblioteca", "book-open"],
  ["Aquário", "fish"],
  ["Circo", "tent"],
  ["Museu", "landmark"],
  ["Hotel", "bed-double"],
  ["Observatório", "telescope"],
  ["Estádio", "trophy"],
  ["Teatro", "theater"],
  ["Padaria", "croissant"],
  ["Escola de samba", "drum"],
  ["Estaleiro", "ship"],
  ["Parque de diversões", "ferris-wheel"],
  ["Aeroporto", "plane"],
  ["Praia", "umbrella"],
  ["Balsa", "ship"],
  ["Oficina de bicicletas", "bike"],
  ["Sebo", "library-big"],
  ["Salão de beleza", "scissors"],
  ["Planetário", "orbit"],
  ["Estúdio de dança", "music"],
  ["Mercado de flores", "flower"],
  ["Ateliê de cerâmica", "palette"],
  ["Mirante", "mountain"],
  ["Estação de trem", "train-front"],
] as const;

export const legacySpyfallCards: SpyfallLocationCard[] = originalLocations.map(
  ([name, icon], index) => ({
    id: `00000000-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
    name, icon, imageUrl: null,
  }),
);
