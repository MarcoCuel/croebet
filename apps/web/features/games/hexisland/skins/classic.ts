import type { Skin } from "./types";

/* ───── ícones de recurso (0..24) ───── */
const icon = {
  wood:
    `<path d="M12 2.5l6.2 9H15l4.8 6.5H4.2L9 11.5H5.8z" fill="#3f8a45" stroke="#26582c" stroke-width="1" stroke-linejoin="round"/>` +
    `<rect x="10.8" y="18" width="2.4" height="3.6" fill="#6b4423"/>`,
  brick:
    `<rect x="2.5" y="6" width="19" height="12" rx="1.6" fill="#c4603a" stroke="#7d3318"/>` +
    `<path d="M2.5 12h19M9 6v6M15.5 12v6" stroke="#7d3318" fill="none"/>`,
  sheep:
    `<rect x="7" y="17" width="1.8" height="4.5" rx=".9" fill="#33302c"/><rect x="14.5" y="17" width="1.8" height="4.5" rx=".9" fill="#33302c"/>` +
    `<ellipse cx="12.5" cy="12.5" rx="8" ry="5.8" fill="#f4f1e8" stroke="#b9b49f"/><circle cx="4.7" cy="11" r="3.2" fill="#33302c"/>`,
  wheat:
    `<path d="M12 22V5" stroke="#9a7714" stroke-width="1.6" stroke-linecap="round"/>` +
    `<g fill="#e8b92f" stroke="#9a7714" stroke-width=".8"><ellipse cx="12" cy="4.2" rx="1.8" ry="2.8"/>` +
    `<ellipse cx="8.6" cy="8.6" rx="1.7" ry="2.9" transform="rotate(-28 8.6 8.6)"/><ellipse cx="15.4" cy="8.6" rx="1.7" ry="2.9" transform="rotate(28 15.4 8.6)"/>` +
    `<ellipse cx="8.4" cy="14" rx="1.7" ry="2.9" transform="rotate(-28 8.4 14)"/><ellipse cx="15.6" cy="14" rx="1.7" ry="2.9" transform="rotate(28 15.6 14)"/></g>`,
  ore:
    `<path d="M2.5 20L9 8.5l4 6 3-4.2 5.5 9.7z" fill="#8b919b" stroke="#565c66" stroke-linejoin="round"/>` +
    `<path d="M9 8.5l2.2 3.8-2.6-1.2-2 .6z" fill="#fff"/>`,
};

export const classicSkin: Skin = {
  id: "classic",
  name: "Clássica",
  ocean: { top: "#3d93c9", bottom: "#1f5f94", frame: "#174b78" },
  terrain: {
    wood: { label: "Floresta", base: "#5a9a4a", shade: "#3f7a3a", image: "/games/hexisland/forest.webp" },
    brick: { label: "Colina", base: "#d2704a", shade: "#b4532f", image: "/games/hexisland/hills.webp" },
    sheep: { label: "Pasto", base: "#a6d56f", shade: "#7fb84e", image: "/games/hexisland/pasture.webp" },
    wheat: { label: "Campo", base: "#f2d160", shade: "#dcb63a", image: "/games/hexisland/fields.webp" },
    ore: { label: "Montanha", base: "#b3b9c3", shade: "#868c98" },
    desert: { label: "Deserto", base: "#efdca4", shade: "#dcc283" },
  },
  resources: {
    wood: { label: "Madeira", color: "#3f7a3a", icon: icon.wood },
    brick: { label: "Tijolo", color: "#b4532f", icon: icon.brick },
    sheep: { label: "Lã", color: "#7fb84e", icon: icon.sheep },
    wheat: { label: "Trigo", color: "#dcb63a", icon: icon.wheat },
    ore: { label: "Minério", color: "#868c98", icon: icon.ore },
  },
  devCards: {
    knight: { label: "Cavaleiro", hint: "Move o ladrão e rouba uma carta. 3 jogados dão o Maior Exército." },
    victoryPoint: { label: "Ponto de Vitória", hint: "Vale 1 ponto. Fica oculto até você vencer." },
    roadBuilding: { label: "Construção de Estradas", hint: "Construa 2 estradas sem custo." },
    yearOfPlenty: { label: "Invenção", hint: "Pegue 2 recursos à sua escolha do banco." },
    monopoly: { label: "Monopólio", hint: "Escolha um recurso: todos os outros jogadores entregam o que tiverem dele." },
  },
  playerColors: [
    { name: "Vermelho", fill: "#d9473f", stroke: "#8a1f1a" },
    { name: "Azul", fill: "#3b74d9", stroke: "#1b3f8c" },
    { name: "Laranja", fill: "#f29a2e", stroke: "#9b5a0b" },
    { name: "Branco", fill: "#f6f2e8", stroke: "#7d786b" },
  ],
  pieces: {
    settlement:
      `<path d="M-8 8V-1.5L0 -9L8 -1.5V8Z" fill="var(--p)" stroke="var(--s)" stroke-width="1.6" stroke-linejoin="round"/>` +
      `<rect x="-2" y="2" width="4" height="6" fill="var(--s)" opacity=".5"/>`,
    city:
      `<path d="M-11 8V-1L-6 -5L-1 -1V-8L4.5 -12.5L10 -8V8Z" fill="var(--p)" stroke="var(--s)" stroke-width="1.6" stroke-linejoin="round"/>` +
      `<rect x="3" y="-2" width="3" height="3.4" fill="var(--s)" opacity=".5"/><rect x="-8" y="2" width="3" height="6" fill="var(--s)" opacity=".5"/>`,
    robber:
      `<ellipse cx="0" cy="9" rx="7.5" ry="2.4" fill="rgba(0,0,0,.28)"/>` +
      `<path d="M-6.5 8Q-6.5 -2 0 -3.5Q6.5 -2 6.5 8Z" fill="#2c2c33" stroke="#0e0e12" stroke-width="1.2"/>` +
      `<circle cx="0" cy="-7.5" r="4.6" fill="#2c2c33" stroke="#0e0e12" stroke-width="1.2"/>`,
  },
  token: { fill: "#f6ead0", stroke: "#b79c63", text: "#2b2b2b", hotText: "#c0262d" },
  dice: { face: "#fdfaf2", pip: "#222222" },
};
