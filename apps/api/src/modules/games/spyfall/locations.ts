import type { SpyfallLocationCard } from "@croebet/shared";

// The original order is part of persisted version-5 matches that store only a location index.
const originalLocations = [
  ["Buteco da praça", "Alimentação", "beer", "buteco-da-praca", ["garçom", "cliente", "cozinheira"]],
  ["Rádio comunitária", "Comunicação", "radio", "radio-comunitaria", ["locutora", "operador", "convidado"]],
  ["Brechó", "Compras", "shirt", "brecho", ["costureira", "cliente", "caixa"]],
  ["Rodoviária", "Transporte", "bus", "rodoviaria", ["motorista", "viajante", "fiscal"]],
  ["Cinema de rua", "Cultura", "clapperboard", "cinema-de-rua", ["projecionista", "bilheteira", "espectador"]],
  ["Feira livre", "Comércio", "store", "feira-livre", ["feirante", "freguês", "carregador"]],
  ["Biblioteca", "Educação", "book-open", "biblioteca", ["bibliotecária", "leitor", "estudante"]],
  ["Aquário", "Lazer", "fish", "aquario", ["bióloga", "mergulhador", "visitante"]],
  ["Circo", "Entretenimento", "tent", "circo", ["acrobata", "músico", "bilheteiro"]],
  ["Museu", "Cultura", "landmark", "museu", ["curadora", "guia", "visitante"]],
  ["Hotel", "Hospedagem", "bed-double", "hotel", ["recepcionista", "camareira", "hóspede"]],
  ["Observatório", "Ciência", "telescope", "observatorio", ["astrônoma", "técnico", "visitante"]],
  ["Estádio", "Esporte", "trophy", "estadio", ["árbitro", "torcedora", "repórter"]],
  ["Teatro", "Cultura", "theater", "teatro", ["atriz", "figurinista", "contrarregra"]],
  ["Padaria", "Alimentação", "croissant", "padaria", ["padeiro", "atendente", "entregadora"]],
  ["Escola de samba", "Cultura", "drum", "escola-de-samba", ["passista", "mestre de bateria", "costureira"]],
  ["Estaleiro", "Indústria", "ship", "estaleiro", ["carpinteira", "soldador", "engenheira"]],
  ["Parque de diversões", "Lazer", "ferris-wheel", "parque-de-diversoes", ["operador", "visitante", "monitora"]],
  ["Aeroporto", "Transporte", "plane", "aeroporto", ["piloto", "comissária", "passageiro"]],
  ["Praia", "Lazer", "umbrella", "praia", ["salva-vidas", "surfista", "ambulante"]],
  ["Balsa", "Transporte", "ship", "balsa", ["marinheira", "capitão", "passageira"]],
  ["Oficina de bicicletas", "Serviços", "bike", "oficina-de-bicicletas", ["mecânica", "ciclista", "atendente"]],
  ["Sebo", "Livros", "library-big", "sebo", ["livreira", "colecionador", "ilustradora"]],
  ["Salão de beleza", "Cuidados", "scissors", "salao-de-beleza", ["cabeleireira", "cliente", "manicure"]],
  ["Planetário", "Ciência", "orbit", "planetario", ["guia", "professora", "aluna"]],
  ["Estúdio de dança", "Artes", "music", "estudio-de-danca", ["coreógrafo", "dançarina", "pianista"]],
  ["Mercado de flores", "Comércio", "flower", "mercado-de-flores", ["florista", "jardineiro", "entregador"]],
  ["Ateliê de cerâmica", "Artes", "palette", "atelie-de-ceramica", ["oleira", "aprendiz", "modelo"]],
  ["Mirante", "Turismo", "mountain", "mirante", ["fotógrafa", "guia", "turista"]],
  ["Estação de trem", "Transporte", "train-front", "estacao-de-trem", ["maquinista", "fiscal", "passageiro"]],
] as const;

export const legacySpyfallCards: SpyfallLocationCard[] = originalLocations.map(
  ([name, category, icon, slug], index) => ({
    id: `00000000-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
    name, category, icon, imageUrl: `/games/spyfall/${slug}.webp`,
  }),
);

export const legacySpyfallIdentities = originalLocations.map(([, , , , identities]) => [...identities]);
