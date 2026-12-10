import type { SpyfallLocationCard } from "@croebet/shared";

// The original order is part of persisted version-5 matches that store only a location index.
const originalLocations = [
  ["Buteco da praça", "Alimentação", "beer"],
  ["Rádio comunitária", "Comunicação", "radio"],
  ["Brechó", "Compras", "shirt"],
  ["Rodoviária", "Transporte", "bus"],
  ["Cinema de rua", "Cultura", "clapperboard"],
  ["Feira livre", "Comércio", "store"],
  ["Biblioteca", "Educação", "book-open"],
  ["Aquário", "Lazer", "fish"],
  ["Circo", "Entretenimento", "tent"],
  ["Museu", "Cultura", "landmark"],
  ["Hotel", "Hospedagem", "bed-double"],
  ["Observatório", "Ciência", "telescope"],
  ["Estádio", "Esporte", "trophy"],
  ["Teatro", "Cultura", "theater"],
  ["Padaria", "Alimentação", "croissant"],
  ["Escola de samba", "Cultura", "drum"],
  ["Estaleiro", "Indústria", "ship"],
  ["Parque de diversões", "Lazer", "ferris-wheel"],
  ["Aeroporto", "Transporte", "plane"],
  ["Praia", "Lazer", "umbrella"],
  ["Balsa", "Transporte", "ship"],
  ["Oficina de bicicletas", "Serviços", "bike"],
  ["Sebo", "Livros", "library-big"],
  ["Salão de beleza", "Cuidados", "scissors"],
  ["Planetário", "Ciência", "orbit"],
  ["Estúdio de dança", "Artes", "music"],
  ["Mercado de flores", "Comércio", "flower"],
  ["Ateliê de cerâmica", "Artes", "palette"],
  ["Mirante", "Turismo", "mountain"],
  ["Estação de trem", "Transporte", "train-front"],
] as const;

export const legacySpyfallCards: SpyfallLocationCard[] = originalLocations.map(
  ([name, category, icon], index) => ({
    id: `00000000-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
    name, category, icon, imageUrl: null,
  }),
);
